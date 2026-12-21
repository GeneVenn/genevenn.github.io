/**
 * @module components/diagrams/HeatmapSvg
 * Interactive pairwise similarity heatmap (`Jaccard`, `Overlap Coefficient`, or `Shared Count`)
 * with optional UPGMA hierarchical clustering dendrogram (`1 - Jaccard` distance) and automatic
 * WCAG-compliant cell label ink selection.
 */

import React, { useMemo } from 'react';
import type { HeatmapMetric, OverlapAnalysis, StyleOptions } from '../../types';
import { hierarchicalCluster, type DendrogramNode } from '../../utils/clustering';
import {
  getAccessibleInkColor,
  getFontFamilyStack,
  getHeatmapColor,
} from '../../utils/palettes';
import type { DiagramTooltipData } from './VennSvg';

interface HeatmapSvgProps {
  svgRef: React.RefObject<SVGSVGElement | null>;
  analysis: OverlapAnalysis;
  style: StyleOptions;
  metric: HeatmapMetric;
  clustered: boolean;
  selectedMask: number | null;
  onSelectMask: (mask: number) => void;
  onHoverTooltip: (tip: DiagramTooltipData | null) => void;
  compact?: boolean;
}

export const HeatmapSvg: React.FC<HeatmapSvgProps> = ({
  svgRef,
  analysis,
  style,
  metric,
  clustered,
  selectedMask,
  onSelectMask,
  onHoverTooltip,
  compact = false,
}) => {
  const n = analysis.sets.length;
  const isDark = style.background === 'dark';
  const bgFill =
    style.background === 'dark' ? '#0F172A' : style.background === 'white' ? '#FFFFFF' : 'none';
  const inkPrimary = isDark ? '#F8FAFC' : '#0F172A';
  const inkMuted = isDark ? '#94A3B8' : '#475569';
  const dendroStroke = isDark ? '#94A3B8' : '#475569';
  const fontStack = getFontFamilyStack(style.fontFamily);

  // Build symmetric value matrix & distance matrix
  const { valueMatrix, maxVal, clustering } = useMemo(() => {
    const valMat: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
    const distMat: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
    let maxShared = 1;

    for (let i = 0; i < n; i++) {
      valMat[i][i] = metric === 'shared' ? analysis.sets[i].uniqueCount : 1;
      if (metric === 'shared') {
        maxShared = Math.max(maxShared, analysis.sets[i].uniqueCount);
      }
      distMat[i][i] = 0;
    }

    for (const p of analysis.pairwise) {
      const v =
        metric === 'jaccard'
          ? p.jaccard
          : metric === 'overlap'
          ? p.overlapCoeff
          : p.sharedCount;
      valMat[p.indexA][p.indexB] = v;
      valMat[p.indexB][p.indexA] = v;

      // Always cluster by Jaccard/Overlap similarity distance in [0, 1]
      const sim = metric === 'overlap' ? p.overlapCoeff : p.jaccard;
      const dist = Math.max(0, 1 - sim);
      distMat[p.indexA][p.indexB] = dist;
      distMat[p.indexB][p.indexA] = dist;
    }

    const cl = hierarchicalCluster(distMat);
    return {
      valueMatrix: valMat,
      maxVal: metric === 'shared' ? maxShared : 1,
      clustering: cl,
    };
  }, [analysis, metric, n]);

  const order = clustered && clustering.order.length === n ? clustering.order : analysis.sets.map((_, i) => i);

  const cellSize = n <= 3 ? 82 : n === 4 ? 72 : n <= 6 ? 60 : 50;
  const dendroH = clustered && n >= 2 ? 46 : 0;
  const titleH = style.title.trim() ? 42 : 12;
  const leftLabelW = 152;
  const topLabelH = 78;
  const gridX = leftLabelW + 12;
  const gridY = titleH + dendroH + topLabelH;
  const gridSize = n * cellSize;
  const legendW = 104;
  const viewW = gridX + gridSize + legendW + 26;
  const viewH = gridY + gridSize + 24;

  const renderDendrogramLines = (node: DendrogramNode | null): React.ReactNode[] => {
    if (!node || !node.left || !node.right) return [];
    const baseLineY = titleH + dendroH;
    const scaleH = (h: number) =>
      baseLineY - (h / Math.max(0.01, clustering.maxHeight)) * (dendroH - 8);

    const xLeft = gridX + (node.left.pos + 0.5) * cellSize;
    const xRight = gridX + (node.right.pos + 0.5) * cellSize;
    const yNode = scaleH(node.height);
    const yLeft = node.left.leafIndex !== undefined ? baseLineY : scaleH(node.left.height);
    const yRight = node.right.leafIndex !== undefined ? baseLineY : scaleH(node.right.height);

    return [
      <path
        key={node.id}
        d={`M ${xLeft} ${yLeft} V ${yNode} H ${xRight} V ${yRight}`}
        fill="none"
        stroke={dendroStroke}
        strokeWidth="1.5"
      />,
      ...renderDendrogramLines(node.left),
      ...renderDendrogramLines(node.right),
    ];
  };

  const metricLabel =
    metric === 'jaccard'
      ? 'Jaccard Index'
      : metric === 'overlap'
      ? 'Overlap Coefficient'
      : 'Shared Gene Count';

  const desc = `Pairwise ${metricLabel} similarity heatmap across ${n} gene sets${clustered ? ' ordered by UPGMA hierarchical clustering' : ''}.`;

  return (
    <div className={compact ? 'w-full h-full flex items-center justify-center' : 'w-full overflow-x-auto'}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${viewW} ${viewH}`}
        preserveAspectRatio="xMidYMid meet"
        className={
          compact
            ? 'w-full h-full select-none'
            : 'w-full h-auto min-w-[480px] max-h-[540px] select-none'
        }
        role="img"
        aria-label={style.title || `Pairwise ${metricLabel} Heatmap`}
        style={{ fontFamily: fontStack }}
      >
        <title>{style.title || `GeneVenn 2.0 Pairwise ${metricLabel} Heatmap`}</title>
        <desc>{desc}</desc>

        {bgFill !== 'none' && <rect x="0" y="0" width={viewW} height={viewH} fill={bgFill} rx="6" />}

        {style.title.trim() && (
          <text
            x={viewW / 2}
            y={30}
            textAnchor="middle"
            fill={inkPrimary}
            fontSize={style.titleFontSize}
            fontWeight="600"
          >
            {style.title}
          </text>
        )}

        {/* Top Dendrogram (when hierarchical clustering is enabled) */}
        {clustered && clustering.root && <g aria-hidden="true">{renderDendrogramLines(clustering.root)}</g>}

        {/* Column Headers (angled slightly for clean readability) */}
        <g>
          {order.map((setIdx, colPos) => {
            const s = analysis.sets[setIdx];
            const cx = gridX + (colPos + 0.5) * cellSize;
            const cy = gridY - 10;
            const trunc = s.name.length > 16 ? `${s.name.slice(0, 14)}…` : s.name;
            return (
              <text
                key={`col-${s.id}`}
                x={cx}
                y={cy}
                textAnchor="start"
                fill={inkPrimary}
                fontSize={11.5}
                fontWeight="600"
                transform={`rotate(-32 ${cx} ${cy})`}
              >
                <tspan fill={s.color} fontWeight="700">
                  {s.letter}:{' '}
                </tspan>
                {trunc}
              </text>
            );
          })}
        </g>

        {/* Row Headers */}
        <g>
          {order.map((setIdx, rowPos) => {
            const s = analysis.sets[setIdx];
            const cy = gridY + (rowPos + 0.5) * cellSize + 4;
            const trunc = s.name.length > 18 ? `${s.name.slice(0, 16)}…` : s.name;
            return (
              <text
                key={`row-${s.id}`}
                x={gridX - 12}
                y={cy}
                textAnchor="end"
                fill={inkPrimary}
                fontSize={11.5}
                fontWeight="600"
              >
                <tspan fill={s.color} fontWeight="700">
                  {s.letter}:{' '}
                </tspan>
                {trunc}
              </text>
            );
          })}
        </g>

        {/* Heatmap Cells */}
        <g>
          {order.map((rowSetIdx, rPos) =>
            order.map((colSetIdx, cPos) => {
              const val = valueMatrix[rowSetIdx][colSetIdx];
              const norm = maxVal > 0 ? val / maxVal : 0;
              const fillHex = getHeatmapColor(norm, isDark);
              const { ink } = getAccessibleInkColor(fillHex);
              const x = gridX + cPos * cellSize;
              const y = gridY + rPos * cellSize;
              const mask = (1 << rowSetIdx) | (1 << colSetIdx);
              const isSelected = selectedMask === mask && rowSetIdx !== colSetIdx;

              const setA = analysis.sets[rowSetIdx];
              const setB = analysis.sets[colSetIdx];
              const pairStat = analysis.pairwise.find(
                (p) =>
                  (p.indexA === rowSetIdx && p.indexB === colSetIdx) ||
                  (p.indexA === colSetIdx && p.indexB === rowSetIdx)
              );
              const sharedCnt =
                rowSetIdx === colSetIdx ? setA.uniqueCount : pairStat?.sharedCount ?? 0;
              const displayText = metric === 'shared' ? val.toLocaleString() : val.toFixed(2);

              return (
                <g
                  key={`${rowSetIdx}-${colSetIdx}`}
                  role="button"
                  tabIndex={0}
                  aria-label={`${setA.letter} (${setA.name}) vs ${setB.letter} (${setB.name}): ${metricLabel} ${displayText}, ${sharedCnt} shared genes.`}
                  className="cursor-pointer focus:outline-none"
                  onClick={() => onSelectMask(mask)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectMask(mask);
                    }
                  }}
                  onMouseEnter={(e) => {
                    const rect = svgRef.current?.getBoundingClientRect();
                    if (!rect) return;
                    onHoverTooltip({
                      x: e.clientX - rect.left,
                      y: e.clientY - rect.top,
                      title:
                        rowSetIdx === colSetIdx
                          ? `${setA.letter}: ${setA.name}`
                          : `${setA.letter} ∩ ${setB.letter} (${metricLabel}: ${displayText})`,
                      subtitle:
                        rowSetIdx === colSetIdx
                          ? 'Self comparison (total unique genes)'
                          : `${setA.name} & ${setB.name}`,
                      count: sharedCnt,
                      pct:
                        analysis.unionKeys.length > 0
                          ? (sharedCnt / analysis.unionKeys.length) * 100
                          : 0,
                    });
                  }}
                  onMouseLeave={() => onHoverTooltip(null)}
                >
                  <rect
                    x={x + 1}
                    y={y + 1}
                    width={cellSize - 2}
                    height={cellSize - 2}
                    fill={fillHex}
                    stroke={isSelected ? (isDark ? '#FDE047' : '#0F172A') : isDark ? '#0F172A' : '#FFFFFF'}
                    strokeWidth={isSelected ? 2.5 : 1}
                    rx="3"
                  />
                  <text
                    x={x + cellSize / 2}
                    y={y + cellSize / 2 + 4}
                    textAnchor="middle"
                    fill={ink}
                    fontSize={cellSize >= 64 ? 13 : 11}
                    fontWeight="700"
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  >
                    {displayText}
                  </text>
                </g>
              );
            })
          )}
        </g>

        {/* Color Scale Legend */}
        <g transform={`translate(${gridX + gridSize + 28}, ${gridY})`}>
          <text x="0" y="-10" fill={inkMuted} fontSize={10.5} fontWeight="600">
            {metricLabel}
          </text>
          {Array.from({ length: 24 }, (_, idx) => {
            const frac = 1 - idx / 23;
            const segH = Math.min(180, gridSize) / 24;
            return (
              <rect
                key={idx}
                x="0"
                y={idx * segH}
                width="16"
                height={segH + 0.6}
                fill={getHeatmapColor(frac, isDark)}
              />
            );
          })}
          <rect
            x="0"
            y="0"
            width="16"
            height={Math.min(180, gridSize)}
            fill="none"
            stroke={inkMuted}
            strokeWidth="0.75"
          />
          <text
            x="22"
            y="9"
            fill={inkMuted}
            fontSize={10}
            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          >
            {metric === 'shared' ? maxVal.toLocaleString() : '1.00'}
          </text>
          <text
            x="22"
            y={Math.min(180, gridSize) / 2 + 3}
            fill={inkMuted}
            fontSize={10}
            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          >
            {metric === 'shared' ? Math.round(maxVal / 2).toLocaleString() : '0.50'}
          </text>
          <text
            x="22"
            y={Math.min(180, gridSize)}
            fill={inkMuted}
            fontSize={10}
            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          >
            {metric === 'shared' ? '0' : '0.00'}
          </text>
        </g>
      </svg>
    </div>
  );
};
