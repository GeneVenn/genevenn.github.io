/**
 * @module utils/svgRenderer
 * Pure, DOM-free SVG serializer for Venn, area-proportional Euler, UpSet, and clustered
 * pairwise heatmap figures.
 *
 * Shared by the CLI and MCP server in Node.js without requiring a headless browser or JSDOM.
 * Defaults to the colorblind-safe Okabe-Ito palette and emits WCAG-checked label contrast,
 * `role="img"`, `<title>`, and `<desc>` metadata on every figure.
 */

import type {
  CanvasBackground,
  HeatmapMetric,
  OverlapAnalysis,
  PaletteId,
  StyleOptions,
} from '../types';
import { hierarchicalCluster, type DendrogramNode } from './clustering';
import { computeEulerLayout, computeEulerTightViewBox } from './eulerLayout';
import {
  PALETTES,
  compositeColorsOverBackground,
  getAccessibleInkColor,
  getFontFamilyStack,
  getHeatmapColor,
  getPaletteColor,
} from './palettes';
import { escapeXml } from './parser';

export type StandaloneChartType = 'venn' | 'euler' | 'upset' | 'heatmap';

export interface StandaloneSvgOptions {
  chart?: StandaloneChartType;
  palette?: PaletteId;
  title?: string;
  background?: CanvasBackground;
  showPercentages?: boolean;
  heatmapMetric?: HeatmapMetric;
  heatmapClustered?: boolean;
}

function truncateText(text: string, maxLen: number): string {
  return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text;
}

function applyPaletteColors(analysis: OverlapAnalysis, palette: PaletteId): string[] {
  const palId: PaletteId = palette in PALETTES ? palette : 'okabe-ito';
  return analysis.sets.map((_, i) => getPaletteColor(palId, i));
}

function renderVennStandaloneSvg(
  analysis: OverlapAnalysis,
  colors: string[],
  title: string,
  background: CanvasBackground,
  showPercentages: boolean
): string {
  const k = analysis.sets.length;
  if (k > 4) {
    // Classic Venn geometry degrades past 4 sets; fall back to an UpSet plot automatically.
    return renderUpSetStandaloneSvg(
      analysis,
      colors,
      `${title} (UpSet recommended for ${k} sets)`,
      background
    );
  }

  // Convert double quotes in CSS font stacks to single quotes so XML font-family="..." stays valid.
  const fontStack = escapeXml(getFontFamilyStack('sans').replace(/"/g, "'"));
  const isDark = background === 'dark';
  const bgFill = background === 'dark' ? '#0F172A' : background === 'white' ? '#FFFFFF' : 'none';
  const primaryInk = isDark ? '#F8FAFC' : '#0F172A';
  const secondaryInk = isDark ? '#CBD5E1' : '#334155';
  const fillOpacity = 0.32;

  interface ShapeDef {
    cx: number;
    cy: number;
    rx: number;
    ry: number;
    rotate: number;
    labelX: number;
    labelY: number;
    anchor: 'start' | 'middle' | 'end';
  }

  const shapes: ShapeDef[] = [];
  const maskPos = new Map<number, { x: number; y: number }>();

  if (k === 2) {
    shapes.push(
      { cx: 295, cy: 255, rx: 145, ry: 145, rotate: 0, labelX: 215, labelY: 82, anchor: 'middle' },
      { cx: 465, cy: 255, rx: 145, ry: 145, rotate: 0, labelX: 545, labelY: 82, anchor: 'middle' }
    );
    maskPos.set(1, { x: 230, y: 255 });
    maskPos.set(2, { x: 530, y: 255 });
    maskPos.set(3, { x: 380, y: 255 });
  } else if (k === 3) {
    shapes.push(
      { cx: 315, cy: 225, rx: 122, ry: 122, rotate: 0, labelX: 225, labelY: 78, anchor: 'middle' },
      { cx: 445, cy: 225, rx: 122, ry: 122, rotate: 0, labelX: 535, labelY: 78, anchor: 'middle' },
      { cx: 380, cy: 330, rx: 122, ry: 122, rotate: 0, labelX: 380, labelY: 472, anchor: 'middle' }
    );
    maskPos.set(1, { x: 256, y: 196 });
    maskPos.set(2, { x: 504, y: 196 });
    maskPos.set(4, { x: 380, y: 394 });
    maskPos.set(3, { x: 380, y: 185 });
    maskPos.set(5, { x: 316, y: 302 });
    maskPos.set(6, { x: 444, y: 302 });
    maskPos.set(7, { x: 380, y: 264 });
  } else {
    // 4-set Branko Grünbaum symmetric rotated ellipses
    shapes.push(
      { cx: 300, cy: 292, rx: 175, ry: 95, rotate: 38, labelX: 118, labelY: 162, anchor: 'middle' },
      { cx: 360, cy: 244, rx: 175, ry: 95, rotate: 38, labelX: 252, labelY: 86, anchor: 'middle' },
      { cx: 400, cy: 244, rx: 175, ry: 95, rotate: -38, labelX: 508, labelY: 86, anchor: 'middle' },
      { cx: 460, cy: 292, rx: 175, ry: 95, rotate: -38, labelX: 642, labelY: 162, anchor: 'middle' }
    );
    maskPos.set(1, { x: 185, y: 265 });
    maskPos.set(2, { x: 278, y: 155 });
    maskPos.set(4, { x: 482, y: 155 });
    maskPos.set(8, { x: 575, y: 265 });
    maskPos.set(3, { x: 245, y: 218 });
    maskPos.set(6, { x: 380, y: 180 });
    maskPos.set(12, { x: 515, y: 218 });
    maskPos.set(5, { x: 315, y: 365 });
    maskPos.set(10, { x: 445, y: 365 });
    maskPos.set(9, { x: 380, y: 404 });
    maskPos.set(7, { x: 318, y: 256 });
    maskPos.set(14, { x: 442, y: 256 });
    maskPos.set(11, { x: 332, y: 330 });
    maskPos.set(13, { x: 428, y: 330 });
    maskPos.set(15, { x: 380, y: 294 });
  }

  // Compute tight viewBox covering all rotated ellipses + labels + title
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < shapes.length; i++) {
    const sh = shapes[i];
    const rad = (sh.rotate * Math.PI) / 180;
    const hw = Math.hypot(sh.rx * Math.cos(rad), sh.ry * Math.sin(rad));
    const hh = Math.hypot(sh.rx * Math.sin(rad), sh.ry * Math.cos(rad));
    minX = Math.min(minX, sh.cx - hw - 6, sh.labelX - 74);
    maxX = Math.max(maxX, sh.cx + hw + 6, sh.labelX + 74);
    minY = Math.min(minY, sh.cy - hh - 6, sh.labelY - 22);
    maxY = Math.max(maxY, sh.cy + hh + 6, sh.labelY + 26);
  }
  const titleOffset = title.trim() ? 38 : 12;
  const vbX = Math.round(minX - 16);
  const vbY = Math.round(minY - titleOffset);
  const vbW = Math.round(maxX - minX + 32);
  const vbH = Math.round(maxY - minY + titleOffset + 16);
  const titleX = vbX + vbW / 2;
  const titleY = vbY + 26;

  const safeTitle = escapeXml(title || 'Classic Venn Diagram');
  const desc = escapeXml(
    `Classic Venn diagram comparing ${k} gene sets: ${analysis.sets
      .map((s) => `${s.letter}: ${s.name} (n=${s.uniqueCount})`)
      .join(', ')}. Union=${analysis.unionKeys.length}, Core=${analysis.coreKeys.length}.`
  );

  const shapeMarkup = shapes
    .map((sh, i) => {
      const col = escapeXml(colors[i]);
      const transform = sh.rotate ? ` transform="rotate(${sh.rotate} ${sh.cx} ${sh.cy})"` : '';
      return `    <ellipse cx="${sh.cx}" cy="${sh.cy}" rx="${sh.rx}" ry="${sh.ry}" fill="${col}" fill-opacity="${fillOpacity}" stroke="${col}" stroke-width="2"${transform} />`;
    })
    .join('\n');

  const labelMarkup = shapes
    .map((sh, i) => {
      const s = analysis.sets[i];
      const text = `${s.letter}: ${truncateText(s.name, 22)}`;
      return `    <g>
      <text x="${sh.labelX}" y="${sh.labelY}" text-anchor="${sh.anchor}" font-family="${fontStack}" font-size="13" font-weight="700" fill="${primaryInk}">${escapeXml(text)}</text>
      <text x="${sh.labelX}" y="${sh.labelY + 15}" text-anchor="${sh.anchor}" font-family="${fontStack}" font-size="11" fill="${secondaryInk}">n = ${s.uniqueCount.toLocaleString('en-US')}</text>
    </g>`;
    })
    .join('\n');

  const countMarkup = analysis.regions
    .map((reg) => {
      const pos = maskPos.get(reg.mask);
      if (!pos) return '';
      const fillHexes = reg.setIndices.map((idx) => colors[idx]);
      const compositeBg = compositeColorsOverBackground(fillHexes, fillOpacity, background);
      const { ink, halo } = getAccessibleInkColor(compositeBg);
      const countStr = reg.exclusiveCount.toLocaleString('en-US');
      const pctStr = showPercentages ? `${reg.exclusivePctUnion.toFixed(1)}%` : '';
      return `    <g>
      <text x="${pos.x}" y="${pos.y + (pctStr ? -2 : 4)}" text-anchor="middle" font-family="${fontStack}" font-size="${k === 4 ? 13 : 15}" font-weight="700" fill="${ink}" stroke="${halo}" stroke-width="3" paint-order="stroke">${escapeXml(countStr)}</text>${
        pctStr
          ? `\n      <text x="${pos.x}" y="${pos.y + 13}" text-anchor="middle" font-family="${fontStack}" font-size="10.5" font-weight="600" fill="${ink}" stroke="${halo}" stroke-width="2.5" paint-order="stroke">${escapeXml(pctStr)}</text>`
          : ''
      }
    </g>`;
    })
    .filter(Boolean)
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vbX} ${vbY} ${vbW} ${vbH}" width="${vbW}" height="${vbH}" role="img">
  <title>${safeTitle}</title>
  <desc>${desc}</desc>
  ${bgFill !== 'none' ? `<rect x="${vbX}" y="${vbY}" width="${vbW}" height="${vbH}" fill="${bgFill}" />` : ''}
  ${title.trim() ? `<text x="${titleX}" y="${titleY}" text-anchor="middle" font-family="${fontStack}" font-size="18" font-weight="700" fill="${primaryInk}">${safeTitle}</text>` : ''}
  <g>
${shapeMarkup}
  </g>
  <g>
${labelMarkup}
  </g>
  <g>
${countMarkup}
  </g>
</svg>`;
}

function renderEulerStandaloneSvg(
  analysis: OverlapAnalysis,
  colors: string[],
  title: string,
  background: CanvasBackground,
  showPercentages: boolean
): string {
  const layout = computeEulerLayout(analysis);
  if (!layout.feasible) {
    return renderVennStandaloneSvg(
      analysis,
      colors,
      `${title} (Classic Venn fallback)`,
      background,
      showPercentages
    );
  }

  const styleOpts: StyleOptions = {
    title,
    fontFamily: 'sans',
    titleFontSize: 18,
    labelFontSize: 13,
    strokeWidth: 2,
    fillOpacity: 0.32,
    palette: 'okabe-ito',
    usePatterns: false,
    showCounts: true,
    showPercentages,
    showSetTotals: true,
    showSetNames: true,
    background,
  };
  const vb = computeEulerTightViewBox(layout, analysis.sets, styleOpts, {});
  const fontStack = escapeXml(getFontFamilyStack('sans').replace(/"/g, "'"));
  const isDark = background === 'dark';
  const bgFill = background === 'dark' ? '#0F172A' : background === 'white' ? '#FFFFFF' : 'none';
  const primaryInk = isDark ? '#F8FAFC' : '#0F172A';
  const secondaryInk = isDark ? '#CBD5E1' : '#334155';

  const safeTitle = escapeXml(title || 'Area-Proportional Euler Diagram');
  const desc = escapeXml(
    `Area-proportional Euler diagram comparing ${analysis.sets.length} gene sets (${analysis.sets
      .map((s) => `${s.letter}: ${s.name} (n=${s.uniqueCount})`)
      .join(', ')}). Max relative area error=${(layout.maxRelativeError * 100).toFixed(1)}%.`
  );

  const circlesMarkup = layout.circles
    .filter((c) => c.r > 0)
    .map((c) => {
      const col = escapeXml(colors[c.setIndex]);
      return `    <circle cx="${c.cx.toFixed(1)}" cy="${c.cy.toFixed(1)}" r="${c.r.toFixed(1)}" fill="${col}" fill-opacity="0.32" stroke="${col}" stroke-width="2" />`;
    })
    .join('\n');

  const labelsMarkup = vb.setLabels
    .map((lbl) => {
      const s = analysis.sets[lbl.setIndex];
      return `    <g>
      <text x="${lbl.x.toFixed(1)}" y="${lbl.y.toFixed(1)}" text-anchor="${lbl.anchor}" font-family="${fontStack}" font-size="13" font-weight="700" fill="${primaryInk}">${escapeXml(`${s.letter}: ${truncateText(s.name, 22)}`)}</text>
      <text x="${lbl.x.toFixed(1)}" y="${(lbl.y + 14).toFixed(1)}" text-anchor="${lbl.anchor}" font-family="${fontStack}" font-size="11" fill="${secondaryInk}">n = ${s.uniqueCount.toLocaleString('en-US')}</text>
    </g>`;
    })
    .join('\n');

  const countsMarkup = analysis.regions
    .map((reg) => {
      const pos = layout.labelPositions.get(reg.mask);
      if (!pos || reg.exclusiveCount === 0) return '';
      const fillHexes = reg.setIndices.map((idx) => colors[idx]);
      const compositeBg = compositeColorsOverBackground(fillHexes, 0.32, background);
      const { ink, halo } = getAccessibleInkColor(compositeBg);
      return `    <text x="${pos.x.toFixed(1)}" y="${(pos.y + 4).toFixed(1)}" text-anchor="middle" font-family="${fontStack}" font-size="14" font-weight="700" fill="${ink}" stroke="${halo}" stroke-width="3" paint-order="stroke">${escapeXml(reg.exclusiveCount.toLocaleString('en-US'))}</text>`;
    })
    .filter(Boolean)
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.x} ${vb.y} ${vb.width} ${vb.height}" width="${vb.width}" height="${vb.height}" role="img">
  <title>${safeTitle}</title>
  <desc>${desc}</desc>
  ${bgFill !== 'none' ? `<rect x="${vb.x}" y="${vb.y}" width="${vb.width}" height="${vb.height}" fill="${bgFill}" />` : ''}
  ${title.trim() ? `<text x="${vb.x + vb.width / 2}" y="${vb.titleY}" text-anchor="middle" font-family="${fontStack}" font-size="18" font-weight="700" fill="${primaryInk}">${safeTitle}</text>` : ''}
  <g>
${circlesMarkup}
  </g>
  <g>
${labelsMarkup}
  </g>
  <g>
${countsMarkup}
  </g>
</svg>`;
}

function renderUpSetStandaloneSvg(
  analysis: OverlapAnalysis,
  colors: string[],
  title: string,
  background: CanvasBackground
): string {
  const fontStack = escapeXml(getFontFamilyStack('sans').replace(/"/g, "'"));
  const isDark = background === 'dark';
  const bgFill = background === 'dark' ? '#0F172A' : background === 'white' ? '#FFFFFF' : 'none';
  const primaryInk = isDark ? '#F8FAFC' : '#0F172A';
  const secondaryInk = isDark ? '#CBD5E1' : '#475569';
  const gridStroke = isDark ? '#334155' : '#E2E8F0';
  const emptyDotFill = isDark ? '#334155' : '#E2E8F0';
  const activeDotFill = isDark ? '#F8FAFC' : '#0F172A';
  const barFill = colors[0] || '#0072B2';

  const nonEmptyRegions = analysis.regions
    .filter((r) => r.exclusiveCount > 0)
    .sort((a, b) => b.exclusiveCount - a.exclusiveCount || b.setIndices.length - a.setIndices.length)
    .slice(0, 25);

  const k = analysis.sets.length;
  const maxBar = Math.max(1, ...nonEmptyRegions.map((r) => r.exclusiveCount));
  const maxSetSize = Math.max(1, ...analysis.sets.map((s) => s.uniqueCount));

  const titleH = title.trim() ? 42 : 16;
  const barAreaH = 180;
  const rowH = 26;
  const colW = 34;
  const setBarMaxW = 100;
  const labelW = 148;
  const leftX = setBarMaxW + labelW + 24;
  const chartW = Math.max(240, nonEmptyRegions.length * colW + 24);
  const totalW = Math.round(leftX + chartW + 24);
  const matrixTop = titleH + barAreaH + 26;
  const totalH = Math.round(matrixTop + k * rowH + 28);

  const safeTitle = escapeXml(title || 'UpSet Intersection Plot');
  const desc = escapeXml(
    `UpSet intersection plot displaying top ${nonEmptyRegions.length} non-empty exclusive overlaps across ${k} gene sets (${analysis.sets
      .map((s) => `${s.letter}: ${s.name}`)
      .join(', ')}).`
  );

  // Horizontal grid lines for intersection size bar chart
  const ticks = [0, 0.5, 1];
  const gridMarkup = ticks
    .map((frac) => {
      const y = titleH + barAreaH - frac * (barAreaH - 22);
      const val = Math.round(maxBar * frac);
      return `    <line x1="${leftX - 6}" y1="${y.toFixed(1)}" x2="${leftX + chartW - 12}" y2="${y.toFixed(1)}" stroke="${gridStroke}" stroke-width="1" />
    <text x="${leftX - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-family="${fontStack}" font-size="10" fill="${secondaryInk}">${val.toLocaleString('en-US')}</text>`;
    })
    .join('\n');

  // Set size horizontal bars & set labels
  const setRowsMarkup = analysis.sets
    .map((s, rowIdx) => {
      const cy = matrixTop + rowIdx * rowH + rowH / 2;
      const barW = (s.uniqueCount / maxSetSize) * setBarMaxW;
      const stripe =
        rowIdx % 2 === 1
          ? `<rect x="${leftX - 6}" y="${matrixTop + rowIdx * rowH}" width="${chartW}" height="${rowH}" fill="${isDark ? '#1E293B' : '#F8FAFC'}" />`
          : '';
      return `    ${stripe}
    <rect x="${(setBarMaxW + 10 - barW).toFixed(1)}" y="${(cy - 7).toFixed(1)}" width="${barW.toFixed(1)}" height="14" rx="2" fill="${escapeXml(colors[rowIdx])}" fill-opacity="0.85" />
    <text x="${setBarMaxW + 16}" y="${(cy + 4).toFixed(1)}" text-anchor="start" font-family="${fontStack}" font-size="11.5" font-weight="600" fill="${primaryInk}">${escapeXml(`${s.letter}: ${truncateText(s.name, 16)}`)}</text>
    <text x="${leftX - 10}" y="${(cy + 4).toFixed(1)}" text-anchor="end" font-family="${fontStack}" font-size="10" fill="${secondaryInk}">${s.uniqueCount.toLocaleString('en-US')}</text>`;
    })
    .join('\n');

  // Intersection bars + dot matrix columns
  const colsMarkup = nonEmptyRegions
    .map((reg, colIdx) => {
      const cx = leftX + colIdx * colW + colW / 2;
      const barH = (reg.exclusiveCount / maxBar) * (barAreaH - 22);
      const barY = titleH + barAreaH - barH;
      const activeRows = reg.setIndices;
      const minRow = Math.min(...activeRows);
      const maxRow = Math.max(...activeRows);
      const connector =
        activeRows.length > 1
          ? `<line x1="${cx}" y1="${matrixTop + minRow * rowH + rowH / 2}" x2="${cx}" y2="${matrixTop + maxRow * rowH + rowH / 2}" stroke="${activeDotFill}" stroke-width="2.5" />`
          : '';
      const dots = analysis.sets
        .map((_, rIdx) => {
          const cy = matrixTop + rIdx * rowH + rowH / 2;
          const active = activeRows.includes(rIdx);
          return `<circle cx="${cx}" cy="${cy}" r="${active ? 6 : 4.5}" fill="${active ? activeDotFill : emptyDotFill}" />`;
        })
        .join('');
      return `    <g>
      <rect x="${cx - 10}" y="${barY.toFixed(1)}" width="20" height="${barH.toFixed(1)}" rx="2" fill="${escapeXml(barFill)}" fill-opacity="0.9" />
      <text x="${cx}" y="${(barY - 5).toFixed(1)}" text-anchor="middle" font-family="${fontStack}" font-size="10.5" font-weight="700" fill="${primaryInk}">${reg.exclusiveCount.toLocaleString('en-US')}</text>
      ${connector}
      ${dots}
    </g>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${totalH}" width="${totalW}" height="${totalH}" role="img">
  <title>${safeTitle}</title>
  <desc>${desc}</desc>
  ${bgFill !== 'none' ? `<rect x="0" y="0" width="${totalW}" height="${totalH}" fill="${bgFill}" />` : ''}
  ${title.trim() ? `<text x="${totalW / 2}" y="26" text-anchor="middle" font-family="${fontStack}" font-size="17" font-weight="700" fill="${primaryInk}">${safeTitle}</text>` : ''}
  <g>
${gridMarkup}
  </g>
  <g>
${setRowsMarkup}
  </g>
  <g>
${colsMarkup}
  </g>
</svg>`;
}

function renderHeatmapStandaloneSvg(
  analysis: OverlapAnalysis,
  title: string,
  background: CanvasBackground,
  metric: HeatmapMetric,
  clustered: boolean
): string {
  const fontStack = escapeXml(getFontFamilyStack('sans').replace(/"/g, "'"));
  const isDark = background === 'dark';
  const bgFill = background === 'dark' ? '#0F172A' : background === 'white' ? '#FFFFFF' : 'none';
  const primaryInk = isDark ? '#F8FAFC' : '#0F172A';
  const secondaryInk = isDark ? '#CBD5E1' : '#475569';
  const k = analysis.sets.length;

  // Build symmetric matrix & distance matrix
  const matrix: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const dist: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));

  for (let i = 0; i < k; i++) {
    matrix[i][i] = metric === 'shared' ? analysis.sets[i].uniqueCount : 1;
    dist[i][i] = 0;
  }
  for (const p of analysis.pairwise) {
    const val =
      metric === 'jaccard'
        ? p.jaccard
        : metric === 'overlap'
        ? p.overlapCoeff
        : p.sharedCount;
    matrix[p.indexA][p.indexB] = val;
    matrix[p.indexB][p.indexA] = val;
    const d = 1 - p.jaccard;
    dist[p.indexA][p.indexB] = d;
    dist[p.indexB][p.indexA] = d;
  }

  const clusterResult = clustered && k >= 2 ? hierarchicalCluster(dist) : null;
  const order = clusterResult ? clusterResult.order : analysis.sets.map((_, i) => i);

  const cellSize = k <= 4 ? 72 : 56;
  const dendroH = clusterResult ? 46 : 0;
  const labelW = 145;
  const topPad = (title.trim() ? 42 : 16) + dendroH;
  const matrixX = labelW + 16;
  const matrixY = topPad + 64;
  const gridW = k * cellSize;
  const totalW = Math.round(matrixX + gridW + 32);
  const totalH = Math.round(matrixY + gridW + 36);

  const maxShared = Math.max(1, ...analysis.sets.map((s) => s.uniqueCount));

  // Render dendrogram paths above column headers
  const dendroPaths: string[] = [];
  if (clusterResult && clusterResult.root) {
    const baseY = topPad - 4;
    const drawNode = (node: DendrogramNode): { x: number; y: number } => {
      if (node.leafIndex !== undefined) {
        return { x: matrixX + node.pos * cellSize + cellSize / 2, y: baseY };
      }
      const left = node.left ? drawNode(node.left) : { x: matrixX, y: baseY };
      const right = node.right ? drawNode(node.right) : left;
      const y = baseY - (node.height / clusterResult.maxHeight) * (dendroH - 10);
      dendroPaths.push(
        `    <path d="M ${left.x.toFixed(1)} ${left.y.toFixed(1)} V ${y.toFixed(1)} H ${right.x.toFixed(1)} V ${right.y.toFixed(1)}" fill="none" stroke="${secondaryInk}" stroke-width="1.5" />`
      );
      return { x: (left.x + right.x) / 2, y };
    };
    drawNode(clusterResult.root);
  }

  const colLabels = order
    .map((setIdx, pos) => {
      const s = analysis.sets[setIdx];
      const cx = matrixX + pos * cellSize + cellSize / 2;
      return `    <text x="${cx}" y="${matrixY - 10}" text-anchor="start" transform="rotate(-32 ${cx} ${matrixY - 10})" font-family="${fontStack}" font-size="11" font-weight="600" fill="${primaryInk}">${escapeXml(`${s.letter}: ${truncateText(s.name, 16)}`)}</text>`;
    })
    .join('\n');

  const rowLabels = order
    .map((setIdx, pos) => {
      const s = analysis.sets[setIdx];
      const cy = matrixY + pos * cellSize + cellSize / 2 + 4;
      return `    <text x="${matrixX - 10}" y="${cy}" text-anchor="end" font-family="${fontStack}" font-size="11.5" font-weight="600" fill="${primaryInk}">${escapeXml(`${s.letter}: ${truncateText(s.name, 18)}`)}</text>`;
    })
    .join('\n');

  const cells: string[] = [];
  for (let r = 0; r < k; r++) {
    for (let c = 0; c < k; c++) {
      const i = order[r];
      const j = order[c];
      const val = matrix[i][j];
      const norm = metric === 'shared' ? val / maxShared : val;
      const fill = getHeatmapColor(norm, isDark);
      const { ink } = getAccessibleInkColor(fill);
      const x = matrixX + c * cellSize;
      const y = matrixY + r * cellSize;
      const labelText =
        metric === 'shared' ? Math.round(val).toLocaleString('en-US') : val.toFixed(2);
      cells.push(
        `    <rect x="${x}" y="${y}" width="${cellSize - 2}" height="${cellSize - 2}" rx="4" fill="${fill}" stroke="${isDark ? '#1E293B' : '#FFFFFF'}" stroke-width="1.5" />
    <text x="${x + (cellSize - 2) / 2}" y="${y + (cellSize - 2) / 2 + 4}" text-anchor="middle" font-family="${fontStack}" font-size="12" font-weight="700" fill="${ink}">${escapeXml(labelText)}</text>`
      );
    }
  }

  const safeTitle = escapeXml(
    title || `Pairwise Similarity Heatmap (${metric === 'jaccard' ? 'Jaccard Index' : metric === 'overlap' ? 'Overlap Coefficient' : 'Shared Count'})`
  );
  const desc = escapeXml(
    `Pairwise similarity heatmap (${metric}) across ${k} gene sets${clustered ? ' ordered by UPGMA hierarchical clustering' : ''}.`
  );

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${totalH}" width="${totalW}" height="${totalH}" role="img">
  <title>${safeTitle}</title>
  <desc>${desc}</desc>
  ${bgFill !== 'none' ? `<rect x="0" y="0" width="${totalW}" height="${totalH}" fill="${bgFill}" />` : ''}
  ${title.trim() ? `<text x="${totalW / 2}" y="26" text-anchor="middle" font-family="${fontStack}" font-size="17" font-weight="700" fill="${primaryInk}">${safeTitle}</text>` : ''}
  <g>
${dendroPaths.join('\n')}
  </g>
  <g>
${colLabels}
${rowLabels}
  </g>
  <g>
${cells.join('\n')}
  </g>
</svg>`;
}

/**
 * Pure, DOM-free standalone publication SVG generator shared by the CLI and MCP server.
 * Defaults to colorblind-safe Okabe-Ito palette with full XML escaping, role="img", <title>, and <desc>.
 */
export function renderStandaloneSvg(
  analysis: OverlapAnalysis,
  options: StandaloneSvgOptions = {}
): string {
  const chart: StandaloneChartType =
    options.chart ?? (analysis.sets.length >= 5 ? 'upset' : 'venn');
  const palette: PaletteId = options.palette ?? 'okabe-ito';
  const background: CanvasBackground = options.background ?? 'white';
  const title = options.title ?? 'GeneVenn 2.0 Overlap Analysis';
  const colors = applyPaletteColors(analysis, palette);

  switch (chart) {
    case 'euler':
      return renderEulerStandaloneSvg(
        analysis,
        colors,
        title,
        background,
        Boolean(options.showPercentages)
      );
    case 'upset':
      return renderUpSetStandaloneSvg(analysis, colors, title, background);
    case 'heatmap':
      return renderHeatmapStandaloneSvg(
        analysis,
        title,
        background,
        options.heatmapMetric ?? 'jaccard',
        options.heatmapClustered ?? true
      );
    case 'venn':
    default:
      return renderVennStandaloneSvg(
        analysis,
        colors,
        title,
        background,
        Boolean(options.showPercentages)
      );
  }
}
