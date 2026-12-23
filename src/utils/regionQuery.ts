/**
 * @module utils/regionQuery
 * Shared intersection region query resolver (`core`, `union`, `only`, and Boolean expressions
 * such as `A&B`, `A ∩ B`, or `A&B\C`) plus canonical citation and statistical formula constants.
 *
 * Used identically across the interactive explorer, CLI (`query`), and MCP server so all three
 * interfaces return bit-identical gene lists and enrichment statistics.
 */

import type { OverlapAnalysis, RegionMode } from '../types';

export interface RegionQueryInput {
  kind: 'core' | 'union' | 'only' | 'expr';
  target?: string;
  mode?: RegionMode;
}

export interface RegionQueryResult {
  ok: boolean;
  error?: string;
  kind: RegionQueryInput['kind'];
  mode: RegionMode;
  mask: number | null;
  expression: string;
  label: string;
  count: number;
  pctOfUnion: number;
  genes: string[];
  stats?: {
    observed: number;
    expected: number;
    foldEnrichment: number;
    pValue: number;
    fdr: number;
  };
}

/**
 * Resolve a set token (letter like "A", 1-based index like "1", or exact/case-insensitive set name)
 * to its 0-based index in `analysis.sets`.
 */
export function resolveSetTokenIndex(analysis: OverlapAnalysis, token: string): number {
  const cleaned = token.trim();
  if (!cleaned) return -1;
  const upper = cleaned.toUpperCase();

  // 1. Exact letter match (A, B, C...)
  const byLetter = analysis.sets.findIndex((s) => s.letter.toUpperCase() === upper);
  if (byLetter >= 0) return byLetter;

  // 2. Exact name match (case-insensitive)
  const byName = analysis.sets.findIndex((s) => s.name.toUpperCase() === upper);
  if (byName >= 0) return byName;

  // 3. 1-based numeric index
  if (/^\d+$/.test(cleaned)) {
    const num = Number(cleaned) - 1;
    if (num >= 0 && num < analysis.sets.length) return num;
  }

  return -1;
}

/**
 * Resolve a region query (`core`, `union`, `only`, or intersection expression like `A&B` / `A ∩ B`)
 * against a computed OverlapAnalysis using exact canonical keys/display symbols.
 */
export function queryRegionGenes(
  analysis: OverlapAnalysis,
  query: RegionQueryInput
): RegionQueryResult {
  const mode: RegionMode = query.mode ?? 'exclusive';
  const totalUnion = analysis.unionKeys.length;
  const mapKeys = (keys: string[]): string[] =>
    keys.map((k) => analysis.canonicalDisplay.get(k) ?? k);

  if (query.kind === 'union') {
    const genes = mapKeys(analysis.unionKeys);
    return {
      ok: true,
      kind: 'union',
      mode: 'inclusive',
      mask: null,
      expression: 'Union (All Sets)',
      label: `Union (${analysis.sets.map((s) => s.name).join(' ∪ ')})`,
      count: genes.length,
      pctOfUnion: totalUnion > 0 ? 100 : 0,
      genes,
    };
  }

  if (query.kind === 'core') {
    const fullMask = (1 << analysis.sets.length) - 1;
    const reg = analysis.regionsByMask.get(fullMask);
    const genes = mapKeys(analysis.coreKeys);
    const statList =
      mode === 'exclusive' ? analysis.multiSetExclusive : analysis.multiSetInclusive;
    const ms = statList.find((s) => s.mask === fullMask);
    return {
      ok: true,
      kind: 'core',
      mode,
      mask: fullMask,
      expression: reg?.expression ?? analysis.sets.map((s) => s.letter).join(' ∩ '),
      label: reg?.label ?? `Core (${analysis.sets.map((s) => s.name).join(' ∩ ')})`,
      count: genes.length,
      pctOfUnion: totalUnion > 0 ? (genes.length / totalUnion) * 100 : 0,
      genes,
      stats: ms
        ? {
            observed: ms.observed,
            expected: ms.expected,
            foldEnrichment: ms.foldEnrichment,
            pValue: ms.pValue,
            fdr: ms.fdr,
          }
        : undefined,
    };
  }

  if (query.kind === 'only') {
    const target = (query.target ?? '').trim();
    const idx = resolveSetTokenIndex(analysis, target);
    if (idx < 0) {
      const valid = analysis.sets.map((s) => `${s.letter} (${s.name})`).join(', ');
      return {
        ok: false,
        error: `Unknown set "${target}". Available sets: ${valid}.`,
        kind: 'only',
        mode,
        mask: null,
        expression: '',
        label: '',
        count: 0,
        pctOfUnion: 0,
        genes: [],
      };
    }
    const mask = 1 << idx;
    const reg = analysis.regionsByMask.get(mask);
    const keys = reg ? (mode === 'exclusive' ? reg.exclusiveKeys : reg.inclusiveKeys) : [];
    const genes = mapKeys(keys);
    return {
      ok: true,
      kind: 'only',
      mode,
      mask,
      expression: mode === 'exclusive' ? `Only ${analysis.sets[idx].letter}` : analysis.sets[idx].letter,
      label: mode === 'exclusive' ? `Only ${analysis.sets[idx].name}` : analysis.sets[idx].name,
      count: genes.length,
      pctOfUnion: totalUnion > 0 ? (genes.length / totalUnion) * 100 : 0,
      genes,
    };
  }

  // kind === 'expr': parse expressions like "A&B", "A ∩ B", "A&B\C", "Breast_Tumor_DEGs & Lung_Tumor_DEGs"
  const rawExpr = (query.target ?? '').trim();
  if (!rawExpr) {
    return {
      ok: false,
      error: 'Region expression cannot be empty (e.g., "A&B", "A&B&C", or "Breast_Tumor_DEGs&Lung_Tumor_DEGs").',
      kind: 'expr',
      mode,
      mask: null,
      expression: '',
      label: '',
      count: 0,
      pctOfUnion: 0,
      genes: [],
    };
  }

  // Support optional exclusion suffix e.g. "A&B\C" or "A ∩ B \ C" -> forces exclusive mode for included sets
  const slashSplit = rawExpr.split('\\');
  const includePart = slashSplit[0].trim();
  const effectiveMode: RegionMode = slashSplit.length > 1 ? 'exclusive' : mode;

  const includeTokens = includePart
    .split(/(?:\s*&\s*|\s*∩\s*|\s*,\s*|\s+\band\b\s+)/i)
    .map((t) => t.trim())
    .filter(Boolean);

  if (includeTokens.length === 0) {
    return {
      ok: false,
      error: `Could not parse region expression "${rawExpr}".`,
      kind: 'expr',
      mode: effectiveMode,
      mask: null,
      expression: '',
      label: '',
      count: 0,
      pctOfUnion: 0,
      genes: [],
    };
  }

  let mask = 0;
  for (const tok of includeTokens) {
    const idx = resolveSetTokenIndex(analysis, tok);
    if (idx < 0) {
      const valid = analysis.sets.map((s) => `${s.letter} (${s.name})`).join(', ');
      return {
        ok: false,
        error: `Unknown set "${tok}" in expression "${rawExpr}". Available sets: ${valid}.`,
        kind: 'expr',
        mode: effectiveMode,
        mask: null,
        expression: '',
        label: '',
        count: 0,
        pctOfUnion: 0,
        genes: [],
      };
    }
    mask |= 1 << idx;
  }

  // If user specified explicit exclusions like A&B\C on a 4-set dataset, filter precisely
  if (slashSplit.length > 1) {
    const excludeTokens = slashSplit
      .slice(1)
      .join(',')
      .split(/[,&\s]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    let excludeMask = 0;
    for (const tok of excludeTokens) {
      const idx = resolveSetTokenIndex(analysis, tok);
      if (idx < 0) {
        return {
          ok: false,
          error: `Unknown excluded set "${tok}" in expression "${rawExpr}".`,
          kind: 'expr',
          mode: 'exclusive',
          mask: null,
          expression: '',
          label: '',
          count: 0,
          pctOfUnion: 0,
          genes: [],
        };
      }
      excludeMask |= 1 << idx;
    }

    const reg = analysis.regionsByMask.get(mask);
    const incKeys = reg?.inclusiveKeys ?? [];
    const filteredKeys = incKeys.filter((k) => {
      for (let i = 0; i < analysis.sets.length; i++) {
        if ((excludeMask & (1 << i)) !== 0 && analysis.sets[i].geneMap.has(k)) {
          return false;
        }
      }
      return true;
    });
    const genes = mapKeys(filteredKeys);
    return {
      ok: true,
      kind: 'expr',
      mode: 'exclusive',
      mask,
      expression: rawExpr,
      label: rawExpr,
      count: genes.length,
      pctOfUnion: totalUnion > 0 ? (genes.length / totalUnion) * 100 : 0,
      genes,
    };
  }

  const reg = analysis.regionsByMask.get(mask);
  if (!reg) {
    return {
      ok: false,
      error: `Region mask ${mask} not found in analysis.`,
      kind: 'expr',
      mode: effectiveMode,
      mask: null,
      expression: '',
      label: '',
      count: 0,
      pctOfUnion: 0,
      genes: [],
    };
  }

  const keys = effectiveMode === 'exclusive' ? reg.exclusiveKeys : reg.inclusiveKeys;
  const genes = mapKeys(keys);
  const statList =
    effectiveMode === 'exclusive' ? analysis.multiSetExclusive : analysis.multiSetInclusive;
  const ms = statList.find((s) => s.mask === mask);

  return {
    ok: true,
    kind: 'expr',
    mode: effectiveMode,
    mask,
    expression:
      effectiveMode === 'inclusive'
        ? reg.setIndices.map((i) => analysis.sets[i].letter).join(' ∩ ')
        : reg.expression,
    label:
      effectiveMode === 'inclusive'
        ? reg.setIndices.map((i) => analysis.sets[i].name).join(' ∩ ')
        : reg.label,
    count: genes.length,
    pctOfUnion:
      effectiveMode === 'exclusive' ? reg.exclusivePctUnion : reg.inclusivePctUnion,
    genes,
    stats: ms
      ? {
          observed: ms.observed,
          expected: ms.expected,
          foldEnrichment: ms.foldEnrichment,
          pValue: ms.pValue,
          fdr: ms.fdr,
        }
      : undefined,
  };
}

export const GENEVENN_VERSION = '2.0.0';

const AFFILIATION = 'Laboratory of Immunology, National Eye Institute, National Institutes of Health, Bethesda, MD, USA';
export const SOFTWARE_ATTRIBUTION = `GeneVenn 2.0 — Nagarajan V, Caspi RR. ${AFFILIATION}.`;
export const ORIGINAL_CITATION =
  'Original GeneVenn: Pirooznia M, Nagarajan V, Deng Y. Bioinformation. 2007;1(10):420–422. doi:10.6026/97320630001420 (PMID: 17597932).';
export const LICENSE_NOTICE =
  'License: CC0 1.0 Universal / U.S. Public Domain (17 U.S.C. § 105) — free for academic, non-commercial, and public use (original 2007 USM release: GNU GPL).';

export const CITATION_TEXT = `GeneVenn 2.0 — Vijayaraj Nagarajan and Rachel R. Caspi. ${AFFILIATION}. https://genevenn.github.io/
${ORIGINAL_CITATION}
${LICENSE_NOTICE}`;

export const CITATION_BIBTEX = `@article{pirooznia2007genevenn,
  title   = {GeneVenn - A web application for comparing gene lists using Venn diagrams},
  author  = {Pirooznia, Mehdi and Nagarajan, Vijayaraj and Deng, Youping},
  journal = {Bioinformation},
  volume  = {1},
  number  = {10},
  pages   = {420--422},
  year    = {2007},
  month   = {apr},
  doi     = {10.6026/97320630001420},
  pmid    = {17597932}
}

@software{genevenn2,
  title       = {{GeneVenn} 2.0},
  author      = {Nagarajan, Vijayaraj and Caspi, Rachel R.},
  affiliation = {${AFFILIATION}},
  url         = {https://genevenn.github.io/},
  version     = {${GENEVENN_VERSION}},
  year        = {2026},
  license     = {CC0-1.0},
  note        = {CC0 1.0 Universal / U.S. Public Domain (17 U.S.C. § 105)}
}`;

export const CITATION_CFF = `cff-version: 1.2.0
title: "GeneVenn 2.0"
message: "If you use GeneVenn 2.0 in your research, please cite both this software and the original 2007 Bioinformation publication."
type: software
version: "${GENEVENN_VERSION}"
date-released: "2026-01-01"
url: "https://genevenn.github.io/"
repository-code: "https://github.com/genevenn/genevenn.github.io"
# ${LICENSE_NOTICE}
license: CC0-1.0
keywords:
  - bioinformatics
  - venn-diagram
  - euler-diagram
  - upset-plot
  - gene-list-comparison
  - set-overlap-statistics
  - hypergeometric-test
  - privacy-first
authors:
  - family-names: "Nagarajan"
    given-names: "Vijayaraj"
    affiliation: "${AFFILIATION}"
  - family-names: "Caspi"
    given-names: "Rachel R."
    affiliation: "${AFFILIATION}"
references:
  - type: article
    title: "GeneVenn - A web application for comparing gene lists using Venn diagrams"
    authors:
      - family-names: "Pirooznia"
        given-names: "Mehdi"
      - family-names: "Nagarajan"
        given-names: "Vijayaraj"
      - family-names: "Deng"
        given-names: "Youping"
    journal: "Bioinformation"
    volume: 1
    issue: 10
    start: 420
    end: 422
    year: 2007
    month: 4
    doi: "10.6026/97320630001420"
    identifiers:
      - type: other
        description: "PMID"
        value: "17597932"`;

export const STATISTICAL_FORMULAS = {
  jaccard: 'J(A, B) = |A ∩ B| / |A ∪ B|',
  overlapCoefficient: 'OC(A, B) = |A ∩ B| / min(|A|, |B|)',
  expectedOverlap: 'E = N * prod_i(|S_i| / N)',
  foldEnrichment: 'FE = Observed / Expected',
  hypergeometricUpperTail:
    'P(X >= k) = sum_{x=k..min(|A|,|B|)} C(|A|, x) * C(N - |A|, |B| - x) / C(N, |B|) [computed in log-space via Lanczos logGamma + logSumExp]',
  multiSetExact:
    'P(intersection size >= k) over the full feasible tail via log-space hypergeometric recursion (Wang et al., 2015). Exclusive tests use N - |S_j| for each excluded set in both E and P.',
  bhFdr: 'q_(i) = min_{j >= i}(min(1, p_(j) * m / j)). Separate families of m tests for all pairs, all inclusive subsets of size >= 2 and all exclusive subsets of size >= 2. Zero overlaps count as p = 1.',
};

export const PRIVACY_NOTICE =
  'GeneVenn 2.0 executes 100% locally with zero external network calls, zero cookies, zero analytics, and zero pathway/ORA server uploads.';
