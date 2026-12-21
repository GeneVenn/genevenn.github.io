/**
 * Gene list tokenization, identifier normalization, tabular DEG parsing, and XML escaping.
 *
 * Shared across the browser UI, local CLI, and stdio MCP server so identical cleaning rules
 * (case folding, Ensembl `.version` stripping, quote trimming, delimiter handling) apply everywhere.
 * Runs 100% locally with zero network requests.
 */
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import type { GeneSetInput, HygieneOptions, ParsedGeneSet } from '../types';

/**
 * Matches Ensembl stable IDs with trailing release version suffixes
 * (e.g. `ENSG00000141510.18`, `ENSMUSG00000059552.12`, `ENST00000269305.9`).
 */
const ENSEMBL_VERSION_REGEX = /^(ENS[A-Z]{0,6}[GTPRE]\d{6,})\.\d+$/i;

/**
 * Normalize a single gene token according to active hygiene rules while preserving
 * valid punctuation inside symbols (e.g. `HLA-A`, `BRCA1/2`, `NKX2-1`).
 */
export function cleanGeneToken(token: string, options: HygieneOptions): string {
  let cleaned = token;
  if (options.trimQuotesWhitespace) {
    cleaned = cleaned.trim();
    // Strip surrounding single/double quotes (including repeated CSV quotes)
    while (
      cleaned.length >= 2 &&
      ((cleaned.startsWith('"') && cleaned.endsWith('"')) ||
        (cleaned.startsWith("'") && cleaned.endsWith("'")))
    ) {
      cleaned = cleaned.slice(1, -1).trim();
    }
  } else {
    cleaned = cleaned.trim();
  }

  if (!cleaned) return '';

  if (options.stripEnsemblVersion) {
    const match = cleaned.match(ENSEMBL_VERSION_REGEX);
    if (match) {
      cleaned = match[1];
    }
  }

  return cleaned;
}

/**
 * Split raw gene list text with automatic delimiter detection:
 * supports newlines (\n, \r\n), tabs, commas, semicolons, and whitespace.
 * Preserves special symbols like HLA-A, NKX2-1, MIR1-1, TRNA-ALA, BRCA1/2, Unicode.
 */
export function tokenizeGeneText(rawText: string): string[] {
  if (!rawText || !rawText.trim()) return [];

  // Normalize line endings and split across newlines, tabs, commas, semicolons, and whitespace
  const normalized = rawText.replace(/\r\n?/g, '\n');
  const tokens: string[] = [];

  // Handle quoted tokens gracefully while splitting on standard delimiters
  const lines = normalized.split('\n');
  for (const line of lines) {
    const trimmedLine = line.trim();
    if (!trimmedLine) continue;

    // Split by comma, semicolon, tab, or runs of whitespace outside quotes
    let current = '';
    let inQuotes: '"' | "'" | null = null;
    for (let i = 0; i < trimmedLine.length; i++) {
      const ch = trimmedLine[i];
      if (inQuotes) {
        if (ch === inQuotes) {
          inQuotes = null;
          current += ch;
        } else {
          current += ch;
        }
      } else if (ch === '"' || ch === "'") {
        inQuotes = ch;
        current += ch;
      } else if (ch === ',' || ch === ';' || ch === '\t' || ch === ' ') {
        if (current.length > 0) {
          tokens.push(current);
          current = '';
        }
      } else {
        current += ch;
      }
    }
    if (current.length > 0) {
      tokens.push(current);
    }
  }

  return tokens;
}

/**
 * Parse and deduplicate one or more text sources (automatically merging textarea + uploaded file text).
 */
export function parseGeneList(
  rawText: string,
  options: HygieneOptions,
  uploadedText = ''
): {
  rawCount: number;
  uniqueCount: number;
  duplicatesRemoved: number;
  geneMap: Map<string, string>;
  keys: string[];
  genes: string[];
} {
  const combined =
    rawText && uploadedText
      ? `${rawText}\n${uploadedText}`
      : rawText || uploadedText || '';

  const rawTokens = tokenizeGeneText(combined);
  const geneMap = new Map<string, string>();
  let rawCount = 0;

  for (const rawToken of rawTokens) {
    const cleaned = cleanGeneToken(rawToken, options);
    if (!cleaned) continue;
    rawCount++;
    const key = options.caseInsensitive ? cleaned.toUpperCase() : cleaned;
    if (!geneMap.has(key)) {
      geneMap.set(key, cleaned);
    }
  }

  const keys = Array.from(geneMap.keys()).sort((a, b) => a.localeCompare(b));
  const genes = keys.map((k) => geneMap.get(k)!);
  const uniqueCount = keys.length;
  const duplicatesRemoved = Math.max(0, rawCount - uniqueCount);

  return {
    rawCount,
    uniqueCount,
    duplicatesRemoved,
    geneMap,
    keys,
    genes,
  };
}

/** Parse a `GeneSetInput` card (merging pasted and uploaded text) into a deduplicated `ParsedGeneSet`. */
export function parseGeneSetInput(
  input: GeneSetInput,
  options: HygieneOptions
): ParsedGeneSet {
  const parsed = parseGeneList(input.rawText, options, input.uploadedText);
  return {
    id: input.id,
    letter: input.letter,
    name: input.name.trim() || `Set ${input.letter}`,
    color: input.color,
    ...parsed,
  };
}

export interface FileParseResult {
  kind: 'list' | 'table';
  fileName: string;
  listText?: string;
  headers?: string[];
  rows?: Record<string, string>[];
  error?: string;
}

/** Maximum browser upload size (25 MB) to prevent client-side memory exhaustion. */
export const MAX_UPLOAD_FILE_BYTES = 25 * 1024 * 1024;

const UNSAFE_HEADER_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeTableHeader(raw: unknown, idx: number): string {
  const cleaned = String(raw ?? '').trim();
  if (!cleaned) return `Column_${idx + 1}`;
  if (UNSAFE_HEADER_KEYS.has(cleaned.toLowerCase())) {
    return `col_${cleaned}`;
  }
  return cleaned;
}

/**
 * Parse an uploaded .txt, .csv, .tsv, or .xlsx file purely in the browser.
 * Detects multi-column tables (e.g., DESeq2 / edgeR / limma) vs simple single-column lists.
 */
export async function parseUploadedFile(file: File): Promise<FileParseResult> {
  const fileName = file.name || 'uploaded_file';
  const ext = fileName.toLowerCase().split('.').pop() || '';

  if (file.size > MAX_UPLOAD_FILE_BYTES) {
    return {
      kind: 'list',
      fileName,
      error: `File "${fileName}" exceeds the 25 MB browser upload limit.`,
    };
  }

  try {
    if (ext === 'xlsx' || ext === 'xls') {
      const buffer = await file.arrayBuffer();
      if (!buffer || buffer.byteLength === 0) {
        return {
          kind: 'list',
          fileName,
          error: `File "${fileName}" is empty.`,
        };
      }
      // Disable formula, HTML, and style parsers to minimize SheetJS attack surface.
      const workbook = XLSX.read(buffer, {
        type: 'array',
        cellFormula: false,
        cellHTML: false,
        cellStyles: false,
        sheetStubs: false,
      });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        return {
          kind: 'list',
          fileName,
          error: `Workbook "${fileName}" contains no sheets.`,
        };
      }
      const sheet = workbook.Sheets[firstSheetName];
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        defval: '',
        blankrows: false,
      });

      if (!matrix || matrix.length === 0) {
        return {
          kind: 'list',
          fileName,
          error: `Sheet "${firstSheetName}" in "${fileName}" is empty.`,
        };
      }

      const maxCols = matrix.reduce((acc, row) => Math.max(acc, Array.isArray(row) ? row.length : 0), 0);
      if (maxCols <= 1) {
        const lines = matrix
          .map((row) => (Array.isArray(row) && row[0] !== undefined ? String(row[0]).trim() : ''))
          .filter(Boolean);
        return { kind: 'list', fileName, listText: lines.join('\n') };
      }

      const headerRow = (matrix[0] as unknown[]).map((cell, idx) => sanitizeTableHeader(cell, idx));
      const dataRows: Record<string, string>[] = [];
      for (let r = 1; r < matrix.length; r++) {
        const rowArr = matrix[r] as unknown[];
        if (!rowArr || rowArr.every((v) => String(v ?? '').trim() === '')) continue;
        const obj = Object.create(null) as Record<string, string>;
        for (let c = 0; c < headerRow.length; c++) {
          obj[headerRow[c]] = String(rowArr[c] ?? '').trim();
        }
        dataRows.push(obj);
      }

      if (dataRows.length === 0) {
        return {
          kind: 'list',
          fileName,
          error: `File "${fileName}" has headers but no data rows.`,
        };
      }

      return { kind: 'table', fileName, headers: headerRow, rows: dataRows };
    }

    // Plain text / CSV / TSV
    const text = await file.text();
    return parseDelimitedTextOrList(text, fileName);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to read file.';
    return {
      kind: 'list',
      fileName,
      error: `Could not parse "${fileName}": ${message}`,
    };
  }
}

/**
 * Pure synchronous parser for CSV/TSV/TXT string content (easily unit-testable).
 */
export function parseDelimitedTextOrList(text: string, fileName: string): FileParseResult {
  if (!text || !text.trim()) {
    return {
      kind: 'list',
      fileName,
      error: `File "${fileName}" is empty.`,
    };
  }

  const ext = fileName.toLowerCase().split('.').pop() || '';
  const nonEmptyLines = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (nonEmptyLines.length === 0) {
    return { kind: 'list', fileName, error: `File "${fileName}" contains no readable text.` };
  }

  // If .txt with no clear multi-column tabular header structure, treat as direct gene list
  const firstLine = nonEmptyLines[0];
  const hasAnyDelim =
    firstLine.includes('\t') || firstLine.includes(',') || firstLine.includes(';');

  // Detect malformed header-only CSV/TSV table (e.g., "gene,log2FoldChange,padj" with no data rows)
  if ((ext === 'csv' || ext === 'tsv') && nonEmptyLines.length === 1 && hasAnyDelim) {
    const headerTokens = firstLine
      .split(/[,;\t]/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const looksLikeDegHeader = headerTokens.some((t) =>
      /^(gene|symbol|gene_symbol|gene_name|geneid|ensembl|padj|fdr|pvalue|p_val|log2fc|log2foldchange|logfc|stat|basemean)$/.test(
        t
      )
    );
    if (looksLikeDegHeader) {
      return {
        kind: 'table',
        fileName,
        error: `File "${fileName}" contains a header row (${headerTokens.length} columns) but no data rows.`,
      };
    }
  }

  const hasTabCols = firstLine.includes('\t') && nonEmptyLines.length >= 2;
  const hasCommaCols = firstLine.includes(',') && nonEmptyLines.length >= 2;
  const hasSemiCols = firstLine.includes(';') && nonEmptyLines.length >= 2;

  const isLikelyTable =
    (ext === 'csv' || ext === 'tsv' || hasTabCols) &&
    (hasTabCols || hasCommaCols || hasSemiCols);

  if (!isLikelyTable) {
    return { kind: 'list', fileName, listText: text };
  }

  const parsed = Papa.parse<string[]>(text.trim(), {
    skipEmptyLines: true,
  });

  if (!parsed.data || parsed.data.length === 0) {
    return {
      kind: 'list',
      fileName,
      error: `Could not parse tabular structure in "${fileName}".`,
    };
  }

  const firstRow = parsed.data[0];
  if (!Array.isArray(firstRow) || firstRow.length <= 1) {
    return { kind: 'list', fileName, listText: text };
  }

  // Check if subsequent rows have consistent multi-column width (not a comma-separated 1-line gene list)
  if (parsed.data.length < 2) {
    return { kind: 'list', fileName, listText: text };
  }

  const headers = firstRow.map((h, i) => sanitizeTableHeader(h, i));

  const rows: Record<string, string>[] = [];
  for (let i = 1; i < parsed.data.length; i++) {
    const r = parsed.data[i];
    if (!Array.isArray(r) || r.every((c) => !String(c ?? '').trim())) continue;
    const rec = Object.create(null) as Record<string, string>;
    for (let c = 0; c < headers.length; c++) {
      rec[headers[c]] = String(r[c] ?? '').trim();
    }
    rows.push(rec);
  }

  if (rows.length === 0) {
    return {
      kind: 'list',
      fileName,
      error: `File "${fileName}" contains headers but no valid data rows.`,
    };
  }

  return { kind: 'table', fileName, headers, rows };
}

export interface DegColumnGuess {
  geneCol: string;
  padjCol: string;
  log2FcCol: string;
}

/**
 * Heuristically detect Gene ID, adjusted p-value (`padj`/`FDR`), and `log2FC` columns
 * from standard DESeq2, edgeR, or limma header names.
 */
export function guessDegColumns(headers: string[]): DegColumnGuess {
  const lower = headers.map((h) => h.toLowerCase());

  const findMatch = (patterns: RegExp[]): string => {
    for (const pat of patterns) {
      const idx = lower.findIndex((h) => pat.test(h));
      if (idx >= 0) return headers[idx];
    }
    return '';
  };

  const geneCol =
    findMatch([
      /^(gene|symbol|gene_symbol|gene_name|hgnc_symbol|geneid|gene_id|ensembl|id)$/,
      /gene|symbol|ensembl|probe/,
    ]) || headers[0] || '';

  const padjCol = findMatch([
    /^(padj|adj\.?p\.?val|fdr|qval|q_value|q\.value|bh)$/,
    /padj|fdr|adj.*p|qval|p\.?val/,
  ]);

  const log2FcCol = findMatch([
    /^(log2foldchange|log2fc|logfc|lfc|foldchange|fc)$/,
    /log2?fc|foldchange|lfc/,
  ]);

  return { geneCol, padjCol, log2FcCol };
}

export interface DegFilterConfig {
  geneCol: string;
  padjCol: string;
  usePadj: boolean;
  padjCutoff: number;
  log2FcCol: string;
  useLog2Fc: boolean;
  log2FcCutoff: number;
}

export interface DegFilterResult {
  allGenes: string[];
  upGenes: string[];
  downGenes: string[];
  totalRows: number;
  skippedNonNumeric: number;
}

/**
 * Filter parsed DEG table rows by optional `padj` and `|log2FC|` thresholds, returning
 * combined, up-regulated (`log2FC > 0`), and down-regulated (`log2FC < 0`) gene lists.
 */
export function filterDegTable(
  rows: Record<string, string>[],
  config: DegFilterConfig
): DegFilterResult {
  const allGenes: string[] = [];
  const upGenes: string[] = [];
  const downGenes: string[] = [];
  let skippedNonNumeric = 0;

  for (const row of rows) {
    const gene = (row[config.geneCol] ?? '').trim();
    if (!gene || gene.toUpperCase() === 'NA') continue;

    if (config.usePadj && config.padjCol) {
      const rawP = (row[config.padjCol] ?? '').trim();
      const pVal = Number(rawP);
      if (!rawP || rawP.toUpperCase() === 'NA' || !Number.isFinite(pVal)) {
        skippedNonNumeric++;
        continue;
      }
      if (pVal > config.padjCutoff) continue;
    }

    let lfcVal: number | null = null;
    if (config.log2FcCol) {
      const rawLfc = (row[config.log2FcCol] ?? '').trim();
      const parsedLfc = Number(rawLfc);
      if (rawLfc && rawLfc.toUpperCase() !== 'NA' && Number.isFinite(parsedLfc)) {
        lfcVal = parsedLfc;
      }
    }

    if (config.useLog2Fc && config.log2FcCol) {
      if (lfcVal === null) {
        skippedNonNumeric++;
        continue;
      }
      if (Math.abs(lfcVal) < config.log2FcCutoff) continue;
    }

    allGenes.push(gene);
    if (lfcVal !== null) {
      if (lfcVal > 0) upGenes.push(gene);
      else if (lfcVal < 0) downGenes.push(gene);
    }
  }

  return {
    allGenes,
    upGenes,
    downGenes,
    totalRows: rows.length,
    skippedNonNumeric,
  };
}

/** Escape XML metacharacters (`&`, `<`, `>`, `"`, `'`) before embedding text in SVG markup. */
export function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
