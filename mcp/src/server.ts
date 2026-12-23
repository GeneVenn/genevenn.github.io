/**
 * @module mcp/server
 * Local Model Context Protocol (MCP) server exposing GeneVenn 2.0's core overlap engine over
 * `stdio` JSON-RPC (`genevenn_compare_sets`, `genevenn_get_region_genes`, `genevenn_render_svg`,
 * `genevenn_build_share_link`, `genevenn_cite`).
 *
 * Protocol & privacy invariants:
 * - Never write diagnostic output to `stdout`; `StdioServerTransport` owns `stdout` exclusively
 *   for JSON-RPC framing (fatal diagnostics go to `stderr` only).
 * - All file paths pass through `assertSafeLocalPath`, rejecting remote URLs so the server stays
 *   strictly local with zero outbound network access.
 */

import fs from 'node:fs';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import type {
  BackgroundConfig,
  CanvasBackground,
  GeneSetInput,
  HygieneOptions,
  OverlapAnalysis,
  PaletteId,
  RegionMode,
  VizMode,
} from '../../src/types';
import { PALETTES, SET_LETTERS, getPaletteColor } from '../../src/utils/palettes';
import { parseGeneList, parseGeneSetInput } from '../../src/utils/parser';
import {
  CITATION_BIBTEX,
  CITATION_CFF,
  CITATION_TEXT,
  GENEVENN_VERSION,
  PRIVACY_NOTICE,
  STATISTICAL_FORMULAS,
  queryRegionGenes,
} from '../../src/utils/regionQuery';
import { buildShareLinkFromSets } from '../../src/utils/shareLink';
import { computeOverlapAnalysis } from '../../src/utils/stats';
import {
  renderStandaloneSvg,
  type StandaloneChartType,
} from '../../src/utils/svgRenderer';
import { assertSafeOutputPath, loadLocalGeneFile } from '../../cli/src/fileLoader';

const MAX_GENES_PER_SET = 200_000;
const MAX_SETS = 8;

const setEntrySchema = z.object({
  name: z.string().min(1).max(120).describe('Display name for this gene set'),
  genes: z
    .union([z.array(z.string()), z.string()])
    .optional()
    .describe('Gene identifiers as an array of strings or delimited text'),
  filePath: z
    .string()
    .optional()
    .describe('Local file path (.txt, .csv, .tsv, .xlsx). Remote URLs are rejected.'),
  color: z.string().optional().describe('Optional hex color override (e.g. #0072B2)'),
});

const hygieneSchema = z
  .object({
    caseInsensitive: z.boolean().optional().describe('Case-insensitive matching (default: true)'),
    stripEnsemblVersion: z
      .boolean()
      .optional()
      .describe('Strip Ensembl version suffixes like .18 (default: true)'),
    trimQuotesWhitespace: z
      .boolean()
      .optional()
      .describe('Trim surrounding whitespace and quotes (default: true)'),
  })
  .optional();

type RawSetEntry = z.infer<typeof setEntrySchema>;
type RawHygiene = z.infer<typeof hygieneSchema>;

function makeJsonResponse(data: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
}

function makeErrorResponse(message: string) {
  return {
    isError: true as const,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify({ error: message }, null, 2),
      },
    ],
  };
}

function resolveHygiene(raw?: RawHygiene): HygieneOptions {
  return {
    caseInsensitive: raw?.caseInsensitive ?? true,
    stripEnsemblVersion: raw?.stripEnsemblVersion ?? true,
    trimQuotesWhitespace: raw?.trimQuotesWhitespace ?? true,
  };
}

function buildAnalysisFromMcpInputs(params: {
  sets: RawSetEntry[];
  hygiene?: RawHygiene;
  backgroundSize?: number;
  backgroundGenes?: string[] | string;
  backgroundFilePath?: string;
  palette?: PaletteId;
}): { analysis: OverlapAnalysis; hygiene: HygieneOptions } {
  if (!Array.isArray(params.sets) || params.sets.length < 2) {
    throw new Error('At least 2 gene sets are required for overlap analysis.');
  }
  if (params.sets.length > MAX_SETS) {
    throw new Error(`Maximum of ${MAX_SETS} gene sets supported per comparison.`);
  }

  const hygiene = resolveHygiene(params.hygiene);
  const palette: PaletteId =
    params.palette && params.palette in PALETTES ? params.palette : 'okabe-ito';

  const geneSetInputs: GeneSetInput[] = params.sets.map((entry, idx) => {
    let rawText = '';
    let uploadedText = '';

    if (entry.filePath !== undefined && entry.filePath.trim().length > 0) {
      const loaded = loadLocalGeneFile(entry.filePath);
      uploadedText = loaded.rawText;
    }

    if (entry.genes !== undefined) {
      if (Array.isArray(entry.genes)) {
        if (entry.genes.length > MAX_GENES_PER_SET) {
          throw new Error(
            `Set "${entry.name}" exceeds maximum allowed gene count (${MAX_GENES_PER_SET.toLocaleString('en-US')}).`
          );
        }
        rawText = entry.genes.join('\n');
      } else {
        rawText = entry.genes;
      }
    }

    if (!rawText.trim() && !uploadedText.trim()) {
      throw new Error(
        `Set "${entry.name}" must supply either non-empty "genes" or a valid local "filePath".`
      );
    }

    return {
      id: `set-${idx + 1}`,
      letter: SET_LETTERS[idx] ?? `S${idx + 1}`,
      name: entry.name.trim() || `Set_${SET_LETTERS[idx] ?? idx + 1}`,
      color:
        entry.color && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(entry.color.trim())
          ? entry.color.trim()
          : getPaletteColor(palette, idx),
      rawText,
      uploadedText,
    };
  });

  const parsedSets = geneSetInputs.map((inp) => parseGeneSetInput(inp, hygiene));
  for (const s of parsedSets) {
    if (s.uniqueCount === 0) {
      throw new Error(`Set "${s.name}" contains 0 valid genes after parsing.`);
    }
    if (s.uniqueCount > MAX_GENES_PER_SET) {
      throw new Error(
        `Set "${s.name}" exceeds maximum allowed unique gene count (${MAX_GENES_PER_SET.toLocaleString('en-US')}).`
      );
    }
  }

  let bgConfig: BackgroundConfig = {
    mode: 'size',
    universeSize: 20000,
    customListText: '',
  };

  if (params.backgroundFilePath !== undefined) {
    if (!params.backgroundFilePath.trim()) throw new Error('Background file path cannot be empty.');
    const loadedBg = loadLocalGeneFile(params.backgroundFilePath);
    const parsedBg = parseGeneList(loadedBg.rawText, hygiene);
    if (parsedBg.uniqueCount === 0) {
      throw new Error(`Background file "${params.backgroundFilePath}" contains 0 valid genes.`);
    }
    bgConfig = {
      mode: 'list',
      universeSize: parsedBg.uniqueCount,
      customListText: loadedBg.rawText,
      customFileName: loadedBg.fileName,
    };
  } else if (params.backgroundGenes !== undefined) {
    const bgText = Array.isArray(params.backgroundGenes)
      ? params.backgroundGenes.join('\n')
      : params.backgroundGenes;
    const parsedBg = parseGeneList(bgText, hygiene);
    if (parsedBg.uniqueCount === 0) {
      throw new Error('Provided backgroundGenes contains 0 valid genes.');
    }
    bgConfig = {
      mode: 'list',
      universeSize: parsedBg.uniqueCount,
      customListText: bgText,
    };
  } else if (params.backgroundSize !== undefined) {
    if (!Number.isInteger(params.backgroundSize) || params.backgroundSize < 1) {
      throw new Error(
        `Invalid backgroundSize (${params.backgroundSize}). Must be a positive integer.`
      );
    }
    bgConfig = {
      mode: 'size',
      universeSize: params.backgroundSize,
      customListText: '',
    };
  }

  const analysis = computeOverlapAnalysis(parsedSets, bgConfig, hygiene);

  if (!analysis.background.isValid && analysis.background.declaredN < analysis.background.unionCount) {
    throw new Error(
      `Invalid background size N=${analysis.background.declaredN}: must be >= observed union size (${analysis.background.unionCount}).`
    );
  }

  if (!analysis.background.isValid) {
    throw new Error(analysis.background.warning ?? 'Invalid background.');
  }

  return { analysis, hygiene };
}

const server = new McpServer({
  name: 'genevenn-mcp',
  version: GENEVENN_VERSION,
});

// Tool 1: genevenn_compare_sets
server.registerTool(
  'genevenn_compare_sets',
  {
    title: 'Compare Gene Sets (Exact Overlap Statistics)',
    description:
      'Compare 2 to 8 named gene sets (inline arrays/text or local .txt/.csv/.tsv/.xlsx files) locally with exact log-space Hypergeometric, SuperExactTest-style multi-set exact, Jaccard, Overlap Coefficient, Fold Enrichment, and Benjamini-Hochberg FDR statistics.',
    inputSchema: {
      sets: z
        .array(setEntrySchema)
        .min(2)
        .max(MAX_SETS)
        .describe('Array of 2 to 8 named gene sets (inline genes or local file paths)'),
      hygiene: hygieneSchema,
      backgroundSize: z
        .number()
        .int()
        .positive()
        .optional()
        .describe('Background universe size N (default: 20000; must be >= union size)'),
      backgroundGenes: z
        .union([z.array(z.string()), z.string()])
        .optional()
        .describe('Optional explicit background universe gene list'),
      backgroundFilePath: z
        .string()
        .optional()
        .describe('Optional local file path for custom background gene universe (no URLs)'),
    },
  },
  async (args) => {
    try {
      const { analysis } = buildAnalysisFromMcpInputs(args);
      const bestPair =
        analysis.pairwise.length > 0
          ? [...analysis.pairwise].sort(
              (a, b) => b.jaccard - a.jaccard || (a.pValue ?? 1) - (b.pValue ?? 1)
            )[0]
          : null;

      return makeJsonResponse({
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
      });
    } catch (err) {
      return makeErrorResponse(err instanceof Error ? err.message : String(err));
    }
  }
);

// Tool 2: genevenn_get_region_genes
server.registerTool(
  'genevenn_get_region_genes',
  {
    title: 'Get Exact Genes in an Overlap Region',
    description:
      'Extract exact gene identifiers and summary statistics for any requested overlap region: core (all sets), union (all unique genes), only (unique to one set), or an explicit intersection expression (e.g., "A&B" or "Breast_Tumor_DEGs & Lung_Tumor_DEGs") in exclusive or inclusive mode.',
    inputSchema: {
      sets: z.array(setEntrySchema).min(2).max(MAX_SETS),
      region: z
        .enum(['core', 'union', 'only', 'expr'])
        .describe('Region selector type: core, union, only, or expr'),
      target: z
        .string()
        .optional()
        .describe('Set letter/name for "only", or intersection expression (e.g. "A&B") for "expr"'),
      mode: z
        .enum(['exclusive', 'inclusive'])
        .optional()
        .describe('Exclusive (A ∩ B \\ C) or inclusive (A ∩ B) semantics (default: exclusive)'),
      hygiene: hygieneSchema,
      backgroundSize: z.number().int().positive().optional(),
      backgroundGenes: z.union([z.array(z.string()), z.string()]).optional(),
      backgroundFilePath: z.string().optional(),
    },
  },
  async (args) => {
    try {
      const { analysis } = buildAnalysisFromMcpInputs(args);
      const res = queryRegionGenes(analysis, {
        kind: args.region,
        target: args.target,
        mode: (args.mode ?? 'exclusive') as RegionMode,
      });
      if (!res.ok) {
        return makeErrorResponse(res.error ?? 'Could not resolve requested region.');
      }
      return makeJsonResponse(res);
    } catch (err) {
      return makeErrorResponse(err instanceof Error ? err.message : String(err));
    }
  }
);

// Tool 3: genevenn_render_svg
server.registerTool(
  'genevenn_render_svg',
  {
    title: 'Render Standalone Accessible Publication SVG',
    description:
      'Generate a standalone accessible publication-grade SVG diagram (venn, euler, upset, or heatmap) with colorblind-safe Okabe-Ito defaults, role="img", <title>, <desc>, and strict XML escaping. Optionally save to a local file path.',
    inputSchema: {
      sets: z.array(setEntrySchema).min(2).max(MAX_SETS),
      chart: z
        .enum(['venn', 'euler', 'upset', 'heatmap'])
        .optional()
        .describe('Chart type (default: venn for <=4 sets, upset for 5+ sets)'),
      palette: z
        .enum(['okabe-ito', 'nature', 'cell', 'viridis', 'pastel', 'grayscale'])
        .optional()
        .describe('Color palette (default: okabe-ito)'),
      title: z.string().max(120).optional().describe('Figure title'),
      background: z
        .enum(['white', 'transparent', 'dark'])
        .optional()
        .describe('Figure background (default: white)'),
      showPercentages: z.boolean().optional(),
      heatmapMetric: z.enum(['jaccard', 'overlap', 'shared']).optional(),
      heatmapClustered: z.boolean().optional(),
      hygiene: hygieneSchema,
      savePath: z
        .string()
        .optional()
        .describe('Optional local file path to save the SVG (remote URLs rejected)'),
    },
  },
  async (args) => {
    try {
      const palette: PaletteId = args.palette ?? 'okabe-ito';
      const { analysis } = buildAnalysisFromMcpInputs({
        sets: args.sets,
        hygiene: args.hygiene,
        palette,
      });
      const chart: StandaloneChartType =
        args.chart ?? (analysis.sets.length >= 5 ? 'upset' : 'venn');

      const svg = renderStandaloneSvg(analysis, {
        chart,
        palette,
        title: args.title ?? 'GeneVenn 2.0 Overlap Analysis',
        background: (args.background ?? 'white') as CanvasBackground,
        showPercentages: args.showPercentages,
        heatmapMetric: args.heatmapMetric,
        heatmapClustered: args.heatmapClustered,
      });

      let savedPath: string | undefined;
      if (args.savePath && args.savePath.trim()) {
        const safeOut = assertSafeOutputPath(args.savePath, 'savePath');
        const dir = path.dirname(safeOut);
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }
        fs.writeFileSync(safeOut, svg, 'utf8');
        savedPath = safeOut;
      }

      return makeJsonResponse({
        chart,
        palette,
        bytes: Buffer.byteLength(svg, 'utf8'),
        ...(savedPath ? { savedPath } : {}),
        svg,
      });
    } catch (err) {
      return makeErrorResponse(err instanceof Error ? err.message : String(err));
    }
  }
);

// Tool 4: genevenn_build_share_link
server.registerTool(
  'genevenn_build_share_link',
  {
    title: 'Build Privacy-Preserving #hash Share Link',
    description:
      'Encode 2 to 8 gene sets into a local https://genevenn.github.io/#gv2=... URL fragment (never transmitted to any server). Includes a warning if the compressed URL exceeds ~8,000 characters.',
    inputSchema: {
      sets: z.array(setEntrySchema).min(2).max(MAX_SETS),
      vizMode: z.enum(['all', 'venn', 'euler', 'upset', 'heatmap']).optional(),
      palette: z
        .enum(['okabe-ito', 'nature', 'cell', 'viridis', 'pastel', 'grayscale'])
        .optional(),
      title: z.string().max(120).optional(),
      universeSize: z.number().int().positive().optional(),
      hygiene: hygieneSchema,
    },
  },
  async (args) => {
    try {
      const palette: PaletteId = args.palette ?? 'okabe-ito';
      const { analysis, hygiene } = buildAnalysisFromMcpInputs({
        sets: args.sets,
        hygiene: args.hygiene,
        backgroundSize: args.universeSize,
        palette,
      });

      const res = buildShareLinkFromSets({
        sets: analysis.sets.map((s) => ({
          name: s.name,
          genes: s.genes,
          color: s.color,
        })),
        vizMode: args.vizMode as VizMode | undefined,
        palette,
        title: args.title,
        universeSize: analysis.background.effectiveN,
        hygiene,
      });

      return makeJsonResponse({
        ok: res.ok,
        url: res.url ?? null,
        hashLength: res.length,
        warning: res.warning ?? null,
      });
    } catch (err) {
      return makeErrorResponse(err instanceof Error ? err.message : String(err));
    }
  }
);

// Tool 5: genevenn_cite
server.registerTool(
  'genevenn_cite',
  {
    title: 'Cite GeneVenn 2.0 & Retrieve Exact Statistical Formulas',
    description:
      'Returns plain-text citations (original 2007 Bioinformation paper + GeneVenn 2.0), BibTeX, CITATION.cff snippet, exact log-space statistical formulas, and the zero-network privacy notice.',
    inputSchema: {},
  },
  async () => {
    return makeJsonResponse({
      version: GENEVENN_VERSION,
      citationText: CITATION_TEXT,
      bibtex: CITATION_BIBTEX,
      cff: CITATION_CFF,
      formulas: STATISTICAL_FORMULAS,
      privacyNotice: PRIVACY_NOTICE,
    });
  }
);

async function runServer(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

runServer().catch((err) => {
  console.error('Fatal GeneVenn MCP server error:', err);
  process.exit(1);
});
