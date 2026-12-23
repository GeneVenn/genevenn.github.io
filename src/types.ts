/**
 * Shared domain types for GeneVenn 2.0 across the browser UI, local CLI, and stdio MCP server.
 *
 * All statistical and set-algebra types are framework-agnostic and DOM-free so the exact
 * same data structures flow between React views, esbuild Node bundles, and Vitest suites.
 */

/** Active diagram viewport mode (`'all'` renders the responsive multi-panel grid). */
export type VizMode = 'all' | 'venn' | 'euler' | 'upset' | 'heatmap';

/** Built-in categorical figure palettes; `'okabe-ito'` is the colorblind-safe default. */
export type PaletteId =
  | 'okabe-ito'
  | 'nature'
  | 'cell'
  | 'viridis'
  | 'pastel'
  | 'grayscale';

/** System font stack category used for SVG figure text (zero external font CDNs). */
export type FontFamilyOption = 'sans' | 'serif' | 'mono';

/**
 * Figure export background, intentionally decoupled from the application UI theme
 * so dark-mode users can still export white-canvas manuscript figures by default.
 */
export type CanvasBackground = 'white' | 'transparent' | 'dark';

/** Lookup metadata only. Analysis and exports retain the original identifiers. */
export type GeneIdentifierType = 'symbol' | 'ncbi-gene-id' | 'ensembl-gene-id' | 'unknown';

/** Supported passive outbound gene lookup databases (standard `<a href>` links only). */
export type DatabaseTarget =
  | 'ncbi-gene'
  | 'ncbi-nucleotide'
  | 'ensembl'
  | 'uniprot'
  | 'genecards'
  | 'hgnc';

/** Supported model organisms scoping outbound database links. */
export type SpeciesId =
  | 'human'
  | 'mouse'
  | 'rat'
  | 'drosophila'
  | 'zebrafish'
  | 'yeast';

/** Pairwise matrix metric rendered in the similarity heatmap. */
export type HeatmapMetric = 'jaccard' | 'overlap' | 'shared';

/** Set-intersection membership semantics (`exclusive` = A ∩ B \ C; `inclusive` = A ∩ B). */
export type RegionMode = 'exclusive' | 'inclusive';

export interface GeneSetInput {
  id: string;
  letter: string;
  name: string;
  color: string;
  rawText: string;
  uploadedText: string;
  uploadedFileName?: string;
}

export interface HygieneOptions {
  caseInsensitive: boolean;
  stripEnsemblVersion: boolean;
  trimQuotesWhitespace: boolean;
}

export interface StyleOptions {
  title: string;
  fontFamily: FontFamilyOption;
  titleFontSize: number;
  labelFontSize: number;
  strokeWidth: number;
  fillOpacity: number;
  palette: PaletteId;
  usePatterns: boolean;
  showCounts: boolean;
  showPercentages: boolean;
  showSetTotals: boolean;
  showSetNames: boolean;
  background: CanvasBackground;
}

export interface BackgroundConfig {
  mode: 'size' | 'list';
  universeSize: number;
  customListText: string;
  customFileName?: string;
}

export interface ParsedGeneSet {
  id: string;
  letter: string;
  name: string;
  color: string;
  rawCount: number;
  uniqueCount: number;
  duplicatesRemoved: number;
  /** Map from normalized key -> canonical display gene symbol */
  geneMap: Map<string, string>;
  /** Sorted array of normalized keys */
  keys: string[];
  /** Sorted array of canonical display symbols */
  genes: string[];
}

export interface RegionInfo {
  /** Bitmask for sets included, or special 'UNION' | 'CORE' */
  mask: number;
  /** Set indices included (0-based) */
  setIndices: number[];
  /** Short expression e.g. "A ∩ B \\ C" or "Only A" */
  expression: string;
  /** Human-readable label with set names */
  label: string;
  /** Normalized keys in this exclusive region */
  exclusiveKeys: string[];
  /** Normalized keys in this inclusive region (elements in ALL setIndices) */
  inclusiveKeys: string[];
  exclusiveCount: number;
  inclusiveCount: number;
  exclusivePctUnion: number;
  inclusivePctUnion: number;
}

export interface PairwiseStat {
  indexA: number;
  indexB: number;
  letterA: string;
  letterB: string;
  nameA: string;
  nameB: string;
  sizeA: number;
  sizeB: number;
  sharedCount: number;
  unionCount: number;
  jaccard: number;
  overlapCoeff: number;
  /** Inference is unavailable for invalid backgrounds. */
  expectedCount: number | null;
  foldEnrichment: number | null;
  pValue: number | null;
  fdr: number | null;
}

export interface MultiSetStat {
  mask: number;
  setIndices: number[];
  degree: number;
  expression: string;
  label: string;
  observed: number;
  expected: number;
  foldEnrichment: number;
  pValue: number;
  fdr: number;
}

export interface BackgroundValidation {
  effectiveN: number;
  declaredN: number;
  unionCount: number;
  isValid: boolean;
  warning: string | null;
  customListUniqueCount: number;
  customKeys: Set<string> | null;
}

export interface OverlapAnalysis {
  sets: ParsedGeneSet[];
  /** Map normalized key -> canonical display gene symbol across all sets */
  canonicalDisplay: Map<string, string>;
  unionKeys: string[];
  coreKeys: string[];
  /** Exclusive and inclusive regions keyed by bitmask 1..(2^k - 1) */
  regionsByMask: Map<number, RegionInfo>;
  regions: RegionInfo[];
  pairwise: PairwiseStat[];
  multiSetExclusive: MultiSetStat[];
  multiSetInclusive: MultiSetStat[];
  background: BackgroundValidation;
}

export interface ParsedTableData {
  fileName: string;
  headers: string[];
  rows: Record<string, string>[];
  targetSetId: string;
}

export interface LabelOffset {
  dx: number;
  dy: number;
}

export interface EulerCircle {
  setIndex: number;
  cx: number;
  cy: number;
  r: number;
}

export interface EulerLayoutResult {
  feasible: boolean;
  reason?: string;
  circles: EulerCircle[];
  maxRelativeError: number;
  labelPositions: Map<number, { x: number; y: number }>;
}
