import { describe, expect, it } from 'vitest';
import {
  filterDegTable,
  parseDelimitedTextOrList,
  parseGeneList,
  parseGeneSetInput,
} from '../utils/parser';
import { computeOverlapAnalysis } from '../utils/stats';
import { generatePythonCode, generateRCode } from '../utils/codeGen';
import { buildPairwiseStatsCsv } from '../utils/export';
import { decodeStateFromHash, encodeStateToHash, validateShareablePayload } from '../utils/shareLink';
import type { BackgroundConfig, GeneSetInput, HygieneOptions } from '../types';

const HYGIENE: HygieneOptions = {
  caseInsensitive: true,
  stripEnsemblVersion: true,
  trimQuotesWhitespace: true,
};

describe('Parsing, Input Hygiene & Edge-Case Suite', () => {
  it('handles empty lists, 1-gene lists, identical sets, and completely disjoint sets', () => {
    const empty = parseGeneList('', HYGIENE);
    expect(empty.rawCount).toBe(0);
    expect(empty.uniqueCount).toBe(0);

    const single = parseGeneList('TP53', HYGIENE);
    expect(single.uniqueCount).toBe(1);
    expect(single.genes).toEqual(['TP53']);

    const bg: BackgroundConfig = { mode: 'size', universeSize: 20000, customListText: '' };
    const identicalSets = ['A', 'B'].map((letter) =>
      parseGeneSetInput(
        { id: letter, letter, name: letter, color: '#0072B2', rawText: 'TP53\nBRCA1\nMYC', uploadedText: '' },
        HYGIENE
      )
    );
    const idAnalysis = computeOverlapAnalysis(identicalSets, bg, HYGIENE);
    expect(idAnalysis.pairwise[0].jaccard).toBe(1.0);
    expect(idAnalysis.coreKeys.length).toBe(3);

    const disjointSets = [
      parseGeneSetInput({ id: 'a', letter: 'A', name: 'A', color: '#0072B2', rawText: 'TP53\nMYC', uploadedText: '' }, HYGIENE),
      parseGeneSetInput({ id: 'b', letter: 'B', name: 'B', color: '#E69F00', rawText: 'EGFR\nKRAS', uploadedText: '' }, HYGIENE),
    ];
    const djAnalysis = computeOverlapAnalysis(disjointSets, bg, HYGIENE);
    expect(djAnalysis.pairwise[0].sharedCount).toBe(0);
    expect(djAnalysis.pairwise[0].jaccard).toBe(0);
    expect(djAnalysis.pairwise[0].pValue).toBe(1.0);
  });

  it('auto-detects mixed delimiters, trims quotes/whitespace, deduplicates case, and strips Ensembl versions', () => {
    const messy =
      '  "Tp53", TP53; tp53\t\'ENSG00000141510.18\'\r\nENSG00000141510  HLA-A  NKX2-1\nMIR1-1,TRNA-ALA;BRCA1/2\nα-ACTIN';
    const res = parseGeneList(messy, HYGIENE);

    expect(res.rawCount).toBe(11);
    expect(res.uniqueCount).toBe(8);
    expect(res.duplicatesRemoved).toBe(3);
    expect(res.keys).toContain('TP53');
    expect(res.keys).toContain('ENSG00000141510');
    expect(res.keys).toContain('HLA-A');
    expect(res.keys).toContain('NKX2-1');
    expect(res.keys).toContain('MIR1-1');
    expect(res.keys).toContain('TRNA-ALA');
    expect(res.keys).toContain('BRCA1/2');
    expect(res.keys).toContain('Α-ACTIN');
  });

  it('automatically merges pasted textarea genes and uploaded file genes into one deduplicated set', () => {
    const input: GeneSetInput = {
      id: 'set-1',
      letter: 'A',
      name: 'Merged',
      color: '#0072B2',
      rawText: 'TP53\nMYC\nEGFR',
      uploadedText: 'EGFR\nKRAS\nPTEN',
      uploadedFileName: 'upload.txt',
    };
    const parsed = parseGeneSetInput(input, HYGIENE);
    expect(parsed.rawCount).toBe(6);
    expect(parsed.uniqueCount).toBe(5);
    expect(parsed.duplicatesRemoved).toBe(1);
    expect(parsed.keys).toEqual(['EGFR', 'KRAS', 'MYC', 'PTEN', 'TP53']);
  });

  it('preserves descriptive results but withholds all inference for invalid backgrounds', () => {
    const sets = [
      parseGeneSetInput({ id: 'a', letter: 'A', name: 'A', color: '#0072B2', rawText: 'G1\nG2\nG3\nG4', uploadedText: '' }, HYGIENE),
      parseGeneSetInput({ id: 'b', letter: 'B', name: 'B', color: '#E69F00', rawText: 'G3\nG4\nG5\nG6', uploadedText: '' }, HYGIENE),
    ];
    const tinyBg: BackgroundConfig = {
      mode: 'list',
      universeSize: 20000,
      customListText: 'G1\nG2\nG3',
      customFileName: 'tiny_bg.txt',
    };
    const analysis = computeOverlapAnalysis(sets, tinyBg, HYGIENE);
    expect(analysis.background.isValid).toBe(false);
    expect(analysis.background.warning).toMatch(/smaller than the observed union/i);
    expect(analysis.background.effectiveN).toBe(6);
    expect(validateShareablePayload({
      v: 2, sets: [{ text: 'G1' }, { text: 'G2' }], background: { mode: 'size', universeSize: 99.5 },
    }).valid).toBe(false);
    const invalid: BackgroundConfig[] = [
      tinyBg,
      { ...tinyBg, customListText: '' },
      { ...tinyBg, customListText: 'G1\nG2\nG3\nG4\nG5\nOTHER' },
      ...[0, -1, 5, 9.5, NaN, Infinity, 2 ** 53].map(universeSize =>
        ({ mode: 'size' as const, universeSize, customListText: '' })),
    ];
    for (const bg of invalid) {
      const result = computeOverlapAnalysis(sets, bg, HYGIENE);
      expect(result.background.isValid).toBe(false);
      expect(result.background.warning).toMatch(/unavailable/i);
      expect(result.pairwise[0]).toMatchObject({
        sharedCount: 2, jaccard: 2 / 6, expectedCount: null,
        foldEnrichment: null, pValue: null, fdr: null,
      });
      expect(result.multiSetInclusive).toEqual([]);
      expect(result.multiSetExclusive).toEqual([]);
      expect(buildPairwiseStatsCsv(result.pairwise, result.background.effectiveN)).toMatch(/,,,,,$/);
      expect(generateRCode(result, 'venn', '')).not.toContain('supertest(');
      expect(generatePythonCode(result, 'venn', '')).not.toContain('hypergeom.sf(');
    }
  });

  it('handles malformed/empty CSV tables, DEG Up/Down filtering, and corrupted #hash URLs gracefully', () => {
    const emptyCsv = parseDelimitedTextOrList('   ', 'empty.csv');
    expect(emptyCsv.error).toBeTruthy();

    const headerOnly = parseDelimitedTextOrList('gene,log2FoldChange,padj\n', 'header_only.csv');
    expect(headerOnly.error).toBeTruthy();

    const validDeg = parseDelimitedTextOrList(
      'gene,log2FoldChange,padj\nTP53,2.5,0.001\nMYC,-1.8,0.02\nEGFR,0.3,0.001\nKRAS,3.1,0.4\nBAD_ROW,NA,NA',
      'deseq2.csv'
    );
    expect(validDeg.kind).toBe('table');
    const filtered = filterDegTable(validDeg.rows!, {
      geneCol: 'gene',
      padjCol: 'padj',
      usePadj: true,
      padjCutoff: 0.05,
      log2FcCol: 'log2FoldChange',
      useLog2Fc: true,
      log2FcCutoff: 1.0,
    });
    expect(filtered.allGenes).toEqual(['TP53', 'MYC']);
    expect(filtered.upGenes).toEqual(['TP53']);
    expect(filtered.downGenes).toEqual(['MYC']);

    // Corrupted / truncated #hash URL recovery
    const corrupted = decodeStateFromHash('#gv2=%%%NOT_VALID_LZ_PAYLOAD');
    expect(corrupted.found).toBe(true);
    expect(corrupted.error).toBeTruthy();
    expect(corrupted.payload).toBeUndefined();

    // Oversized #hash URL graceful warning
    const hugeList = Array.from({ length: 4000 }, (_, i) => `VERY_LONG_SYNTHETIC_GENE_SYMBOL_${i}`).join('\n');
    const hugeRes = encodeStateToHash({
      vizMode: 'venn',
      sets: [
        { id: '1', letter: 'A', name: 'A', color: '#0072B2', rawText: hugeList, uploadedText: '' },
        { id: '2', letter: 'B', name: 'B', color: '#E69F00', rawText: hugeList, uploadedText: '' },
      ],
      hygiene: HYGIENE,
      style: {
        title: 'Test',
        fontFamily: 'sans',
        titleFontSize: 18,
        labelFontSize: 13,
        strokeWidth: 2,
        fillOpacity: 0.3,
        palette: 'okabe-ito',
        usePatterns: false,
        showCounts: true,
        showPercentages: false,
        showSetTotals: true,
        showSetNames: true,
        background: 'white',
      },
      background: { mode: 'size', universeSize: 20000, customListText: '' },
      database: 'ncbi-gene',
      species: 'human',
    });
    expect(hugeRes.ok).toBe(false);
    expect(hugeRes.warning).toMatch(/too large/i);
  });

  it('completes 25,000-gene 3-set stress test quickly without crashing', () => {
    const start = performance.now();
    const gA = Array.from({ length: 12000 }, (_, i) => `GENE_${i}`).join('\n');
    const gB = Array.from({ length: 12000 }, (_, i) => `GENE_${i + 5000}`).join('\n');
    const gC = Array.from({ length: 12000 }, (_, i) => `GENE_${i + 10000}`).join('\n');
    const parsed = [
      parseGeneSetInput({ id: 'a', letter: 'A', name: 'SetA', color: '#0072B2', rawText: gA, uploadedText: '' }, HYGIENE),
      parseGeneSetInput({ id: 'b', letter: 'B', name: 'SetB', color: '#E69F00', rawText: gB, uploadedText: '' }, HYGIENE),
      parseGeneSetInput({ id: 'c', letter: 'C', name: 'SetC', color: '#009E73', rawText: gC, uploadedText: '' }, HYGIENE),
    ];
    const analysis = computeOverlapAnalysis(
      parsed,
      { mode: 'size', universeSize: 50000, customListText: '' },
      HYGIENE
    );
    const elapsedMs = performance.now() - start;

    expect(analysis.unionKeys.length).toBe(22000);
    expect(analysis.coreKeys.length).toBe(2000); // 10000..11999
    expect(elapsedMs).toBeLessThan(4000);
    for (const p of analysis.pairwise) {
      expect(Number.isFinite(p.pValue)).toBe(true);
    }
    for (const m of analysis.multiSetInclusive) {
      expect(Number.isFinite(m.pValue)).toBe(true);
      expect(m.pValue).toBeGreaterThanOrEqual(0);
      expect(m.pValue).toBeLessThanOrEqual(1);
    }
  });
});
