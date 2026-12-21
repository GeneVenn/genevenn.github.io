// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TutorialOverlay } from '../components/TutorialOverlay';
import { EXAMPLE_DATASETS } from '../data/examples';
import type { GeneSetInput, HygieneOptions } from '../types';
import { getPaletteColor, SET_LETTERS } from '../utils/palettes';
import { parseGeneSetInput } from '../utils/parser';
import { computeOverlapAnalysis } from '../utils/stats';
import { renderStandaloneSvg } from '../utils/svgRenderer';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const ROOT = path.resolve(__dirname, '../..');

let mountedRoot: Root | null = null;
let mountedContainer: HTMLDivElement | null = null;

afterEach(() => {
  if (mountedRoot) {
    act(() => {
      mountedRoot!.unmount();
    });
    mountedRoot = null;
  }
  if (mountedContainer) {
    mountedContainer.remove();
    mountedContainer = null;
  }
});

function listFilesRecursive(dir: string, exts?: RegExp): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (['node_modules', '.git', '__tests__', 'test-artifacts'].includes(entry.name)) continue;
      results.push(...listFilesRecursive(full, exts));
    } else if (!exts || exts.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe('CLI/MCP/llms.txt Security, Bundle Isolation, Docker/CI & Section 508 Audit', () => {
  it('enforces zero network APIs, zero console.log in MCP, zero child_process in cli/src & mcp/src, and zero NIH/NEI/.gov branding', () => {
    const cliFiles = listFilesRecursive(path.join(ROOT, 'cli', 'src'), /\.(ts|tsx)$/);
    const mcpFiles = listFilesRecursive(path.join(ROOT, 'mcp', 'src'), /\.(ts|tsx)$/);
    expect(cliFiles.length).toBeGreaterThan(0);
    expect(mcpFiles.length).toBeGreaterThan(0);

    const bannedInCliAndMcp: Array<{ name: string; regex: RegExp }> = [
      { name: 'fetch(', regex: /\bfetch\s*\(/ },
      { name: 'XMLHttpRequest', regex: /\bXMLHttpRequest\b/ },
      { name: 'WebSocket', regex: /\bWebSocket\b/ },
      { name: 'sendBeacon', regex: /\bsendBeacon\b/ },
      { name: 'document.cookie', regex: /\bdocument\.cookie\b/ },
      { name: 'child_process', regex: /child_process|\bexecSync\s*\(|\bspawnSync\s*\(|\bexecFile\s*\(/ },
      { name: 'NIH/NEI/HHS branding', regex: /\bNIH\b|\bNEI\b|\bHHS\b/ },
      { name: '.gov reference', regex: /\.gov\b/i },
    ];

    for (const fullPath of [...cliFiles, ...mcpFiles]) {
      const rel = path.relative(ROOT, fullPath);
      const content = fs.readFileSync(fullPath, 'utf8');
      for (const bp of bannedInCliAndMcp) {
        expect(bp.regex.test(content), `Found banned "${bp.name}" in ${rel}`).toBe(false);
      }
    }

    // Strict stdio hygiene: ZERO console.log() in mcp/src/
    for (const fullPath of mcpFiles) {
      const rel = path.relative(ROOT, fullPath);
      const content = fs.readFileSync(fullPath, 'utf8');
      expect(/\bconsole\.log\s*\(/.test(content), `Found console.log() in ${rel}`).toBe(false);
    }
  });

  it('validates public/llms.txt completeness and equality with dist/llms.txt', () => {
    const pubLlms = fs.readFileSync(path.join(ROOT, 'public', 'llms.txt'), 'utf8');
    expect(pubLlms).toContain('GeneVenn 2.0');
    expect(pubLlms).toContain('#gv2=');
    expect(pubLlms).toContain('LZString');
    expect(pubLlms).toContain('Python');
    expect(pubLlms).toContain('JavaScript');
    expect(pubLlms).toContain('genevenn compare');
    expect(pubLlms).toContain('genevenn_compare_sets');
    expect(pubLlms).toContain('10.6026/97320630001420');
    expect(pubLlms).toContain('connect-src');

    const distLlmsPath = path.join(ROOT, 'dist', 'llms.txt');
    expect(fs.existsSync(distLlmsPath), 'dist/llms.txt must exist after build').toBe(true);
    const distLlms = fs.readFileSync(distLlmsPath, 'utf8');
    expect(distLlms).toBe(pubLlms);
  });

  it('verifies strict web bundle isolation in dist/ (no CLI/MCP/Node server code leaked into Vite dist/)', () => {
    const distDir = path.join(ROOT, 'dist');
    expect(fs.existsSync(distDir), 'dist/ directory must exist after build').toBe(true);

    const distIndex = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
    expect(distIndex).toContain("connect-src 'none'");
    expect(distIndex).toContain('./assets/');

    expect(fs.existsSync(path.join(distDir, 'cli'))).toBe(false);
    expect(fs.existsSync(path.join(distDir, 'mcp'))).toBe(false);
    expect(fs.existsSync(path.join(distDir, 'test-artifacts'))).toBe(false);

    const distFiles = listFilesRecursive(distDir);
    const forbiddenInWebDist = [
      '@modelcontextprotocol/sdk',
      'StdioServerTransport',
      'McpServer',
      'node:fs',
      'node:path',
      'assertSafeLocalPath',
      'loadLocalGeneFile',
    ];

    for (const file of distFiles) {
      const rel = path.relative(ROOT, file);
      if (rel === 'dist/llms.txt') continue; // plain-text reference intentionally documents CLI/MCP usage
      if (!/\.(js|html|css|mjs)$/.test(file)) continue;
      const content = fs.readFileSync(file, 'utf8');
      for (const token of forbiddenInWebDist) {
        expect(
          content.includes(token),
          `Web bundle isolation violated: found "${token}" inside ${rel}`
        ).toBe(false);
      }
    }
  });

  it('validates updated Dockerfile, .dockerignore, .gitignore, nginx.conf, and GitHub Actions workflow', () => {
    const dockerfile = fs.readFileSync(path.join(ROOT, 'Dockerfile'), 'utf8');
    expect(dockerfile).toContain('npm run build:web');
    expect(dockerfile).toContain('FROM nginxinc/nginx-unprivileged:alpine');
    expect(dockerfile).toContain('USER 101');
    expect(dockerfile).toContain('EXPOSE 8080');

    const dockerignore = fs.readFileSync(path.join(ROOT, '.dockerignore'), 'utf8');
    expect(dockerignore).toContain('test-artifacts');
    expect(dockerignore).toContain('cli/node_modules');
    expect(dockerignore).toContain('mcp/node_modules');

    const gitignore = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
    expect(gitignore).toContain('test-artifacts');

    const nginxConf = fs.readFileSync(path.join(ROOT, 'nginx.conf'), 'utf8');
    expect(nginxConf).toContain('location = /llms.txt');
    expect(nginxConf).toContain('text/plain');
    expect(nginxConf).toContain("connect-src 'none'");

    const workflow = fs.readFileSync(
      path.join(ROOT, '.github/workflows/pages-and-release.yml'),
      'utf8'
    );
    expect(workflow).toContain('cli/tsconfig.cli.json');
    expect(workflow).toContain('mcp/tsconfig.mcp.json');
    expect(workflow).toContain('dist/llms.txt');
    expect(workflow).toMatch(/path:\s*['"]?\.?\/?dist['"]?/);

    const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    expect(readme).toContain('CLI, MCP Server & LLM Integration');
    expect(readme).toContain('llms.txt');
    expect(readme).toContain('genevenn_compare_sets');
    expect(readme).toContain('Snakemake');
    expect(readme).toContain('Nextflow');
  });

  it('renders Section 508 accessible CLI/MCP/LLM documentation in TutorialOverlay with scrollable code blocks and Copy + aria-live', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    mountedContainer = document.createElement('div');
    document.body.appendChild(mountedContainer);
    mountedRoot = createRoot(mountedContainer);
    act(() => {
      mountedRoot!.render(<TutorialOverlay open={true} onClose={() => {}} />);
    });

    expect(mountedContainer.querySelector('a[href="#guide-cli-mcp-llm"]')).not.toBeNull();
    const section = mountedContainer.querySelector('#guide-cli-mcp-llm');
    expect(section).not.toBeNull();
    expect(section?.textContent).toContain('CLI, MCP Server & LLM Integration');
    expect(section?.textContent).toMatch(/No Hosted.*REST API/i);
    expect(section?.textContent).toContain('llms.txt');
    expect(section?.textContent).toContain('Claude Desktop');

    const preBlocks = Array.from(section!.querySelectorAll('pre'));
    expect(preBlocks.length).toBeGreaterThanOrEqual(8);
    for (const pre of preBlocks) {
      expect(pre.className).toContain('overflow-x-auto');
    }

    const copyButtons = Array.from(
      section!.querySelectorAll<HTMLButtonElement>('button[aria-label^="Copy "]')
    );
    expect(copyButtons.length).toBeGreaterThanOrEqual(8);

    await act(async () => {
      copyButtons[0].click();
    });

    expect(writeText).toHaveBeenCalledTimes(1);
    const liveRegion = mountedContainer.querySelector('[aria-live="polite"]');
    expect(liveRegion?.textContent).toContain('Copied command');
  });

  it('generates well-formed XML SVGs across all 4 chart modes with role="img", <title>, <desc>, and zero DOMParser errors', () => {
    const dataset = EXAMPLE_DATASETS[0];
    const hygiene: HygieneOptions = {
      caseInsensitive: true,
      stripEnsemblVersion: true,
      trimQuotesWhitespace: true,
    };
    const inputs: GeneSetInput[] = dataset.sets.map((s, idx) => ({
      id: `set-${idx + 1}`,
      letter: SET_LETTERS[idx],
      name: `${s.name} <script>bad</script> & Co`,
      color: getPaletteColor('okabe-ito', idx),
      rawText: s.genes.join('\n'),
      uploadedText: '',
    }));
    const parsed = inputs.map((i) => parseGeneSetInput(i, hygiene));
    const analysis = computeOverlapAnalysis(
      parsed,
      { mode: 'size', universeSize: dataset.universeSize, customListText: '' },
      hygiene
    );

    const parser = new DOMParser();
    for (const chart of ['venn', 'euler', 'upset', 'heatmap'] as const) {
      const svgText = renderStandaloneSvg(analysis, {
        chart,
        title: `Test <script>xss</script> & ${chart}`,
      });
      const doc = parser.parseFromString(svgText, 'image/svg+xml');
      expect(doc.querySelector('parsererror'), `XML parse error in ${chart} SVG`).toBeNull();
      const svgEl = doc.documentElement;
      expect(svgEl.tagName.toLowerCase()).toBe('svg');
      expect(svgEl.getAttribute('role')).toBe('img');
      expect(svgEl.querySelector('title')?.textContent).toContain(chart);
      expect(svgEl.querySelector('desc')?.textContent?.length).toBeGreaterThan(10);
      expect(svgText).not.toContain('<script>');
    }
  });
});
