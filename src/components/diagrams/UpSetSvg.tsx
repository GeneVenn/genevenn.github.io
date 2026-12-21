/**
 * @module components/diagrams/UpSetSvg
 * Interactive UpSet intersection plot renderer for 2–8 gene sets with horizontal set-size bars,
 * vertical exclusive-intersection bars, connected dot matrix, keyboard-accessible columns, and
 * size/degree sorting.
 */

import React, { useMemo } from 'react';
import type { OverlapAnalysis, StyleOptions } from '../../types';
import { getFontFamilyStack } from '../../utils/palettes';
import type { DiagramTooltipData } from './VennSvg';

interface UpSetSvgProps {
  svgRef: React.RefObject<SVGSVGElement | null>;
  analysis: OverlapAnalysis;
  style: StyleOptions;
  selectedMask: number | null;
  onSelectMask: (mask: number) => void;
  sortBy: 'size' | 'degree';
  hideEmpty: boolean;
  onHoverTooltip: (tip: DiagramTooltipData | null) => void;
  compact?: boolean;
}

export const UpSetSvg: React.FC<UpSetSvgProps> = ({
  svgRef,
  analysis,
  style,
  selectedMask,
  onSelectMask,
  sortBy,
  hideEmpty,
  onHoverTooltip,
  compact = false,
}) => {
  const isDark = style.background === 'dark';
  const bgFill =
    style.background === 'dark' ? '#0F172A' : style.background === 'white' ? '#FFFFFF' : 'none';
  const inkPrimary = isDark ? '#F8FAFC' : '#0F172A';
  const inkMuted = isDark ? '#94A3B8' : '#475569';
  const gridLine = isDark ? '#1E293B' : '#E2E8F0';
  const stripeBg = isDark ? 'rgba(30,41,59,0.55)' : 'rgba(241,245,249,0.75)';
  const inactiveDot = isDark ? '#334155' : '#CBD5E1';
  const barDefault = isDark ? '#60A5FA' : '#1E293B';
  const barSelected = isDark ? '#38BDF8' : '#1D4ED8';
  const fontStack = getFontFamilyStack(style.fontFamily);

  const intersections = useMemo(() => {
    const filtered = hideEmpty
      ? analysis.regions.filter((r) => r.exclusiveCount > 0)
      : [...analysis.regions];

    filtered.sort((a, b) => {
      if (sortBy === 'degree') {
        return (
          b.setIndices.length - a.setIndices.length ||
          b.exclusiveCount - a.exclusiveCount ||
          a.mask - b.mask
        );
      }
      return (
        b.exclusiveCount - a.exclusiveCount ||
        b.setIndices.length - a.setIndices.length ||
        a.mask - b.mask
      );
    });

    // Cap columns cleanly at 32 highest-priority intersections to preserve readability
    return filtered.slice(0, 32);
  }, [analysis.regions, hideEmpty, sortBy]);

  const setCount = analysis.sets.length;
  const maxSetSize = Math.max(...analysis.sets.map((s) => s.uniqueCount), 1);
  const maxInterSize = Math.max(...intersections.map((r) => r.exclusiveCount), 1);

  const leftBarW = 104;
  const labelW = 140;
  const matrixStartX = leftBarW + labelW + 22;
  const colStep = intersections.length > 20 ? 24 : intersections.length > 12 ? 32 : 42;
  const matrixW = Math.max(190, intersections.length * colStep + 18);
  const viewW = matrixStartX + matrixW + 18;

  const topTitleH = style.title.trim() ? 44 : 14;
  const topChartH = 195;
  const matrixTopY = topTitleH + topChartH + 22;
  const rowH = 29;
  const viewH = matrixTopY + setCount * rowH + 34;

  const desc = `UpSet plot showing ${intersections.length} intersections across ${setCount} gene sets. Total union: ${analysis.unionKeys.length} genes.`;

  if (intersections.length === 0) {
    return (
      <div className="py-10 px-6 text-center text-xs gv-text-muted gv-surface-alt border rounded-lg">
        No non-empty intersections found. Add genes to your sets or uncheck &ldquo;Hide empty intersections&rdquo;.
      </div>
    );
  }

  // Nice Y-axis ticks (0, 25%, 50%, 75%, 100%)
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({
    val: Math.round(maxInterSize * f),
    y: topTitleH + topChartH - f * (topChartH - 28),
  }));

  return (
    <div className={compact ? 'w-full h-full flex items-center justify-center' : 'w-full overflow-x-auto'}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${viewW} ${viewH}`}
        preserveAspectRatio="xMidYMid meet"
        className={
          compact
            ? 'w-full h-full select-none'
            : 'w-full h-auto min-w-[560px] max-h-[540px] select-none'
        }
        role="img"
        aria-label={style.title || 'GeneVenn UpSet Plot'}
        style={{ fontFamily: fontStack }}
      >
        <title>{style.title || 'GeneVenn 2.0 UpSet Plot'}</title>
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

        {/* Top Bar Chart Y-axis & Horizontal Grid */}
        <g>
          <text
            x={matrixStartX - 42}
            y={topTitleH + topChartH / 2}
            textAnchor="middle"
            fill={inkMuted}
            fontSize={11}
            fontWeight="600"
            transform={`rotate(-90 ${matrixStartX - 42} ${topTitleH + topChartH / 2})`}
          >
            Intersection Size
          </text>
          {yTicks.map((t, idx) => (
            <g key={idx}>
              <line
                x1={matrixStartX - 6}
                y1={t.y}
                x2={matrixStartX + intersections.length * colStep + 8}
                y2={t.y}
                stroke={gridLine}
                strokeWidth="1"
              />
              <text
                x={matrixStartX - 10}
                y={t.y + 3.5}
                textAnchor="end"
                fill={inkMuted}
                fontSize={10}
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                {t.val.toLocaleString()}
              </text>
            </g>
          ))}
        </g>

        {/* Matrix Row Stripes & Horizontal Set Size Bars */}
        <g>
          <text
            x={leftBarW / 2 + 12}
            y={matrixTopY + setCount * rowH + 22}
            textAnchor="middle"
            fill={inkMuted}
            fontSize={11}
            fontWeight="600"
          >
            Set Size
          </text>

          {analysis.sets.map((s, rowIdx) => {
            const ry = matrixTopY + rowIdx * rowH;
            const cy = ry + rowH / 2;
            const barW = Math.max(2, (s.uniqueCount / maxSetSize) * (leftBarW - 14));
            const trunc = s.name.length > 17 ? `${s.name.slice(0, 15)}…` : s.name;

            return (
              <g key={s.id}>
                {rowIdx % 2 === 0 && (
                  <rect
                    x={matrixStartX - 6}
                    y={ry}
                    width={intersections.length * colStep + 14}
                    height={rowH}
                    fill={stripeBg}
                    rx="3"
                  />
                )}
                {/* Horizontal set size bar growing leftward */}
                <rect
                  x={12 + (leftBarW - 14) - barW}
                  y={cy - 8}
                  width={barW}
                  height={16}
                  fill={s.color}
                  fillOpacity={0.85}
                  rx="2"
                />
                {style.showSetTotals && (
                  <text
                    x={12 + (leftBarW - 14) - barW - 4}
                    y={cy + 3.5}
                    textAnchor="end"
                    fill={inkMuted}
                    fontSize={9.5}
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  >
                    {s.uniqueCount.toLocaleString()}
                  </text>
                )}
                {/* Set label */}
                <text
                  x={leftBarW + 10}
                  y={cy + 4}
                  textAnchor="start"
                  fill={inkPrimary}
                  fontSize={11.5}
                  fontWeight="600"
                >
                  <tspan fill={s.color} fontWeight="700">
                    {s.letter}:{' '}
                  </tspan>
                  {trunc}
                </text>
              </g>
            );
          })}
        </g>

        {/* Vertical Intersection Bars + Connected Dot Matrix Columns */}
        <g>
          {intersections.map((reg, colIdx) => {
            const cx = matrixStartX + colIdx * colStep + colStep / 2;
            const barMaxH = topChartH - 28;
            const barH = reg.exclusiveCount > 0 ? Math.max(3, (reg.exclusiveCount / maxInterSize) * barMaxH) : 0;
            const barY = topTitleH + topChartH - barH;
            const barW = Math.min(24, colStep - 10);
            const isSelected = selectedMask === reg.mask;

            const activeRows = reg.setIndices;
            const minRow = activeRows.length > 0 ? Math.min(...activeRows) : 0;
            const maxRow = activeRows.length > 0 ? Math.max(...activeRows) : 0;

            return (
              <g
                key={reg.mask}
                role="button"
                tabIndex={0}
                aria-label={`Intersection ${reg.expression}: ${reg.exclusiveCount} genes (${reg.exclusivePctUnion.toFixed(1)}% of union).`}
                aria-pressed={isSelected}
                className="cursor-pointer focus:outline-none"
                onClick={() => onSelectMask(reg.mask)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectMask(reg.mask);
                  }
                }}
                onMouseEnter={(e) => {
                  const rect = svgRef.current?.getBoundingClientRect();
                  if (!rect) return;
                  onHoverTooltip({
                    x: e.clientX - rect.left,
                    y: e.clientY - rect.top,
                    title: reg.expression,
                    subtitle: reg.label,
                    count: reg.exclusiveCount,
                    pct: reg.exclusivePctUnion,
                  });
                }}
                onMouseLeave={() => onHoverTooltip(null)}
              >
                {/* Invisible full-column click hit box + selection tint */}
                <rect
                  x={cx - colStep / 2 + 1}
                  y={topTitleH}
                  width={colStep - 2}
                  height={topChartH + 26 + setCount * rowH}
                  fill={isSelected ? (isDark ? 'rgba(56,189,248,0.12)' : 'rgba(29,78,216,0.08)') : 'transparent'}
                  stroke={isSelected ? barSelected : 'transparent'}
                  strokeWidth={isSelected ? 1.5 : 0}
                  rx="3"
                />

                {/* Intersection Bar */}
                {barH > 0 && (
                  <rect
                    x={cx - barW / 2}
                    y={barY}
                    width={barW}
                    height={barH}
                    fill={isSelected ? barSelected : barDefault}
                    rx="2"
                  />
                )}

                {/* Count label above bar */}
                {style.showCounts && (
                  <text
                    x={cx}
                    y={barY - 6}
                    textAnchor="middle"
                    fill={isSelected ? barSelected : inkPrimary}
                    fontSize={intersections.length > 18 ? 9 : 10.5}
                    fontWeight="700"
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  >
                    {reg.exclusiveCount.toLocaleString()}
                  </text>
                )}

                {/* Connecting vertical line between active dots */}
                {activeRows.length >= 2 && (
                  <line
                    x1={cx}
                    y1={matrixTopY + minRow * rowH + rowH / 2}
                    x2={cx}
                    y2={matrixTopY + maxRow * rowH + rowH / 2}
                    stroke={isSelected ? barSelected : inkPrimary}
                    strokeWidth="2.4"
                  />
                )}

                {/* Dots for every set */}
                {analysis.sets.map((s, rowIdx) => {
                  const cy = matrixTopY + rowIdx * rowH + rowH / 2;
                  const active = (reg.mask & (1 << rowIdx)) !== 0;
                  return (
                    <circle
                      key={rowIdx}
                      cx={cx}
                      cy={cy}
                      r={active ? 6.5 : 4.5}
                      fill={active ? (isSelected ? barSelected : s.color) : inactiveDot}
                      stroke={active ? (isDark ? '#0F172A' : '#FFFFFF') : 'none'}
                      strokeWidth={active ? 1.2 : 0}
                    />
                  );
                })}
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
};
