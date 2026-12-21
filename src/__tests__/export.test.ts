// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  buildBinaryMatrixCsv,
  buildStandaloneSummarySvg,
} from '../utils/export';
import { generatePythonCode, generateRCode } from '../utils/codeGen';
import { parseGeneSetInput } from '../utils/parser';
import { computeOverlapAnalysis } from '../utils/stats';
import type { BackgroundConfig, HygieneOptions } from '../types';

const HYGIENE: HygieneOptions = {
  caseInsensitive: true,
  stripEnsemblVersion: true,
  trimQuotesWhitespace: true,
};

describe('SVG XML Validity, Binary Matrix CSV & Code Generation Suite', () => {
  const sets = [
    parseGeneSetInput(
      {
        id: '1',
        letter: 'A',
        name: 'Alpha <Test> & Co',
        color: '#0072B2',
        rawText: 'TP53\nMYC\nEGFR\n<img src=x onerror=alert(1)>',
        uploadedText: '',
      },
      HYGIENE
    ),
    parseGeneSetInput(
      {
        id: '2',
        letter: 'B',
        name: 'Beta_Cohort',
        color: '#E69F00',
        rawText: 'TP53\nKRAS\nPTEN',
        uploadedText: '',
      },
      HYGIENE
    ),
    parseGeneSetInput(
      {
        id: '3',
        letter: 'C',
        name: 'Gamma_Cohort',
        color: '#009E73',
        rawText: 'TP53\nMYC\nPTEN\nAPC',
        uploadedText: '',
      },
      HYGIENE
    ),
  ];
  const bg: BackgroundConfig = { mode: 'size', universeSize: 20000, customListText: '' };
  const analysis = computeOverlapAnalysis(sets, bg, HYGIENE);

  it('produces valid well-formed XML SVG with xmlns, viewBox, <title>, and escaped user text (XSS-safe)', () => {
    const svgXml = buildStandaloneSummarySvg(
      analysis,
      'Overlap <script>alert(1)</script> & Analysis'
    );
    expect(svgXml).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svgXml).toContain('viewBox=');
    expect(svgXml).toContain('<title>');
    expect(svgXml).not.toContain('<script>');

    const parser = new DOMParser();
    const doc = parser.parseFromString(svgXml, 'image/svg+xml');
    expect(doc.querySelector('parsererror')).toBeNull();
    expect(doc.documentElement.tagName.toLowerCase()).toBe('svg');
  });

  it('produces a Binary Matrix CSV whose row count and column sums match exact Venn region counts', () => {
    const csv = buildBinaryMatrixCsv(analysis);
    const lines = csv.trim().split('\n');
    // Header + unionKeys rows
    expect(lines.length).toBe(1 + analysis.unionKeys.length);

    let sumA = 0;
    let sumB = 0;
    let sumC = 0;
    for (let i = 1; i < lines.length; i++) {
      // Parse last 5 fields safely (A, B, C, Set_Count, Region)
      const cols = lines[i].split(',');
      sumA += Number(cols[1]);
      sumB += Number(cols[2]);
      sumC += Number(cols[3]);
    }
    expect(sumA).toBe(analysis.sets[0].uniqueCount);
    expect(sumB).toBe(analysis.sets[1].uniqueCount);
    expect(sumC).toBe(analysis.sets[2].uniqueCount);
  });

  it('generates valid R and Python code snippets containing all set names and expected library structure', () => {
    const rCode = generateRCode(analysis, 'venn', 'Cancer Overlap');
    expect(rCode).toContain('library(ggVennDiagram)');
    expect(rCode).toContain('library(SuperExactTest)');
    expect(rCode).toContain('Alpha <Test> & Co');
    expect(rCode).toContain('Beta_Cohort');
    expect(rCode).toContain('Gamma_Cohort');

    const rUpset = generateRCode(analysis, 'upset', 'UpSet Test');
    expect(rUpset).toContain('library(UpSetR)');

    const pyCode = generatePythonCode(analysis, 'venn', 'Cancer Overlap');
    expect(pyCode).toContain('from matplotlib_venn import venn3');
    expect(pyCode).toContain('from scipy.stats import hypergeom');
    expect(pyCode).toContain('Beta_Cohort');
    expect(pyCode).toContain('Gamma_Cohort');

    const pyUpset = generatePythonCode(analysis, 'upset', 'UpSet Test');
    expect(pyUpset).toContain('from upsetplot import from_contents, UpSet');
  });
});
