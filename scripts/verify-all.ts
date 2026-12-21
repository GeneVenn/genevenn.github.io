/**
 * @module scripts/verify-all
 * Offline end-to-end verification script checking cross-interface parity across the core
 * TypeScript engine, compiled CLI, compiled MCP `stdio` server, `#gv2=` share links, and
 * `public/llms.txt` vs `dist/llms.txt`. Outputs inspectable artifacts to `test-artifacts/`
 * (gitignored).
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { EXAMPLE_DATASETS, buildGeneSetInputsFromExample } from '../src/data/examples';
import { parseGeneSetInput } from '../src/utils/parser';
import { decodeStateFromHash } from '../src/utils/shareLink';
import { computeOverlapAnalysis } from '../src/utils/stats';

const ROOT = path.resolve(import.meta.dirname, '..');
const ARTIFACT_DIR = path.join(ROOT, 'test-artifacts');
const CLI_BIN = path.join(ROOT, 'cli/dist/index.js');
const MCP_BIN = path.join(ROOT, 'mcp/dist/server.js');

function ensureBuilt(): void {
  if (!fs.existsSync(CLI_BIN) || !fs.existsSync(MCP_BIN) || !fs.existsSync(path.join(ROOT, 'dist/llms.txt'))) {
    execFileSync('npm', ['run', 'build'], { cwd: ROOT, stdio: 'inherit' });
  }
}

function runCli(args: string[]): string {
  return execFileSync(process.execPath, [CLI_BIN, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  });
}

async function main(): Promise<void> {
  ensureBuilt();

  fs.rmSync(ARTIFACT_DIR, { recursive: true, force: true });
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

  const cancer = EXAMPLE_DATASETS[0];
  const hygiene = {
    caseInsensitive: true,
    stripEnsemblVersion: true,
    trimQuotesWhitespace: true,
  };
  const bg = { mode: 'size' as const, universeSize: cancer.universeSize, customListText: '' };

  // 1. Core TS analysis reference
  const coreParsed = buildGeneSetInputsFromExample(cancer, 'okabe-ito').map((inp) =>
    parseGeneSetInput(inp, hygiene)
  );
  const coreAnalysis = computeOverlapAnalysis(coreParsed, bg, hygiene);

  // Write temporary input gene files for CLI execution
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'genevenn-verify-'));
  const filePaths = cancer.sets.map((s) => {
    const p = path.join(tmpDir, `${s.name}.txt`);
    fs.writeFileSync(p, `${s.genes.join('\n')}\n`, 'utf8');
    return p;
  });

  try {
    // 2. CLI artifacts
    const namesFlag = cancer.sets.map((s) => s.name).join(',');
    runCli([
      'compare',
      ...filePaths,
      '--names',
      namesFlag,
      '--bg',
      String(cancer.universeSize),
      '--format',
      'json',
      '--out',
      path.join(ARTIFACT_DIR, 'compare-summary.json'),
      '--pairwise-csv',
      path.join(ARTIFACT_DIR, 'pairwise.csv'),
      '--multiset-csv',
      path.join(ARTIFACT_DIR, 'multiset.csv'),
      '--matrix-csv',
      path.join(ARTIFACT_DIR, 'binary-matrix.csv'),
      '--svg',
      path.join(ARTIFACT_DIR, 'venn-okabe-ito.svg'),
      '--chart',
      'venn',
      '--palette',
      'okabe-ito',
      '--title',
      cancer.title,
      '--share-link',
    ]);

    runCli([
      'compare',
      ...filePaths,
      '--names',
      namesFlag,
      '--bg',
      String(cancer.universeSize),
      '--format',
      'summary',
      '--svg',
      path.join(ARTIFACT_DIR, 'upset-okabe-ito.svg'),
      '--chart',
      'upset',
      '--palette',
      'okabe-ito',
      '--title',
      `${cancer.title} — UpSet`,
    ]);

    runCli([
      'compare',
      ...filePaths,
      '--names',
      namesFlag,
      '--bg',
      String(cancer.universeSize),
      '--format',
      'summary',
      '--svg',
      path.join(ARTIFACT_DIR, 'heatmap-okabe-ito.svg'),
      '--chart',
      'heatmap',
      '--palette',
      'okabe-ito',
      '--title',
      `${cancer.title} — Similarity Heatmap`,
    ]);

    runCli([
      'region',
      ...filePaths,
      '--names',
      namesFlag,
      '--core',
      '--format',
      'txt',
      '--out',
      path.join(ARTIFACT_DIR, 'core-genes.txt'),
    ]);

    runCli([
      'link',
      ...filePaths,
      '--names',
      namesFlag,
      '--bg',
      String(cancer.universeSize),
      '--title',
      cancer.title,
      '--out',
      path.join(ARTIFACT_DIR, 'share-link.txt'),
    ]);

    // 3. Real MCP stdio JSON-RPC invocation across all 5 tools
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [MCP_BIN],
    });
    const client = new Client({ name: 'genevenn-verify-client', version: '2.0.0' });
    await client.connect(transport);

    const listed = await client.listTools();
    const toolNames = listed.tools.map((t) => t.name).sort();

    const mcpSetsInput = cancer.sets.map((s) => ({ name: s.name, genes: s.genes }));

    const compareCall = await client.callTool({
      name: 'genevenn_compare_sets',
      arguments: {
        sets: mcpSetsInput,
        backgroundSize: cancer.universeSize,
      },
    });
    const compareJson = JSON.parse(
      ((compareCall.content as Array<{ type: string; text: string }>)[0] ?? { text: '{}' }).text
    );

    const regionCall = await client.callTool({
      name: 'genevenn_get_region_genes',
      arguments: {
        sets: mcpSetsInput,
        region: 'core',
        mode: 'exclusive',
        backgroundSize: cancer.universeSize,
      },
    });
    const regionJson = JSON.parse(
      ((regionCall.content as Array<{ type: string; text: string }>)[0] ?? { text: '{}' }).text
    );

    const svgCall = await client.callTool({
      name: 'genevenn_render_svg',
      arguments: {
        sets: mcpSetsInput,
        chart: 'upset',
        palette: 'okabe-ito',
        title: cancer.title,
      },
    });
    const svgJson = JSON.parse(
      ((svgCall.content as Array<{ type: string; text: string }>)[0] ?? { text: '{}' }).text
    );

    const linkCall = await client.callTool({
      name: 'genevenn_build_share_link',
      arguments: {
        sets: mcpSetsInput,
        vizMode: 'venn',
        palette: 'okabe-ito',
        title: cancer.title,
        universeSize: cancer.universeSize,
      },
    });
    const linkJson = JSON.parse(
      ((linkCall.content as Array<{ type: string; text: string }>)[0] ?? { text: '{}' }).text
    );

    const citeCall = await client.callTool({
      name: 'genevenn_cite',
      arguments: {},
    });
    const citeJson = JSON.parse(
      ((citeCall.content as Array<{ type: string; text: string }>)[0] ?? { text: '{}' }).text
    );

    await client.close();

    const mcpArtifact = {
      protocol: 'MCP stdio JSON-RPC',
      toolsDiscovered: toolNames,
      results: {
        genevenn_compare_sets: compareJson,
        genevenn_get_region_genes: regionJson,
        genevenn_render_svg: {
          chart: svgJson.chart,
          palette: svgJson.palette,
          bytes: svgJson.bytes,
          hasXmlns: typeof svgJson.svg === 'string' && svgJson.svg.includes('xmlns="http://www.w3.org/2000/svg"'),
          hasRoleImg: typeof svgJson.svg === 'string' && svgJson.svg.includes('role="img"'),
          hasTitle: typeof svgJson.svg === 'string' && svgJson.svg.includes('<title>'),
          hasDesc: typeof svgJson.svg === 'string' && svgJson.svg.includes('<desc>'),
        },
        genevenn_build_share_link: linkJson,
        genevenn_cite: citeJson,
      },
    };
    fs.writeFileSync(
      path.join(ARTIFACT_DIR, 'mcp-tool-results.json'),
      `${JSON.stringify(mcpArtifact, null, 2)}\n`,
      'utf8'
    );

    // 4. llms.txt validation log
    const publicLlmsPath = path.join(ROOT, 'public/llms.txt');
    const distLlmsPath = path.join(ROOT, 'dist/llms.txt');
    const pubLlms = fs.readFileSync(publicLlmsPath, 'utf8');
    const distLlms = fs.readFileSync(distLlmsPath, 'utf8');
    const llmsChecks = [
      `public/llms.txt bytes: ${Buffer.byteLength(pubLlms, 'utf8')}`,
      `dist/llms.txt bytes: ${Buffer.byteLength(distLlms, 'utf8')}`,
      `exact match (public === dist): ${pubLlms === distLlms}`,
      `contains #gv2= schema: ${pubLlms.includes('#gv2=')}`,
      `contains LZString.compressToEncodedURIComponent: ${pubLlms.includes('compressToEncodedURIComponent')}`,
      `contains Python & JS examples: ${pubLlms.includes('import lzstring') && pubLlms.includes("import LZString from 'lz-string'")}`,
      `contains exact statistical formulas: ${pubLlms.includes('Hypergeometric') && pubLlms.includes('Benjamini–Hochberg')}`,
      `contains CLI & MCP tool reference: ${pubLlms.includes('genevenn_compare_sets') && pubLlms.includes('genevenn compare')}`,
      `contains 2007 Bioinformation citation: ${pubLlms.includes('10.6026/97320630001420')}`,
      `zero .gov / NIH / NEI references: ${!/\.gov\b|\bNIH\b|\bNEI\b|\bHHS\b/.test(pubLlms)}`,
    ];
    fs.writeFileSync(
      path.join(ARTIFACT_DIR, 'llms-txt-check.txt'),
      `${llmsChecks.join('\n')}\n`,
      'utf8'
    );

    // 5. Cross-interface parity verification
    const cliCompare = JSON.parse(
      fs.readFileSync(path.join(ARTIFACT_DIR, 'compare-summary.json'), 'utf8')
    );
    const shareLink = fs.readFileSync(path.join(ARTIFACT_DIR, 'share-link.txt'), 'utf8').trim();
    const decoded = decodeStateFromHash(shareLink);
    if (!decoded.found || !decoded.payload) {
      throw new Error(`Share-link round-trip failed: ${decoded.error ?? 'not found'}`);
    }
    const decodedAnalysis = computeOverlapAnalysis(
      decoded.payload.sets.map((inp) => parseGeneSetInput(inp, decoded.payload!.hygiene)),
      { mode: 'size', universeSize: decoded.payload.universeSize, customListText: '' },
      decoded.payload.hygiene
    );

    const coreUnion = coreAnalysis.unionKeys.length;
    const coreCount = coreAnalysis.coreKeys.length;
    const parityOk =
      coreUnion === 141 &&
      coreCount === 20 &&
      cliCompare.kpis.unionCount === coreUnion &&
      cliCompare.kpis.coreCount === coreCount &&
      compareJson.kpis.unionCount === coreUnion &&
      compareJson.kpis.coreCount === coreCount &&
      decodedAnalysis.unionKeys.length === coreUnion &&
      decodedAnalysis.coreKeys.length === coreCount &&
      regionJson.count === coreCount;

    if (!parityOk) {
      throw new Error('Cross-interface parity mismatch detected!');
    }

    // 6. Write verification-summary.md manifest
    const artifactFiles = fs
      .readdirSync(ARTIFACT_DIR)
      .filter((f) => f !== 'verification-summary.md')
      .sort();

    const rows = artifactFiles.map((f) => {
      const sz = fs.statSync(path.join(ARTIFACT_DIR, f)).size;
      return `| \`${f}\` | ${sz.toLocaleString('en-US')} bytes |`;
    });

    const summaryMd = `# GeneVenn 2.0 Programmatic & LLM Verification Summary

- **Dataset:** 3-Set Cancer DEG Comparison (\`Breast_Tumor_DEGs\`, \`Lung_Tumor_DEGs\`, \`Colon_Tumor_DEGs\`, \`N = 20,000\`)
- **Cross-Interface Parity (Core TS === CLI === MCP stdio === #hash Round-Trip):** **PASS**
  - Union count: **${coreUnion}**
  - Core (3-way overlap) count: **${coreCount}**
  - MCP Tools Discovered (${toolNames.length}): ${toolNames.map((n) => `\`${n}\``).join(', ')}
  - \`public/llms.txt\` === \`dist/llms.txt\`: **${pubLlms === distLlms}**

## Generated Artifacts

| Artifact | Size |
| --- | ---: |
${rows.join('\n')}
`;
    fs.writeFileSync(path.join(ARTIFACT_DIR, 'verification-summary.md'), summaryMd, 'utf8');

    const finalList = fs.readdirSync(ARTIFACT_DIR).sort();
    process.stdout.write(`Generated ${finalList.length} verified artifacts in test-artifacts/:\n`);
    for (const f of finalList) {
      const sz = fs.statSync(path.join(ARTIFACT_DIR, f)).size;
      process.stdout.write(`  - ${f} (${sz} bytes)\n`);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('verify:all failed:', err);
  process.exit(1);
});
