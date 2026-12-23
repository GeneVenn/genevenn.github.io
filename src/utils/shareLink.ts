/**
 * @module utils/shareLink
 * Canonical `#gv2=` URL fragment encoder, decoder, and runtime schema validator.
 *
 * State is compressed with `lz-string` into the URL hash fragment (`#gv2=...`) rather than
 * query parameters because browsers never transmit fragments to HTTP servers, keeping gene
 * lists strictly client-side. Shared by the web UI, CLI (`--share-link`), and MCP server.
 */

import LZString from 'lz-string';
import type {
  BackgroundConfig,
  CanvasBackground,
  DatabaseTarget,
  FontFamilyOption,
  GeneSetInput,
  HygieneOptions,
  PaletteId,
  SpeciesId,
  StyleOptions,
  VizMode,
} from '../types';
import { PALETTES, SET_LETTERS, getPaletteColor } from './palettes';

export const GENEVENN_PUBLIC_URL = 'https://genevenn.github.io/';
export const HASH_PREFIX = '#gv2=';
/** Practical cross-browser limit for compressed `#gv2=` hash links. */
export const MAX_SAFE_HASH_LENGTH = 8000;
/** Hard upper bound on incoming compressed `#gv2=` strings before decompression. */
export const MAX_DECODE_HASH_LENGTH = 64_000;
/** Hard upper bound on decompressed JSON characters to prevent decompression-bomb DoS. */
export const MAX_DECOMPRESSED_JSON_CHARS = 512_000;

const FORBIDDEN_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function safeJsonReviver(key: string, value: unknown): unknown {
  if (FORBIDDEN_JSON_KEYS.has(key)) {
    return undefined;
  }
  return value;
}

export interface ShareableSetEntry {
  name: string;
  color: string;
  text: string;
}

export interface ShareablePayload {
  v: 2;
  vizMode: VizMode;
  sets: ShareableSetEntry[];
  hygiene: HygieneOptions;
  style: StyleOptions;
  background: { mode: 'size' | 'list'; universeSize: number; exampleId?: string };
  database: DatabaseTarget;
  species: SpeciesId;
}

export interface EncodeShareResult {
  ok: boolean;
  hash?: string;
  url?: string;
  length: number;
  warning?: string;
}

export interface DecodeShareResult {
  found: boolean;
  payload?: {
    vizMode: VizMode;
    sets: GeneSetInput[];
    hygiene: HygieneOptions;
    style: StyleOptions;
    universeSize: number;
    backgroundExampleId?: string;
    database: DatabaseTarget;
    species: SpeciesId;
  };
  error?: string;
}

const VALID_VIZ_MODES: ReadonlySet<VizMode> = new Set([
  'all',
  'venn',
  'euler',
  'upset',
  'heatmap',
]);
const VALID_FONTS: ReadonlySet<FontFamilyOption> = new Set(['sans', 'serif', 'mono']);
const VALID_BACKGROUNDS: ReadonlySet<CanvasBackground> = new Set([
  'white',
  'transparent',
  'dark',
]);
const VALID_DATABASES: ReadonlySet<DatabaseTarget> = new Set([
  'ncbi-gene',
  'ncbi-nucleotide',
  'ensembl',
  'uniprot',
  'genecards',
  'hgnc',
]);
const VALID_SPECIES: ReadonlySet<SpeciesId> = new Set([
  'human',
  'mouse',
  'rat',
  'drosophila',
  'zebrafish',
  'yeast',
]);

export const DEFAULT_SHARE_HYGIENE: HygieneOptions = {
  caseInsensitive: true,
  stripEnsemblVersion: true,
  trimQuotesWhitespace: true,
};

export const DEFAULT_SHARE_STYLE: StyleOptions = {
  title: 'Gene Set Overlap Analysis',
  fontFamily: 'sans',
  titleFontSize: 18,
  labelFontSize: 13,
  strokeWidth: 2,
  fillOpacity: 0.32,
  palette: 'okabe-ito',
  usePatterns: false,
  showCounts: true,
  showPercentages: false,
  showSetTotals: true,
  showSetNames: true,
  background: 'white',
};

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function isValidHexColor(val: unknown): val is string {
  return typeof val === 'string' && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(val.trim());
}

function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/**
 * Runtime schema validator and normalizer for decoded #gv2= JSON payloads.
 * Accepts canonical `text` strings (and also tolerates external `genes: string[]` arrays).
 */
export function validateShareablePayload(raw: unknown): {
  valid: boolean;
  error?: string;
  normalized?: NonNullable<DecodeShareResult['payload']>;
} {
  if (!isRecord(raw)) {
    return { valid: false, error: 'Payload must be a JSON object.' };
  }
  if (raw.v !== 2) {
    return { valid: false, error: 'Unsupported payload version (expected v: 2).' };
  }
  if (!Array.isArray(raw.sets) || raw.sets.length < 2) {
    return { valid: false, error: 'Payload must contain at least 2 gene sets.' };
  }

  const rawStyle = isRecord(raw.style) ? raw.style : {};
  const paletteCandidate = rawStyle.palette;
  const palette: PaletteId =
    typeof paletteCandidate === 'string' && paletteCandidate in PALETTES
      ? (paletteCandidate as PaletteId)
      : 'okabe-ito';

  const sets: GeneSetInput[] = [];
  for (let idx = 0; idx < Math.min(raw.sets.length, 8); idx++) {
    const entry = raw.sets[idx];
    if (!isRecord(entry)) {
      return { valid: false, error: `Set entry at index ${idx} is not an object.` };
    }
    const letter = SET_LETTERS[idx] ?? `S${idx + 1}`;
    const name =
      typeof entry.name === 'string' && entry.name.trim()
        ? entry.name.trim().slice(0, 80)
        : `Set ${letter}`;
    const color = isValidHexColor(entry.color)
      ? entry.color.trim()
      : getPaletteColor(palette, idx);

    let rawText = '';
    if (typeof entry.text === 'string') {
      rawText = entry.text;
    } else if (Array.isArray(entry.genes)) {
      rawText = entry.genes
        .filter((g): g is string => typeof g === 'string' && g.trim().length > 0)
        .join('\n');
    } else {
      return {
        valid: false,
        error: `Set "${name}" must provide a "text" string (or "genes" array).`,
      };
    }

    sets.push({
      id: `set-${idx + 1}`,
      letter,
      name,
      color,
      rawText,
      uploadedText: '',
    });
  }

  const vizMode: VizMode =
    typeof raw.vizMode === 'string' && VALID_VIZ_MODES.has(raw.vizMode as VizMode)
      ? (raw.vizMode as VizMode)
      : 'venn';

  const rawHygiene = isRecord(raw.hygiene) ? raw.hygiene : {};
  const hygiene: HygieneOptions = {
    caseInsensitive:
      typeof rawHygiene.caseInsensitive === 'boolean' ? rawHygiene.caseInsensitive : true,
    stripEnsemblVersion:
      typeof rawHygiene.stripEnsemblVersion === 'boolean'
        ? rawHygiene.stripEnsemblVersion
        : true,
    trimQuotesWhitespace:
      typeof rawHygiene.trimQuotesWhitespace === 'boolean'
        ? rawHygiene.trimQuotesWhitespace
        : true,
  };

  const style: StyleOptions = {
    title:
      typeof rawStyle.title === 'string'
        ? rawStyle.title.slice(0, 120)
        : DEFAULT_SHARE_STYLE.title,
    fontFamily:
      typeof rawStyle.fontFamily === 'string' &&
      VALID_FONTS.has(rawStyle.fontFamily as FontFamilyOption)
        ? (rawStyle.fontFamily as FontFamilyOption)
        : 'sans',
    titleFontSize: clampNumber(rawStyle.titleFontSize, 10, 48, 18),
    labelFontSize: clampNumber(rawStyle.labelFontSize, 8, 32, 13),
    strokeWidth: clampNumber(rawStyle.strokeWidth, 0.5, 8, 2),
    fillOpacity: clampNumber(rawStyle.fillOpacity, 0.08, 0.85, 0.32),
    palette,
    usePatterns: Boolean(rawStyle.usePatterns),
    showCounts: typeof rawStyle.showCounts === 'boolean' ? rawStyle.showCounts : true,
    showPercentages: Boolean(rawStyle.showPercentages),
    showSetTotals:
      typeof rawStyle.showSetTotals === 'boolean' ? rawStyle.showSetTotals : true,
    showSetNames:
      typeof rawStyle.showSetNames === 'boolean' ? rawStyle.showSetNames : true,
    background:
      typeof rawStyle.background === 'string' &&
      VALID_BACKGROUNDS.has(rawStyle.background as CanvasBackground)
        ? (rawStyle.background as CanvasBackground)
        : 'white',
  };

  const rawBg = isRecord(raw.background) ? raw.background : {};
  const universeSize = rawBg.universeSize === undefined ? 20000 : rawBg.universeSize;
  if (typeof universeSize !== 'number' || !Number.isSafeInteger(universeSize) || universeSize < 1) {
    return { valid: false, error: 'Background size must be a positive integer.' };
  }

  const database: DatabaseTarget =
    typeof raw.database === 'string' && VALID_DATABASES.has(raw.database as DatabaseTarget)
      ? (raw.database as DatabaseTarget)
      : 'ncbi-gene';

  const species: SpeciesId =
    typeof raw.species === 'string' && VALID_SPECIES.has(raw.species as SpeciesId)
      ? (raw.species as SpeciesId)
      : 'human';

  return {
    valid: true,
    normalized: {
      vizMode,
      sets,
      hygiene,
      style,
      universeSize,
      backgroundExampleId: typeof rawBg.exampleId === 'string' ? rawBg.exampleId : undefined,
      database,
      species,
    },
  };
}

export function encodeStateToHash(
  state: {
    vizMode: VizMode;
    sets: GeneSetInput[];
    hygiene: HygieneOptions;
    style: StyleOptions;
    background: BackgroundConfig;
    backgroundExampleId?: string;
    database: DatabaseTarget;
    species: SpeciesId;
  },
  baseUrlOverride?: string
): EncodeShareResult {
  const payload: ShareablePayload = {
    v: 2,
    vizMode: state.vizMode,
    sets: state.sets.map((s) => ({
      name: s.name,
      color: s.color,
      text:
        s.rawText && s.uploadedText
          ? `${s.rawText}\n${s.uploadedText}`
          : s.rawText || s.uploadedText,
    })),
    hygiene: state.hygiene,
    style: state.style,
    background: {
      mode: 'size',
      universeSize: state.background.universeSize,
      exampleId: state.backgroundExampleId,
    },
    database: state.database,
    species: state.species,
  };

  try {
    const json = JSON.stringify(payload);
    const compressed = LZString.compressToEncodedURIComponent(json);
    const hash = `${HASH_PREFIX}${compressed}`;

    if (hash.length > MAX_SAFE_HASH_LENGTH) {
      return {
        ok: false,
        hash,
        length: hash.length,
        warning: `Dataset is too large for a URL #hash link (${hash.length.toLocaleString()} characters; practical browser limit is ~${MAX_SAFE_HASH_LENGTH.toLocaleString()}). Export a Binary Matrix (.csv/.xlsx) or share smaller filtered sets instead.`,
      };
    }

    const baseUrl =
      baseUrlOverride ??
      (typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}`
        : GENEVENN_PUBLIC_URL);

    return {
      ok: true,
      hash,
      url: `${baseUrl}${hash}`,
      length: hash.length,
      warning:
        !state.backgroundExampleId && state.background.mode === 'list' && state.background.customListText.trim()
          ? 'Note: Custom background gene lists are excluded from #hash links to keep URLs compact.'
          : undefined,
    };
  } catch {
    return {
      ok: false,
      length: 0,
      warning: 'Could not encode current workspace into a shareable #hash link.',
    };
  }
}

/**
 * Convenience builder for CLI, MCP, and external scripts generating canonical
 * https://genevenn.github.io/#gv2=... deep links from plain gene arrays.
 */
export function buildShareLinkFromSets(options: {
  sets: Array<{ name: string; genes: string[]; color?: string }>;
  vizMode?: VizMode;
  palette?: PaletteId;
  title?: string;
  universeSize?: number;
  hygiene?: Partial<HygieneOptions>;
  database?: DatabaseTarget;
  species?: SpeciesId;
  baseUrl?: string;
}): EncodeShareResult {
  const palette: PaletteId = options.palette ?? 'okabe-ito';
  const sets: GeneSetInput[] = options.sets.slice(0, 8).map((s, idx) => ({
    id: `set-${idx + 1}`,
    letter: SET_LETTERS[idx] ?? `S${idx + 1}`,
    name: s.name.trim() || `Set_${SET_LETTERS[idx] ?? idx + 1}`,
    color: s.color && isValidHexColor(s.color) ? s.color : getPaletteColor(palette, idx),
    rawText: s.genes.join('\n'),
    uploadedText: '',
  }));

  const defaultViz: VizMode =
    options.vizMode ?? (sets.length >= 5 ? 'upset' : 'venn');

  return encodeStateToHash(
    {
      vizMode: defaultViz,
      sets,
      hygiene: {
        ...DEFAULT_SHARE_HYGIENE,
        ...options.hygiene,
      },
      style: {
        ...DEFAULT_SHARE_STYLE,
        palette,
        title: options.title ?? DEFAULT_SHARE_STYLE.title,
      },
      background: {
        mode: 'size',
        universeSize: options.universeSize ?? 20000,
        customListText: '',
      },
      database: options.database ?? 'ncbi-gene',
      species: options.species ?? 'human',
    },
    options.baseUrl ?? GENEVENN_PUBLIC_URL
  );
}

/**
 * Extract the `#gv2=...` fragment from either a bare hash (`#gv2=...`) or full URL.
 */
export function extractHashFromInput(urlOrHash: string): string {
  const trimmed = (urlOrHash || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith(HASH_PREFIX)) return trimmed;
  const idx = trimmed.indexOf(HASH_PREFIX);
  return idx >= 0 ? trimmed.slice(idx) : trimmed;
}

export function decodeStateFromHash(hashOrUrl: string): DecodeShareResult {
  const hashString = extractHashFromInput(hashOrUrl);
  if (!hashString || !hashString.startsWith(HASH_PREFIX)) {
    return { found: false };
  }

  const encoded = hashString.slice(HASH_PREFIX.length).trim();
  if (!encoded) {
    return {
      found: true,
      error: 'The shared #hash link appears empty. Loaded default workspace instead.',
    };
  }
  if (encoded.length > MAX_DECODE_HASH_LENGTH) {
    return {
      found: true,
      error:
        'The shared #hash link exceeds the maximum safe payload length. Loaded default workspace instead.',
    };
  }

  try {
    const decompressed = LZString.decompressFromEncodedURIComponent(encoded);
    if (!decompressed) {
      return {
        found: true,
        error:
          'The shared #hash link is corrupted or truncated. Loaded default workspace instead.',
      };
    }
    if (decompressed.length > MAX_DECOMPRESSED_JSON_CHARS) {
      return {
        found: true,
        error:
          'The shared #hash link decompressed payload exceeds safe size limits. Loaded default workspace instead.',
      };
    }

    const parsed: unknown = JSON.parse(decompressed, safeJsonReviver);
    const check = validateShareablePayload(parsed);
    if (!check.valid || !check.normalized) {
      return {
        found: true,
        error: `The shared #hash link has an unsupported or incomplete format (${check.error ?? 'invalid schema'}). Loaded default workspace instead.`,
      };
    }

    return {
      found: true,
      payload: check.normalized,
    };
  } catch {
    return {
      found: true,
      error:
        'The shared #hash link could not be decoded (corrupted or truncated URL). Loaded default workspace instead.',
    };
  }
}
