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
      logFactCache[i] = logFactCache[i - 1] + Math.log(i);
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
    const diff = logValues[i] - maxVal;
    if (diff > -745) {
      sum += Math.exp(diff);
    }
  }
  return maxVal + Math.log(sum);
}

/**
 * Exact log PMF of Hypergeometric(N, M, n) at x:
 * P(X = x) = C(M, x) * C(N - M, n - x) / C(N, n)
 */
export function logHypergeomPmf(x: number, N: number, M: number, n: number): number {
  const minX = Math.max(0, n + M - N);
  const maxX = Math.min(n, M);
  if (x < minX || x > maxX || N < 0 || M < 0 || n < 0 || M > N || n > N) {
    return -Infinity;
  }
  return logChoose(M, x) + logChoose(N - M, n - x) - logChoose(N, n);
}

/**
 * Exact upper-tail Hypergeometric / one-sided Fisher's Exact test p-value:
 * P(X >= k) for drawing n items without replacement from N items containing M successes.
 */
export function hypergeomUpperTail(k: number, N: number, M: number, n: number): number {
  if (k <= 0) return 1.0;
  if (N <= 0 || M <= 0 || n <= 0) return 0.0;
  const effN = Math.max(N, M, n);
  const minX = Math.max(0, n + M - effN);
  const maxX = Math.min(n, M);
  if (k <= minX) return 1.0;
  if (k > maxX) return 0.0;

  const logTerms: number[] = [];
  for (let x = k; x <= maxX; x++) {
    logTerms.push(logHypergeomPmf(x, effN, M, n));
  }
  const logP = logSumExp(logTerms);
  if (!Number.isFinite(logP)) return 0.0;
  const p = Math.exp(Math.min(0, logP));
  return Math.max(0, Math.min(1, p));
}

/**
 * Exact multi-set intersection upper-tail probability (SuperExactTest formulation, Wang et al. 2015):
 * Given m sets of sizes s_1, ..., s_m drawn independently without replacement from universe N,
 * computes P(|S_1 ∩ ... ∩ S_m| >= k) strictly in log-space.
 */
export function multiSetUpperTail(k: number, N: number, setSizes: number[]): number {
  if (k <= 0) return 1.0;
  if (setSizes.length === 0 || N <= 0) return 0.0;

  const effN = Math.max(N, ...setSizes);
  const sorted = [...setSizes].sort((a, b) => a - b);
  const minSize = sorted[0];

  if (k > minSize) return 0.0;
  if (sorted.length === 1) {
    return k <= sorted[0] ? 1.0 : 0.0;
  }
  if (sorted.length === 2) {
    return hypergeomUpperTail(k, effN, sorted[1], sorted[0]);
  }

  // Exact DP in log-space:
  // State distribution over y = |S_1 ∩ ... ∩ S_j|, restricted to y >= k
  // because any intermediate intersection < k can never yield final intersection >= k.
  const maxSupport = Math.min(sorted[0], sorted[1]);
  if (k > maxSupport) return 0.0;

  // Step j = 1 -> 2: exact log PMF of Y_2 = |S_1 ∩ S_2| for y in [k, maxSupport]
  const rangeSpan = maxSupport - k;
  const EXACT_SPAN_LIMIT = 900;

  // Represent active states as Map<size, logProb> for sparse/pruned exact log-space transitions
  let currentLogDist = new Map<number, number>();
  const initMin = Math.max(k, sorted[0] + sorted[1] - effN);

  if (rangeSpan <= EXACT_SPAN_LIMIT) {
    for (let y = initMin; y <= maxSupport; y++) {
      const lp = logHypergeomPmf(y, effN, sorted[1], sorted[0]);
      if (Number.isFinite(lp)) {
        currentLogDist.set(y, lp);
      }
    }
  } else {
    // Banded exact support around mode and tail for huge stress-test sets (e.g., 25,000 genes)
    const mean = (sorted[0] * sorted[1]) / effN;
    const std = Math.sqrt(
      Math.max(1, sorted[0] * (sorted[1] / effN) * (1 - sorted[1] / effN))
    );
    const bandLo = Math.max(initMin, Math.floor(mean - 10 * std));
    const bandHi = Math.min(maxSupport, Math.ceil(mean + 10 * std));
    const tailHi = Math.min(maxSupport, k + 250);
    const addRange = (lo: number, hi: number) => {
      for (let y = lo; y <= hi; y++) {
        if (!currentLogDist.has(y)) {
          const lp = logHypergeomPmf(y, effN, sorted[1], sorted[0]);
          if (Number.isFinite(lp)) currentLogDist.set(y, lp);
        }
      }
    };
    addRange(Math.max(initMin, k), tailHi);
    addRange(bandLo, bandHi);
  }

  // Recursively intersect with sets j = 2 .. m-1
  for (let j = 2; j < sorted.length; j++) {
    if (currentLogDist.size === 0) return 0.0;
    const sj = sorted[j];

    // Prune states contributing < e^-42 (~5.7e-19) relative to peak; well below 53-bit float precision.
    let peakLog = -Infinity;
    for (const lp of currentLogDist.values()) {
      if (lp > peakLog) peakLog = lp;
    }
    const prunedEntries: Array<[number, number]> = [];
    for (const [u, lp] of currentLogDist.entries()) {
      if (lp >= peakLog - 42 && u >= k) {
        prunedEntries.push([u, lp]);
      }
    }
    if (prunedEntries.length === 0) return 0.0;

    const isLast = j === sorted.length - 1;
    if (isLast) {
      // Final step: P(Y_m >= k) = sum_u P(Y_{m-1} = u) * P(Hypergeom(N, sj, u) >= k)
      const tailLogTerms: number[] = [];
      for (const [u, lpU] of prunedEntries) {
        const minY = Math.max(k, u + sj - effN);
        const maxY = Math.min(u, sj);
        if (minY > maxY) continue;
        // Compute log P(Hypergeom(N, sj, u) >= k) directly in log-space
        const stepTerms: number[] = [];
        const upperLimit = maxY - minY <= 600 ? maxY : Math.min(maxY, minY + 600);
        for (let y = minY; y <= upperLimit; y++) {
          const lpTrans = logHypergeomPmf(y, effN, sj, u);
          if (Number.isFinite(lpTrans)) stepTerms.push(lpTrans);
        }
        if (stepTerms.length > 0) {
          tailLogTerms.push(lpU + logSumExp(stepTerms));
        }
      }
      if (tailLogTerms.length === 0) return 0.0;
      const totalLogP = logSumExp(tailLogTerms);
      if (!Number.isFinite(totalLogP)) return 0.0;
      return Math.max(0, Math.min(1, Math.exp(Math.min(0, totalLogP))));
    }

    // Intermediate step: accumulate log P(Y_j = y)
    const nextBuckets = new Map<number, number[]>();
    for (const [u, lpU] of prunedEntries) {
      const minY = Math.max(k, u + sj - effN);
      const maxY = Math.min(u, sj);
      if (minY > maxY) continue;

      let lo = minY;
      let hi = maxY;
      if (maxY - minY > 400) {
        const mean = (u * sj) / effN;
        const std = Math.sqrt(Math.max(1, u * (sj / effN) * (1 - sj / effN)));
        lo = Math.max(minY, Math.floor(mean - 9 * std));
        hi = Math.min(maxY, Math.ceil(mean + 9 * std));
        // Always include lower tail near k if needed
        if (k < lo) {
          for (let y = minY; y <= Math.min(lo - 1, minY + 120); y++) {
            const lpT = logHypergeomPmf(y, effN, sj, u);
            if (Number.isFinite(lpT)) {
              const bucket = nextBuckets.get(y);
              if (bucket) bucket.push(lpU + lpT);
              else nextBuckets.set(y, [lpU + lpT]);
            }
          }
        }
      }

      for (let y = lo; y <= hi; y++) {
        const lpT = logHypergeomPmf(y, effN, sj, u);
        if (Number.isFinite(lpT)) {
          const bucket = nextBuckets.get(y);
          if (bucket) bucket.push(lpU + lpT);
          else nextBuckets.set(y, [lpU + lpT]);
        }
      }
    }

    const nextLogDist = new Map<number, number>();
    for (const [y, terms] of nextBuckets.entries()) {
      const lpY = logSumExp(terms);
      if (Number.isFinite(lpY)) nextLogDist.set(y, lpY);
    }
    currentLogDist = nextLogDist;
  }

  return 0.0;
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
export function formatPValue(p: number): string {
  if (!Number.isFinite(p)) return '1.000';
  if (p === 0) return '< 1e-300';
  if (p < 0.0001) return p.toExponential(2);
  return p.toFixed(4);
}

/**
 * Format Fold Enrichment values cleanly with thousands separators for large values
 * (e.g., 20020 -> "20,020×", 145.3 -> "145.3×", 2.45 -> "2.45×").
 */
export function formatFoldEnrichment(fe: number): string {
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
 * Never produces negative counts or NaN; surfaces an explicit warning when background < union.
 */
export function validateBackground(
  config: BackgroundConfig,
  unionKeys: string[],
  hygiene: HygieneOptions
): BackgroundValidation {
  const unionCount = unionKeys.length;
  if (config.mode === 'list' && config.customListText.trim().length > 0) {
    const parsedBg = parseGeneList(config.customListText, hygiene);
    const customKeys = new Set(parsedBg.keys);
    const declaredN = parsedBg.uniqueCount;
    let missingFromBg = 0;
    for (const k of unionKeys) {
      if (!customKeys.has(k)) missingFromBg++;
    }

    if (declaredN < unionCount) {
      return {
        effectiveN: Math.max(1, unionCount),
        declaredN,
        unionCount,
        isValid: false,
        warning: `Custom background list (${declaredN.toLocaleString()} unique genes) is smaller than the observed union (${unionCount.toLocaleString()} genes). Statistics are safely clamped to N = ${Math.max(1, unionCount).toLocaleString()} until a larger background is provided.`,
        customListUniqueCount: declaredN,
        customKeys,
      };
    }

    if (missingFromBg > 0) {
      return {
        effectiveN: Math.max(declaredN, unionCount),
        declaredN,
        unionCount,
        isValid: false,
        warning: `${missingFromBg.toLocaleString()} gene(s) in your input sets are not present in the uploaded background list (${declaredN.toLocaleString()} unique genes). Effective universe N = ${Math.max(declaredN, unionCount).toLocaleString()}.`,
        customListUniqueCount: declaredN,
        customKeys,
      };
    }

    return {
      effectiveN: Math.max(1, declaredN),
      declaredN,
      unionCount,
      isValid: true,
      warning: null,
      customListUniqueCount: declaredN,
      customKeys,
    };
  }

  const declaredN = Math.max(0, Math.floor(Number(config.universeSize) || 0));
  if (declaredN < unionCount) {
    return {
      effectiveN: Math.max(1, unionCount),
      declaredN,
      unionCount,
      isValid: false,
      warning: `Background universe N (${declaredN.toLocaleString()}) is smaller than the observed union (${unionCount.toLocaleString()} unique genes). Clamping effective N to ${Math.max(1, unionCount).toLocaleString()} to prevent invalid probabilities.`,
      customListUniqueCount: 0,
      customKeys: null,
    };
  }

  return {
    effectiveN: Math.max(1, declaredN),
    declaredN,
    unionCount,
    isValid: true,
    warning: null,
    customListUniqueCount: 0,
    customKeys: null,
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
      const expectedCount = N > 0 ? (sizeA * sizeB) / N : 0;
      const foldEnrichment = computeFoldEnrichment(sharedCount, expectedCount);
      const pValue =
        sizeA === 0 || sizeB === 0
          ? 1.0
          : hypergeomUpperTail(sharedCount, N, sizeA, sizeB);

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

  const pairwiseFdrs = benjaminiHochberg(pairwiseRaw.map((r) => r.pValue));
  const pairwise: PairwiseStat[] = pairwiseRaw.map((row, idx) => ({
    ...row,
    fdr: pairwiseFdrs[idx],
  }));

  // Multi-set exact intersection statistics (combinations of degree >= 2 with non-empty counts,
  // or all non-empty regions for exclusive & inclusive)
  const multiIncRaw: Array<Omit<MultiSetStat, 'fdr'>> = [];
  const multiExcRaw: Array<Omit<MultiSetStat, 'fdr'>> = [];

  for (const reg of regions) {
    if (reg.setIndices.length < 2) continue;

    // Inclusive multi-set combination
    if (reg.inclusiveCount > 0) {
      const sizes = reg.setIndices.map((idx) => sets[idx].uniqueCount);
      let expected = N;
      for (const s of sizes) expected *= s / N;
      const foldEnrichment = computeFoldEnrichment(reg.inclusiveCount, expected);
      const pValue = multiSetUpperTail(reg.inclusiveCount, N, sizes);
      const fmt = formatRegionExpression(reg.setIndices, sets, 'inclusive');
      multiIncRaw.push({
        mask: reg.mask,
        setIndices: reg.setIndices,
        degree: reg.setIndices.length,
        expression: fmt.expression,
        label: fmt.label,
        observed: reg.inclusiveCount,
        expected,
        foldEnrichment,
        pValue,
      });
    }

    // Exclusive multi-set combination (sets in S intersected with complements of sets not in S)
    if (reg.exclusiveCount > 0) {
      const includedSizes = reg.setIndices.map((idx) => sets[idx].uniqueCount);
      const excludedComplementSizes = sets
        .map((s, idx) => (reg.setIndices.includes(idx) ? null : Math.max(0, N - s.uniqueCount)))
        .filter((v): v is number => v !== null);
      const allSizes = [...includedSizes, ...excludedComplementSizes];
      let expected = N;
      for (const s of allSizes) expected *= s / N;
      const foldEnrichment = computeFoldEnrichment(reg.exclusiveCount, expected);
      const pValue = multiSetUpperTail(reg.exclusiveCount, N, allSizes);
      const fmt = formatRegionExpression(reg.setIndices, sets, 'exclusive');
      multiExcRaw.push({
        mask: reg.mask,
        setIndices: reg.setIndices,
        degree: reg.setIndices.length,
        expression: fmt.expression,
        label: fmt.label,
        observed: reg.exclusiveCount,
        expected,
        foldEnrichment,
        pValue,
      });
    }
  }

  const incFdrs = benjaminiHochberg(multiIncRaw.map((r) => r.pValue));
  const excFdrs = benjaminiHochberg(multiExcRaw.map((r) => r.pValue));

  const multiSetInclusive: MultiSetStat[] = multiIncRaw
    .map((r, i) => ({ ...r, fdr: incFdrs[i] }))
    .sort((a, b) => a.pValue - b.pValue || b.observed - a.observed);

  const multiSetExclusive: MultiSetStat[] = multiExcRaw
    .map((r, i) => ({ ...r, fdr: excFdrs[i] }))
    .sort((a, b) => a.pValue - b.pValue || b.observed - a.observed);

  return {
    sets,
    canonicalDisplay,
    unionKeys,
    coreKeys,
    regionsByMask,
    regions,
    pairwise,
    multiSetExclusive,
    multiSetInclusive,
    background,
  };
}
