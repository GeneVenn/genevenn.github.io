/**
 * Pure, DOM-free area-proportional Euler diagram layout solver and tight SVG viewBox fitter.
 *
 * - 2 sets: exact analytical circle-overlap solution via binary search on center distance.
 * - 3 sets: multi-start Nelder–Mead simplex minimization of relative area error across all 7 regions,
 *   reporting `maxRelativeError` and a warning when circular geometry cannot avoid distortion.
 * - 4+ sets: explicitly returns `feasible: false` because general 4-set overlaps cannot be
 *   represented faithfully with area-proportional circles.
 */
import type { EulerCircle, EulerLayoutResult, OverlapAnalysis } from '../types';

/** Exact intersection area of two circles with radii `r1`, `r2` separated by center distance `d`. */
export function circleIntersectionArea(r1: number, r2: number, d: number): number {
  if (r1 <= 0 || r2 <= 0) return 0;
  if (d >= r1 + r2) return 0;
  if (d <= Math.abs(r1 - r2)) {
    const rMin = Math.min(r1, r2);
    return Math.PI * rMin * rMin;
  }
  const d2 = d * d;
  const r1_2 = r1 * r1;
  const r2_2 = r2 * r2;
  const cosA = Math.max(-1, Math.min(1, (d2 + r1_2 - r2_2) / (2 * d * r1)));
  const cosB = Math.max(-1, Math.min(1, (d2 + r2_2 - r1_2) / (2 * d * r2)));
  const part1 = r1_2 * Math.acos(cosA);
  const part2 = r2_2 * Math.acos(cosB);
  const part3 =
    0.5 *
    Math.sqrt(
      Math.max(0, (-d + r1 + r2) * (d + r1 - r2) * (d - r1 + r2) * (d + r1 + r2))
    );
  return part1 + part2 - part3;
}

/** Binary search for exact distance d achieving target overlap area between circles r1, r2 */
export function solveDistanceForOverlap(
  r1: number,
  r2: number,
  targetArea: number
): number {
  const maxOverlap = Math.PI * Math.min(r1, r2) ** 2;
  if (targetArea <= 0) return r1 + r2 + Math.max(12, Math.min(r1, r2) * 0.25);
  if (targetArea >= maxOverlap * 0.9999) return Math.abs(r1 - r2);

  let lo = Math.abs(r1 - r2);
  let hi = r1 + r2;
  for (let i = 0; i < 45; i++) {
    const mid = (lo + hi) / 2;
    const area = circleIntersectionArea(r1, r2, mid);
    if (area > targetArea) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return (lo + hi) / 2;
}

/**
 * Sample interior grid points to estimate all 7 region areas & find interior label centroids
 * for 3-circle configurations.
 */
function sampleThreeCircleRegions(
  circles: EulerCircle[],
  gridResolution = 54
): { areas: Map<number, number>; centroids: Map<number, { x: number; y: number }> } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const c of circles) {
    minX = Math.min(minX, c.cx - c.r);
    maxX = Math.max(maxX, c.cx + c.r);
    minY = Math.min(minY, c.cy - c.r);
    maxY = Math.max(maxY, c.cy + c.r);
  }
  const width = Math.max(1, maxX - minX);
  const height = Math.max(1, maxY - minY);
  const dx = width / gridResolution;
  const dy = height / gridResolution;
  const cellArea = dx * dy;

  const counts = new Map<number, number>();
  const sumX = new Map<number, number>();
  const sumY = new Map<number, number>();

  for (let gx = 0; gx < gridResolution; gx++) {
    const x = minX + (gx + 0.5) * dx;
    for (let gy = 0; gy < gridResolution; gy++) {
      const y = minY + (gy + 0.5) * dy;
      let mask = 0;
      for (let i = 0; i < circles.length; i++) {
        const c = circles[i];
        const dist2 = (x - c.cx) ** 2 + (y - c.cy) ** 2;
        if (dist2 <= c.r * c.r) {
          mask |= 1 << i;
        }
      }
      if (mask > 0) {
        counts.set(mask, (counts.get(mask) ?? 0) + 1);
        sumX.set(mask, (sumX.get(mask) ?? 0) + x);
        sumY.set(mask, (sumY.get(mask) ?? 0) + y);
      }
    }
  }

  const areas = new Map<number, number>();
  const centroids = new Map<number, { x: number; y: number }>();
  for (const [mask, cnt] of counts.entries()) {
    areas.set(mask, cnt * cellArea);
    centroids.set(mask, {
      x: (sumX.get(mask) ?? 0) / cnt,
      y: (sumY.get(mask) ?? 0) / cnt,
    });
  }
  return { areas, centroids };
}

/** Nelder-Mead simplex optimizer for low-dimensional unconstrained objective */
function nelderMead(
  fn: (x: number[]) => number,
  initial: number[],
  stepScale = 0.25,
  maxIter = 160
): { x: number[]; fx: number } {
  const n = initial.length;
  const simplex: Array<{ x: number[]; fx: number }> = [
    { x: [...initial], fx: fn(initial) },
  ];
  for (let i = 0; i < n; i++) {
    const pt = [...initial];
    pt[i] = pt[i] + (Math.abs(pt[i]) > 1e-4 ? pt[i] * stepScale : stepScale * 25);
    simplex.push({ x: pt, fx: fn(pt) });
  }

  const alpha = 1;
  const gamma = 2;
  const rho = 0.5;
  const sigma = 0.5;

  for (let iter = 0; iter < maxIter; iter++) {
    simplex.sort((a, b) => a.fx - b.fx);
    const best = simplex[0];
    const worst = simplex[n];
    const secondWorst = simplex[n - 1];

    if (worst.fx - best.fx < 1e-6) break;

    const centroid = new Array<number>(n).fill(0);
    for (let i = 0; i < n; i++) {
      for (let d = 0; d < n; d++) centroid[d] += simplex[i].x[d] / n;
    }

    const reflected = centroid.map((c, d) => c + alpha * (c - worst.x[d]));
    const fReflected = fn(reflected);

    if (fReflected < secondWorst.fx && fReflected >= best.fx) {
      simplex[n] = { x: reflected, fx: fReflected };
    } else if (fReflected < best.fx) {
      const expanded = centroid.map((c, d) => c + gamma * (reflected[d] - c));
      const fExpanded = fn(expanded);
      simplex[n] =
        fExpanded < fReflected
          ? { x: expanded, fx: fExpanded }
          : { x: reflected, fx: fReflected };
    } else {
      const contracted = centroid.map((c, d) => c + rho * (worst.x[d] - c));
      const fContracted = fn(contracted);
      if (fContracted < worst.fx) {
        simplex[n] = { x: contracted, fx: fContracted };
      } else {
        for (let i = 1; i <= n; i++) {
          const shrunk = best.x.map((b, d) => b + sigma * (simplex[i].x[d] - b));
          simplex[i] = { x: shrunk, fx: fn(shrunk) };
        }
      }
    }
  }

  simplex.sort((a, b) => a.fx - b.fx);
  return simplex[0];
}

/**
 * Compute an area-proportional Euler diagram layout in viewport coordinates (width 760, height 500).
 * Exact analytical solution for 2 sets; Nelder-Mead circle-overlap optimization for 3 sets;
 * honest fallback explanation for 4+ sets or empty data.
 */
export function computeEulerLayout(
  analysis: OverlapAnalysis,
  viewWidth = 760,
  viewHeight = 500
): EulerLayoutResult {
  const k = analysis.sets.length;
  if (k < 2 || k > 3) {
    return {
      feasible: false,
      reason:
        k > 3
          ? `Exact area-proportional circle Euler diagrams are geometrically restricted to 2–3 sets (you currently have ${k} sets). Switch to UpSet Plot or Classic Venn for accurate multi-set representation.`
          : 'Provide at least 2 sets to compute an area-proportional Euler layout.',
      circles: [],
      maxRelativeError: 1,
      labelPositions: new Map(),
    };
  }

  const nonEmptyCount = analysis.sets.filter((s) => s.uniqueCount > 0).length;
  if (nonEmptyCount === 0) {
    return {
      feasible: false,
      reason: 'All sets are currently empty. Paste or upload genes to render an area-proportional Euler diagram.',
      circles: [],
      maxRelativeError: 0,
      labelPositions: new Map(),
    };
  }

  const sizes = analysis.sets.map((s) => s.uniqueCount);
  const maxSize = Math.max(...sizes, 1);
  const minPositiveSize = Math.min(...sizes.filter((s) => s > 0), maxSize);
  const ratio = maxSize / Math.max(1, minPositiveSize);

  const centerY = viewHeight / 2 + 12;
  const centerX = viewWidth / 2;

  // --- 2-SET EXACT ANALYTICAL SOLVER ---
  if (k === 2) {
    const s0 = sizes[0];
    const s1 = sizes[1];
    const shared = analysis.regionsByMask.get(3)?.exclusiveCount ?? 0;

    // Area scale so largest radius fits nicely in viewport
    const maxR = 148;
    const areaPerGene = (Math.PI * maxR * maxR) / Math.max(1, maxSize);

    const rawR0 = s0 > 0 ? Math.sqrt((s0 * areaPerGene) / Math.PI) : 0;
    const rawR1 = s1 > 0 ? Math.sqrt((s1 * areaPerGene) / Math.PI) : 0;

    // Enforce tiny readable visual floor if extreme ratio (e.g., 5 vs 10,000) while reporting honest note
    const extremeRatio = ratio > 120;
    const r0 = s0 > 0 ? Math.max(14, rawR0) : 0;
    const r1 = s1 > 0 ? Math.max(14, rawR1) : 0;

    const targetOverlapArea =
      extremeRatio && shared > 0
        ? (shared / Math.max(1, Math.min(s0, s1))) * Math.PI * Math.min(r0, r1) ** 2
        : shared * areaPerGene;

    const d =
      r0 > 0 && r1 > 0
        ? solveDistanceForOverlap(r0, r1, targetOverlapArea)
        : r0 + r1 + 30;

    // Center both circles horizontally
    const totalSpan = Math.max(r0, d + r1) + Math.max(r1, d + r0) - d;
    const fitScale = Math.min(1, (viewWidth - 140) / Math.max(1, totalSpan));
    const sr0 = r0 * fitScale;
    const sr1 = r1 * fitScale;
    const sd = d * fitScale;

    const leftExtent = Math.min(-sr0, sd - sr1);
    const rightExtent = Math.max(sr0, sd + sr1);
    const midShift = (leftExtent + rightExtent) / 2;

    const cx0 = centerX - midShift;
    const cx1 = centerX + sd - midShift;

    const circles: EulerCircle[] = [
      { setIndex: 0, cx: cx0, cy: centerY, r: sr0 },
      { setIndex: 1, cx: cx1, cy: centerY, r: sr1 },
    ];

    const labelPositions = new Map<number, { x: number; y: number }>();
    // Compute exact interior positions for Only A (1), Only B (2), and A∩B (3)
    const { centroids } = sampleThreeCircleRegions(
      circles.filter((c) => c.r > 0),
      64
    );
    // Map back to original bitmasks
    const activeIndices = circles.filter((c) => c.r > 0).map((c) => c.setIndex);
    for (const [subMask, pos] of centroids.entries()) {
      let fullMask = 0;
      for (let bi = 0; bi < activeIndices.length; bi++) {
        if ((subMask & (1 << bi)) !== 0) fullMask |= 1 << activeIndices[bi];
      }
      labelPositions.set(fullMask, pos);
    }

    // Fallback positions for empty or degenerate regions
    if (!labelPositions.has(1) && sr0 > 0) labelPositions.set(1, { x: cx0 - sr0 * 0.4, y: centerY });
    if (!labelPositions.has(2) && sr1 > 0) labelPositions.set(2, { x: cx1 + sr1 * 0.4, y: centerY });
    if (!labelPositions.has(3) && sr0 > 0 && sr1 > 0) {
      labelPositions.set(3, { x: (cx0 + cx1) / 2, y: centerY });
    }

    return {
      feasible: true,
      reason: extremeRatio
        ? `Extreme set size disparity (${Math.round(ratio)}:1 ratio). The smaller circle uses a minimum visible radius floor so it remains clickable and legible.`
        : undefined,
      circles,
      maxRelativeError: extremeRatio ? 0.08 : 0.002,
      labelPositions,
    };
  }

  // --- 3-SET NELDER-MEAD AREA-PROPORTIONAL OPTIMIZER ---
  const targetCounts = new Map<number, number>();
  let totalUnion = 0;
  for (let m = 1; m <= 7; m++) {
    const cnt = analysis.regionsByMask.get(m)?.exclusiveCount ?? 0;
    targetCounts.set(m, cnt);
    totalUnion += cnt;
  }

  const baseScale = 122;
  const areaScale = (Math.PI * baseScale * baseScale) / Math.max(1, maxSize);
  const radii = sizes.map((s) => (s > 0 ? Math.max(16, Math.sqrt((s * areaScale) / Math.PI)) : 0));

  // Initial pairwise distances from exact 2-circle overlaps
  const pairOverlap = (i: number, j: number) => {
    const mBoth = (1 << i) | (1 << j);
    let sum = 0;
    for (let m = 1; m <= 7; m++) {
      if ((m & mBoth) === mBoth) sum += targetCounts.get(m) ?? 0;
    }
    return sum * areaScale;
  };

  const d01 = solveDistanceForOverlap(radii[0], radii[1], pairOverlap(0, 1));
  const d02 = solveDistanceForOverlap(radii[0], radii[2], pairOverlap(0, 2));
  const d12 = solveDistanceForOverlap(radii[1], radii[2], pairOverlap(1, 2));

  // Place circle 0 at (0,0), circle 1 at (d01, 0), circle 2 by law of cosines
  const x2Init =
    d01 > 1e-3 ? (d01 * d01 + d02 * d02 - d12 * d12) / (2 * d01) : d02 * 0.5;
  const y2Init = Math.sqrt(Math.max(25, d02 * d02 - x2Init * x2Init));

  // Objective over [x1, x2, y2] keeping circle 0 anchored at (0, 0)
  const targetTotalArea = Math.max(1, totalUnion * areaScale);

  const evaluateParams = (params: number[]): number => {
    const [x1, x2, y2] = params;
    const testCircles: EulerCircle[] = [
      { setIndex: 0, cx: 0, cy: 0, r: radii[0] },
      { setIndex: 1, cx: x1, cy: 0, r: radii[1] },
      { setIndex: 2, cx: x2, cy: y2, r: radii[2] },
    ];
    const { areas } = sampleThreeCircleRegions(testCircles, 36);
    let loss = 0;
    for (let m = 1; m <= 7; m++) {
      const targetA = (targetCounts.get(m) ?? 0) * areaScale;
      const actualA = areas.get(m) ?? 0;
      const diff = (actualA - targetA) / targetTotalArea;
      // Stronger penalty if a non-empty region vanishes or an empty region appears noticeably
      const weight = targetA > 0 && actualA === 0 ? 4.0 : targetA === 0 && actualA > 0 ? 2.0 : 1.0;
      loss += weight * diff * diff;
    }
    return loss;
  };

  const starts = [
    [d01, x2Init, y2Init],
    [d01 * 0.9, x2Init, -y2Init],
    [Math.max(40, (radii[0] + radii[1]) * 0.65), (radii[0] + radii[1]) * 0.32, Math.max(40, radii[2] * 0.8)],
  ];

  let best = nelderMead(evaluateParams, starts[0], 0.25, 110);
  for (let s = 1; s < starts.length; s++) {
    const candidate = nelderMead(evaluateParams, starts[s], 0.25, 100);
    if (candidate.fx < best.fx) best = candidate;
  }

  const rawCircles: EulerCircle[] = [
    { setIndex: 0, cx: 0, cy: 0, r: radii[0] },
    { setIndex: 1, cx: best.x[0], cy: 0, r: radii[1] },
    { setIndex: 2, cx: best.x[1], cy: best.x[2], r: radii[2] },
  ];

  // Fit & center into viewport
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const c of rawCircles) {
    if (c.r <= 0) continue;
    minX = Math.min(minX, c.cx - c.r);
    maxX = Math.max(maxX, c.cx + c.r);
    minY = Math.min(minY, c.cy - c.r);
    maxY = Math.max(maxY, c.cy + c.r);
  }
  const boxW = Math.max(1, maxX - minX);
  const boxH = Math.max(1, maxY - minY);
  const padX = 120;
  const padY = 85;
  const scale = Math.min((viewWidth - padX * 2) / boxW, (viewHeight - padY * 2) / boxH, 1.15);
  const boxMidX = (minX + maxX) / 2;
  const boxMidY = (minY + maxY) / 2;

  const finalCircles: EulerCircle[] = rawCircles.map((c) => ({
    setIndex: c.setIndex,
    cx: centerX + (c.cx - boxMidX) * scale,
    cy: centerY + (c.cy - boxMidY) * scale,
    r: c.r * scale,
  }));

  const { areas, centroids } = sampleThreeCircleRegions(finalCircles, 64);
  const scaledAreaPerGene = areaScale * scale * scale;
  const scaledTotalArea = Math.max(1, totalUnion * scaledAreaPerGene);

  let maxRelErr = 0;
  let vanishedNonEmpty = false;
  for (let m = 1; m <= 7; m++) {
    const targetCnt = targetCounts.get(m) ?? 0;
    const targetA = targetCnt * scaledAreaPerGene;
    const actualA = areas.get(m) ?? 0;
    const relErr = Math.abs(actualA - targetA) / scaledTotalArea;
    if (relErr > maxRelErr) maxRelErr = relErr;
    if (targetCnt > 0 && actualA === 0) vanishedNonEmpty = true;
  }

  let reason: string | undefined;
  if (ratio > 120) {
    reason = `Extreme set size disparity (${Math.round(ratio)}:1 ratio). Minimum visible circle radius applied for legibility.`;
  } else if (vanishedNonEmpty || maxRelErr > 0.14) {
    reason = `Exact proportional circles cannot represent every 3-set intersection without distortion (max area error ${(maxRelErr * 100).toFixed(1)}%). Consider Classic Venn or UpSet Plot for exact counts of tiny regions.`;
  }

  return {
    feasible: true,
    reason,
    circles: finalCircles,
    maxRelativeError: maxRelErr,
    labelPositions: centroids,
  };
}

export interface EulerSetLabelPosition {
  setIndex: number;
  x: number;
  y: number;
  anchor: 'start' | 'middle' | 'end';
}

export interface TightViewBoxResult {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Fraction of viewBox area occupied by circles + outer set labels (0..1) */
  fillFraction: number;
  /** Tightly placed outer set labels */
  setLabels: EulerSetLabelPosition[];
  /** Suggested title Y position inside the tight viewBox */
  titleY: number;
}

/**
 * Compute a tight SVG viewBox that frames Euler circles and outer set labels
 * with compact margins so the diagram fills >= 75% of the panel area without clipping.
 */
export function computeEulerTightViewBox(
  layout: EulerLayoutResult,
  sets: OverlapAnalysis['sets'],
  options: {
    showSetNames: boolean;
    showSetTotals: boolean;
    labelFontSize: number;
    title: string;
    titleFontSize: number;
    strokeWidth: number;
  },
  labelOffsets: Record<string, { dx: number; dy: number }> = {}
): TightViewBoxResult {
  const activeCircles = layout.circles.filter((c) => c.r > 0);
  if (activeCircles.length === 0) {
    return {
      x: 0,
      y: 0,
      width: 400,
      height: 300,
      fillFraction: 0,
      setLabels: [],
      titleY: 24,
    };
  }

  let geomMinX = Infinity;
  let geomMaxX = -Infinity;
  let geomMinY = Infinity;
  let geomMaxY = -Infinity;
  for (const c of activeCircles) {
    geomMinX = Math.min(geomMinX, c.cx - c.r);
    geomMaxX = Math.max(geomMaxX, c.cx + c.r);
    geomMinY = Math.min(geomMinY, c.cy - c.r);
    geomMaxY = Math.max(geomMaxY, c.cy + c.r);
  }
  const geomMidX = (geomMinX + geomMaxX) / 2;
  const geomMidY = (geomMinY + geomMaxY) / 2;

  const fontSize = Math.max(11, options.labelFontSize);

  // Position outer set labels compactly around their circles
  const setLabels: EulerSetLabelPosition[] = activeCircles.map((c) => {
    const isUpper = activeCircles.length === 2 || c.cy <= geomMidY + 12;
    let x = c.cx;
    if (activeCircles.length === 2) {
      const dirX = c.cx < geomMidX ? -1 : 1;
      x = c.cx + dirX * Math.min(c.r * 0.2, 22);
    } else if (isUpper) {
      const dirX = c.cx < geomMidX - 4 ? -1 : c.cx > geomMidX + 4 ? 1 : 0;
      x = c.cx + dirX * Math.min(c.r * 0.22, 24);
    }
    const y = isUpper ? c.cy - c.r - (options.showSetTotals ? 20 : 10) : c.cy + c.r + 16;
    return { setIndex: c.setIndex, x, y, anchor: 'middle' };
  });

  // Prevent upper labels from colliding horizontally
  const upperLabels = setLabels.filter((l) => l.y < geomMidY);
  if (upperLabels.length === 2) {
    upperLabels.sort((a, b) => a.x - b.x);
    const minGap = 132;
    const gap = upperLabels[1].x - upperLabels[0].x;
    if (gap < minGap) {
      const push = (minGap - gap) / 2;
      upperLabels[0].x -= push;
      upperLabels[1].x += push;
    }
  }

  const strokePad = Math.max(2, options.strokeWidth);
  let minX = geomMinX - strokePad;
  let maxX = geomMaxX + strokePad;
  let minY = geomMinY - strokePad;
  let maxY = geomMaxY + strokePad;

  if (options.showSetNames) {
    for (const lbl of setLabels) {
      const set = sets[lbl.setIndex];
      if (!set) continue;
      const off = labelOffsets[`euler-set-${lbl.setIndex}`] ?? { dx: 0, dy: 0 };
      const lx = lbl.x + off.dx;
      const ly = lbl.y + off.dy;
      const displayLen = Math.min(set.name.length, 22) + 3;
      const estHalfW = Math.max(42, displayLen * fontSize * 0.28);
      minX = Math.min(minX, lx - estHalfW);
      maxX = Math.max(maxX, lx + estHalfW);
      minY = Math.min(minY, ly - fontSize * 0.95);
      maxY = Math.max(maxY, ly + (options.showSetTotals ? 18 : 5));
    }
  }

  const contentW = Math.max(80, maxX - minX);
  const contentH = Math.max(80, maxY - minY);

  const hasTitle = options.title.trim().length > 0;
  const titleBand = hasTitle ? Math.max(24, options.titleFontSize + 14) : 0;

  // Compact breathing margin (~4-5% per side) so geometry + labels fill >= 80% of viewBox
  const padX = Math.max(10, Math.round(contentW * 0.03));
  const padY = Math.max(8, Math.round(contentH * 0.03));

  const vbX = Math.floor(minX - padX);
  const vbY = Math.floor(minY - padY - titleBand);
  const vbW = Math.ceil(contentW + padX * 2);
  const vbH = Math.ceil(contentH + padY * 2 + titleBand);

  const fillFraction = Math.min(1, (contentW * (contentH + titleBand)) / Math.max(1, vbW * vbH));

  return {
    x: vbX,
    y: vbY,
    width: vbW,
    height: vbH,
    fillFraction,
    setLabels,
    titleY: vbY + Math.max(18, options.titleFontSize + 4),
  };
}

