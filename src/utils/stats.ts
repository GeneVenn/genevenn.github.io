/**
 * Pure, DOM-free set algebra and exact log-space overlap statistics engine.
 *
 * Shared identically by the browser UI, local CLI, and stdio MCP server.
 * Key invariants:
 * - Zero network calls and zero DOM dependencies.
 * - All factorials, binomial coefficients, hypergeometric PMFs, and multi-set
 *   intersection sums run strictly in log-space (`logGamma` + `logSumExp`) because
 *   IEEE-754 double-precision factorials overflow at `171!`, whereas genome-scale
 *   backgrounds routinely exceed `N = 20,000–60,000`.
 */
import type {
  BackgroundConfig,
  BackgroundValidation,
  HygieneOptions,
  MultiSetStat,
  OverlapAnalysis,
  PairwiseStat,
  ParsedGeneSet,
  RegionInfo,
} from '../types';
import { parseGeneList } from './parser';

// Lanczos g = 7 coefficients (Numerical Recipes / Godfrey) for ~15-digit ln(Gamma(z)) accuracy.
const LANCZOS_COEFFS = [
  676.5203681218851,
  -1259.1392167224028,
  771.32342877765313,
  -176.61502916214059,
  12.507343278686905,
  -0.13857109526572012,
  9.9843695780195716e-6,
  1.5056327351493116e-7,
];

/** Lanczos approximation of ln(Gamma(z)) accurate to ~15 digits for z > 0 */
export function logGamma(z: number): number {
  if (z <= 0) return Infinity;
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const shifted = z - 1;
  let x = 0.99999999999980993;
  for (let i = 0; i < LANCZOS_COEFFS.length; i++) {
    x += LANCZOS_COEFFS[i] / (shifted + i + 1);
  }
  const t = shifted + LANCZOS_COEFFS.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (shifted + 0.5) * Math.log(t) - t + Math.log(x);
}

// Incremental ln(n!) lookup table up to 100k; avoids repeated Lanczos calls during tail summations.
const logFactCache: number[] = [0, 0];
let logFactCorrection = 0;

/**
 * Exact natural logarithm of `n!` (`ln(n!)`), memoized up to `n = 100,000`
 * and evaluated via Lanczos `logGamma(n + 1)` above that threshold.
 */
export function logFactorial(n: number): number {
  if (n < 0) return -Infinity;
  const intN = Math.floor(n);
  if (intN <= 1) return 0;
  if (intN < logFactCache.length) {
    return logFactCache[intN];
  }
  if (intN <= 100_000) {
    for (let i = logFactCache.length; i <= intN; i++) {
      // Compensated summation limits cancellation error in log-binomial ratios.
      const term = Math.log(i) - logFactCorrection;
      logFactCache[i] = logFactCache[i - 1] + term;
      logFactCorrection = (logFactCache[i] - logFactCache[i - 1]) - term;
    }
    return logFactCache[intN];
  }
  return logGamma(intN + 1);
}

/** Exact ln(C(n, k)) computed in log-space */
export function logChoose(n: number, k: number): number {
  if (k < 0 || k > n || n < 0) return -Infinity;
  if (k === 0 || k === n) return 0;
  return logFactorial(n) - logFactorial(k) - logFactorial(n - k);
}

/** Numerically stable log(sum(exp(values))) */
export function logSumExp(logValues: number[]): number {
  let maxVal = -Infinity;
  for (let i = 0; i < logValues.length; i++) {
    if (logValues[i] > maxVal) maxVal = logValues[i];
  }
  if (!Number.isFinite(maxVal)) return -Infinity;
  let sum = 0;
  for (let i = 0; i < logValues.length; i++) {
    sum += Math.exp(logValues[i] - maxVal);
  }
  return maxVal + Math.log(sum);
}

/**
 * Exact log PMF of Hypergeometric(N, M, n) at x:
 * P(X = x) = C(M, x) * C(N - M, n - x) / C(N, n)
 */
export function logHypergeomPmf(x: number, N: number, M: number, n: number): number {
  const minX = Math.max(0, n - (N - M));
  const maxX = Math.min(n, M);
  if (x < minX || x > maxX || N < 0 || M < 0 || n < 0 || M > N || n > N) {
    return -Infinity;
  }
  return logChoose(M, x) + logChoose(N - M, n - x) - logChoose(N, n);
}

function checkMargins(k: number, N: number, sizes: number[]): void {
  if (!Number.isSafeInteger(k) || !Number.isSafeInteger(N) || N < 1 ||
      sizes.some(s => !Number.isSafeInteger(s) || s < 0 || s > N)) {
    throw new RangeError('Expected an integer threshold, positive universe and set sizes in [0, N].');
  }
}

/** One-sided Fisher test, including every feasible outcome at or above k. */
export function hypergeomUpperTail(k: number, N: number, M: number, n: number): number {
  checkMargins(k, N, [M, n]);
  if (k <= Math.max(0, n - (N - M))) return 1;
  const maxX = Math.min(n, M);
  if (k > maxX) return 0;

  const logTerms: number[] = [];
  for (let x = k; x <= maxX; x++) {
    logTerms.push(logHypergeomPmf(x, N, M, n));
  }
  return Math.exp(Math.min(0, logSumExp(logTerms)));
}

function logAdd(a: number, b: number): number {
  if (a === -Infinity) return b;
  if (b === -Infinity) return a;
  return Math.max(a, b) + Math.log1p(Math.exp(-Math.abs(a - b)));
}

/** P(|S₁ ∩ … ∩ Sₘ| ≥ k) for independent, uniform fixed-size subsets of N. */
export function multiSetUpperTail(k: number, N: number, setSizes: number[]): number {
  if (setSizes.length === 2) return hypergeomUpperTail(k, N, setSizes[0], setSizes[1]);
  checkMargins(k, N, setSizes);
  if (k <= 0) return 1;
  const sizes = [...setSizes].sort((a, b) => a - b);
  const max = sizes[0];
  if (!sizes.length || k > max) return 0;
  // Even disjoint complements cannot remove more than their combined size.
  const min = sizes.reduce((remaining, s) => remaining - (N - s), N);
  if (k <= min) return 1;

  // Intersections can only shrink. Keep every feasible size >= k, including
  // rare intermediate states that may dominate a far upper tail.
  let mass = new Float64Array(max - k + 1);
  for (let u = k; u <= max; u++) {
    mass[u - k] = logHypergeomPmf(u, N, sizes[0], sizes[1]);
  }
  for (let i = 2; i < sizes.length - 1; i++) {
    const s = sizes[i];
    const next = new Float64Array(mass.length).fill(-Infinity);
    for (let u = k; u <= max; u++) {
      if (mass[u - k] === -Infinity) continue;
      for (let y = Math.max(k, u - (N - s)); y <= u; y++) {
        next[y - k] = logAdd(next[y - k], mass[u - k] + logHypergeomPmf(y, N, s, u));
      }
    }
    mass = next;
  }

  // Given u surviving identifiers, the final overlap is >= k iff the kth
  // member of the last set occurs in the first u positions of a random order.
  // Accumulate that position's CDF once for all u, avoiding a nested tail sum.
  const last = sizes[sizes.length - 1];
  const denominator = logChoose(N, last);
  let logTail = -Infinity;
  let result = -Infinity;
  for (let u = k; u <= max; u++) {
    if (u >= N - last + k) {
      logTail = 0; // k successes guaranteed
    } else {
      const logPosition = logChoose(u - 1, k - 1) + logChoose(N - u, last - k) - denominator;
      logTail = logAdd(logTail, logPosition);
    }
    result = logAdd(result, mass[u - k] + logTail);
  }
  return Math.exp(Math.min(0, result));
}

/**
 * Benjamini-Hochberg FDR adjustment.
 * Guarantees monotonicity in p-value order and strict clamping to [0, 1].
 */
export function benjaminiHochberg(pValues: number[]): number[] {
  const m = pValues.length;
  if (m === 0) return [];
  const indexed = pValues.map((p, idx) => ({
    p: Number.isFinite(p) ? Math.max(0, Math.min(1, p)) : 1,
    idx,
  }));
  indexed.sort((a, b) => a.p - b.p);

  const adjusted = new Array<number>(m);
  let runningMin = 1.0;
  for (let rank = m; rank >= 1; rank--) {
    const item = indexed[rank - 1];
    const q = Math.min(runningMin, (item.p * m) / rank);
    runningMin = Math.max(0, Math.min(1, q));
    adjusted[item.idx] = runningMin;
  }
  return adjusted;
}

/** Jaccard similarity index `|A ∩ B| / |A ∪ B|` in `[0, 1]`. */
export function computeJaccard(shared: number, sizeA: number, sizeB: number): number {
  const union = sizeA + sizeB - shared;
  if (union <= 0) return 0;
  return shared / union;
}

/** Szymkiewicz–Simpson overlap coefficient `|A ∩ B| / min(|A|, |B|)` in `[0, 1]`. */
export function computeOverlapCoefficient(
  shared: number,
  sizeA: number,
  sizeB: number
): number {
  const denom = Math.min(sizeA, sizeB);
  if (denom <= 0) return 0;
  return shared / denom;
}

/** Fold enrichment `Observed / Expected` (`0` when observed or expected is non-positive). */
export function computeFoldEnrichment(observed: number, expected: number): number {
  if (observed <= 0) return 0;
  if (expected <= 0) return 0;
  return observed / expected;
}

/** Format a p-value or BH-FDR q-value in fixed-decimal or scientific notation. */
export function formatPValue(p: number | null): string {
  if (p === null) return '—';
  if (!Number.isFinite(p)) return '1.000';
  if (p === 0) return '< 1e-300';
  if (p < 0.0001) return p.toExponential(2);
  return p.toFixed(4);
}

/**
 * Format Fold Enrichment values cleanly with thousands separators for large values
 * (e.g., 20020 -> "20,020×", 145.3 -> "145.3×", 2.45 -> "2.45×").
 */
export function formatFoldEnrichment(fe: number | null): string {
  if (fe === null) return '—';
  if (fe === Infinity) return '∞';
  if (!Number.isFinite(fe) || fe <= 0) return '0.00×';
  if (fe >= 1000) {
    return `${Math.round(fe).toLocaleString('en-US')}×`;
  }
  if (fe >= 100) {
    return `${fe.toLocaleString('en-US', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })}×`;
  }
  return `${fe.toFixed(2)}×`;
}

/**
 * Format human-readable set notation (`A ∩ B \ C`, `Only A`, or `A ∩ B`) and full set-name labels.
 */
export function formatRegionExpression(
  setIndices: number[],
  allSets: ParsedGeneSet[],
  mode: 'exclusive' | 'inclusive'
): { expression: string; label: string } {
  const includedLetters = setIndices.map((i) => allSets[i].letter);
  const includedNames = setIndices.map((i) => allSets[i].name);

  if (mode === 'inclusive') {
    if (setIndices.length === 1) {
      return {
        expression: includedLetters[0],
        label: includedNames[0],
      };
    }
    return {
      expression: includedLetters.join(' ∩ '),
      label: includedNames.join(' ∩ '),
    };
  }

  // Exclusive mode
  if (setIndices.length === allSets.length) {
    return {
      expression: includedLetters.join(' ∩ '),
      label: `Core (${includedNames.join(' ∩ ')})`,
    };
  }
  if (setIndices.length === 1) {
    return {
      expression: `Only ${includedLetters[0]}`,
      label: `Only ${includedNames[0]}`,
    };
  }
  const excludedLetters = allSets
    .filter((_, idx) => !setIndices.includes(idx))
    .map((s) => s.letter);
  return {
    expression: `${includedLetters.join(' ∩ ')} \\ ${excludedLetters.join(', ')}`,
    label: `${includedNames.join(' ∩ ')} (exclusive)`,
  };
}

/**
 * Validate background universe configuration against the observed union.
 * Size alone is insufficient for lists: all observed keys must be present.
 */
export function validateBackground(
  config: BackgroundConfig,
  unionKeys: string[],
  hygiene: HygieneOptions
): BackgroundValidation {
  const unionCount = unionKeys.length;
  const customKeys = config.mode === 'list'
    ? new Set(parseGeneList(config.customListText, hygiene).keys)
    : null;
  const declaredN = customKeys?.size ?? config.universeSize;
  let warning: string | null = null;
  if (!Number.isSafeInteger(declaredN) || declaredN < 1) {
    warning = customKeys ? 'The background list is empty.' : 'Background size must be a positive integer.';
  } else if (declaredN < unionCount) {
    warning = `Background size (${declaredN.toLocaleString()}) is smaller than the observed union (${unionCount.toLocaleString()} genes).`;
  } else if (customKeys) {
    const missing = unionKeys.filter(key => !customKeys.has(key)).length;
    if (missing) warning = `${missing.toLocaleString()} input gene(s) are not present in the background list.`;
  }

  return {
    // Retain a finite size for existing consumers. Only valid backgrounds permit inference.
    effectiveN: warning ? Math.max(1, unionCount) : declaredN,
    declaredN,
    unionCount,
    isValid: warning === null,
    warning: warning && `${warning} Enrichment statistics are unavailable until the background is valid.`,
    customListUniqueCount: customKeys?.size ?? 0,
    customKeys,
  };
}

/**
 * Full set algebra, pairwise statistics, and multi-set exact intersection statistics.
 * Optimized to handle 25,000+ genes smoothly via bitmask membership indexing.
 */
export function computeOverlapAnalysis(
  sets: ParsedGeneSet[],
  backgroundConfig: BackgroundConfig,
  hygiene: HygieneOptions
): OverlapAnalysis {
  const k = sets.length;
  const canonicalDisplay = new Map<string, string>();
  const geneMask = new Map<string, number>();

  for (let i = 0; i < k; i++) {
    const bit = 1 << i;
    const set = sets[i];
    for (const [key, display] of set.geneMap.entries()) {
      if (!canonicalDisplay.has(key)) {
        canonicalDisplay.set(key, display);
      }
      geneMask.set(key, (geneMask.get(key) ?? 0) | bit);
    }
  }

  const unionKeys = Array.from(geneMask.keys()).sort((a, b) => a.localeCompare(b));
  const unionCount = unionKeys.length;
  const fullMask = k > 0 ? (1 << k) - 1 : 0;

  // Group genes by exact exclusive bitmask
  const exclusiveBuckets = new Map<number, string[]>();
  for (const key of unionKeys) {
    const mask = geneMask.get(key)!;
    const bucket = exclusiveBuckets.get(mask);
    if (bucket) bucket.push(key);
    else exclusiveBuckets.set(mask, [key]);
  }

  const coreKeys = k > 0 ? exclusiveBuckets.get(fullMask) ?? [] : [];

  const background = validateBackground(backgroundConfig, unionKeys, hygiene);
  const N = background.effectiveN;

  // Build regions for masks 1..(2^k - 1) (cap bitmask enumeration at k <= 8 -> 255 masks)
  const regionsByMask = new Map<number, RegionInfo>();
  const regions: RegionInfo[] = [];

  if (k > 0 && k <= 8) {
    for (let mask = 1; mask <= fullMask; mask++) {
      const setIndices: number[] = [];
      for (let i = 0; i < k; i++) {
        if ((mask & (1 << i)) !== 0) setIndices.push(i);
      }
      const exclusiveKeys = exclusiveBuckets.get(mask) ?? [];

      // Inclusive keys: all genes whose bitmask contains `mask`
      const inclusiveKeys: string[] = [];
      for (const [bMask, bKeys] of exclusiveBuckets.entries()) {
        if ((bMask & mask) === mask) {
          for (let j = 0; j < bKeys.length; j++) {
            inclusiveKeys.push(bKeys[j]);
          }
        }
      }
      inclusiveKeys.sort((a, b) => a.localeCompare(b));

      const { expression, label } = formatRegionExpression(setIndices, sets, 'exclusive');

      const info: RegionInfo = {
        mask,
        setIndices,
        expression,
        label,
        exclusiveKeys,
        inclusiveKeys,
        exclusiveCount: exclusiveKeys.length,
        inclusiveCount: inclusiveKeys.length,
        exclusivePctUnion: unionCount > 0 ? (exclusiveKeys.length / unionCount) * 100 : 0,
        inclusivePctUnion: unionCount > 0 ? (inclusiveKeys.length / unionCount) * 100 : 0,
      };
      regionsByMask.set(mask, info);
      regions.push(info);
    }
  }

  // Pairwise statistics
  const pairwiseRaw: Array<Omit<PairwiseStat, 'fdr'>> = [];
  for (let i = 0; i < k; i++) {
    for (let j = i + 1; j < k; j++) {
      const maskAB = (1 << i) | (1 << j);
      let sharedCount = 0;
      for (const [bMask, bKeys] of exclusiveBuckets.entries()) {
        if ((bMask & maskAB) === maskAB) sharedCount += bKeys.length;
      }
      const sizeA = sets[i].uniqueCount;
      const sizeB = sets[j].uniqueCount;
      const unionPair = sizeA + sizeB - sharedCount;
      const jaccard = computeJaccard(sharedCount, sizeA, sizeB);
      const overlapCoeff = computeOverlapCoefficient(sharedCount, sizeA, sizeB);
      const expectedCount = background.isValid ? (sizeA * sizeB) / N : null;
      const foldEnrichment = expectedCount === null ? null : computeFoldEnrichment(sharedCount, expectedCount);
      const pValue = background.isValid ? hypergeomUpperTail(sharedCount, N, sizeA, sizeB) : null;

      pairwiseRaw.push({
        indexA: i,
        indexB: j,
        letterA: sets[i].letter,
        letterB: sets[j].letter,
        nameA: sets[i].name,
        nameB: sets[j].name,
        sizeA,
        sizeB,
        sharedCount,
        unionCount: unionPair,
        jaccard,
        overlapCoeff,
        expectedCount,
        foldEnrichment,
        pValue,
      });
    }
  }

  const pairwiseFdrs = background.isValid
    ? benjaminiHochberg(pairwiseRaw.map(r => r.pValue ?? 1))
    : [];
  const pairwise: PairwiseStat[] = pairwiseRaw.map((row, idx) => ({
    ...row,
    fdr: pairwiseFdrs[idx] ?? null,
  }));

  // The same margins and threshold (in particular the core) can occur in
  // both families. Reuse the exact tail, never the adjusted value.
  const tails = new Map<string, number>();
  function tailFor(observed: number, sizes: number[]): number {
    if (!observed) return 1;
    const key = [observed, ...sizes].join(',');
    const cached = tails.get(key);
    if (cached !== undefined) return cached;
    const p = multiSetUpperTail(observed, N, sizes);
    tails.set(key, p);
    return p;
  }

  // Separate BH families for inclusive and exclusive subsets. Zero counts
  // contribute p = 1 to the family even though the tables omit empty rows.
  function multiSetStats(mode: 'inclusive' | 'exclusive'): MultiSetStat[] {
    if (!background.isValid) return [];
    const rows: Array<Omit<MultiSetStat, 'fdr'>> = [];
    for (const { mask, setIndices, inclusiveCount, exclusiveCount } of regions) {
      if (setIndices.length < 2) continue;
      const observed = mode === 'inclusive' ? inclusiveCount : exclusiveCount;
      const sizes = mode === 'inclusive'
        ? setIndices.map(i => sets[i].uniqueCount)
        : sets.map((set, i) => (mask & (1 << i)) ? set.uniqueCount : N - set.uniqueCount);
      const expected = sizes.reduce((value, size) => value * (size / N), N);
      rows.push({
        mask, setIndices, degree: setIndices.length,
        ...formatRegionExpression(setIndices, sets, mode),
        observed, expected,
        foldEnrichment: computeFoldEnrichment(observed, expected),
        pValue: tailFor(observed, sizes),
      });
    }

    const adjusted = benjaminiHochberg(rows.map(row => row.pValue));
    return rows
      .map((row, i) => ({ ...row, fdr: adjusted[i] }))
      .filter(row => row.observed > 0)
      .sort((a, b) => a.pValue - b.pValue || b.observed - a.observed);
  }

  return {
    sets,
    canonicalDisplay,
    unionKeys,
    coreKeys,
    regionsByMask,
    regions,
    pairwise,
    multiSetExclusive: multiSetStats('exclusive'),
    multiSetInclusive: multiSetStats('inclusive'),
    background,
  };
}
