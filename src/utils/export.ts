/**
 * @module utils/export
 * Client-side figure and table exporters (SVG, 300/600 DPI PNG, CSV, XLSX, composite figures).
 *
 * All downloads and PNG rasterizations use `Blob`, `URL.createObjectURL`, and `canvas.toBlob`
 * directly rather than `data:` requests through the Fetch API so exports work under strict
 * `Content-Security-Policy: connect-src 'none'`.
 */

import * as XLSX from 'xlsx';
import type { MultiSetStat, OverlapAnalysis, PairwiseStat } from '../types';
import { escapeXml } from './parser';

/**
 * Trigger a client-side file download via `Blob` + `URL.createObjectURL`
 * to comply with strict CSP `connect-src 'none'`.
 */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Serialize a live SVG DOM node into a standalone, well-formed XML SVG string
 * with explicit xmlns attributes, viewBox, and valid XML escaping.
 */
export function serializeSvgElement(svgEl: SVGSVGElement): string {
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');

  const vb = clone.getAttribute('viewBox') || '0 0 760 500';
  const parts = vb.split(/\s+/).map(Number);
  if (parts.length === 4 && Number.isFinite(parts[2]) && Number.isFinite(parts[3])) {
    clone.setAttribute('width', String(parts[2]));
    clone.setAttribute('height', String(parts[3]));
  }

  const serializer = new XMLSerializer();
  const raw = serializer.serializeToString(clone);
  return `<?xml version="1.0" encoding="UTF-8"?>\n${raw}`;
}

export function exportSvgFile(svgEl: SVGSVGElement, filename = 'genevenn-diagram.svg'): string {
  const xml = serializeSvgElement(svgEl);
  const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
  downloadBlob(blob, filename);
  return xml;
}

/**
 * Export an SVG element as a crisp 300 DPI or 600 DPI raster PNG strictly via
 * Blob -> URL.createObjectURL -> HTMLImageElement -> Canvas -> canvas.toBlob.
 */
export function exportPngFromSvg(
  svgEl: SVGSVGElement,
  dpi: 300 | 600,
  backgroundFill: string | null,
  filename = `genevenn-diagram-${dpi}dpi.png`
): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      const xml = serializeSvgElement(svgEl);
      const vb = (svgEl.getAttribute('viewBox') || '0 0 760 500').split(/\s+/).map(Number);
      const baseW = Number.isFinite(vb[2]) && vb[2] > 0 ? vb[2] : 760;
      const baseH = Number.isFinite(vb[3]) && vb[3] > 0 ? vb[3] : 500;

      // 96 CSS px = 1 inch; 300 DPI = 3.125x, 600 DPI = 6.25x (capped safely for browser canvas limits)
      const scale = Math.min(dpi / 96, 6.25);
      const targetW = Math.round(baseW * scale);
      const targetH = Math.round(baseH * scale);

      const svgBlob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
      const svgUrl = URL.createObjectURL(svgBlob);

      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            URL.revokeObjectURL(svgUrl);
            reject(new Error('Could not acquire 2D canvas context.'));
            return;
          }
          if (backgroundFill && backgroundFill !== 'transparent') {
            ctx.fillStyle = backgroundFill;
            ctx.fillRect(0, 0, targetW, targetH);
          }
          ctx.drawImage(img, 0, 0, targetW, targetH);
          URL.revokeObjectURL(svgUrl);

          canvas.toBlob((pngBlob) => {
            if (!pngBlob) {
              reject(new Error('Canvas failed to render PNG blob.'));
              return;
            }
            downloadBlob(pngBlob, filename);
            resolve();
          }, 'image/png');
        } catch (err) {
          URL.revokeObjectURL(svgUrl);
          reject(err);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(svgUrl);
        reject(new Error('Failed to decode SVG for PNG rasterization.'));
      };
      img.src = svgUrl;
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * Matches string cells that start with spreadsheet formula triggers (`=`, `+`, `-`, `@`,
 * `\t`, or `\r`) after optional leading tabs/carriage returns.
 *
 * Standard HGNC/Ensembl gene symbols (e.g., `HLA-A`, `NKX2-1`, `BRCA1/2`, `TP53`) begin with
 * alphanumeric characters and are unaffected; cells starting with a formula prefix are prefixed
 * with a leading apostrophe (`'`) so Excel, LibreOffice, and Google Sheets treat them as text.
 */
const SPREADSHEET_FORMULA_PREFIX = /^[\t\r]*[=+\-@]|^[\t\r]/;

/**
 * Neutralize spreadsheet formula injection on string cell values while leaving numeric
 * values untouched so Excel/CSV numeric columns preserve their type.
 */
export function sanitizeSpreadsheetCell(value: string | number): string | number {
  if (typeof value === 'number') {
    return value;
  }
  const s = String(value);
  if (SPREADSHEET_FORMULA_PREFIX.test(s)) {
    return `'${s}`;
  }
  return s;
}

function csvCell(value: string | number): string {
  const safe = sanitizeSpreadsheetCell(value);
  const s = String(safe);
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function tsvCell(value: string | number): string {
  const safe = sanitizeSpreadsheetCell(value);
  return String(safe).replace(/[\t\r\n]+/g, ' ');
}

export interface BinaryMatrixRow {
  Gene: string;
  Set_Count: number;
  Region: string;
  [setName: string]: string | number;
}

/**
 * Build full binary presence/absence matrix (1 row per unique gene in union).
 */
export function buildBinaryMatrixRows(analysis: OverlapAnalysis): BinaryMatrixRow[] {
  const rows: BinaryMatrixRow[] = [];

  for (const key of analysis.unionKeys) {
    const geneDisplay = analysis.canonicalDisplay.get(key) ?? key;
    let mask = 0;
    let count = 0;
    const setCols: Record<string, number> = {};

    for (let i = 0; i < analysis.sets.length; i++) {
      const s = analysis.sets[i];
      const present = s.geneMap.has(key) ? 1 : 0;
      if (present) {
        mask |= 1 << i;
        count++;
      }
      setCols[`${s.letter}: ${s.name}`] = present;
    }

    const regionExpr = analysis.regionsByMask.get(mask)?.expression ?? '';
    rows.push({
      Gene: geneDisplay,
      ...setCols,
      Set_Count: count,
      Region: regionExpr,
    });
  }

  return rows;
}

export function buildBinaryMatrixCsv(analysis: OverlapAnalysis): string {
  const rows = buildBinaryMatrixRows(analysis);
  const setHeaders = analysis.sets.map((s) => `${s.letter}: ${s.name}`);
  const headers = ['Gene', ...setHeaders, 'Set_Count', 'Region'];

  const lines = [headers.map(csvCell).join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => csvCell(row[h] ?? '')).join(','));
  }
  return lines.join('\n');
}

export function exportBinaryMatrixCsv(
  analysis: OverlapAnalysis,
  filename = 'genevenn-binary-matrix.csv'
): string {
  const csv = buildBinaryMatrixCsv(analysis);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  downloadBlob(blob, filename);
  return csv;
}

export function exportBinaryMatrixXlsx(
  analysis: OverlapAnalysis,
  filename = 'genevenn-binary-matrix.xlsx'
): void {
  const rows = buildBinaryMatrixRows(analysis).map((row) => {
    const safeRow: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(row)) {
      safeRow[String(sanitizeSpreadsheetCell(k))] = sanitizeSpreadsheetCell(v);
    }
    return safeRow;
  });
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Binary_Matrix');

  // Add Pairwise stats as a second sheet for supplementary table convenience
  const pairRows = analysis.pairwise.map((p) => ({
    Set_A: String(sanitizeSpreadsheetCell(`${p.letterA}: ${p.nameA}`)),
    Set_B: String(sanitizeSpreadsheetCell(`${p.letterB}: ${p.nameB}`)),
    Size_A: p.sizeA,
    Size_B: p.sizeB,
    Shared: p.sharedCount,
    Jaccard: Number(p.jaccard.toFixed(6)),
    Overlap_Coeff: Number(p.overlapCoeff.toFixed(6)),
    Expected: p.expectedCount === null ? null : Number(p.expectedCount.toFixed(4)),
    Fold_Enrichment: p.foldEnrichment === null ? null : Number(p.foldEnrichment.toFixed(4)),
    Hypergeom_PValue: p.pValue,
    BH_FDR: p.fdr,
  }));
  const statsSheet = XLSX.utils.json_to_sheet(pairRows);
  XLSX.utils.book_append_sheet(workbook, statsSheet, 'Pairwise_Stats');

  const arrayBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([arrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  downloadBlob(blob, filename);
}

export function buildPairwiseStatsCsv(pairwise: PairwiseStat[], universeN: number): string {
  const headers = [
    'Set_A',
    'Set_B',
    'Size_A',
    'Size_B',
    'Shared_Count',
    'Union_Count',
    'Jaccard_Index',
    'Overlap_Coefficient',
    'Expected_Count',
    'Fold_Enrichment',
    'Hypergeometric_PValue',
    'BH_FDR',
    'Universe_N',
  ];
  const lines = [headers.join(',')];
  for (const r of pairwise) {
    lines.push(
      [
        `${r.letterA}: ${r.nameA}`,
        `${r.letterB}: ${r.nameB}`,
        r.sizeA,
        r.sizeB,
        r.sharedCount,
        r.unionCount,
        r.jaccard.toFixed(6),
        r.overlapCoeff.toFixed(6),
        r.expectedCount?.toFixed(4) ?? '',
        r.foldEnrichment?.toFixed(4) ?? '',
        r.pValue?.toExponential(6) ?? '',
        r.fdr?.toExponential(6) ?? '',
        r.pValue === null ? '' : universeN,
      ]
        .map(csvCell)
        .join(',')
    );
  }
  return lines.join('\n');
}

export function buildPairwiseStatsTsv(pairwise: PairwiseStat[], universeN: number): string {
  const headers = [
    'Set_A',
    'Set_B',
    'Size_A',
    'Size_B',
    'Shared_Count',
    'Union_Count',
    'Jaccard_Index',
    'Overlap_Coefficient',
    'Expected_Count',
    'Fold_Enrichment',
    'Hypergeometric_PValue',
    'BH_FDR',
    'Universe_N',
  ];
  const lines = [headers.join('\t')];
  for (const r of pairwise) {
    lines.push(
      [
        `${r.letterA}: ${r.nameA}`,
        `${r.letterB}: ${r.nameB}`,
        r.sizeA,
        r.sizeB,
        r.sharedCount,
        r.unionCount,
        r.jaccard.toFixed(6),
        r.overlapCoeff.toFixed(6),
        r.expectedCount?.toFixed(4) ?? '',
        r.foldEnrichment?.toFixed(4) ?? '',
        r.pValue?.toExponential(6) ?? '',
        r.fdr?.toExponential(6) ?? '',
        r.pValue === null ? '' : universeN,
      ]
        .map(tsvCell)
        .join('\t')
    );
  }
  return lines.join('\n');
}

export function buildMultiSetStatsCsv(
  rows: MultiSetStat[],
  mode: 'exclusive' | 'inclusive',
  universeN: number
): string {
  const headers = [
    'Intersection',
    'Label',
    'Mode',
    'Degree',
    'Observed_Count',
    'Expected_Count',
    'Fold_Enrichment',
    'Exact_MultiSet_PValue',
    'BH_FDR',
    'Universe_N',
  ];
  const lines = [headers.join(',')];
  for (const r of rows) {
    lines.push(
      [
        r.expression,
        r.label,
        mode,
        r.degree,
        r.observed,
        r.expected.toFixed(4),
        r.foldEnrichment.toFixed(4),
        r.pValue.toExponential(6),
        r.fdr.toExponential(6),
        universeN,
      ]
        .map(csvCell)
        .join(',')
    );
  }
  return lines.join('\n');
}

export function exportTextFile(content: string, filename: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  downloadBlob(blob, filename);
}

/**
 * Pure standalone SVG generator helper (also used for programmatic SVG validation tests)
 * ensuring every exported SVG has valid xmlns, viewBox, <title>, <desc>, and escaped text.
 */
export function buildStandaloneSummarySvg(analysis: OverlapAnalysis, title: string): string {
  const safeTitle = escapeXml(title || 'GeneVenn 2.0 Overlap Diagram');
  const setDesc = escapeXml(
    analysis.sets.map((s) => `${s.letter}: ${s.name} (${s.uniqueCount})`).join('; ')
  );
  const items = analysis.sets
    .map(
      (s, i) =>
        `  <g><circle cx="${160 + i * 90}" cy="240" r="85" fill="${escapeXml(s.color)}" fill-opacity="0.3" stroke="${escapeXml(s.color)}" stroke-width="2" /><text x="${160 + i * 90}" y="135" text-anchor="middle" font-size="13">${escapeXml(s.name)} (n=${s.uniqueCount})</text></g>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 500" width="760" height="500" role="img">
  <title>${safeTitle}</title>
  <desc>${setDesc}</desc>
  <rect width="760" height="500" fill="#FFFFFF" />
  <text x="380" y="36" text-anchor="middle" font-size="18" font-weight="600">${safeTitle}</text>
${items}
</svg>`;
}

export interface CompositePanelInput {
  label: string;
  subtitle: string;
  svgString: string;
}

/**
 * Combine multiple individual SVG panels into a single publication-ready multi-panel SVG
 * labeled A, B, C, ... with crisp nested <svg> viewports and unified background.
 */
export function buildCompositeMultiPanelSvg(
  panels: CompositePanelInput[],
  title: string,
  background: 'white' | 'transparent' | 'dark' = 'white'
): string {
  const count = panels.length;
  const cols = count <= 1 ? 1 : 2;
  const rows = Math.max(1, Math.ceil(count / cols));

  const panelW = 760;
  const panelH = 520;
  const padX = 28;
  const padY = 28;
  const headerH = title.trim() ? 56 : 20;
  const panelLabelH = 26;

  const totalW = cols * panelW + (cols + 1) * padX;
  const totalH = headerH + rows * (panelH + panelLabelH) + (rows + 1) * padY;

  const isDark = background === 'dark';
  const bgFill = background === 'dark' ? '#0F172A' : background === 'white' ? '#FFFFFF' : 'none';
  const inkPrimary = isDark ? '#F8FAFC' : '#0F172A';
  const inkMuted = isDark ? '#CBD5E1' : '#475569';
  const borderCol = isDark ? '#334155' : '#E2E8F0';
  const safeTitle = escapeXml(title || 'GeneVenn 2.0 Multi-Panel Overlap Figure');

  const panelMarkup = panels
    .map((panel, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = padX + col * (panelW + padX);
      const y = headerH + padY + row * (panelH + panelLabelH + padY);

      // Extract inner SVG attributes/content cleanly without XML declaration
      const cleaned = panel.svgString.replace(/<\?xml[^>]*\?>\s*/i, '').trim();
      const vbMatch = cleaned.match(/viewBox="([^"]+)"/i);
      const viewBox = vbMatch ? vbMatch[1] : `0 0 ${panelW} ${panelH}`;
      const innerMatch = cleaned.match(/<svg[^>]*>([\s\S]*)<\/svg>/i);
      const inner = innerMatch ? innerMatch[1] : '';

      return `  <g transform="translate(${x}, ${y})">
    <text x="4" y="18" font-family="ui-sans-serif, system-ui, sans-serif" font-size="16" font-weight="700" fill="${inkPrimary}">${escapeXml(panel.label)}.</text>
    <text x="26" y="18" font-family="ui-sans-serif, system-ui, sans-serif" font-size="13" font-weight="600" fill="${inkMuted}">${escapeXml(panel.subtitle)}</text>
    <rect x="0" y="${panelLabelH}" width="${panelW}" height="${panelH}" fill="${bgFill === 'none' ? 'none' : bgFill}" stroke="${borderCol}" stroke-width="1" rx="6" />
    <svg x="0" y="${panelLabelH}" width="${panelW}" height="${panelH}" viewBox="${escapeXml(viewBox)}" preserveAspectRatio="xMidYMid meet">
      ${inner}
    </svg>
  </g>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${totalH}" width="${totalW}" height="${totalH}" role="img">
  <title>${safeTitle}</title>
  <desc>Multi-panel composite overlap figure containing ${count} panels (${escapeXml(panels.map((p) => `${p.label}: ${p.subtitle}`).join('; '))}).</desc>
  ${bgFill !== 'none' ? `<rect x="0" y="0" width="${totalW}" height="${totalH}" fill="${bgFill}" />` : ''}
  ${title.trim() ? `<text x="${totalW / 2}" y="38" text-anchor="middle" font-family="ui-sans-serif, system-ui, sans-serif" font-size="22" font-weight="700" fill="${inkPrimary}">${safeTitle}</text>` : ''}
${panelMarkup}
</svg>`;
}

export function exportCompositeMultiPanelSvg(
  panels: CompositePanelInput[],
  title: string,
  background: 'white' | 'transparent' | 'dark',
  filename = 'genevenn-all-views.svg'
): string {
  const xml = buildCompositeMultiPanelSvg(panels, title, background);
  const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
  downloadBlob(blob, filename);
  return xml;
}

export function exportCompositeMultiPanelPng(
  panels: CompositePanelInput[],
  title: string,
  background: 'white' | 'transparent' | 'dark',
  dpi: 300 | 600 = 300,
  filename = 'genevenn-all-views-300dpi.png'
): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      const xml = buildCompositeMultiPanelSvg(panels, title, background);
      const vbMatch = xml.match(/viewBox="0 0 (\d+) (\d+)"/);
      const baseW = vbMatch ? Number(vbMatch[1]) : 1580;
      const baseH = vbMatch ? Number(vbMatch[2]) : 1140;

      // Cap canvas pixel dimension safely for browsers while preserving crisp print DPI
      const desiredScale = dpi / 96;
      const maxDim = 4800;
      const scale = Math.min(desiredScale, maxDim / Math.max(baseW, baseH));
      const targetW = Math.round(baseW * scale);
      const targetH = Math.round(baseH * scale);

      const svgBlob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
      const svgUrl = URL.createObjectURL(svgBlob);

      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            URL.revokeObjectURL(svgUrl);
            reject(new Error('Could not acquire 2D canvas context.'));
            return;
          }
          if (background !== 'transparent') {
            ctx.fillStyle = background === 'dark' ? '#0F172A' : '#FFFFFF';
            ctx.fillRect(0, 0, targetW, targetH);
          }
          ctx.drawImage(img, 0, 0, targetW, targetH);
          URL.revokeObjectURL(svgUrl);

          canvas.toBlob((pngBlob) => {
            if (!pngBlob) {
              reject(new Error('Canvas failed to render multi-panel PNG blob.'));
              return;
            }
            downloadBlob(pngBlob, filename);
            resolve();
          }, 'image/png');
        } catch (err) {
          URL.revokeObjectURL(svgUrl);
          reject(err);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(svgUrl);
        reject(new Error('Failed to decode composite SVG for PNG export.'));
      };
      img.src = svgUrl;
    } catch (err) {
      reject(err);
    }
  });
}
