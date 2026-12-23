import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import LZString from 'lz-string';
import { describe, expect, it } from 'vitest';
import { assertSafeLocalPath, assertSafeOutputPath } from '../../cli/src/fileLoader';
import {
  buildBinaryMatrixCsv,
  buildPairwiseStatsCsv,
  buildPairwiseStatsTsv,
  sanitizeSpreadsheetCell,
} from '../utils/export';
import { buildGeneOutboundUrl, DATABASE_OPTIONS, SPECIES_OPTIONS } from '../utils/links';
import { parseDelimitedTextOrList, parseGeneSetInput } from '../utils/parser';
import { decodeStateFromHash, HASH_PREFIX, MAX_DECODE_HASH_LENGTH } from '../utils/shareLink';
import { computeOverlapAnalysis } from '../utils/stats';

const ROOT = path.resolve(__dirname, '../..');

describe('Security Hardening & Defense-in-Depth Suite', () => {
  it('neutralizes CSV/TSV/XLSX spreadsheet formula injection while preserving standard gene symbols', () => {
    // Formula-leading strings are prefixed with an apostrophe
    expect(sanitizeSpreadsheetCell('=CMD|"/C calc"!A0')).toBe('\'=CMD|"/C calc"!A0');
    expect(sanitizeSpreadsheetCell('+1+1')).toBe("'+1+1");
    expect(sanitizeSpreadsheetCell('-2+3')).toBe("'-2+3");
    expect(sanitizeSpreadsheetCell('@SUM(A1:A10)')).toBe("'@SUM(A1:A10)");
    expect(sanitizeSpreadsheetCell('\t=1+1')).toBe("'\t=1+1");
    expect(sanitizeSpreadsheetCell('\r=1+1')).toBe("'\r=1+1");

    // Standard gene symbols (including internal hyphens/slashes) and numbers stay untouched
    expect(sanitizeSpreadsheetCell('TP53')).toBe('TP53');
    expect(sanitizeSpreadsheetCell('HLA-A')).toBe('HLA-A');
    expect(sanitizeSpreadsheetCell('NKX2-1')).toBe('NKX2-1');
    expect(sanitizeSpreadsheetCell('BRCA1/2')).toBe('BRCA1/2');
    expect(sanitizeSpreadsheetCell('ENSG00000141510')).toBe('ENSG00000141510');
    expect(sanitizeSpreadsheetCell(42)).toBe(42);

    // End-to-end binary matrix CSV and pairwise CSV/TSV neutralize formula-prefixed gene & set names
    const hygiene = {
      caseInsensitive: false,
      stripEnsemblVersion: true,
      trimQuotesWhitespace: true,
    };
    const setA = parseGeneSetInput(
      { id: '1', letter: 'A', name: '=HYPERLINK("http://evil")', color: '#0072B2', rawText: '=1+1\nHLA-A', uploadedText: '' },
      hygiene
    );
    const setB = parseGeneSetInput(
      { id: '2', letter: 'B', name: 'Normal_Set', color: '#D55E00', rawText: 'HLA-A\n+SUM(A1)', uploadedText: '' },
      hygiene
    );
    const analysis = computeOverlapAnalysis(
      [setA, setB],
      { mode: 'size', universeSize: 20000, customListText: '' },
      hygiene
    );

    const matrixCsv = buildBinaryMatrixCsv(analysis);
    expect(matrixCsv).toContain("'=1+1");
    expect(matrixCsv).toContain("'+SUM(A1)");
    expect(matrixCsv).toContain('HLA-A');
    expect(matrixCsv).not.toMatch(/(^|\n)=1\+1,/);

    const pairCsv = buildPairwiseStatsCsv(analysis.pairwise, 20000);
    expect(pairCsv).toContain('A: =HYPERLINK');
    const pairTsv = buildPairwiseStatsTsv(analysis.pairwise, 20000);
    expect(pairTsv.split('\n')[1].split('\t').length).toBe(13);
  });

  it('blocks prototype pollution and oversized payloads in #gv2= share-link decoder', () => {
    const poisonedJson =
      '{"v":2,"vizMode":"venn","__proto__":{"polluted":"yes"},"constructor":{"prototype":{"polluted2":"yes"}},"sets":[{"name":"A","color":"#0072B2","text":"TP53\\nMYC"},{"name":"B","color":"#D55E00","text":"TP53\\nEGFR"}]}';
    const hash = `${HASH_PREFIX}${LZString.compressToEncodedURIComponent(poisonedJson)}`;
    const res = decodeStateFromHash(hash);

    expect(res.found).toBe(true);
    expect(res.payload).toBeDefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted2).toBeUndefined();

    // Oversized hash rejected before decompression
    const oversized = `${HASH_PREFIX}${'A'.repeat(MAX_DECODE_HASH_LENGTH + 100)}`;
    const tooBig = decodeStateFromHash(oversized);
    expect(tooBig.found).toBe(true);
    expect(tooBig.payload).toBeUndefined();
    expect(tooBig.error).toContain('maximum safe payload length');
  });

  it('sanitizes prototype-polluting column headers in CSV/TSV tables', () => {
    const csv = '__proto__,constructor,prototype,gene\npolluted,bad,bad2,TP53\nx,y,z,MYC\n';
    const parsed = parseDelimitedTextOrList(csv, 'evil.csv');
    expect(parsed.kind).toBe('table');
    expect(parsed.headers).toContain('col___proto__');
    expect(parsed.headers).toContain('col_constructor');
    expect(parsed.headers).toContain('col_prototype');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('rejects null bytes, remote/data/javascript schemes, UNC shares, and directory write targets in CLI/MCP path guards', () => {
    const badInputs = [
      'http://example.com/genes.txt',
      'https://example.com/genes.txt',
      'ftp://example.com/genes.txt',
      'file:///etc/passwd',
      'data:text/plain,TP53',
      'javascript:alert(1)',
      '\\\\server\\share\\genes.txt',
      '//server/share/genes.txt',
      'genes.txt\0.png',
    ];
    for (const p of badInputs) {
      expect(() => assertSafeLocalPath(p), `Should reject ${p}`).toThrow();
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'genevenn-sec-'));
    try {
      expect(() => assertSafeOutputPath(tmpDir)).toThrow(/directory/i);
      const safeFile = path.join(tmpDir, 'out.svg');
      expect(assertSafeOutputPath(safeFile)).toBe(path.resolve(safeFile));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('restricts all outbound gene links to allowlisted https:// URLs even for adversarial symbols', () => {
    const maliciousInputs = [
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      '" onclick="alert(1)',
      '../../etc/passwd',
    ];
    for (const db of DATABASE_OPTIONS) {
      for (const sp of SPECIES_OPTIONS) {
        for (const sym of maliciousInputs) {
          const url = buildGeneOutboundUrl(sym, db.id, sp.id);
          if (sp.id !== 'human' && (db.id === 'genecards' || db.id === 'hgnc')) {
            expect(url).toBeNull();
            continue;
          }
          expect(url).not.toContain('<script>');
          expect([
            'https://www.ncbi.nlm.nih.gov', 'https://www.ensembl.org', 'https://www.uniprot.org',
            'https://www.genecards.org', 'https://www.genenames.org',
          ]).toContain(new URL(url!).origin);
        }
      }
    }
  });

  it('enforces hardened CSP directives in index.html & nginx.conf and least-privilege GitHub Actions permissions', () => {
    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    expect(indexHtml).toContain("object-src 'none'");
    expect(indexHtml).toContain("base-uri 'self'");
    expect(indexHtml).toContain("form-action 'self'");

    const nginxConf = fs.readFileSync(path.join(ROOT, 'nginx.conf'), 'utf8');
    expect(nginxConf).toContain("object-src 'none'");
    expect(nginxConf).toContain("base-uri 'self'");
    expect(nginxConf).toContain("form-action 'self'");
    expect(nginxConf).toContain("frame-ancestors 'none'");
    expect(nginxConf).toContain('server_tokens off;');

    const workflow = fs.readFileSync(
      path.join(ROOT, '.github/workflows/pages-and-release.yml'),
      'utf8'
    );
    // Top-level permissions must only request contents: read
    const topSection = workflow.split('jobs:')[0];
    expect(topSection).toContain('contents: read');
    expect(topSection).not.toContain('pages: write');
    expect(topSection).not.toContain('id-token: write');
    expect(topSection).not.toContain('contents: write');
  });
});
