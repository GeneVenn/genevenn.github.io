/**
 * @module cli/index
 * GeneVenn 2.0 command-line interface (`genevenn compare | region | link | cite`).
 *
 * Imports the exact core TypeScript modules (`parser`, `stats`, `regionQuery`, `shareLink`,
 * `svgRenderer`, `export`) so Snakemake, Nextflow, and shell pipelines produce identical counts,
 * p-values, FDRs, and figures to the browser app—strictly locally with zero network I/O.
 * Exits non-zero on invalid flags, missing/malformed files, remote URLs, or `N < |union|`.
 */

import fs from 'node:fs';
import path from 'node:path';
import type {
  BackgroundConfig,
  GeneSetInput,
  HygieneOptions,
  OverlapAnalysis,
  PaletteId,
  RegionMode,
} from '../../src/types';
import {
  buildBinaryMatrixCsv,
  buildMultiSetStatsCsv,
  buildPairwiseStatsCsv,
  buildPairwiseStatsTsv,
} from '../../src/utils/export';
import { PALETTES, SET_LETTERS, getPaletteColor } from '../../src/utils/palettes';
import { parseGeneList, parseGeneSetInput } from '../../src/utils/parser';
import {
  CITATION_BIBTEX,
  CITATION_CFF,
  CITATION_TEXT,
  GENEVENN_VERSION,
  queryRegionGenes,
} from '../../src/utils/regionQuery';
import { buildShareLinkFromSets } from '../../src/utils/shareLink';
import {
  computeOverlapAnalysis,
  formatFoldEnrichment,
  formatPValue,
} from '../../src/utils/stats';
import {
  renderStandaloneSvg,
  type StandaloneChartType,
} from '../../src/utils/svgRenderer';
import { assertSafeOutputPath, loadLocalGeneFile } from './fileLoader';

interface ParsedCliArgs {
  command: string;
  positionals: string[];
  flags: Map<string, string | boolean>;
}

const VALUE_FLAGS = new Set([
  'names',
  'bg',
  'format',
  'out',
  'pairwise-csv',
  'multiset-csv',
  'matrix-csv',
  'svg',
  'chart',
  'palette',
  'title',
  'expr',
  'only',
  'mode',
]);

function parseArgs(argv: string[]): ParsedCliArgs {
  const args = [...argv];
  let command = '';
  const positionals: string[] = [];
  const flags = new Map<string, string | boolean>();

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '-h' || arg === '--help') {
      flags.set('help', true);
      continue;
    }
    if (arg === '-v' || arg === '--version') {
      flags.set('version', true);
      continue;
    }
    if (arg.startsWith('--')) {
      const eqIdx = arg.indexOf('=');
      if (eqIdx > 2) {
        const key = arg.slice(2, eqIdx);
        const val = arg.slice(eqIdx + 1);
        flags.set(key, val);
      } else {
        const key = arg.slice(2);
        if (VALUE_FLAGS.has(key)) {
          const next = args[i + 1];
          if (next === undefined || next.startsWith('--')) {
            throw new Error(`Flag --${key} requires a value.`);
          }
          flags.set(key, next);
          i++;
        } else {
          flags.set(key, true);
        }
      }
      continue;
    }

    if (!command) {
      command = arg;
    } else {
      positionals.push(arg);
    }
  }

  return { command, positionals, flags };
}

function getStringFlag(flags: Map<string, string | boolean>, key: string): string | undefined {
  const v = flags.get(key);
  return typeof v === 'string' ? v : undefined;
}

function getBoolFlag(flags: Map<string, string | boolean>, key: string): boolean {
  return flags.get(key) === true;
}

function printHelp(): void {
  const help = `GeneVenn 2.0 CLI (v${GENEVENN_VERSION}) — 100% Local, Zero-Network Set Overlap Analysis

Usage:
  genevenn compare <file1> <file2> [file3 ...] [options]
  genevenn region  <file1> <file2> [file3 ...] (--expr "A&B" | --core | --union | --only A) [options]
  genevenn link    <file1> <file2> [file3 ...] [options]
  genevenn cite    [--format text|bibtex|cff]
  genevenn --help | --version

Compare Options:
  --names A,B,C                 Comma-separated custom set names
  --bg <N|file>                 Background universe integer N (default: 20000) or local gene list file
  --case-sensitive              Preserve case during matching (default: case-insensitive)
  --strip-ensembl               Strip Ensembl version suffixes like .18 (default: enabled; --no-strip-ensembl to disable)
  --format json|csv|tsv|summary Primary output format to stdout or --out (default: summary)
  --out <file>                  Write primary output to a local file instead of stdout
  --pairwise-csv <file>         Write pairwise overlap statistics CSV
  --multiset-csv <file>         Write multi-set exact intersection statistics CSV (inclusive)
  --matrix-csv <file>           Write binary presence/absence matrix CSV
  --svg <file>                  Write standalone accessible publication SVG
  --chart venn|euler|upset|heatmap  SVG diagram type (default: venn for <=4 sets, upset for 5+)
  --palette okabe-ito|nature|cell|viridis|pastel|grayscale  Color palette (default: okabe-ito)
  --title <text>                Custom figure title for SVG / share link
  --share-link                  Include local https://genevenn.github.io/#gv2=... URL

Region Options:
  --expr "A&B"                  Intersection expression (set letters or names, e.g. "A&B", "A&B\\C")
  --core                        Extract genes present in ALL sets
  --union                       Extract all unique genes across all sets
  --only <set>                  Extract genes unique to one set (e.g. --only A)
  --mode exclusive|inclusive    Intersection semantics (default: exclusive)
  --format txt|json             Output format (default: txt)
  --out <file>                  Write output to a local file

Inputs: .txt, .csv, .tsv, .xlsx (local paths only; remote http(s):// URLs are rejected).
`;
  process.stdout.write(help);
}

function writeFileEnsureDir(filePath: string, content: string): string {
  const resolved = assertSafeOutputPath(filePath, 'output file path');
  const dir = path.dirname(resolved);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(resolved, content, 'utf8');
  return resolved;
}

function parseHygiene(flags: Map<string, string | boolean>): HygieneOptions {
  const stripFlag = flags.has('no-strip-ensembl')
    ? false
    : flags.has('strip-ensembl')
    ? true
    : true;
  return {
    caseInsensitive: !getBoolFlag(flags, 'case-sensitive'),
    stripEnsemblVersion: stripFlag,
    trimQuotesWhitespace: true,
  };
}

function parsePalette(flags: Map<string, string | boolean>): PaletteId {
  const raw = (getStringFlag(flags, 'palette') ?? 'okabe-ito').toLowerCase();
  if (!(raw in PALETTES)) {
    throw new Error(
      `Unsupported palette "${raw}". Valid palettes: ${Object.keys(PALETTES).join(', ')}.`
    );
  }
  return raw as PaletteId;
}

function parseChart(flags: Map<string, string | boolean>, setCount: number): StandaloneChartType {
  const raw = getStringFlag(flags, 'chart')?.toLowerCase();
  if (!raw) return setCount >= 5 ? 'upset' : 'venn';
  if (raw === 'venn' || raw === 'euler' || raw === 'upset' || raw === 'heatmap') {
    return raw;
  }
  throw new Error(`Unsupported chart "${raw}". Valid charts: venn, euler, upset, heatmap.`);
}

function loadAnalysisFromArgs(
  positionals: string[],
  flags: Map<string, string | boolean>
): {
  analysis: OverlapAnalysis;
  hygiene: HygieneOptions;
  palette: PaletteId;
} {
  if (positionals.length < 2) {
    throw new Error('At least 2 input gene list files are required.');
  }
  if (positionals.length > 8) {
    throw new Error('A maximum of 8 gene sets is supported per comparison.');
  }

  const hygiene = parseHygiene(flags);
  const palette = parsePalette(flags);
  const customNames = getStringFlag(flags, 'names')
    ?.split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const loadedFiles = positionals.map((p) => loadLocalGeneFile(p));
  const inputs: GeneSetInput[] = loadedFiles.map((lf, idx) => ({
    id: `set-${idx + 1}`,
    letter: SET_LETTERS[idx] ?? `S${idx + 1}`,
    name: customNames?.[idx] || lf.defaultSetName,
    color: getPaletteColor(palette, idx),
    rawText: lf.rawText,
    uploadedText: '',
  }));

  const parsedSets = inputs.map((inp) => parseGeneSetInput(inp, hygiene));
  for (const s of parsedSets) {
    if (s.uniqueCount === 0) {
      throw new Error(`Input set "${s.name}" contains 0 valid genes after parsing.`);
    }
  }

  // Parse background (--bg <N|file>)
  const bgRaw = getStringFlag(flags, 'bg');
  let bgConfig: BackgroundConfig = {
    mode: 'size',
    universeSize: 20000,
    customListText: '',
  };

  if (bgRaw !== undefined) {
    if (/^\d+$/.test(bgRaw.trim())) {
      const n = Number(bgRaw.trim());
      if (!Number.isInteger(n) || n < 1) {
        throw new Error(`Invalid background size --bg "${bgRaw}". Expected a positive integer.`);
      }
      bgConfig = { mode: 'size', universeSize: n, customListText: '' };
    } else if (/^-?\d+(\.\d+)?$/.test(bgRaw.trim())) {
      throw new Error(`Invalid background size --bg "${bgRaw}". Expected a positive integer.`);
    } else {
      const bgFile = loadLocalGeneFile(bgRaw);
      const parsedBg = parseGeneList(bgFile.rawText, hygiene);
      if (parsedBg.uniqueCount === 0) {
        throw new Error(`Background file "${bgRaw}" contains 0 valid genes.`);
      }
      bgConfig = {
        mode: 'list',
        universeSize: parsedBg.uniqueCount,
        customListText: bgFile.rawText,
        customFileName: bgFile.fileName,
      };
    }
  }

  const analysis = computeOverlapAnalysis(parsedSets, bgConfig, hygiene);

  if (!analysis.background.isValid && analysis.background.declaredN < analysis.background.unionCount) {
    throw new Error(
      `Invalid background universe N=${analysis.background.declaredN}: background size must be >= union size (${analysis.background.unionCount}).`
    );
  }

  if (!analysis.background.isValid) {
    throw new Error(analysis.background.warning ?? 'Invalid background.');
  }

  return { analysis, hygiene, palette };
}

function buildCompareJsonObject(
  analysis: OverlapAnalysis,
  shareLinkUrl?: string,
  shareLinkWarning?: string
) {
  const bestPair =
    analysis.pairwise.length > 0
      ? [...analysis.pairwise].sort(
          (a, b) => b.jaccard - a.jaccard || (a.pValue ?? 1) - (b.pValue ?? 1)
        )[0]
      : null;

  return {
    tool: 'GeneVenn 2.0',
    version: GENEVENN_VERSION,
    kpis: {
      setCount: analysis.sets.length,
      unionCount: analysis.unionKeys.length,
      coreCount: analysis.coreKeys.length,
      backgroundN: analysis.background.effectiveN,
      highestJaccardPair: bestPair
        ? {
            pair: `${bestPair.nameA} ∩ ${bestPair.nameB}`,
            sharedCount: bestPair.sharedCount,
            jaccard: bestPair.jaccard,
            overlapCoeff: bestPair.overlapCoeff,
            foldEnrichment: bestPair.foldEnrichment,
            pValue: bestPair.pValue,
            fdr: bestPair.fdr,
          }
        : null,
    },
    sets: analysis.sets.map((s) => ({
      letter: s.letter,
      name: s.name,
      color: s.color,
      rawCount: s.rawCount,
      uniqueCount: s.uniqueCount,
      duplicatesRemoved: s.duplicatesRemoved,
    })),
    regions: analysis.regions.map((r) => ({
      mask: r.mask,
      expression: r.expression,
      label: r.label,
      exclusiveCount: r.exclusiveCount,
      inclusiveCount: r.inclusiveCount,
      exclusivePctUnion: r.exclusivePctUnion,
      inclusivePctUnion: r.inclusivePctUnion,
    })),
    pairwise: analysis.pairwise,
    multiSetInclusive: analysis.multiSetInclusive,
    multiSetExclusive: analysis.multiSetExclusive,
    ...(shareLinkUrl !== undefined ? { shareLink: shareLinkUrl } : {}),
    ...(shareLinkWarning !== undefined ? { shareLinkWarning } : {}),
  };
}

function formatSummaryText(
  analysis: OverlapAnalysis,
  shareLinkUrl?: string,
  shareLinkWarning?: string
): string {
  const lines: string[] = [];
  lines.push(`GeneVenn 2.0 Overlap Summary (${analysis.sets.length} sets, N = ${analysis.background.effectiveN.toLocaleString('en-US')})`);
  lines.push(`Union: ${analysis.unionKeys.length} | Core (all sets): ${analysis.coreKeys.length}`);
  lines.push('');
  lines.push('Sets:');
  for (const s of analysis.sets) {
    lines.push(
      `  ${s.letter}: ${s.name} — ${s.uniqueCount} unique (${s.duplicatesRemoved} duplicates removed)`
    );
  }
  lines.push('');
  lines.push('Pairwise Overlap Statistics:');
  for (const p of analysis.pairwise) {
    lines.push(
      `  ${p.letterA}∩${p.letterB} (${p.nameA} vs ${p.nameB}): shared=${p.sharedCount}, Jaccard=${p.jaccard.toFixed(4)}, Overlap=${p.overlapCoeff.toFixed(4)}, FE=${formatFoldEnrichment(p.foldEnrichment)}, p=${formatPValue(p.pValue)}, FDR=${formatPValue(p.fdr)}`
    );
  }
  if (analysis.sets.length >= 3) {
    lines.push('');
    lines.push('Multi-Set Exact Intersections (Inclusive):');
    for (const m of analysis.multiSetInclusive) {
      lines.push(
        `  ${m.expression}: obs=${m.observed}, exp=${m.expected.toFixed(2)}, FE=${formatFoldEnrichment(m.foldEnrichment)}, p=${formatPValue(m.pValue)}, FDR=${formatPValue(m.fdr)}`
      );
    }
  }
  if (shareLinkUrl) {
    lines.push('');
    lines.push(`Share #Link: ${shareLinkUrl}`);
  }
  if (shareLinkWarning) {
    lines.push(`Warning: ${shareLinkWarning}`);
  }
  return `${lines.join('\n')}\n`;
}

function handleCompare(positionals: string[], flags: Map<string, string | boolean>): void {
  const { analysis, hygiene, palette } = loadAnalysisFromArgs(positionals, flags);
  const format = (getStringFlag(flags, 'format') ?? 'summary').toLowerCase();
  if (!['json', 'csv', 'tsv', 'summary'].includes(format)) {
    throw new Error(`Unsupported --format "${format}". Expected json, csv, tsv, or summary.`);
  }

  const chart = parseChart(flags, analysis.sets.length);
  const title = getStringFlag(flags, 'title') ?? 'GeneVenn 2.0 Overlap Analysis';

  // Optional side-effect file exports
  const pairwiseCsvPath = getStringFlag(flags, 'pairwise-csv');
  if (pairwiseCsvPath) {
    writeFileEnsureDir(
      pairwiseCsvPath,
      buildPairwiseStatsCsv(analysis.pairwise, analysis.background.effectiveN)
    );
  }

  const multisetCsvPath = getStringFlag(flags, 'multiset-csv');
  if (multisetCsvPath) {
    writeFileEnsureDir(
      multisetCsvPath,
      buildMultiSetStatsCsv(
        analysis.multiSetInclusive,
        'inclusive',
        analysis.background.effectiveN
      )
    );
  }

  const matrixCsvPath = getStringFlag(flags, 'matrix-csv');
  if (matrixCsvPath) {
    writeFileEnsureDir(matrixCsvPath, buildBinaryMatrixCsv(analysis));
  }

  const svgPath = getStringFlag(flags, 'svg');
  if (svgPath) {
    const svg = renderStandaloneSvg(analysis, {
      chart,
      palette,
      title,
      background: 'white',
    });
    writeFileEnsureDir(svgPath, svg);
  }

  let shareLinkUrl: string | undefined;
  let shareLinkWarning: string | undefined;
  if (getBoolFlag(flags, 'share-link')) {
    const linkRes = buildShareLinkFromSets({
      sets: analysis.sets.map((s) => ({ name: s.name, genes: s.genes, color: s.color })),
      vizMode: chart,
      palette,
      title,
      universeSize: analysis.background.effectiveN,
      hygiene,
    });
    shareLinkUrl = linkRes.url;
    shareLinkWarning = linkRes.warning;
  }

  let output = '';
  if (format === 'json') {
    output = `${JSON.stringify(buildCompareJsonObject(analysis, shareLinkUrl, shareLinkWarning), null, 2)}\n`;
  } else if (format === 'csv') {
    output = `${buildPairwiseStatsCsv(analysis.pairwise, analysis.background.effectiveN)}\n`;
  } else if (format === 'tsv') {
    output = `${buildPairwiseStatsTsv(analysis.pairwise, analysis.background.effectiveN)}\n`;
  } else {
    output = formatSummaryText(analysis, shareLinkUrl, shareLinkWarning);
  }

  const outPath = getStringFlag(flags, 'out');
  if (outPath) {
    writeFileEnsureDir(outPath, output);
  } else {
    process.stdout.write(output);
  }
}

function handleRegion(positionals: string[], flags: Map<string, string | boolean>): void {
  const { analysis } = loadAnalysisFromArgs(positionals, flags);

  const isCore = getBoolFlag(flags, 'core');
  const isUnion = getBoolFlag(flags, 'union');
  const onlyTarget = getStringFlag(flags, 'only');
  const exprTarget = getStringFlag(flags, 'expr');

  const chosenCount = [isCore, isUnion, Boolean(onlyTarget), Boolean(exprTarget)].filter(Boolean).length;
  if (chosenCount !== 1) {
    throw new Error('Specify exactly one selector: --core, --union, --only <set>, or --expr "<expr>".');
  }

  const rawMode = (getStringFlag(flags, 'mode') ?? 'exclusive').toLowerCase();
  if (rawMode !== 'exclusive' && rawMode !== 'inclusive') {
    throw new Error(`Invalid --mode "${rawMode}". Expected exclusive or inclusive.`);
  }
  const mode = rawMode as RegionMode;

  const format = (getStringFlag(flags, 'format') ?? 'txt').toLowerCase();
  if (format !== 'txt' && format !== 'json') {
    throw new Error(`Invalid --format "${format}" for region command. Expected txt or json.`);
  }

  const result = queryRegionGenes(analysis, {
    kind: isCore ? 'core' : isUnion ? 'union' : onlyTarget ? 'only' : 'expr',
    target: onlyTarget ?? exprTarget,
    mode,
  });

  if (!result.ok) {
    throw new Error(result.error ?? 'Region query failed.');
  }

  const output =
    format === 'json'
      ? `${JSON.stringify(result, null, 2)}\n`
      : result.genes.length > 0
      ? `${result.genes.join('\n')}\n`
      : '';

  const outPath = getStringFlag(flags, 'out');
  if (outPath) {
    writeFileEnsureDir(outPath, output);
  } else {
    process.stdout.write(output);
  }
}

function handleLink(positionals: string[], flags: Map<string, string | boolean>): void {
  const { analysis, hygiene, palette } = loadAnalysisFromArgs(positionals, flags);
  const chart = parseChart(flags, analysis.sets.length);
  const title = getStringFlag(flags, 'title') ?? 'GeneVenn 2.0 Overlap Analysis';

  const res = buildShareLinkFromSets({
    sets: analysis.sets.map((s) => ({ name: s.name, genes: s.genes, color: s.color })),
    vizMode: chart,
    palette,
    title,
    universeSize: analysis.background.effectiveN,
    hygiene,
  });

  if (!res.ok || !res.url) {
    process.stderr.write(`Warning: ${res.warning ?? 'Dataset exceeds practical URL hash limit.'}\n`);
    process.exitCode = 1;
    return;
  }

  if (res.warning) {
    process.stderr.write(`Warning: ${res.warning}\n`);
  }
  const outPath = getStringFlag(flags, 'out');
  const output = `${res.url}\n`;
  if (outPath) {
    writeFileEnsureDir(outPath, output);
  } else {
    process.stdout.write(output);
  }
}

function handleCite(flags: Map<string, string | boolean>): void {
  const format = (getStringFlag(flags, 'format') ?? 'text').toLowerCase();
  if (format === 'text') {
    process.stdout.write(`${CITATION_TEXT}\n`);
  } else if (format === 'bibtex') {
    process.stdout.write(`${CITATION_BIBTEX}\n`);
  } else if (format === 'cff') {
    process.stdout.write(`${CITATION_CFF}\n`);
  } else {
    throw new Error(`Invalid --format "${format}" for cite command. Expected text, bibtex, or cff.`);
  }
}

function main(): void {
  try {
    const parsed = parseArgs(process.argv.slice(2));
    if (getBoolFlag(parsed.flags, 'version')) {
      process.stdout.write(`genevenn ${GENEVENN_VERSION}\n`);
      return;
    }
    if (getBoolFlag(parsed.flags, 'help') || !parsed.command || parsed.command === 'help') {
      printHelp();
      return;
    }

    switch (parsed.command) {
      case 'compare':
        handleCompare(parsed.positionals, parsed.flags);
        break;
      case 'region':
        handleRegion(parsed.positionals, parsed.flags);
        break;
      case 'link':
        handleLink(parsed.positionals, parsed.flags);
        break;
      case 'cite':
        handleCite(parsed.flags);
        break;
      default:
        throw new Error(`Unknown command "${parsed.command}". Run "genevenn --help" for usage.`);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    process.stderr.write(`Error: ${message}\n`);
    process.exitCode = 1;
  }
}

main();
