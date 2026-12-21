/**
 * @module components/diagrams/VennSvg
 * Interactive SVG renderer for classic 2-set, 3-set, 4-set (Branko Grünbaum rotated ellipses),
 * and 5-set (symmetric 5-ellipse) Venn diagrams.
 *
 * Computes a tight bounding `viewBox` over all rotated shapes and draggable set labels, and
 * blends overlapping fill colors over the figure canvas background via `compositeColorsOverBackground`
 * so region counts always meet WCAG 2.1 AA contrast with subtle paint-order halos.
 */

import React, { useMemo, useRef, useState } from 'react';
import type { LabelOffset, OverlapAnalysis, RegionInfo, StyleOptions } from '../../types';
import {
  compositeColorsOverBackground,
  getAccessibleInkColor,
  getFontFamilyStack,
} from '../../utils/palettes';
import { SvgPatterns } from './SvgPatterns';

export interface DiagramTooltipData {
  x: number;
  y: number;
  title: string;
  subtitle: string;
  count: number;
  pct: number;
}

interface VennShape {
  setIndex: number;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rotationDeg: number;
  labelX: number;
  labelY: number;
  labelAnchor: 'start' | 'middle' | 'end';
}

interface VennSvgProps {
  svgRef: React.RefObject<SVGSVGElement | null>;
  analysis: OverlapAnalysis;
  style: StyleOptions;
  selectedMask: number | null;
  onSelectMask: (mask: number) => void;
  labelOffsets: Record<string, LabelOffset>;
  onUpdateLabelOffset: (key: string, offset: LabelOffset) => void;
  onHoverTooltip: (tip: DiagramTooltipData | null) => void;
  compact?: boolean;
}

const VIEW_W = 760;
const VIEW_H = 520;

function pointInEllipse(px: number, py: number, s: VennShape): boolean {
  const rad = (-s.rotationDeg * Math.PI) / 180;
  const dx = px - s.cx;
  const dy = py - s.cy;
  const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
  const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
  return (rx * rx) / (s.rx * s.rx) + (ry * ry) / (s.ry * s.ry) <= 1.0;
}

function getClassicVennShapes(count: number): VennShape[] {
  const cx = VIEW_W / 2;
  const cy = VIEW_H / 2 + 16;

  if (count === 2) {
    return [
      {
        setIndex: 0,
        cx: cx - 96,
        cy,
        rx: 150,
        ry: 150,
        rotationDeg: 0,
        labelX: cx - 180,
        labelY: cy - 166,
        labelAnchor: 'middle',
      },
      {
        setIndex: 1,
        cx: cx + 96,
        cy,
        rx: 150,
        ry: 150,
        rotationDeg: 0,
        labelX: cx + 180,
        labelY: cy - 166,
        labelAnchor: 'middle',
      },
    ];
  }

  if (count === 3) {
    const r = 128;
    const offset = 76;
    return [
      {
        setIndex: 0,
        cx: cx - offset,
        cy: cy - 42,
        rx: r,
        ry: r,
        rotationDeg: 0,
        labelX: cx - 195,
        labelY: cy - 178,
        labelAnchor: 'middle',
      },
      {
        setIndex: 1,
        cx: cx + offset,
        cy: cy - 42,
        rx: r,
        ry: r,
        rotationDeg: 0,
        labelX: cx + 195,
        labelY: cy - 178,
        labelAnchor: 'middle',
      },
      {
        setIndex: 2,
        cx,
        cy: cy + 78,
        rx: r,
        ry: r,
        rotationDeg: 0,
        labelX: cx,
        labelY: cy + 224,
        labelAnchor: 'middle',
      },
    ];
  }

  if (count === 4) {
    // Classic symmetrical 4-ellipse Venn diagram (all 15 non-empty intersections cleanly separated)
    return [
      {
        setIndex: 0,
        cx: cx - 82,
        cy: cy + 22,
        rx: 174,
        ry: 96,
        rotationDeg: 40,
        labelX: cx - 255,
        labelY: cy - 86,
        labelAnchor: 'end',
      },
      {
        setIndex: 1,
        cx: cx - 24,
        cy: cy - 28,
        rx: 174,
        ry: 96,
        rotationDeg: 40,
        labelX: cx - 135,
        labelY: cy - 182,
        labelAnchor: 'middle',
      },
      {
        setIndex: 2,
        cx: cx + 24,
        cy: cy - 28,
        rx: 174,
        ry: 96,
        rotationDeg: -40,
        labelX: cx + 135,
        labelY: cy - 182,
        labelAnchor: 'middle',
      },
      {
        setIndex: 3,
        cx: cx + 82,
        cy: cy + 22,
        rx: 174,
        ry: 96,
        rotationDeg: -40,
        labelX: cx + 255,
        labelY: cy - 86,
        labelAnchor: 'start',
      },
    ];
  }

  if (count === 5) {
    // Branko Grunbaum 5-ellipse rotationally symmetrical Venn diagram
    const shapes: VennShape[] = [];
    const offsetR = 46;
    const labelR = 216;
    for (let i = 0; i < 5; i++) {
      const angleDeg = -90 + i * 72;
      const rad = (angleDeg * Math.PI) / 180;
      const sx = cx + offsetR * Math.cos(rad);
      const sy = cy + offsetR * Math.sin(rad);
      const lx = cx + labelR * Math.cos(rad);
      const ly = cy + labelR * Math.sin(rad);
      shapes.push({
        setIndex: i,
        cx: sx,
        cy: sy,
        rx: 162,
        ry: 86,
        rotationDeg: angleDeg + 18,
        labelX: lx,
        labelY: ly,
        labelAnchor: Math.cos(rad) > 0.25 ? 'start' : Math.cos(rad) < -0.25 ? 'end' : 'middle',
      });
    }
    return shapes;
  }

  // 6 sets: symmetrical 6-ellipse rosette (paired with UpSet Plot recommendation banner)
  const shapes: VennShape[] = [];
  const offsetR = 54;
  const labelR = 220;
  const cap = Math.min(count, 6);
  for (let i = 0; i < cap; i++) {
    const angleDeg = -90 + i * 60;
    const rad = (angleDeg * Math.PI) / 180;
    shapes.push({
      setIndex: i,
      cx: cx + offsetR * Math.cos(rad),
      cy: cy + offsetR * Math.sin(rad),
      rx: 158,
      ry: 82,
      rotationDeg: angleDeg + 15,
      labelX: cx + labelR * Math.cos(rad),
      labelY: cy + labelR * Math.sin(rad),
      labelAnchor: Math.cos(rad) > 0.25 ? 'start' : Math.cos(rad) < -0.25 ? 'end' : 'middle',
    });
  }
  return shapes;
}

/**
 * Sample interior grid points across all shapes to find exact geometric label centroids
 * for every bitmask present in the Venn layout (guarantees accurate placement for 2–6 sets).
 */
function computeRegionCentroids(shapes: VennShape[]): Map<number, { x: number; y: number; areaPts: number }> {
  const step = shapes.length >= 5 ? 4 : 5;
  const sumX = new Map<number, number>();
  const sumY = new Map<number, number>();
  const count = new Map<number, number>();

  for (let x = 60; x <= VIEW_W - 60; x += step) {
    for (let y = 65; y <= VIEW_H - 35; y += step) {
      let mask = 0;
      for (let i = 0; i < shapes.length; i++) {
        if (pointInEllipse(x, y, shapes[i])) {
          mask |= 1 << i;
        }
      }
      if (mask > 0) {
        sumX.set(mask, (sumX.get(mask) ?? 0) + x);
        sumY.set(mask, (sumY.get(mask) ?? 0) + y);
        count.set(mask, (count.get(mask) ?? 0) + 1);
      }
    }
  }

  const result = new Map<number, { x: number; y: number; areaPts: number }>();
  for (const [mask, cnt] of count.entries()) {
    result.set(mask, {
      x: (sumX.get(mask) ?? 0) / cnt,
      y: (sumY.get(mask) ?? 0) / cnt,
      areaPts: cnt,
    });
  }
  return result;
}

export const VennSvg: React.FC<VennSvgProps> = ({
  svgRef,
  analysis,
  style,
  selectedMask,
  onSelectMask,
  labelOffsets,
  onUpdateLabelOffset,
  onHoverTooltip,
  compact = false,
}) => {
  const displaySetCount = Math.min(analysis.sets.length, 6);
  const shapes = useMemo(() => getClassicVennShapes(displaySetCount), [displaySetCount]);
  const centroids = useMemo(() => computeRegionCentroids(shapes), [shapes]);

  // Compute tight viewBox around active Venn ellipses and outer set labels
  const tightBox = useMemo(() => {
    if (shapes.length === 0) {
      return { x: 0, y: 0, width: VIEW_W, height: VIEW_H, titleY: 28 };
    }
    const strokePad = Math.max(2, style.strokeWidth);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const sh of shapes) {
      const rad = (sh.rotationDeg * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const halfW = Math.hypot(sh.rx * cos, sh.ry * sin) + strokePad;
      const halfH = Math.hypot(sh.rx * sin, sh.ry * cos) + strokePad;
      minX = Math.min(minX, sh.cx - halfW);
      maxX = Math.max(maxX, sh.cx + halfW);
      minY = Math.min(minY, sh.cy - halfH);
      maxY = Math.max(maxY, sh.cy + halfH);

      if (style.showSetNames) {
        const set = analysis.sets[sh.setIndex];
        const off = labelOffsets[`set-${sh.setIndex}`] ?? { dx: 0, dy: 0 };
        const lx = sh.labelX + off.dx;
        const ly = sh.labelY + off.dy;
        const fontSize = Math.max(11, style.labelFontSize);
        const estW = Math.max(70, (Math.min(set?.name.length ?? 8, 22) + 3) * fontSize * 0.56);
        if (sh.labelAnchor === 'middle') {
          minX = Math.min(minX, lx - estW / 2);
          maxX = Math.max(maxX, lx + estW / 2);
        } else if (sh.labelAnchor === 'end') {
          minX = Math.min(minX, lx - estW);
          maxX = Math.max(maxX, lx + 8);
        } else {
          minX = Math.min(minX, lx - 8);
          maxX = Math.max(maxX, lx + estW);
        }
        minY = Math.min(minY, ly - fontSize);
        maxY = Math.max(maxY, ly + (style.showSetTotals ? 20 : 6));
      }
    }

    const hasTitle = style.title.trim().length > 0;
    const titleBand = hasTitle ? Math.max(26, style.titleFontSize + 14) : 0;
    const padX = 14;
    const padY = 12;
    const x = Math.floor(minX - padX);
    const y = Math.floor(minY - padY - titleBand);
    const width = Math.ceil(maxX - minX + padX * 2);
    const height = Math.ceil(maxY - minY + padY * 2 + titleBand);
    return {
      x,
      y,
      width,
      height,
      titleY: y + Math.max(18, style.titleFontSize + 4),
    };
  }, [shapes, analysis.sets, labelOffsets, style.showSetNames, style.showSetTotals, style.labelFontSize, style.strokeWidth, style.title, style.titleFontSize]);

  const dragStateRef = useRef<{
    key: string;
    startSvgX: number;
    startSvgY: number;
    origDx: number;
    origDy: number;
    moved: boolean;
  } | null>(null);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);

  const isDark = style.background === 'dark';
  const bgFill = style.background === 'dark' ? '#0F172A' : style.background === 'white' ? '#FFFFFF' : 'none';
  const titleColor = isDark ? '#F8FAFC' : '#0F172A';
  const subTextColor = isDark ? '#CBD5E1' : '#334155';
  const fontStack = getFontFamilyStack(style.fontFamily);

  const clientToSvg = (clientX: number, clientY: number): { x: number; y: number } => {
    const svg = svgRef.current;
    if (!svg) return { x: clientX, y: clientY };
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: clientX, y: clientY };
    const transformed = pt.matrixTransform(ctm.inverse());
    return { x: transformed.x, y: transformed.y };
  };

  const handleDragStart = (key: string, e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const svgPt = clientToSvg(e.clientX, e.clientY);
    const curr = labelOffsets[key] ?? { dx: 0, dy: 0 };
    dragStateRef.current = {
      key,
      startSvgX: svgPt.x,
      startSvgY: svgPt.y,
      origDx: curr.dx,
      origDy: curr.dy,
      moved: false,
    };
    setDraggingKey(key);
  };

  const handleDragMove = (e: React.PointerEvent) => {
    const ds = dragStateRef.current;
    if (!ds) return;
    const svgPt = clientToSvg(e.clientX, e.clientY);
    const dx = ds.origDx + (svgPt.x - ds.startSvgX);
    const dy = ds.origDy + (svgPt.y - ds.startSvgY);
    if (Math.hypot(svgPt.x - ds.startSvgX, svgPt.y - ds.startSvgY) > 3) {
      ds.moved = true;
    }
    onUpdateLabelOffset(ds.key, { dx, dy });
  };

  const handleDragEnd = (maskToSelect?: number) => {
    const ds = dragStateRef.current;
    dragStateRef.current = null;
    setDraggingKey(null);
    if (ds && !ds.moved && maskToSelect !== undefined) {
      onSelectMask(maskToSelect);
    }
  };

  const visibleRegions: Array<{ region: RegionInfo; cx: number; cy: number }> = useMemo(() => {
    const out: Array<{ region: RegionInfo; cx: number; cy: number }> = [];
    for (const [mask, c] of centroids.entries()) {
      const region = analysis.regionsByMask.get(mask);
      if (!region) continue;
      // For 5-6 sets, only show empty 0 labels if area is large enough, always show non-empty regions
      if (displaySetCount >= 5 && region.exclusiveCount === 0 && c.areaPts < 18) continue;
      out.push({ region, cx: c.x, cy: c.y });
    }
    return out;
  }, [centroids, analysis.regionsByMask, displaySetCount]);

  const descText = useMemo(() => {
    const setSummary = analysis.sets
      .map((s) => `${s.letter}: ${s.name} (${s.uniqueCount} unique genes)`)
      .join('; ');
    return `Classic Venn diagram comparing ${analysis.sets.length} gene sets. Total union: ${analysis.unionKeys.length} genes. Core overlap: ${analysis.coreKeys.length} genes. ${setSummary}.`;
  }, [analysis]);

  const regionFontSize =
    displaySetCount >= 5
      ? Math.max(9, style.labelFontSize - 3)
      : displaySetCount === 4
      ? Math.max(10, style.labelFontSize - 1)
      : style.labelFontSize;

  return (
    <svg
      ref={svgRef}
      viewBox={`${tightBox.x} ${tightBox.y} ${tightBox.width} ${tightBox.height}`}
      preserveAspectRatio="xMidYMid meet"
      className={compact ? 'w-full h-full select-none' : 'w-full h-auto max-h-[520px] select-none'}
      role="img"
      aria-label={style.title || 'GeneVenn Classic Venn Diagram'}
      style={{ fontFamily: fontStack }}
      onPointerMove={handleDragMove}
      onPointerUp={() => handleDragEnd()}
    >
      <title>{style.title || 'GeneVenn 2.0 Classic Venn Diagram'}</title>
      <desc>{descText}</desc>

      {style.usePatterns && <SvgPatterns sets={analysis.sets.slice(0, displaySetCount)} prefix="venn-pat" />}

      {bgFill !== 'none' && (
        <rect
          x={tightBox.x}
          y={tightBox.y}
          width={tightBox.width}
          height={tightBox.height}
          fill={bgFill}
          rx="6"
        />
      )}

      {style.title.trim() && (
        <text
          x={tightBox.x + tightBox.width / 2}
          y={tightBox.titleY}
          textAnchor="middle"
          fill={titleColor}
          fontSize={style.titleFontSize}
          fontWeight="600"
          letterSpacing="-0.01em"
        >
          {style.title}
        </text>
      )}

      {/* Set ellipses / circles */}
      <g aria-hidden="true">
        {shapes.map((sh) => {
          const set = analysis.sets[sh.setIndex];
          if (!set) return null;
          const transform =
            sh.rotationDeg !== 0
              ? `rotate(${sh.rotationDeg} ${sh.cx} ${sh.cy})`
              : undefined;
          return (
            <g key={set.id}>
              <ellipse
                cx={sh.cx}
                cy={sh.cy}
                rx={sh.rx}
                ry={sh.ry}
                transform={transform}
                fill={set.color}
                fillOpacity={style.fillOpacity}
                stroke={set.color}
                strokeWidth={style.strokeWidth}
              />
              {style.usePatterns && (
                <ellipse
                  cx={sh.cx}
                  cy={sh.cy}
                  rx={sh.rx}
                  ry={sh.ry}
                  transform={transform}
                  fill={`url(#venn-pat-${sh.setIndex})`}
                  stroke="none"
                />
              )}
            </g>
          );
        })}
      </g>

      {/* Set name + total headers (draggable) */}
      {style.showSetNames && (
        <g>
          {shapes.map((sh) => {
            const set = analysis.sets[sh.setIndex];
            if (!set) return null;
            const key = `set-${sh.setIndex}`;
            const offset = labelOffsets[key] ?? { dx: 0, dy: 0 };
            const lx = sh.labelX + offset.dx;
            const ly = sh.labelY + offset.dy;
            const truncatedName =
              set.name.length > 22 ? `${set.name.slice(0, 20)}…` : set.name;

            return (
              <g
                key={key}
                transform={`translate(${lx}, ${ly})`}
                className="cursor-grab active:cursor-grabbing"
                onPointerDown={(e) => handleDragStart(key, e)}
              >
                <text
                  textAnchor={sh.labelAnchor}
                  fill={titleColor}
                  fontSize={Math.max(11, style.labelFontSize)}
                  fontWeight="600"
                >
                  <tspan fill={set.color} fontWeight="700">
                    {set.letter}:{' '}
                  </tspan>
                  {truncatedName}
                </text>
                {style.showSetTotals && (
                  <text
                    y={16}
                    textAnchor={sh.labelAnchor}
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

      {/* Interactive region counts & percentages (clickable, keyboard-accessible, draggable) */}
      <g>
        {visibleRegions.map(({ region, cx, cy }) => {
          const key = `region-${region.mask}`;
          const offset = labelOffsets[key] ?? { dx: 0, dy: 0 };
          const x = cx + offset.dx;
          const y = cy + offset.dy;
          const isSelected = selectedMask === region.mask;

          const activeColors = region.setIndices
            .map((i) => analysis.sets[i]?.color)
            .filter(Boolean) as string[];
          const blendedBg = compositeColorsOverBackground(
            activeColors,
            style.fillOpacity,
            style.background
          );
          const { ink, halo } = getAccessibleInkColor(blendedBg);

          const countText = style.showCounts ? region.exclusiveCount.toLocaleString() : '';
          const pctText = style.showPercentages
            ? `${region.exclusivePctUnion.toFixed(1)}%`
            : '';

          return (
            <g
              key={key}
              transform={`translate(${x}, ${y})`}
              role="button"
              tabIndex={0}
              aria-label={`Region ${region.expression}: ${region.exclusiveCount} genes (${region.exclusivePctUnion.toFixed(1)}% of union). Press Enter to inspect in Explorer.`}
              aria-pressed={isSelected}
              className="cursor-pointer focus:outline-none"
              onPointerDown={(e) => handleDragStart(key, e)}
              onPointerUp={(e) => {
                e.stopPropagation();
                handleDragEnd(region.mask);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectMask(region.mask);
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
              {/* Selection highlight ring */}
              <circle
                r={displaySetCount >= 5 ? 14 : 20}
                fill={isSelected ? (isDark ? 'rgba(56,189,248,0.22)' : 'rgba(29,78,216,0.12)') : 'transparent'}
                stroke={isSelected ? (isDark ? '#38BDF8' : '#1D4ED8') : draggingKey === key ? '#64748B' : 'transparent'}
                strokeWidth={isSelected ? 2 : 1}
                strokeDasharray={draggingKey === key ? '3 2' : undefined}
              />

              {countText && (
                <text
                  textAnchor="middle"
                  dominantBaseline="central"
                  y={pctText ? -6 : 0}
                  fill={ink}
                  fontSize={regionFontSize}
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
                  fontSize={Math.max(9, regionFontSize - 2.5)}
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
  );
};
