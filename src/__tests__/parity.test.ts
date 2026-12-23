import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EXAMPLE_DATASETS } from '../data/examples';
import type { BackgroundConfig, GeneSetInput, HygieneOptions } from '../types';
import { getPaletteColor, SET_LETTERS } from '../utils/palettes';
import { parseGeneSetInput } from '../utils/parser';
import { buildShareLinkFromSets, decodeStateFromHash } from '../utils/shareLink';
import { computeOverlapAnalysis } from '../utils/stats';

const ROOT = path.resolve(__dirname, '../..');
const CLI_ENTRY = path.join(ROOT, 'cli', 'dist', 'index.js');
const MCP_ENTRY = path.join(ROOT, 'mcp', 'dist', 'server.js');

const DEFAULT_HYGIENE: HygieneOptions = {
  caseInsensitive: true,
  stripEnsemblVersion: true,
  trimQuotesWhitespace: true,
};

describe('Cross-Interface Parity: Core TS === CLI === MCP === #hash Share Link', () => {
  const dataset = EXAMPLE_DATASETS[0]; // 3-Set Cancer DEG Overlap (Breast, Lung, Colon, N=20000)
  let tmpDir = '';
  let filePaths: string[] = [];

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'genevenn-parity-'));
    filePaths = dataset.sets.map((s) => {
      const p = path.join(tmpDir, `${s.name}.txt`);
      fs.writeFileSync(p, `${s.genes.join('\n')}\n`, 'utf8');
      return p;
    });
  });

  afterAll(() => {
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('produces identical KPIs, pairwise stats, multi-set exact stats, and core genes across Core TS, CLI, MCP, and #hash decode', async () => {
    expect(fs.existsSync(CLI_ENTRY), 'CLI bundle cli/dist/index.js must be built first').toBe(true);
    expect(fs.existsSync(MCP_ENTRY), 'MCP bundle mcp/dist/server.js must be built first').toBe(true);

    // 1. Core TS baseline
    const coreInputs: GeneSetInput[] = dataset.sets.map((s, idx) => ({
      id: `set-${idx + 1}`,
      letter: SET_LETTERS[idx],
      name: s.name,
      color: getPaletteColor('okabe-ito', idx),
      rawText: s.genes.join('\n'),
      uploadedText: '',
    }));
    const coreParsed = coreInputs.map((inp) => parseGeneSetInput(inp, DEFAULT_HYGIENE));
    const coreBg: BackgroundConfig = {
      mode: 'size',
      universeSize: dataset.universeSize,
      customListText: '',
    };
    const coreAnalysis = computeOverlapAnalysis(coreParsed, coreBg, DEFAULT_HYGIENE);
    const coreGenes = coreAnalysis.coreKeys.map(
      (k) => coreAnalysis.canonicalDisplay.get(k) ?? k
    );

    expect(coreAnalysis.unionKeys.length).toBe(141);
    expect(coreAnalysis.coreKeys.length).toBe(20);
    // Independent R dhyper/phyper full-tail sum and p.adjust(..., "BH").
    const core = coreAnalysis.multiSetInclusive.find(r => r.mask === 7)!;
    expect(core.pValue / 8.096191233195495e-83).toBeCloseTo(1, 9);
    expect(core.fdr / 3.238476493278198e-82).toBeCloseTo(1, 9);
    const abOnly = coreAnalysis.multiSetExclusive.find(r => r.mask === 3)!;
    expect(abOnly.pValue / 5.875114901933535e-21).toBeCloseTo(1, 9);
    expect(abOnly.fdr / 7.833486535911379e-21).toBeCloseTo(1, 9);

    // 2. CLI compare + region
    const cliStdout = execFileSync(
      process.execPath,
      [
        CLI_ENTRY,
        'compare',
        ...filePaths,
        '--names',
        dataset.sets.map((s) => s.name).join(','),
        '--bg',
        String(dataset.universeSize),
        '--format',
        'json',
        '--share-link',
      ],
      { encoding: 'utf8' }
    );
    const cliResult = JSON.parse(cliStdout) as {
      kpis: { unionCount: number; coreCount: number; backgroundN: number };
      sets: Array<{ uniqueCount: number; name: string }>;
      pairwise: Array<{
        sharedCount: number;
        jaccard: number;
        overlapCoeff: number;
        foldEnrichment: number;
        pValue: number;
        fdr: number;
      }>;
      multiSetInclusive: Array<{
        mask: number;
        observed: number;
        expected: number;
        foldEnrichment: number;
        pValue: number;
        fdr: number;
      }>;
      multiSetExclusive: Array<{
        mask: number;
        observed: number;
        expected: number;
        foldEnrichment: number;
        pValue: number;
        fdr: number;
      }>;
      shareLink: string;
    };

    const cliCoreOut = execFileSync(
      process.execPath,
      [CLI_ENTRY, 'region', ...filePaths, '--core', '--format', 'json'],
      { encoding: 'utf8' }
    );
    const cliCore = JSON.parse(cliCoreOut) as { count: number; genes: string[] };

    // 3. Real stdio MCP server
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [MCP_ENTRY],
    });
    const client = new Client(
      { name: 'genevenn-parity-test', version: '1.0.0' },
      { capabilities: {} }
    );
    await client.connect(transport);

    let mcpCompare: typeof cliResult;
    let mcpCore: { count: number; genes: string[] };
    let mcpShare: { ok: boolean; url: string };

    try {
      const compareRes = await client.callTool({
        name: 'genevenn_compare_sets',
        arguments: {
          sets: dataset.sets.map((s) => ({ name: s.name, genes: s.genes })),
          backgroundSize: dataset.universeSize,
        },
      });
      expect(compareRes.isError).toBeFalsy();
      const compareText = (compareRes.content as Array<{ type: string; text: string }>)[0].text;
      mcpCompare = JSON.parse(compareText) as typeof cliResult;

      const coreRes = await client.callTool({
        name: 'genevenn_get_region_genes',
        arguments: {
          sets: dataset.sets.map((s) => ({ name: s.name, genes: s.genes })),
          region: 'core',
          backgroundSize: dataset.universeSize,
        },
      });
      expect(coreRes.isError).toBeFalsy();
      mcpCore = JSON.parse(
        (coreRes.content as Array<{ type: string; text: string }>)[0].text
      ) as { count: number; genes: string[] };

      const shareRes = await client.callTool({
        name: 'genevenn_build_share_link',
        arguments: {
          sets: dataset.sets.map((s) => ({ name: s.name, genes: s.genes })),
          universeSize: dataset.universeSize,
          vizMode: 'venn',
          palette: 'okabe-ito',
        },
      });
      expect(shareRes.isError).toBeFalsy();
      mcpShare = JSON.parse(
        (shareRes.content as Array<{ type: string; text: string }>)[0].text
      ) as { ok: boolean; url: string };
    } finally {
      await client.close();
    }

    // 4. #hash round-trip (from direct builder, CLI link, and MCP link)
    const directLink = buildShareLinkFromSets({
      sets: dataset.sets.map((s) => ({ name: s.name, genes: s.genes })),
      universeSize: dataset.universeSize,
    });
    expect(directLink.ok).toBe(true);
    expect(cliResult.shareLink).toContain('#gv2=');
    expect(mcpShare.ok).toBe(true);
    expect(mcpShare.url).toContain('#gv2=');

    for (const url of [directLink.url!, cliResult.shareLink, mcpShare.url]) {
      const decoded = decodeStateFromHash(url);
      expect(decoded.found).toBe(true);
      expect(decoded.error).toBeUndefined();
      const pSets = decoded.payload!.sets.map((s) =>
        parseGeneSetInput(s, decoded.payload!.hygiene)
      );
      const hashAnalysis = computeOverlapAnalysis(
        pSets,
        { mode: 'size', universeSize: decoded.payload!.universeSize, customListText: '' },
        decoded.payload!.hygiene
      );
      expect(hashAnalysis.unionKeys.length).toBe(coreAnalysis.unionKeys.length);
      expect(hashAnalysis.coreKeys.length).toBe(coreAnalysis.coreKeys.length);
      expect(hashAnalysis.pairwise.length).toBe(coreAnalysis.pairwise.length);
      for (let i = 0; i < coreAnalysis.pairwise.length; i++) {
        expect(hashAnalysis.pairwise[i].sharedCount).toBe(coreAnalysis.pairwise[i].sharedCount);
        expect(hashAnalysis.pairwise[i].jaccard).toBeCloseTo(coreAnalysis.pairwise[i].jaccard, 12);
        expect(hashAnalysis.pairwise[i].pValue).toBe(coreAnalysis.pairwise[i].pValue);
        expect(hashAnalysis.pairwise[i].fdr).toBe(coreAnalysis.pairwise[i].fdr);
      }
    }

    // Assert exact parity across Core TS, CLI, and MCP
    for (const candidate of [cliResult, mcpCompare]) {
      expect(candidate.kpis.unionCount).toBe(coreAnalysis.unionKeys.length);
      expect(candidate.kpis.coreCount).toBe(coreAnalysis.coreKeys.length);
      expect(candidate.kpis.backgroundN).toBe(coreAnalysis.background.effectiveN);

      expect(candidate.sets.map((s) => s.uniqueCount)).toEqual(
        coreAnalysis.sets.map((s) => s.uniqueCount)
      );

      expect(candidate.pairwise.length).toBe(coreAnalysis.pairwise.length);
      for (let i = 0; i < coreAnalysis.pairwise.length; i++) {
        const ref = coreAnalysis.pairwise[i];
        const got = candidate.pairwise[i];
        expect(got.sharedCount).toBe(ref.sharedCount);
        expect(got.jaccard).toBeCloseTo(ref.jaccard, 10);
        expect(got.overlapCoeff).toBeCloseTo(ref.overlapCoeff, 10);
        expect(got.foldEnrichment).toBe(ref.foldEnrichment);
        expect(got.pValue).toBe(ref.pValue);
        expect(got.fdr).toBe(ref.fdr);
      }

      expect(candidate.multiSetInclusive.length).toBe(coreAnalysis.multiSetInclusive.length);
      for (let i = 0; i < coreAnalysis.multiSetInclusive.length; i++) {
        const ref = coreAnalysis.multiSetInclusive[i];
        const got = candidate.multiSetInclusive[i];
        expect(got.mask).toBe(ref.mask);
        expect(got.observed).toBe(ref.observed);
        expect(got.expected).toBeCloseTo(ref.expected, 10);
        expect(got.foldEnrichment).toBe(ref.foldEnrichment);
        expect(got.pValue).toBe(ref.pValue);
        expect(got.fdr).toBe(ref.fdr);
      }

      expect(candidate.multiSetExclusive.length).toBe(coreAnalysis.multiSetExclusive.length);
      for (let i = 0; i < coreAnalysis.multiSetExclusive.length; i++) {
        const ref = coreAnalysis.multiSetExclusive[i];
        const got = candidate.multiSetExclusive[i];
        expect(got.mask).toBe(ref.mask);
        expect(got.observed).toBe(ref.observed);
        expect(got.expected).toBeCloseTo(ref.expected, 10);
        expect(got.foldEnrichment).toBe(ref.foldEnrichment);
        expect(got.pValue).toBe(ref.pValue);
        expect(got.fdr).toBe(ref.fdr);
      }
    }

    // Core gene list exact match
    expect(cliCore.count).toBe(coreGenes.length);
    expect(cliCore.genes).toEqual(coreGenes);
    expect(mcpCore.count).toBe(coreGenes.length);
    expect(mcpCore.genes).toEqual(coreGenes);
  }, 20000);
});
