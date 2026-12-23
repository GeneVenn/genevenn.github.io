import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decodeStateFromHash } from '../utils/shareLink';

const ROOT = path.resolve(__dirname, '../..');
const MCP_ENTRY = path.join(ROOT, 'mcp', 'dist', 'server.js');

describe('GeneVenn 2.0 Local stdio MCP Server (mcp/dist/server.js)', () => {
  let tmpDir = '';
  let localGeneFile = '';

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'genevenn-mcp-test-'));
    localGeneFile = path.join(tmpDir, 'local_set.txt');
    fs.writeFileSync(localGeneFile, 'TP53\nMYC\nEGFR\nPTEN\n', 'utf8');
  });

  afterAll(() => {
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('maintains strict stdio hygiene (zero stray non-JSON output on stdout)', async () => {
    const child = spawn(process.execPath, [MCP_ENTRY], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const stdoutLines: string[] = [];
    let buffer = '';

    const initResponse = await new Promise<Record<string, unknown>>((resolve, reject) => {
      const timer = setTimeout(() => {
        child.kill();
        reject(new Error('Timed out waiting for MCP initialize response'));
      }, 5000);

      child.stdout.on('data', (chunk: Buffer) => {
        buffer += chunk.toString('utf8');
        let nlIdx: number;
        while ((nlIdx = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, nlIdx).trim();
          buffer = buffer.slice(nlIdx + 1);
          if (!line) continue;
          stdoutLines.push(line);
          try {
            const parsed = JSON.parse(line) as Record<string, unknown>;
            if (parsed.id === 1) {
              clearTimeout(timer);
              resolve(parsed);
            }
          } catch (err) {
            clearTimeout(timer);
            reject(new Error(`Non-JSON line emitted on stdout: "${line}" (${String(err)})`));
          }
        }
      });

      child.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });

      const initMsg = JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'stdio-hygiene-test', version: '1.0.0' },
        },
      });
      child.stdin.write(`${initMsg}\n`);
    });

    child.kill();
    expect(stdoutLines.length).toBeGreaterThanOrEqual(1);
    for (const line of stdoutLines) {
      expect(() => JSON.parse(line)).not.toThrow();
    }
    expect(initResponse.jsonrpc).toBe('2.0');
    expect(initResponse.result).toBeDefined();
  });

  it('registers all 5 tools, executes them cleanly, and rejects remote URLs / invalid inputs with isError: true', async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [MCP_ENTRY],
    });
    const client = new Client(
      { name: 'genevenn-mcp-test-client', version: '1.0.0' },
      { capabilities: {} }
    );
    await client.connect(transport);

    try {
      // 1. listTools
      const toolsRes = await client.listTools();
      const toolNames = toolsRes.tools.map((t) => t.name).sort();
      expect(toolNames).toEqual([
        'genevenn_build_share_link',
        'genevenn_cite',
        'genevenn_compare_sets',
        'genevenn_get_region_genes',
        'genevenn_render_svg',
      ]);

      // 2. genevenn_compare_sets (mixing inline array + local filePath)
      const cmp = await client.callTool({
        name: 'genevenn_compare_sets',
        arguments: {
          sets: [
            { name: 'Inline_Set', genes: ['TP53', 'BRCA1', 'MYC', 'KRAS'] },
            { name: 'Local_File_Set', filePath: localGeneFile },
          ],
          backgroundSize: 20000,
        },
      });
      expect(cmp.isError).toBeFalsy();
      const cmpJson = JSON.parse(
        (cmp.content as Array<{ type: string; text: string }>)[0].text
      ) as { kpis: { unionCount: number; coreCount: number } };
      expect(cmpJson.kpis.unionCount).toBe(6);
      expect(cmpJson.kpis.coreCount).toBe(2); // TP53, MYC

      // 3. genevenn_get_region_genes
      const reg = await client.callTool({
        name: 'genevenn_get_region_genes',
        arguments: {
          sets: [
            { name: 'SetA', genes: ['TP53', 'MYC', 'BRCA1'] },
            { name: 'SetB', genes: ['TP53', 'MYC', 'EGFR'] },
            { name: 'SetC', genes: ['TP53', 'PTEN'] },
          ],
          region: 'expr',
          target: 'A&B',
          mode: 'exclusive',
        },
      });
      expect(reg.isError).toBeFalsy();
      const regJson = JSON.parse(
        (reg.content as Array<{ type: string; text: string }>)[0].text
      ) as { count: number; genes: string[] };
      expect(regJson.count).toBe(1);
      expect(regJson.genes).toEqual(['MYC']);

      // 4. genevenn_render_svg (inline + local savePath)
      const savedSvgPath = path.join(tmpDir, 'mcp-venn.svg');
      const svgRes = await client.callTool({
        name: 'genevenn_render_svg',
        arguments: {
          sets: [
            { name: 'Alpha <script>', genes: ['TP53', 'MYC'] },
            { name: 'Beta', genes: ['TP53', 'EGFR'] },
          ],
          chart: 'venn',
          savePath: savedSvgPath,
        },
      });
      expect(svgRes.isError).toBeFalsy();
      const svgJson = JSON.parse(
        (svgRes.content as Array<{ type: string; text: string }>)[0].text
      ) as { svg: string; palette: string; savedPath: string };
      expect(svgJson.palette).toBe('okabe-ito');
      expect(svgJson.svg).toContain('xmlns="http://www.w3.org/2000/svg"');
      expect(svgJson.svg).toContain('role="img"');
      expect(svgJson.svg).toContain('<title>');
      expect(svgJson.svg).toContain('<desc>');
      expect(svgJson.svg).not.toContain('<script>');
      expect(fs.existsSync(savedSvgPath)).toBe(true);

      // 5. genevenn_build_share_link
      const linkRes = await client.callTool({
        name: 'genevenn_build_share_link',
        arguments: {
          sets: [
            { name: 'Alpha', genes: ['TP53', 'MYC'] },
            { name: 'Beta', genes: ['TP53', 'EGFR'] },
          ],
          title: 'MCP Share Test',
        },
      });
      expect(linkRes.isError).toBeFalsy();
      const linkJson = JSON.parse(
        (linkRes.content as Array<{ type: string; text: string }>)[0].text
      ) as { ok: boolean; url: string };
      expect(linkJson.ok).toBe(true);
      const decoded = decodeStateFromHash(linkJson.url);
      expect(decoded.found).toBe(true);
      expect(decoded.payload?.style.title).toBe('MCP Share Test');

      // 6. genevenn_cite
      const citeRes = await client.callTool({
        name: 'genevenn_cite',
        arguments: {},
      });
      expect(citeRes.isError).toBeFalsy();
      const citeJson = JSON.parse(
        (citeRes.content as Array<{ type: string; text: string }>)[0].text
      ) as { citationText: string; bibtex: string; cff: string; formulas: Record<string, string> };
      expect(citeJson.citationText).toContain('10.6026/97320630001420');
      expect(citeJson.bibtex).toContain('@article{pirooznia2007genevenn');
      expect(citeJson.cff).toContain('cff-version: 1.2.0');
      expect(citeJson.formulas.jaccard).toBeDefined();

      // 7. Error handling: remote URL rejected in filePath
      const remoteErr = await client.callTool({
        name: 'genevenn_compare_sets',
        arguments: {
          sets: [
            { name: 'Remote', filePath: 'https://example.com/genes.txt' },
            { name: 'Local', genes: ['TP53', 'MYC'] },
          ],
        },
      });
      expect(remoteErr.isError).toBe(true);
      expect((remoteErr.content as Array<{ type: string; text: string }>)[0].text).toMatch(
        /Remote URL.*rejected/i
      );

      // 8. Error handling: remote URL rejected in savePath
      const remoteSaveErr = await client.callTool({
        name: 'genevenn_render_svg',
        arguments: {
          sets: [
            { name: 'A', genes: ['TP53'] },
            { name: 'B', genes: ['MYC'] },
          ],
          savePath: 'https://example.com/out.svg',
        },
      });
      expect(remoteSaveErr.isError).toBe(true);

      // 9. Error handling: backgroundSize < union
      const smallBgErr = await client.callTool({
        name: 'genevenn_compare_sets',
        arguments: {
          sets: [
            { name: 'A', genes: ['TP53', 'MYC', 'BRCA1'] },
            { name: 'B', genes: ['EGFR', 'PTEN', 'KRAS'] },
          ],
          backgroundSize: 2,
        },
      });
      expect(smallBgErr.isError).toBe(true);
      expect((smallBgErr.content as Array<{ type: string; text: string }>)[0].text).toMatch(
        /must be >= observed union size/i
      );

      const missingBg = await client.callTool({
        name: 'genevenn_compare_sets',
        arguments: {
          sets: [{ name: 'A', genes: ['A', 'B'] }, { name: 'B', genes: ['B', 'C'] }],
          backgroundGenes: ['A', 'B', 'D', 'E'],
        },
      });
      expect(missingBg.isError).toBe(true);
      expect(JSON.stringify(missingBg.content)).toMatch(/not present in the background list/i);

      // 10. Error handling: unknown region target
      const badRegionErr = await client.callTool({
        name: 'genevenn_get_region_genes',
        arguments: {
          sets: [
            { name: 'A', genes: ['TP53'] },
            { name: 'B', genes: ['MYC'] },
          ],
          region: 'only',
          target: 'NON_EXISTENT_SET',
        },
      });
      expect(badRegionErr.isError).toBe(true);
    } finally {
      await client.close();
    }
  }, 20000);
});
