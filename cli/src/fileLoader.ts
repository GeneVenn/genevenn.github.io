/**
 * @module cli/fileLoader
 * Local filesystem loader (`.txt`, `.csv`, `.tsv`, `.xlsx`) shared by the CLI and MCP server.
 *
 * Enforces GeneVenn 2.0's zero-network policy by rejecting any URI scheme (`http://`, `https://`,
 * `ftp://`, `sftp://`, `file://`, `data://`) before touching disk, then delegates parsing and
 * DEG column inference to `src/utils/parser.ts` so browser, CLI, and MCP results stay identical.
 */

import fs from 'node:fs';
import path from 'node:path';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { guessDegColumns, parseDelimitedTextOrList } from '../../src/utils/parser';

const REMOTE_URL_REGEX = /^\s*(?:(?:https?|ftp|sftp|file):\/\/|(?:data|javascript):)/i;
const UNC_PATH_REGEX = /^\s*(?:\\\\|\/\/)/;
/** Maximum local gene list/table file size (50 MB) for CLI and MCP reads. */
export const MAX_LOCAL_FILE_BYTES = 50 * 1024 * 1024;

/**
 * Resolve a local filesystem path while rejecting remote URLs, null bytes, and UNC network shares
 * to uphold the zero-network policy.
 */
export function assertSafeLocalPath(inputPath: string, label = 'file path'): string {
  const raw = inputPath ?? '';
  if (raw.includes('\0')) {
    throw new Error(`Invalid ${label}: null bytes are not permitted.`);
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error(`Empty ${label} provided.`);
  }
  if (REMOTE_URL_REGEX.test(trimmed)) {
    throw new Error(
      `Remote URL "${trimmed}" is rejected. GeneVenn 2.0 is 100% local/zero-network; provide a local file path instead.`
    );
  }
  if (UNC_PATH_REGEX.test(trimmed)) {
    throw new Error(
      `Network UNC path "${trimmed}" is rejected. GeneVenn 2.0 is 100% local/zero-network; provide a local file path instead.`
    );
  }
  return path.resolve(trimmed);
}

/**
 * Validate a local output file destination, rejecting remote URLs, null bytes, existing
 * directories, or non-regular targets (e.g. symlinks or special devices).
 */
export function assertSafeOutputPath(inputPath: string, label = 'output file path'): string {
  const resolved = assertSafeLocalPath(inputPath, label);
  if (fs.existsSync(resolved)) {
    const lst = fs.lstatSync(resolved);
    if (lst.isDirectory()) {
      throw new Error(`Invalid ${label} "${inputPath}": target is an existing directory.`);
    }
    if (!lst.isFile()) {
      throw new Error(
        `Invalid ${label} "${inputPath}": refusing to overwrite a symlink or non-regular file.`
      );
    }
  }
  return resolved;
}

export interface LoadedGeneFile {
  filePath: string;
  fileName: string;
  defaultSetName: string;
  rawText: string;
}

/**
 * Load a local .txt, .csv, .tsv, or .xlsx file into newline-delimited gene text
 * using the exact same table/list detection rules as the browser app.
 */
export function loadLocalGeneFile(inputPath: string): LoadedGeneFile {
  const resolved = assertSafeLocalPath(inputPath, 'input file path');
  if (!fs.existsSync(resolved)) {
    throw new Error(`File not found: ${inputPath}`);
  }
  const stat = fs.statSync(resolved);
  if (!stat.isFile()) {
    throw new Error(`Path is not a regular file: ${inputPath}`);
  }
  if (stat.size === 0) {
    throw new Error(`File "${path.basename(resolved)}" is empty.`);
  }
  if (stat.size > MAX_LOCAL_FILE_BYTES) {
    throw new Error(
      `File "${path.basename(resolved)}" exceeds the 50 MB local file size limit.`
    );
  }

  const fileName = path.basename(resolved);
  const ext = path.extname(fileName).toLowerCase().replace(/^\./, '');
  const defaultSetName = fileName.replace(/\.[^.]+$/, '') || 'GeneSet';

  if (ext === 'xlsx' || ext === 'xls') {
    const buf = fs.readFileSync(resolved);
    const workbook = XLSX.read(buf, {
      type: 'buffer',
      cellFormula: false,
      cellHTML: false,
      cellStyles: false,
      sheetStubs: false,
    });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      throw new Error(`Workbook "${fileName}" contains no sheets.`);
    }
    const sheet = workbook.Sheets[firstSheetName];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      blankrows: false,
    });
    if (!matrix || matrix.length === 0) {
      throw new Error(`Sheet "${firstSheetName}" in "${fileName}" is empty.`);
    }
    const maxCols = matrix.reduce(
      (acc, row) => Math.max(acc, Array.isArray(row) ? row.length : 0),
      0
    );
    if (maxCols <= 1) {
      const lines = matrix
        .map((row) => (Array.isArray(row) && row[0] !== undefined ? String(row[0]).trim() : ''))
        .filter(Boolean);
      if (lines.length === 0) {
        throw new Error(`File "${fileName}" contains no gene symbols.`);
      }
      return { filePath: resolved, fileName, defaultSetName, rawText: lines.join('\n') };
    }

    const headers = (matrix[0] as unknown[]).map((cell, idx) => {
      const s = String(cell ?? '').trim();
      return s || `Column_${idx + 1}`;
    });
    const guess = guessDegColumns(headers);
    const geneColIdx = Math.max(0, headers.indexOf(guess.geneCol));
    const genes: string[] = [];
    for (let r = 1; r < matrix.length; r++) {
      const rowArr = matrix[r] as unknown[];
      if (!rowArr) continue;
      const val = String(rowArr[geneColIdx] ?? '').trim();
      if (val && val.toUpperCase() !== 'NA') genes.push(val);
    }
    if (genes.length === 0) {
      throw new Error(`Workbook "${fileName}" contains headers but no valid gene rows.`);
    }
    return { filePath: resolved, fileName, defaultSetName, rawText: genes.join('\n') };
  }

  // Plain text / CSV / TSV
  const content = fs.readFileSync(resolved, 'utf8');
  if (!content.trim()) {
    throw new Error(`File "${fileName}" is empty.`);
  }

  // Catch strictly malformed CSV/TSV (e.g. unclosed quote)
  if (ext === 'csv' || ext === 'tsv') {
    const check = Papa.parse<string[]>(content.trim(), { skipEmptyLines: true });
    const fatalQuoteError = check.errors.find(
      (e) => e.type === 'Quotes' || e.code === 'MissingQuotes'
    );
    if (fatalQuoteError) {
      throw new Error(
        `Malformed ${ext.toUpperCase()} in "${fileName}": ${fatalQuoteError.message}`
      );
    }
  }

  const parsed = parseDelimitedTextOrList(content, fileName);
  if (parsed.error) {
    throw new Error(parsed.error);
  }

  if (parsed.kind === 'table' && parsed.headers && parsed.rows) {
    const guess = guessDegColumns(parsed.headers);
    const geneCol = guess.geneCol || parsed.headers[0];
    const genes = parsed.rows
      .map((row) => (row[geneCol] ?? '').trim())
      .filter((g) => g.length > 0 && g.toUpperCase() !== 'NA');
    if (genes.length === 0) {
      throw new Error(
        `Table "${fileName}" column "${geneCol}" contained no valid gene identifiers.`
      );
    }
    return { filePath: resolved, fileName, defaultSetName, rawText: genes.join('\n') };
  }

  const listText = parsed.listText ?? content;
  if (!listText.trim()) {
    throw new Error(`File "${fileName}" contains no gene symbols.`);
  }
  return { filePath: resolved, fileName, defaultSetName, rawText: listText };
}
