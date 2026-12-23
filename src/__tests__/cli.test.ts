import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { decodeStateFromHash } from '../utils/shareLink';

const ROOT = path.resolve(__dirname, '../..');
const CLI_ENTRY = path.join(ROOT, 'cli', 'dist', 'index.js');

function runCli(args: string[]) {
  return spawnSync(process.execPath, [CLI_ENTRY, ...args], {
    encoding: 'utf8',
  });
}

describe('GeneVenn 2.0 Local CLI (cli/dist/index.js)', () => {
  let tmpDir = '';
  let fileA = '';
  let fileB = '';
  let fileC = '';
  let csvFile = '';
  let tsvFile = '';
  let xlsxFile = '';
  let emptyFile = '';
  let malformedCsv = '';
  let headerOnlyCsv = '';

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'genevenn-cli-test-'));

    fileA = path.join(tmpDir, 'SetA.txt');
    fileB = path.join(tmpDir, 'SetB.txt');
    fileC = path.join(tmpDir, 'SetC.txt');
    fs.writeFileSync(
      fileA,
      'TP53\nBRCA1/2\nHLA-A\nENSG00000141510.18\nMYC\nEGFR\n',
      'utf8'
    );
    fs.writeFileSync(
      fileB,
      'tp53\nBRCA1/2\nENSG00000141510\nKRAS\nPTEN\n',
      'utf8'
    );
    fs.writeFileSync(fileC, 'TP53\nMYC\nPTEN\nBRAF\n', 'utf8');

    csvFile = path.join(tmpDir, 'deg.csv');
    fs.writeFileSync(
      csvFile,
      'gene_symbol,log2FoldChange,padj\nTP53,2.1,0.001\nKRAS,1.5,0.01\nCDK2,1.2,0.04\n',
      'utf8'
    );

    tsvFile = path.join(tmpDir, 'deg.tsv');
    fs.writeFileSync(
      tsvFile,
      'Symbol\tlog2FC\tFDR\nTP53\t1.9\t0.002\nMYC\t1.4\t0.02\nCDK2\t1.1\t0.03\n',
      'utf8'
    );

    xlsxFile = path.join(tmpDir, 'genes.xlsx');
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['Gene', 'log2FC'],
      ['TP53', 2.4],
      ['EGFR', 1.8],
      ['ERBB2', 1.3],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'DEGs');
	fs.writeFileSync(xlsxFile, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));

    emptyFile = path.join(tmpDir, 'empty.txt');
    fs.writeFileSync(emptyFile, '   \n\n', 'utf8');

    malformedCsv = path.join(tmpDir, 'malformed.csv');
    fs.writeFileSync(malformedCsv, 'gene,score\n"TP53,2.0\n"unclosed', 'utf8');

    headerOnlyCsv = path.join(tmpDir, 'header_only.csv');
    fs.writeFileSync(headerOnlyCsv, 'gene_symbol,log2FoldChange,padj\n', 'utf8');
  });

  afterAll(() => {
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('supports --version, --help, and cite in text, bibtex, and cff formats', () => {
    const v = runCli(['--version']);
    expect(v.status).toBe(0);
    expect(v.stdout.trim()).toContain('genevenn 2.0.0');

    const h = runCli(['--help']);
    expect(h.status).toBe(0);
    expect(h.stdout).toContain('genevenn compare');
    expect(h.stdout).toContain('genevenn region');

    const cText = runCli(['cite', '--format', 'text']);
    expect(cText.status).toBe(0);
    expect(cText.stdout).toContain('10.6026/97320630001420');

    const cBib = runCli(['cite', '--format', 'bibtex']);
    expect(cBib.status).toBe(0);
    expect(cBib.stdout).toContain('@article{pirooznia2007genevenn');

    const cCff = runCli(['cite', '--format', 'cff']);
    expect(cCff.status).toBe(0);
    expect(cCff.stdout).toContain('cff-version: 1.2.0');
  }, 20000);

  it('rejects <2 sets, missing files, empty files, malformed CSVs, remote URLs, and N < |union| with non-zero exit codes', () => {
    const oneSet = runCli(['compare', fileA]);
    expect(oneSet.status).not.toBe(0);
    expect(oneSet.stderr).toMatch(/At least 2/i);

    const missing = runCli(['compare', fileA, path.join(tmpDir, 'does-not-exist.txt')]);
    expect(missing.status).not.toBe(0);
    expect(missing.stderr).toMatch(/not found/i);

    const empty = runCli(['compare', fileA, emptyFile]);
    expect(empty.status).not.toBe(0);
    expect(empty.stderr).toMatch(/empty|0 valid/i);

    const malformed = runCli(['compare', fileA, malformedCsv]);
    expect(malformed.status).not.toBe(0);
    expect(malformed.stderr).toMatch(/malformed/i);

    const headerOnly = runCli(['compare', fileA, headerOnlyCsv]);
    expect(headerOnly.status).not.toBe(0);
    expect(headerOnly.stderr).toMatch(/no (gene|data) rows|0 valid/i);

    const remoteHttps = runCli(['compare', 'https://example.com/a.txt', fileB]);
    expect(remoteHttps.status).not.toBe(0);
    expect(remoteHttps.stderr).toMatch(/Remote URL.*rejected/i);

    const remoteFileUri = runCli(['compare', 'file:///etc/passwd', fileB]);
    expect(remoteFileUri.status).not.toBe(0);
    expect(remoteFileUri.stderr).toMatch(/Remote URL.*rejected/i);

    const badBg = runCli(['compare', fileA, fileB, '--bg', '3']);
    expect(badBg.status).not.toBe(0);
    expect(badBg.stderr).toMatch(/background size must be >= union size/i);

    const wrongBg = path.join(tmpDir, 'background.txt');
    fs.writeFileSync(wrongBg, Array.from({ length: 20 }, (_, i) => `OTHER_${i}`).join('\n'));
    const missingGenes = runCli(['compare', fileA, fileB, '--bg', wrongBg, '--format', 'json']);
    expect(missingGenes.status).not.toBe(0);
    expect(missingGenes.stderr).toMatch(/not present in the background list/i);
  }, 20000);

  it('handles .txt, .csv, .tsv, .xlsx inputs, Ensembl version stripping, and special gene symbols', () => {
    // TXT + Ensembl stripping + case-insensitive matching
    const res = runCli(['compare', fileA, fileB, '--format', 'json']);
    expect(res.status).toBe(0);
    const parsed = JSON.parse(res.stdout) as {
      kpis: { unionCount: number; coreCount: number };
    };
    // Shared between A and B: TP53 (case-insensitive), BRCA1/2, ENSG00000141510 (.18 stripped) => 3 shared!
    expect(parsed.kpis.coreCount).toBe(3);

    // Case-sensitive + no-strip-ensembl should reduce shared count to 1 (BRCA1/2 only)
    const strict = runCli([
      'compare',
      fileA,
      fileB,
      '--case-sensitive',
      '--no-strip-ensembl',
      '--format',
      'json',
    ]);
    expect(strict.status).toBe(0);
    const strictParsed = JSON.parse(strict.stdout) as { kpis: { coreCount: number } };
    expect(strictParsed.kpis.coreCount).toBe(1);

    // CSV + TSV + XLSX all together
    const multiFormat = runCli(['compare', csvFile, tsvFile, xlsxFile, '--format', 'json']);
    expect(multiFormat.status).toBe(0);
    const multiParsed = JSON.parse(multiFormat.stdout) as {
      kpis: { setCount: number; coreCount: number };
    };
    expect(multiParsed.kpis.setCount).toBe(3);
    expect(multiParsed.kpis.coreCount).toBe(1); // TP53 across all 3
  }, 20000);

  it('generates accessible, XML-safe standalone SVGs for venn, euler, upset, heatmap and escapes XSS characters', () => {
    const xssTitle = 'Overlap <script>alert(1)</script> & "Test"';
    const charts = ['venn', 'euler', 'upset', 'heatmap'] as const;

    for (const chart of charts) {
      const svgOut = path.join(tmpDir, `out-${chart}.svg`);
      const r = runCli([
        'compare',
        fileA,
        fileB,
        fileC,
        '--names',
        '<script>A</script>,Set_B,Set_C',
        '--chart',
        chart,
        '--title',
        xssTitle,
        '--svg',
        svgOut,
        '--format',
        'summary',
      ]);
      expect(r.status, `CLI failed for chart=${chart}: ${r.stderr}`).toBe(0);
      const svg = fs.readFileSync(svgOut, 'utf8');
      expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
      expect(svg).toContain('role="img"');
      expect(svg).toContain('<title>');
      expect(svg).toContain('<desc>');
      expect(svg).not.toContain('<script>');
      expect(svg).toContain('&lt;script&gt;');
      if (chart !== 'heatmap') {
        expect(svg).toContain('#0072B2'); // Okabe-Ito default
      }
    }
  }, 20000);

  it('extracts regions (--core, --union, --only, --expr exclusive/inclusive) and generates valid #gv2= links', () => {
    const core = runCli(['region', fileA, fileB, fileC, '--core']);
    expect(core.status).toBe(0);
    expect(core.stdout.trim().split('\n')).toEqual(['TP53']);

    const exclusiveAB = runCli([
      'region',
      fileA,
      fileB,
      fileC,
      '--expr',
      'A&B',
      '--mode',
      'exclusive',
    ]);
    expect(exclusiveAB.status).toBe(0);
    expect(exclusiveAB.stdout.trim().split('\n').sort()).toEqual([
      'BRCA1/2',
      'ENSG00000141510',
    ]);

    const inclusiveAB = runCli([
      'region',
      fileA,
      fileB,
      fileC,
      '--expr',
      'A&B',
      '--mode',
      'inclusive',
    ]);
    expect(inclusiveAB.status).toBe(0);
    expect(inclusiveAB.stdout.trim().split('\n').sort()).toEqual([
      'BRCA1/2',
      'ENSG00000141510',
      'TP53',
    ]);

    const onlyC = runCli(['region', fileA, fileB, fileC, '--only', 'C']);
    expect(onlyC.status).toBe(0);
    expect(onlyC.stdout.trim().split('\n')).toEqual(['BRAF']);

    const linkRes = runCli(['link', fileA, fileB, '--title', 'CLI Test Link']);
    expect(linkRes.status).toBe(0);
    const url = linkRes.stdout.trim();
    expect(url).toMatch(/^https:\/\/genevenn\.github\.io\/#gv2=/);
    const decoded = decodeStateFromHash(url);
    expect(decoded.found).toBe(true);
    expect(decoded.error).toBeUndefined();
    expect(decoded.payload?.style.title).toBe('CLI Test Link');
  }, 20000);
});
