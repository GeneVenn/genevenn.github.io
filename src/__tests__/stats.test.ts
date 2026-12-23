import { describe, expect, it } from 'vitest';
import {
  benjaminiHochberg,
  computeFoldEnrichment,
  computeJaccard,
  computeOverlapAnalysis,
  computeOverlapCoefficient,
  hypergeomUpperTail,
  logChoose,
  logHypergeomPmf,
  multiSetUpperTail,
} from '../utils/stats';
import { parseGeneSetInput } from '../utils/parser';
import { computeEulerLayout } from '../utils/eulerLayout';
import type { BackgroundConfig, GeneSetInput, HygieneOptions } from '../types';

const DEFAULT_HYGIENE: HygieneOptions = {
  caseInsensitive: true,
  stripEnsemblVersion: true,
  trimQuotesWhitespace: true,
};

describe('Statistical Math Accuracy & Log-Space Overflow Suite', () => {
  it('matches exact textbook hypergeometric upper-tail p-values', () => {
    // Textbook case: N=20, M=10, n=5, k=3
    // C(10,3)*C(10,2)/C(20,5) + C(10,4)*C(10,1)/C(20,5) + C(10,5)*C(10,0)/C(20,5)
    // = (120*45 + 210*10 + 252*1) / 15504 = (5400 + 2100 + 252) / 15504 = 7752 / 15504 = 0.5
    const p = hypergeomUpperTail(3, 20, 10, 5);
    expect(p).toBeCloseTo(0.5, 12);

    // k = 0 -> p = 1.0
    expect(hypergeomUpperTail(0, 20, 10, 5)).toBe(1.0);

    // k = min(n, M) -> exact single tail C(10,5)/C(20,5) = 252/15504
    expect(hypergeomUpperTail(5, 20, 10, 5)).toBeCloseTo(252 / 15504, 12);
  });

  it('handles large genome scale (N = 20,000 and N = 50,000) without NaN or Infinity', () => {
    const p20k = hypergeomUpperTail(50, 20000, 800, 600);
    expect(Number.isFinite(p20k)).toBe(true);
    expect(p20k).toBeGreaterThanOrEqual(0);
    expect(p20k).toBeLessThanOrEqual(1);
    // Expected is 800*600/20000 = 24, so k=50 is strongly enriched (p << 1e-6)
    expect(p20k).toBeLessThan(1e-6);

    const p50k = hypergeomUpperTail(40, 50000, 1200, 900);
    expect(Number.isFinite(p50k)).toBe(true);
    expect(p50k).toBeGreaterThanOrEqual(0);
    expect(p50k).toBeLessThanOrEqual(1);
    expect(p50k).toBeLessThan(1e-3);

    // Log-binomial sanity at N = 50,000
    const lc = logChoose(50000, 25000);
    expect(Number.isFinite(lc)).toBe(true);
    expect(lc).toBeGreaterThan(34000);
  });

  it('computes exact multi-set intersection probabilities for 2, 3, and 4 sets', () => {
    // 2 sets must match hypergeomUpperTail exactly
    expect(multiSetUpperTail(3, 20, [10, 5])).toBeCloseTo(hypergeomUpperTail(3, 20, 10, 5), 12);

    // 3 sets: verify exact analytical sum for small N=10, sizes=[5, 5, 5]
    // P(Y_3 >= 0) = 1.0
    expect(multiSetUpperTail(0, 10, [5, 5, 5])).toBe(1.0);
    // P(Y_3 >= 5) = P(S2 = S1) * P(S3 = S1) = (1/C(10,5))^2 = 1 / 252^2
    expect(multiSetUpperTail(5, 10, [5, 5, 5])).toBeCloseTo(1 / (252 * 252), 12);

    // Verify full PMF sum equals 1 via telescoping: P(>=k) decreases monotonically
    const p3 = [0, 1, 2, 3, 4, 5].map((k) => multiSetUpperTail(k, 10, [5, 5, 5]));
    for (let i = 1; i < p3.length; i++) {
      expect(p3[i]).toBeLessThanOrEqual(p3[i - 1] + 1e-12);
    }

    // 4 sets at genome scale N=20,000
    const p4 = multiSetUpperTail(8, 20000, [400, 350, 500, 300]);
    expect(Number.isFinite(p4)).toBe(true);
    expect(p4).toBeGreaterThanOrEqual(0);
    expect(p4).toBeLessThanOrEqual(1);
    expect(p4).toBeLessThan(1e-10);

    // Direct PMF sanity check
    expect(Math.exp(logHypergeomPmf(2, 10, 5, 5))).toBeCloseTo((10 * 10) / 252, 12);
  });

  // Independent R reference for three sets: u = 0:min(a,b), then
  // sum(dhyper(u,a,N-a,b) * phyper(k-1,c,N-c,u,lower.tail=FALSE)).
  // Compare ratios so that a spuriously zero small probability cannot pass.
  it('sums the full tail for three 15,000-member sets with 7,500 shared identifiers', () => {
    const ids = Array.from({ length: 18750 }, (_, i) => `G${i}`);
    // Common core followed by three disjoint blocks of 3,750 pair-only IDs.
    const sets = ['A', 'B', 'C'].map((letter, i) => parseGeneSetInput({
      id: letter, letter, name: letter, color: '#0072B2', uploadedText: '',
      rawText: ids.filter((_, j) => Math.floor((j - 7500) / 3750) !== i).join('\n'),
    }, DEFAULT_HYGIENE));
    const result = computeOverlapAnalysis(sets, {
      mode: 'size', universeSize: 20000, customListText: '',
    }, DEFAULT_HYGIENE);
    expect(sets.map(s => s.uniqueCount)).toEqual([15000, 15000, 15000]);
    expect(result.coreKeys).toHaveLength(7500);
    for (const rows of [result.multiSetInclusive, result.multiSetExclusive]) {
      const core = rows.find(r => r.mask === 7)!;
      expect(core.expected).toBe(8437.5);
      expect(core.pValue).toBeCloseTo(1, 9);
      expect(core.fdr).toBeCloseTo(1, 9);
    }
    const abOnly = result.multiSetExclusive.find(r => r.mask === 3)!;
    expect(abOnly.observed).toBe(3750);
    expect(abOnly.expected).toBe(2812.5);
    expect(abOnly.pValue / 5.404712930728343e-209).toBeCloseTo(1, 9);
    const sizes = [15000, 15000, 15000];
    expect(multiSetUpperTail(8438, 20000, sizes)).toBeCloseTo(0.4998683701825377, 9);
    expect(multiSetUpperTail(9300, 20000, sizes) / 1.246498652473317e-123).toBeCloseTo(1, 9);
  });

  it('matches R phyper(k-1,15000,5000,15000,lower.tail=FALSE) across long pairwise tails', () => {
    expect(hypergeomUpperTail(10500, 20000, 15000, 15000)).toBeCloseTo(1, 9);
    expect(hypergeomUpperTail(11250, 20000, 15000, 15000)).toBeCloseTo(0.5068953005451405, 9);
    expect(hypergeomUpperTail(11750, 20000, 15000, 15000) / 6.363699447551542e-76).toBeCloseTo(1, 9);
    expect(() => hypergeomUpperTail(1, 4, 5, 3)).toThrow(RangeError);
    expect(() => multiSetUpperTail(1, 4, [5, 3, 2])).toThrow(RangeError);
  });

  it('matches exhaustive enumeration of inclusive and exclusive regions for four sets', () => {
    const lists = ['A B C', 'A B D', 'A C', 'A E'];
    const sets = lists.map((rawText, i) => parseGeneSetInput({
      id: String(i), letter: 'ABCD'[i], name: String(i), color: '#0072B2',
      rawText: rawText.replaceAll(' ', '\n'), uploadedText: '',
    }, DEFAULT_HYGIENE));
    const result = computeOverlapAnalysis(sets, {
      mode: 'size', universeSize: 6, customListText: '',
    }, DEFAULT_HYGIENE);
    // Enumerate all 20 × 20 × 15 × 15 assignments on six labeled objects.
    const masks = Array.from({ length: 64 }, (_, i) => i);
    const count = (mask: number) => mask.toString(2).replaceAll('0', '').length;
    const triples = masks.filter(m => count(m) === 3);
    const pairs = masks.filter(m => count(m) === 2);
    for (const exclusive of [false, true]) {
      const rows = exclusive ? result.multiSetExclusive : result.multiSetInclusive;
      expect(rows.length).toBeGreaterThan(1);
      for (const row of rows) {
        let hits = 0;
        let total = 0;
        let sum = 0;
        for (const a of triples) for (const b of triples) for (const c of pairs) for (const d of pairs) {
          const overlap = [a, b, c, d].reduce((mask, set, i) =>
            mask & (row.setIndices.includes(i) ? set : exclusive ? ~set : 63), 63);
          const size = count(overlap);
          if (size >= row.observed) hits++;
          sum += size;
          total++;
        }
        expect(row.expected).toBeCloseTo(sum / total, 12);
        expect(row.pValue).toBeCloseTo(hits / total, 12);
      }
    }
  });

  it('counts zero overlaps as p=1 in three separate BH families before hiding empty rows', () => {
    const sets = ['A\nB', 'A\nB', 'C'].map((rawText, i) => parseGeneSetInput({
      id: String(i), letter: 'ABC'[i], name: String(i), color: '#0072B2', rawText, uploadedText: '',
    }, DEFAULT_HYGIENE));
    const result = computeOverlapAnalysis(sets, {
      mode: 'size', universeSize: 20, customListText: '',
    }, DEFAULT_HYGIENE);
    // A=B with probability 1/C(20,2). C misses both with probability 18/20.
    expect(result.pairwise[0].fdr).toBeCloseTo(3 / 190, 12);
    expect(result.pairwise[1].fdr).toBe(1);
    expect(result.multiSetInclusive).toHaveLength(1);
    expect(result.multiSetExclusive).toHaveLength(1);
    expect(result.multiSetInclusive[0].fdr).toBeCloseTo(4 / 190, 12);
    expect(result.multiSetExclusive[0].fdr).toBeCloseTo(4 / 190 * 18 / 20, 12);
  });

  it('enforces Benjamini-Hochberg FDR monotonicity and [0, 1] clamping', () => {
    const rawP = [0.001, 0.04, 0.03, 0.2, 0.9, 0.0001];
    const q = benjaminiHochberg(rawP);
    expect(q.length).toBe(rawP.length);
    for (const val of q) {
      expect(val).toBeGreaterThanOrEqual(0);
      expect(val).toBeLessThanOrEqual(1);
    }
    // Check sorted p-value order preserves monotonicity of q
    const pairs = rawP.map((p, i) => ({ p, q: q[i] })).sort((a, b) => a.p - b.p);
    for (let i = 1; i < pairs.length; i++) {
      expect(pairs[i].q).toBeGreaterThanOrEqual(pairs[i - 1].q - 1e-15);
    }
    // Exact check for rank 1: 0.0001 * 6 / 1 = 0.0006
    expect(q[5]).toBeCloseTo(0.0006, 12);
  });

  it('computes Jaccard, Overlap Coefficient, and Fold Enrichment on identical, disjoint, subset, and empty sets', () => {
    // Identical sets (size 10, shared 10)
    expect(computeJaccard(10, 10, 10)).toBe(1.0);
    expect(computeOverlapCoefficient(10, 10, 10)).toBe(1.0);

    // Disjoint sets
    expect(computeJaccard(0, 10, 12)).toBe(0.0);
    expect(computeOverlapCoefficient(0, 10, 12)).toBe(0.0);

    // Strict subset (5 inside 20)
    expect(computeJaccard(5, 5, 20)).toBeCloseTo(0.25, 12);
    expect(computeOverlapCoefficient(5, 5, 20)).toBe(1.0);

    // Empty sets
    expect(computeJaccard(0, 0, 0)).toBe(0);
    expect(computeOverlapCoefficient(0, 0, 10)).toBe(0);
    expect(computeFoldEnrichment(0, 0)).toBe(0);
    expect(computeFoldEnrichment(10, 2.5)).toBeCloseTo(4.0, 12);
  });

  it('handles extreme 2-set size ratios (5 vs 10,000) and multi-set switching cleanly', () => {
    const bigGenes = Array.from({ length: 10000 }, (_, i) => `GENE_${i}`);
    const smallGenes = ['GENE_0', 'GENE_1', 'GENE_2', 'UNIQUE_X', 'UNIQUE_Y'];
    const inputs: GeneSetInput[] = [
      { id: 'a', letter: 'A', name: 'Small', color: '#0072B2', rawText: smallGenes.join('\n'), uploadedText: '' },
      { id: 'b', letter: 'B', name: 'Large', color: '#E69F00', rawText: bigGenes.join('\n'), uploadedText: '' },
    ];
    const parsed = inputs.map((i) => parseGeneSetInput(i, DEFAULT_HYGIENE));
    const bg: BackgroundConfig = { mode: 'size', universeSize: 20000, customListText: '' };
    const analysis = computeOverlapAnalysis(parsed, bg, DEFAULT_HYGIENE);

    expect(analysis.pairwise[0].sharedCount).toBe(3);
    expect(Number.isFinite(analysis.pairwise[0].pValue)).toBe(true);
    const euler = computeEulerLayout(analysis);
    expect(euler.feasible).toBe(true);
    expect(euler.circles.length).toBe(2);
    expect(euler.reason).toContain('disparity');
  });

  it('supports rapid switching across 2, 3, 4, 5, and 6 sets with Venn, Euler fallback, UpSet, and Heatmap clustering', async () => {
    const { EXAMPLE_DATASETS, buildGeneSetInputsFromExample } = await import('../data/examples');
    const { hierarchicalCluster } = await import('../utils/clustering');
    const bg: BackgroundConfig = { mode: 'size', universeSize: 20000, customListText: '' };

    // Verify both built-in examples
    for (const ex of EXAMPLE_DATASETS) {
      const inputs = buildGeneSetInputsFromExample(ex);
      const parsed = inputs.map((i) => parseGeneSetInput(i, DEFAULT_HYGIENE));
      const res = computeOverlapAnalysis(parsed, bg, DEFAULT_HYGIENE);
      expect(res.unionKeys.length).toBeGreaterThan(20);
      expect(res.pairwise.length).toBe((ex.sets.length * (ex.sets.length - 1)) / 2);
      for (const m of res.multiSetInclusive) {
        expect(Number.isFinite(m.pValue)).toBe(true);
        expect(m.fdr).toBeGreaterThanOrEqual(0);
        expect(m.fdr).toBeLessThanOrEqual(1);
      }
    }

    // Sweep 2..6 sets
    for (const k of [2, 3, 4, 5, 6]) {
      const inputs: GeneSetInput[] = Array.from({ length: k }, (_, idx) => ({
        id: `s-${idx}`,
        letter: String.fromCharCode(65 + idx),
        name: `Set_${idx + 1}`,
        color: '#0072B2',
        rawText: Array.from({ length: 25 }, (__, g) => `G_${g + idx * 4}`).join('\n'),
        uploadedText: '',
      }));
      const parsed = inputs.map((i) => parseGeneSetInput(i, DEFAULT_HYGIENE));
      const res = computeOverlapAnalysis(parsed, bg, DEFAULT_HYGIENE);
      expect(res.regions.length).toBe((1 << k) - 1);

      const euler = computeEulerLayout(res);
      if (k <= 3) {
        expect(euler.feasible).toBe(true);
      } else {
        expect(euler.feasible).toBe(false);
        expect(euler.reason).toBeTruthy();
      }

      // Build distance matrix and verify UPGMA clustering returns valid permutation of 0..k-1
      const dist: number[][] = Array.from({ length: k }, () => new Array(k).fill(0));
      for (const p of res.pairwise) {
        dist[p.indexA][p.indexB] = 1 - p.jaccard;
        dist[p.indexB][p.indexA] = 1 - p.jaccard;
      }
      const cl = hierarchicalCluster(dist);
      expect([...cl.order].sort((a, b) => a - b)).toEqual(Array.from({ length: k }, (_, i) => i));
    }
  });
});
