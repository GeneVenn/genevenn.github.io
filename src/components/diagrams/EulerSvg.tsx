/**
 * @module components/diagrams/EulerSvg
 * Interactive SVG renderer for area-proportional 2-set and 3-set Euler diagrams powered by
 * `computeEulerLayout` and `computeEulerTightViewBox`.
 *
 * Automatically crops the SVG `viewBox` to the solved circles and draggable labels to eliminate
 * excess whitespace, displays area-fit diagnostics, and provides a one-click fallback to Classic
 * Venn or UpSet when circular area proportionality is geometrically infeasible (4+ sets).
 */

import React, { useMemo, useRef, useState } from 'react';
import type { LabelOffset, OverlapAnalysis, StyleOptions, VizMode } from '../../types';
import { computeEulerLayout, computeEulerTightViewBox } from '../../utils/eulerLayout';
import {
  compositeColorsOverBackground,
  getAccessibleInkColor,
  getFontFamilyStack,
} from '../../utils/palettes';
import { SvgPatterns } from './SvgPatterns';
import type { DiagramTooltipData } from './VennSvg';

interface EulerSvgProps {
  svgRef: React.RefObject<SVGSVGElement | null>;
  analysis: OverlapAnalysis;
  style: StyleOptions;
  selectedMask: number | null;
  onSelectMask: (mask: number) => void;
  labelOffsets: Record<string, LabelOffset>;
  onUpdateLabelOffset: (key: string, offset: LabelOffset) => void;
  onHoverTooltip: (tip: DiagramTooltipData | null) => void;
  onSwitchMode: (mode: VizMode) => void;
  compact?: boolean;
}

const SOLVER_W = 760;
const SOLVER_H = 500;

export const EulerSvg: React.FC<EulerSvgProps> = ({
  svgRef,
  analysis,
  style,
  selectedMask,
  onSelectMask,
  labelOffsets,
  onUpdateLabelOffset,
  onHoverTooltip,
  onSwitchMode,
  compact = false,
}) => {
  const layout = useMemo(() => computeEulerLayout(analysis, SOLVER_W, SOLVER_H), [analysis]);
  const tight = useMemo(
    () =>
      computeEulerTightViewBox(
        layout,
        analysis.sets,
        {
          showSetNames: style.showSetNames,
          showSetTotals: style.showSetTotals,
          labelFontSize: style.labelFontSize,
          title: style.title,
          titleFontSize: style.titleFontSize,
          strokeWidth: style.strokeWidth,
        },
        labelOffsets
      ),
    [
      layout,
      analysis.sets,
      style.showSetNames,
      style.showSetTotals,
      style.labelFontSize,
      style.title,
      style.titleFontSize,
      style.strokeWidth,
      labelOffsets,
    ]
  );

  const dragRef = useRef<{
    key: string;
    startX: number;
    startY: number;
    origDx: number;
    origDy: number;
    moved: boolean;
  } | null>(null);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);

  const isDark = style.background === 'dark';
  const bgFill =
    style.background === 'dark' ? '#0F172A' : style.background === 'white' ? '#FFFFFF' : 'none';
  const titleColor = isDark ? '#F8FAFC' : '#0F172A';
  const subTextColor = isDark ? '#CBD5E1' : '#334155';
  const fontStack = getFontFamilyStack(style.fontFamily);

  if (!layout.feasible) {
    return (
      <div className="flex flex-col items-center justify-center py-8 px-5 text-center gv-surface-alt border rounded-lg">
        <p className="text-sm font-semibold gv-text">
          Area-Proportional Euler Layout Not Available for {analysis.sets.length} Sets
        </p>
        <p className="mt-1.5 max-w-lg text-xs gv-text-muted leading-relaxed">
          {layout.reason}
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => onSwitchMode('upset')}
            className="px-3.5 py-1.5 text-xs font-medium gv-btn-primary rounded-md transition-colors gv-ring"
          >
            Switch to UpSet Plot
          </button>
          <button
            type="button"
            onClick={() => onSwitchMode('venn')}
            className="px-3.5 py-1.5 text-xs font-medium gv-btn-secondary border rounded-md transition-colors gv-ring"
          >
            Switch to Classic Venn
          </button>
        </div>
      </div>
    );
  }

  const clientToSvg = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: clientX, y: clientY };
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: clientX, y: clientY };
    const t = pt.matrixTransform(ctm.inverse());
    return { x: t.x, y: t.y };
  };

  const startDrag = (key: string, e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const p = clientToSvg(e.clientX, e.clientY);
    const curr = labelOffsets[key] ?? { dx: 0, dy: 0 };
    dragRef.current = {
      key,
      startX: p.x,
      startY: p.y,
      origDx: curr.dx,
      origDy: curr.dy,
      moved: false,
    };
    setDraggingKey(key);
  };

  const moveDrag = (e: React.PointerEvent) => {
    const ds = dragRef.current;
    if (!ds) return;
    const p = clientToSvg(e.clientX, e.clientY);
    if (Math.hypot(p.x - ds.startX, p.y - ds.startY) > 3) ds.moved = true;
    onUpdateLabelOffset(ds.key, {
      dx: ds.origDx + (p.x - ds.startX),
      dy: ds.origDy + (p.y - ds.startY),
    });
  };

  const endDrag = (maskToSelect?: number) => {
    const ds = dragRef.current;
    dragRef.current = null;
    setDraggingKey(null);
    if (ds && !ds.moved && maskToSelect !== undefined) {
      onSelectMask(maskToSelect);
    }
  };

  const desc = `Area-proportional Euler diagram comparing ${analysis.sets.length} gene sets. Union: ${analysis.unionKeys.length} genes. Max area relative error: ${(layout.maxRelativeError * 100).toFixed(1)}%.`;

  return (
    <div className={compact ? 'w-full h-full flex flex-col items-center justify-center gap-1.5' : 'w-full space-y-2.5'}>
      {layout.reason && !compact && (
        <div
          role="status"
          className="px-3 py-2 text-xs text-amber-900 dark:text-amber-100 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-700 rounded-md flex flex-wrap items-center justify-between gap-2"
        >
          <span>{layout.reason}</span>
          <button
            type="button"
            onClick={() => onSwitchMode('venn')}
            className="font-medium underline whitespace-nowrap"
          >
            View Classic Venn
          </button>
        </div>
      )}

      <svg
        ref={svgRef}
        viewBox={`${tight.x} ${tight.y} ${tight.width} ${tight.height}`}
        preserveAspectRatio="xMidYMid meet"
        className={compact ? 'w-full h-full select-none' : 'w-full h-auto max-h-[500px] select-none'}
        role="img"
        aria-label={style.title || 'GeneVenn Area-Proportional Euler Diagram'}
        style={{ fontFamily: fontStack }}
        onPointerMove={moveDrag}
        onPointerUp={() => endDrag()}
      >
        <title>{style.title || 'GeneVenn 2.0 Area-Proportional Euler Diagram'}</title>
        <desc>{desc}</desc>

        {style.usePatterns && <SvgPatterns sets={analysis.sets} prefix="euler-pat" />}

        {bgFill !== 'none' && (
          <rect
            x={tight.x}
            y={tight.y}
            width={tight.width}
            height={tight.height}
            fill={bgFill}
            rx="6"
          />
        )}

        {style.title.trim() && (
          <text
            x={tight.x + tight.width / 2}
            y={tight.titleY}
            textAnchor="middle"
            fill={titleColor}
            fontSize={style.titleFontSize}
            fontWeight="600"
          >
            {style.title}
          </text>
        )}

        {/* Proportional circles */}
        <g aria-hidden="true">
          {layout.circles.map((c) => {
            const set = analysis.sets[c.setIndex];
            if (!set || c.r <= 0) return null;
            return (
              <g key={set.id}>
                <circle
                  cx={c.cx}
                  cy={c.cy}
                  r={c.r}
                  fill={set.color}
                  fillOpacity={style.fillOpacity}
                  stroke={set.color}
                  strokeWidth={style.strokeWidth}
                />
                {style.usePatterns && (
                  <circle
                    cx={c.cx}
                    cy={c.cy}
                    r={c.r}
                    fill={`url(#euler-pat-${c.setIndex})`}
                    stroke="none"
                  />
                )}
              </g>
            );
          })}
        </g>

        {/* Set labels placed tightly outside circles (draggable) */}
        {style.showSetNames && (
          <g>
            {tight.setLabels.map((lbl) => {
              const set = analysis.sets[lbl.setIndex];
              if (!set) return null;
              const key = `euler-set-${lbl.setIndex}`;
              const off = labelOffsets[key] ?? { dx: 0, dy: 0 };
              const trunc = set.name.length > 22 ? `${set.name.slice(0, 20)}…` : set.name;

              return (
                <g
                  key={key}
                  transform={`translate(${lbl.x + off.dx}, ${lbl.y + off.dy})`}
                  className="cursor-grab active:cursor-grabbing"
                  onPointerDown={(e) => startDrag(key, e)}
                >
                  <text
                    textAnchor={lbl.anchor}
                    fill={titleColor}
                    fontSize={Math.max(11, style.labelFontSize)}
                    fontWeight="600"
                  >
                    <tspan fill={set.color} fontWeight="700">
                      {set.letter}:{' '}
                    </tspan>
                    {trunc}
                  </text>
                  {style.showSetTotals && (
                    <text
                      y={14}
                      textAnchor={lbl.anchor}
                      fill={subTextColor}
                      fontSize={Math.max(10, style.labelFontSize - 2)}
                      fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                    >
                      n = {set.uniqueCount.toLocaleString()}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        )}

        {/* Region count labels */}
        <g>
          {Array.from(layout.labelPositions.entries()).map(([mask, pos]) => {
            const region = analysis.regionsByMask.get(mask);
            if (!region || region.exclusiveCount === 0) return null;
            const key = `euler-reg-${mask}`;
            const off = labelOffsets[key] ?? { dx: 0, dy: 0 };
            const isSelected = selectedMask === mask;

            const colors = region.setIndices
              .map((i) => analysis.sets[i]?.color)
              .filter(Boolean) as string[];
            const blended = compositeColorsOverBackground(colors, style.fillOpacity, style.background);
            const { ink, halo } = getAccessibleInkColor(blended);

            const countText = style.showCounts ? region.exclusiveCount.toLocaleString() : '';
            const pctText = style.showPercentages ? `${region.exclusivePctUnion.toFixed(1)}%` : '';

            return (
              <g
                key={key}
                transform={`translate(${pos.x + off.dx}, ${pos.y + off.dy})`}
                role="button"
                tabIndex={0}
                aria-label={`Euler region ${region.expression}: ${region.exclusiveCount} genes (${region.exclusivePctUnion.toFixed(1)}% of union).`}
                aria-pressed={isSelected}
                className="cursor-pointer focus:outline-none"
                onPointerDown={(e) => startDrag(key, e)}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  endDrag(mask);
                }}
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
                    title: region.expression,
                    subtitle: region.label,
                    count: region.exclusiveCount,
                    pct: region.exclusivePctUnion,
                  });
                }}
                onMouseLeave={() => onHoverTooltip(null)}
              >
                <circle
                  r={20}
                  fill={isSelected ? (isDark ? 'rgba(56,189,248,0.22)' : 'rgba(29,78,216,0.12)') : 'transparent'}
                  stroke={isSelected ? (isDark ? '#38BDF8' : '#1D4ED8') : draggingKey === key ? '#64748B' : 'transparent'}
                  strokeWidth={isSelected ? 2 : 1}
                />
                {countText && (
                  <text
                    textAnchor="middle"
                    dominantBaseline="central"
                    y={pctText ? -6 : 0}
                    fill={ink}
                    fontSize={style.labelFontSize}
                    fontWeight="700"
                    paintOrder="stroke"
                    stroke={halo}
                    strokeWidth="3"
                    strokeLinejoin="round"
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    {countText}
                  </text>
                )}
                {pctText && (
                  <text
                    textAnchor="middle"
                    dominantBaseline="central"
                    y={countText ? 9 : 0}
                    fill={ink}
                    fontSize={Math.max(9, style.labelFontSize - 2.5)}
                    fontWeight="600"
                    paintOrder="stroke"
                    stroke={halo}
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    {pctText}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
};
