/**
 * @module utils/layoutHelpers
 * Pure layout calculations for content-aware input card widths, All Views panel selection
 * by active set count, and empty-set filtering prior to overlap analysis.
 */

import type { GeneSetInput, ParsedGeneSet } from '../types';

export type IndividualPlotType = 'venn' | 'euler' | 'upset' | 'heatmap';

export interface AllViewsPlan {
  panels: IndividualPlotType[];
  note: string | null;
}

export const INPUT_CARD_MIN_WIDTH = 195;
export const INPUT_CARD_MAX_WIDTH = 400;

/**
 * Compute an optimal compact card width (px) from the longest gene token/line
 * and set name length, clamped cleanly between 195px and 400px.
 */
export function computeInputCardWidth(
  input: Pick<GeneSetInput, 'name' | 'rawText' | 'uploadedText'>,
  parsed?: Pick<ParsedGeneSet, 'genes'>
): number {
  let maxTokenLen = 0;

  if (parsed && parsed.genes.length > 0) {
    // Sample up to first 600 unique genes for O(1)-fast layout even on 25k lists
    const limit = Math.min(parsed.genes.length, 600);
    for (let i = 0; i < limit; i++) {
      const len = parsed.genes[i].length;
      if (len > maxTokenLen) maxTokenLen = len;
    }
  } else {
    const sample = (input.rawText || input.uploadedText || '').slice(0, 4000);
    const tokens = sample.split(/[\s,;]+/).filter(Boolean);
    for (let i = 0; i < tokens.length; i++) {
      const len = tokens[i].replace(/^["']|["']$/g, '').length;
      if (len > maxTokenLen) maxTokenLen = len;
    }
  }

  const nameLen = (input.name || '').trim().length;

  // Monospace gene width (~8.4px/char + inner padding & scrollbar gutter)
  const tokenBasis = maxTokenLen > 0 ? Math.round(maxTokenLen * 8.4 + 98) : INPUT_CARD_MIN_WIDTH;
  // Title header width (~7.8px/char + swatch + letter + remove chrome)
  const nameBasis = nameLen > 0 ? Math.round(nameLen * 7.8 + 104) : INPUT_CARD_MIN_WIDTH;

  const rawWidth = Math.max(INPUT_CARD_MIN_WIDTH, tokenBasis, nameBasis);
  return Math.max(INPUT_CARD_MIN_WIDTH, Math.min(INPUT_CARD_MAX_WIDTH, rawWidth));
}

/**
 * Determine which visualization panels belong in the "All Views" composite dashboard
 * based on the number of active (non-empty) gene sets.
 */
export function getAllViewsPanels(activeSetCount: number): AllViewsPlan {
  if (activeSetCount < 2) {
    return {
      panels: [],
      note: 'Provide genes in at least 2 sets to render multi-panel overlap visualizations.',
    };
  }

  if (activeSetCount === 2) {
    return {
      panels: ['venn', 'euler', 'heatmap'],
      note: null,
    };
  }

  if (activeSetCount === 3) {
    return {
      panels: ['venn', 'euler', 'upset', 'heatmap'],
      note: null,
    };
  }

  if (activeSetCount === 4) {
    return {
      panels: ['venn', 'upset', 'heatmap'],
      note: 'Area-Proportional Euler is omitted for 4 sets because exact circular area proportionality is geometrically infeasible beyond 3 sets.',
    };
  }

  return {
    panels: ['upset', 'heatmap'],
    note: `Classic Venn and Euler are skipped for ${activeSetCount} sets in All Views to keep overlaps legible. You can still inspect Classic Venn in its individual tab.`,
  };
}

/**
 * Exclude empty (0-gene) sets from diagram & statistical analysis while preserving
 * each active set's original letter and color.
 */
export function filterActiveParsedSets(parsedSets: ParsedGeneSet[]): ParsedGeneSet[] {
  return parsedSets.filter((s) => s.uniqueCount > 0);
}
