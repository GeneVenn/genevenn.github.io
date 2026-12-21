/**
 * @module components/DiagramSection
 * Interactive visualization stage hosting the All Views responsive multi-panel grid, focused
 * single-diagram tabs (Venn, Euler, UpSet, Heatmap), zoom/pan controls, fullscreen enlarge
 * lightbox (`Escape` to close), hover tooltips, and single/composite SVG & 300/600 DPI PNG export.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  LayoutGrid,
  Maximize2,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  HeatmapMetric,
  LabelOffset,
  OverlapAnalysis,
  RegionMode,
  StyleOptions,
  VizMode,
} from '../types';
import { getAllViewsPanels, type IndividualPlotType } from '../utils/layoutHelpers';
import {
  exportCompositeMultiPanelPng,
  exportCompositeMultiPanelSvg,
  exportPngFromSvg,
  exportSvgFile,
  serializeSvgElement,
  type CompositePanelInput,
} from '../utils/export';
import { VennSvg, type DiagramTooltipData } from './diagrams/VennSvg';
import { EulerSvg } from './diagrams/EulerSvg';
import { UpSetSvg } from './diagrams/UpSetSvg';
import { HeatmapSvg } from './diagrams/HeatmapSvg';

interface DiagramSectionProps {
  svgRef: React.RefObject<SVGSVGElement | null>;
  analysis: OverlapAnalysis;
  vizMode: VizMode;
  onChangeVizMode: (mode: VizMode) => void;
  style: StyleOptions;
  selectedMask: number | null;
  onInspectOverlap: (mask: number, mode: RegionMode) => void;
  isOverlapModalOpen?: boolean;
  labelOffsets: Record<string, LabelOffset>;
  onUpdateLabelOffset: (key: string, offset: LabelOffset) => void;
  onResetLayout: () => void;
  onExportSvg: () => void;
  onExportPng: (dpi: 300 | 600) => void;
  onCopySvg: () => Promise<boolean>;
  onAnnounce: (msg: string) => void;
}

const MODE_TABS: Array<{ id: VizMode; label: string }> = [
  { id: 'all', label: 'All Views' },
  { id: 'venn', label: 'Classic Venn' },
  { id: 'euler', label: 'Euler' },
  { id: 'upset', label: 'UpSet' },
  { id: 'heatmap', label: 'Heatmap' },
];

const PANEL_TITLES: Record<IndividualPlotType, string> = {
  venn: 'Classic Venn Diagram',
  euler: 'Area-Proportional Euler Diagram',
  upset: 'UpSet Intersection Plot',
  heatmap: 'Pairwise Similarity Heatmap',
};

const PANEL_LETTERS = ['A', 'B', 'C', 'D'];

export function getAllViewsGridClass(
  activeSetCount: number,
  density: 'compact' | 'full'
): string {
  if (density === 'full') {
    return 'grid grid-cols-1 gap-4';
  }
  if (activeSetCount === 2) {
    return 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4';
  }
  if (activeSetCount === 3 || activeSetCount === 4) {
    return 'grid grid-cols-1 md:grid-cols-2 gap-4';
  }
  return 'grid grid-cols-1 lg:grid-cols-2 gap-4';
}

export const DiagramSection: React.FC<DiagramSectionProps> = ({
  svgRef,
  analysis,
  vizMode,
  onChangeVizMode,
  style,
  selectedMask,
  onInspectOverlap,
  isOverlapModalOpen = false,
  labelOffsets,
  onUpdateLabelOffset,
  onResetLayout,
  onExportSvg,
  onExportPng,
  onCopySvg,
  onAnnounce,
}) => {
  const [tooltip, setTooltip] = useState<DiagramTooltipData | null>(null);
  const [copiedSvg, setCopiedSvg] = useState(false);
  const [allViewsDensity, setAllViewsDensity] = useState<'compact' | 'full'>('compact');
  const [enlargedPanel, setEnlargedPanel] = useState<IndividualPlotType | null>(null);
  const [lightboxZoom, setLightboxZoom] = useState<number>(1);

  // Mode-specific interactive controls
  const [upsetSort, setUpsetSort] = useState<'size' | 'degree'>('size');
  const [upsetHideEmpty, setUpsetHideEmpty] = useState(true);
  const [heatmapMetric, setHeatmapMetric] = useState<HeatmapMetric>('jaccard');
  const [heatmapClustered, setHeatmapClustered] = useState(true);

  // Dedicated SVG refs for All Views composite multi-panel export + Lightbox export
  const panelVennRef = useRef<SVGSVGElement | null>(null);
  const panelEulerRef = useRef<SVGSVGElement | null>(null);
  const panelUpsetRef = useRef<SVGSVGElement | null>(null);
  const panelHeatmapRef = useRef<SVGSVGElement | null>(null);
  const lightboxSvgRef = useRef<SVGSVGElement | null>(null);
  const lightboxCloseBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const tabButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const allViewsPlan = useMemo(
    () => getAllViewsPanels(analysis.sets.length),
    [analysis.sets.length]
  );

  // Manage Lightbox focus, Escape key (deferring to OverlapModal if open), and focus restoration
  useEffect(() => {
    if (!enlargedPanel) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    setLightboxZoom(1);
    const t = window.setTimeout(() => {
      lightboxCloseBtnRef.current?.focus();
    }, 0);

    return () => {
      window.clearTimeout(t);
      const prev = previousFocusRef.current;
      if (prev && typeof prev.focus === 'function' && document.contains(prev)) {
        prev.focus();
      }
    };
  }, [enlargedPanel]);

  useEffect(() => {
    if (!enlargedPanel) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isOverlapModalOpen) {
        e.preventDefault();
        setEnlargedPanel(null);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [enlargedPanel, isOverlapModalOpen]);

  const handleCopySvg = async () => {
    const ok = await onCopySvg();
    if (ok) {
      setCopiedSvg(true);
      setTimeout(() => setCopiedSvg(false), 1800);
    }
  };

  const collectCompositePanels = (): CompositePanelInput[] => {
    const refMap: Record<IndividualPlotType, React.RefObject<SVGSVGElement | null>> = {
      venn: panelVennRef,
      euler: panelEulerRef,
      upset: panelUpsetRef,
      heatmap: panelHeatmapRef,
    };
    const panels: CompositePanelInput[] = [];
    allViewsPlan.panels.forEach((pType, idx) => {
      const el = refMap[pType].current;
      if (el) {
        panels.push({
          label: PANEL_LETTERS[idx] ?? String(idx + 1),
          subtitle: PANEL_TITLES[pType],
          svgString: serializeSvgElement(el),
        });
      }
    });
    return panels;
  };

  const handleExportMultiPanelSvg = () => {
    const panels = collectCompositePanels();
    if (panels.length === 0) return;
    exportCompositeMultiPanelSvg(panels, style.title, style.background, 'genevenn-all-views.svg');
    onAnnounce(`Downloaded ${panels.length}-panel composite SVG figure.`);
  };

  const handleExportMultiPanelPng = async () => {
    const panels = collectCompositePanels();
    if (panels.length === 0) return;
    try {
      await exportCompositeMultiPanelPng(
        panels,
        style.title,
        style.background,
        300,
        'genevenn-all-views-300dpi.png'
      );
      onAnnounce(`Downloaded ${panels.length}-panel composite PNG (300 DPI).`);
    } catch {
      onAnnounce('Composite PNG export failed.');
    }
  };

  const handleLightboxExportSvg = () => {
    if (!lightboxSvgRef.current || !enlargedPanel) return;
    exportSvgFile(lightboxSvgRef.current, `genevenn-${enlargedPanel}.svg`);
    onAnnounce(`Downloaded ${PANEL_TITLES[enlargedPanel]} SVG.`);
  };

  const handleLightboxExportPng = async () => {
    if (!lightboxSvgRef.current || !enlargedPanel) return;
    const bg =
      style.background === 'dark'
        ? '#0F172A'
        : style.background === 'white'
        ? '#FFFFFF'
        : null;
    try {
      await exportPngFromSvg(
        lightboxSvgRef.current,
        300,
        bg,
        `genevenn-${enlargedPanel}-300dpi.png`
      );
      onAnnounce(`Downloaded ${PANEL_TITLES[enlargedPanel]} PNG (300 DPI).`);
    } catch {
      onAnnounce('PNG export failed.');
    }
  };

  const handleTabKeyDown = (idx: number, e: React.KeyboardEvent) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % MODE_TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + MODE_TABS.length) % MODE_TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = MODE_TABS.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      onChangeVizMode(MODE_TABS[nextIdx].id);
      tabButtonRefs.current[nextIdx]?.focus();
    }
  };

  const hasCustomOffsets = Object.keys(labelOffsets).length > 0;
  const isDarkPreview = style.background === 'dark';
  const isTransparentPreview = style.background === 'transparent';

  // Keep Figure Preview Background independent of UI Theme!
  const stageBgClass = isDarkPreview
    ? 'bg-slate-900 border-slate-700'
    : isTransparentPreview
    ? 'gv-border bg-[repeating-conic-gradient(#e2e8f0_0%_25%,#ffffff_0%_50%)] bg-[length:16px_16px]'
    : 'bg-white border-slate-200 dark:border-slate-700';

  const hasEnoughSets = analysis.sets.length >= 2;
  const panelStyle: StyleOptions = useMemo(() => ({ ...style, title: '' }), [style]);
  const gridClass = getAllViewsGridClass(analysis.sets.length, allViewsDensity);
  const isCompactPanel = allViewsDensity === 'compact';

  const renderPlot = (
    plotType: IndividualPlotType,
    refObj: React.RefObject<SVGSVGElement | null>,
    plotStyle: StyleOptions,
    compactMode: boolean
  ) => {
    if (plotType === 'venn') {
      return (
        <VennSvg
          svgRef={refObj}
          analysis={analysis}
          style={plotStyle}
          selectedMask={selectedMask}
          onSelectMask={(m) => onInspectOverlap(m, 'exclusive')}
          labelOffsets={labelOffsets}
          onUpdateLabelOffset={onUpdateLabelOffset}
          onHoverTooltip={setTooltip}
          compact={compactMode}
        />
      );
    }
    if (plotType === 'euler') {
      return (
        <EulerSvg
          svgRef={refObj}
          analysis={analysis}
          style={plotStyle}
          selectedMask={selectedMask}
          onSelectMask={(m) => onInspectOverlap(m, 'exclusive')}
          labelOffsets={labelOffsets}
          onUpdateLabelOffset={onUpdateLabelOffset}
          onHoverTooltip={setTooltip}
          onSwitchMode={(mode) => {
            setEnlargedPanel(null);
            onChangeVizMode(mode);
          }}
          compact={compactMode}
        />
      );
    }
    if (plotType === 'upset') {
      return (
        <UpSetSvg
          svgRef={refObj}
          analysis={analysis}
          style={plotStyle}
          selectedMask={selectedMask}
          onSelectMask={(m) => onInspectOverlap(m, 'exclusive')}
          sortBy={upsetSort}
          hideEmpty={upsetHideEmpty}
          onHoverTooltip={setTooltip}
          compact={compactMode}
        />
      );
    }
    return (
      <HeatmapSvg
        svgRef={refObj}
        analysis={analysis}
        style={plotStyle}
        metric={heatmapMetric}
        clustered={heatmapClustered}
        selectedMask={selectedMask}
        onSelectMask={(m) => onInspectOverlap(m, 'inclusive')}
        onHoverTooltip={setTooltip}
        compact={compactMode}
      />
    );
  };

  return (
    <section
      id="diagram"
      aria-labelledby="diagram-heading"
      className="scroll-mt-20 gv-surface border rounded-lg p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b gv-border">
        <div>
          <h2 id="diagram-heading" className="text-base sm:text-lg font-semibold gv-text tracking-tight">
            Interactive Visualization Canvas
          </h2>
          <p className="text-xs gv-text-muted mt-0.5">
            Click any overlap count, bar, or cell to open its instant gene list popup. Drag labels on Venn or Euler figures to fine-tune placement.
          </p>
        </div>

        {/* Keyboard-Navigable Tablist (All Views + Individual Plot Tabs) */}
        <div
          role="tablist"
          aria-label="Visualization mode"
          className="inline-flex flex-wrap items-center gap-1 p-1 gv-surface-alt rounded-md border"
        >
          {MODE_TABS.map((tab, idx) => {
            const active = vizMode === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabButtonRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                id={`viz-tab-${tab.id}`}
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                onClick={() => onChangeVizMode(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(idx, e)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap gv-ring ${
                  active ? 'gv-surface gv-text shadow-xs' : 'gv-text-muted hover:gv-text'
                }`}
              >
                {tab.id === 'all' && <LayoutGrid className="w-3.5 h-3.5 gv-accent-text" aria-hidden="true" />}
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Mode-specific inline options + compact export toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 py-2.5 border-b gv-divider no-print">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          {vizMode === 'all' && (
            <div
              role="group"
              aria-label="All Views grid density"
              className="inline-flex items-center p-0.5 gv-surface-alt border rounded"
            >
              <button
                type="button"
                aria-pressed={allViewsDensity === 'compact'}
                onClick={() => setAllViewsDensity('compact')}
                className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors gv-ring ${
                  allViewsDensity === 'compact'
                    ? 'gv-surface gv-text shadow-xs'
                    : 'gv-text-muted hover:gv-text'
                }`}
              >
                Compact
              </button>
              <button
                type="button"
                aria-pressed={allViewsDensity === 'full'}
                onClick={() => setAllViewsDensity('full')}
                className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors gv-ring ${
                  allViewsDensity === 'full'
                    ? 'gv-surface gv-text shadow-xs'
                    : 'gv-text-muted hover:gv-text'
                }`}
              >
                Full
              </button>
            </div>
          )}

          {(vizMode === 'upset' || (vizMode === 'all' && allViewsPlan.panels.includes('upset'))) && (
            <>
              <div className="flex items-center gap-1.5">
                <label htmlFor="upset-sort" className="font-medium gv-text-secondary">
                  UpSet Sort:
                </label>
                <select
                  id="upset-sort"
                  value={upsetSort}
                  onChange={(e) => setUpsetSort(e.target.value as 'size' | 'degree')}
                  className="px-2 py-1 text-xs gv-input border rounded"
                >
                  <option value="size">Intersection Size</option>
                  <option value="degree">Set Degree</option>
                </select>
              </div>
              <label className="inline-flex items-center gap-1.5 gv-text-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={upsetHideEmpty}
                  onChange={(e) => setUpsetHideEmpty(e.target.checked)}
                  className="rounded gv-accent-range"
                />
                <span>Hide empty</span>
              </label>
            </>
          )}

          {(vizMode === 'heatmap' || (vizMode === 'all' && allViewsPlan.panels.includes('heatmap'))) && (
            <>
              <div className="flex items-center gap-1.5">
                <label htmlFor="heatmap-metric" className="font-medium gv-text-secondary">
                  Heatmap:
                </label>
                <select
                  id="heatmap-metric"
                  value={heatmapMetric}
                  onChange={(e) => setHeatmapMetric(e.target.value as HeatmapMetric)}
                  className="px-2 py-1 text-xs gv-input border rounded"
                >
                  <option value="jaccard">Jaccard Index</option>
                  <option value="overlap">Overlap Coefficient</option>
                  <option value="shared">Shared Gene Count</option>
                </select>
              </div>
              <label className="inline-flex items-center gap-1.5 gv-text-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={heatmapClustered}
                  onChange={(e) => setHeatmapClustered(e.target.checked)}
                  className="rounded gv-accent-range"
                />
                <span>Clustering dendrogram</span>
              </label>
            </>
          )}

          {(vizMode === 'venn' || vizMode === 'euler') && (
            <span className="gv-text-muted">
              {analysis.sets.length} active sets · {analysis.unionKeys.length.toLocaleString()} union genes · {analysis.coreKeys.length.toLocaleString()} core overlap
            </span>
          )}
        </div>

        {/* Export Toolbar */}
        <div className="flex flex-wrap items-center gap-1.5">
          {vizMode === 'all' ? (
            <>
              <button
                type="button"
                disabled={!hasEnoughSets}
                onClick={handleExportMultiPanelSvg}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium gv-btn-primary rounded disabled:opacity-45 transition-colors whitespace-nowrap gv-ring"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Download Multi-Panel SVG
              </button>
              <button
                type="button"
                disabled={!hasEnoughSets}
                onClick={() => void handleExportMultiPanelPng()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium gv-btn-secondary border rounded disabled:opacity-45 transition-colors whitespace-nowrap gv-ring"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Download Multi-Panel PNG
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={!hasEnoughSets}
                onClick={onExportSvg}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium gv-btn-secondary border rounded disabled:opacity-45 transition-colors whitespace-nowrap gv-ring"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                SVG
              </button>
              <button
                type="button"
                disabled={!hasEnoughSets}
                onClick={() => onExportPng(300)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium gv-btn-secondary border rounded disabled:opacity-45 transition-colors whitespace-nowrap gv-ring"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                PNG 300 DPI
              </button>
              <button
                type="button"
                disabled={!hasEnoughSets}
                onClick={() => onExportPng(600)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium gv-btn-secondary border rounded disabled:opacity-45 transition-colors whitespace-nowrap gv-ring"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                PNG 600 DPI
              </button>
              <button
                type="button"
                disabled={!hasEnoughSets}
                onClick={handleCopySvg}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium gv-btn-secondary border rounded disabled:opacity-45 transition-colors whitespace-nowrap gv-ring"
              >
                {copiedSvg ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                {copiedSvg ? 'Copied SVG' : 'Copy SVG'}
              </button>
            </>
          )}

          {(vizMode === 'venn' || vizMode === 'euler' || vizMode === 'all') && (
            <button
              type="button"
              onClick={onResetLayout}
              disabled={!hasCustomOffsets}
              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium gv-btn-secondary border rounded disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap gv-ring"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reset Layout
            </button>
          )}
        </div>
      </div>

      {/* Empty / Insufficient Active Sets Guard */}
      {!hasEnoughSets ? (
        <div className="mt-4 py-10 px-6 text-center gv-surface-alt border border-dashed gv-border-strong rounded-lg">
          <p className="text-sm font-semibold gv-text">
            {analysis.sets.length === 0
              ? 'No active gene lists yet'
              : `Only 1 active gene list (${analysis.sets[0].name}: ${analysis.sets[0].uniqueCount.toLocaleString()} genes)`}
          </p>
          <p className="mt-1.5 text-xs gv-text-muted max-w-md mx-auto">
            Paste or upload genes into at least 2 set cards above to compute overlaps. Empty cards are automatically excluded.
          </p>
        </div>
      ) : vizMode === 'all' ? (
        /* ALL VIEWS COMPACT COMPOSITE DASHBOARD */
        <div className="mt-3.5 space-y-3" role="tabpanel" aria-labelledby="viz-tab-all">
          {allViewsPlan.note && (
            <div
              role="note"
              className="px-3 py-2 text-xs gv-text-secondary gv-surface-alt border rounded-md flex flex-wrap items-center justify-between gap-2"
            >
              <span>{allViewsPlan.note}</span>
              {analysis.sets.length >= 5 && (
                <button
                  type="button"
                  onClick={() => onChangeVizMode('venn')}
                  className="font-semibold gv-accent-text hover:underline whitespace-nowrap"
                >
                  Open Classic Venn Tab
                </button>
              )}
            </div>
          )}

          <div data-all-views-grid={allViewsDensity} className={`relative ${gridClass}`}>
            {allViewsPlan.panels.map((panelType, idx) => {
              const panelLetter = PANEL_LETTERS[idx] ?? String(idx + 1);
              const refMap: Record<IndividualPlotType, React.RefObject<SVGSVGElement | null>> = {
                venn: panelVennRef,
                euler: panelEulerRef,
                upset: panelUpsetRef,
                heatmap: panelHeatmapRef,
              };
              // For 4 sets in 2-col compact grid, let the 3rd panel (Heatmap) span cleanly across row 2
              const spanClass =
                isCompactPanel && analysis.sets.length === 4 && idx === 2 ? 'md:col-span-2' : '';

              return (
                <div
                  key={panelType}
                  data-composite-panel={panelLetter}
                  data-composite-title={PANEL_TITLES[panelType]}
                  className={`border gv-border rounded-lg overflow-hidden gv-surface flex flex-col ${spanClass}`}
                >
                  <div className="px-3 py-1.5 gv-surface-alt border-b gv-border flex items-center justify-between gap-2">
                    <div className="text-xs font-semibold gv-text truncate">
                      <span className="font-mono font-bold gv-accent-text mr-1.5">
                        {panelLetter}.
                      </span>
                      {PANEL_TITLES[panelType]}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 no-print">
                      <button
                        type="button"
                        onClick={() => setEnlargedPanel(panelType)}
                        aria-label={`Enlarge ${PANEL_TITLES[panelType]}`}
                        title={`Enlarge ${PANEL_TITLES[panelType]}`}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium gv-btn-secondary border rounded transition-colors gv-ring"
                      >
                        <Maximize2 className="w-3 h-3" aria-hidden="true" />
                        <span className="hidden sm:inline">Enlarge</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeVizMode(panelType)}
                        className="text-[11px] font-medium gv-accent-text hover:underline whitespace-nowrap gv-ring rounded px-1"
                      >
                        Focus tab
                      </button>
                    </div>
                  </div>

                  <div
                    className={`p-2 flex-1 flex items-center justify-center overflow-hidden ${stageBgClass} ${
                      isCompactPanel ? 'h-72 xl:h-80' : 'min-h-[420px]'
                    }`}
                  >
                    {renderPlot(panelType, refMap[panelType], panelStyle, isCompactPanel)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* INDIVIDUAL PLOT TAB */
        <div role="tabpanel" aria-labelledby={`viz-tab-${vizMode}`}>
          {vizMode === 'venn' && analysis.sets.length >= 5 && (
            <div
              role="note"
              className="mt-3 px-3 py-2 text-xs gv-text-secondary gv-surface-alt border rounded-md flex flex-wrap items-center justify-between gap-2"
            >
              <span>
                {analysis.sets.length > 6
                  ? `Showing the first 6 of ${analysis.sets.length} active sets in rosette Venn view. Use UpSet Plot or All Views to inspect all ${analysis.sets.length} sets simultaneously.`
                  : `With ${analysis.sets.length} active sets, an UpSet Plot or Clustered Heatmap offers clearer quantitative readability than overlapping ellipses.`}
              </span>
              <button
                type="button"
                onClick={() => onChangeVizMode('upset')}
                className="font-semibold gv-accent-text hover:underline whitespace-nowrap"
              >
                Switch to UpSet Plot
              </button>
            </div>
          )}

          <div
            className={`relative mt-3.5 rounded-lg border overflow-hidden flex items-center justify-center p-2 sm:p-4 transition-colors ${stageBgClass}`}
          >
            {renderPlot(vizMode, svgRef, style, false)}

            {/* Interactive Hover Tooltip */}
            {tooltip && (
              <div
                role="tooltip"
                className="pointer-events-none absolute z-20 max-w-xs px-3 py-2 rounded-md shadow-md bg-slate-900 text-slate-50 border border-slate-700 text-xs"
                style={{
                  left: Math.min(tooltip.x + 14, 480),
                  top: Math.max(8, tooltip.y - 52),
                }}
              >
                <div className="font-semibold text-white">{tooltip.title}</div>
                <div className="text-slate-300 truncate">{tooltip.subtitle}</div>
                <div className="mt-1 font-mono tabular-nums text-sky-300">
                  {tooltip.count.toLocaleString()} genes ({tooltip.pct.toFixed(1)}% of union) · Click for list
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Full-Width Enlarge / Maximize Lightbox Modal */}
      {enlargedPanel && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6 bg-slate-950/70 no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEnlargedPanel(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="enlarged-plot-title"
            className="gv-surface border rounded-xl shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden"
          >
            <div className="px-4 py-3 gv-surface-alt border-b gv-border flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 id="enlarged-plot-title" className="text-sm sm:text-base font-semibold gv-text truncate">
                  {PANEL_TITLES[enlargedPanel]}
                </h3>
                <p className="text-[11px] gv-text-muted">
                  Click any overlap count, bar, or cell to open the Overlap Gene List popup. Press Escape to close.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {/* Crisp Zoom Controls */}
                <div className="inline-flex items-center gv-surface border rounded overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setLightboxZoom((z) => Math.max(0.75, +(z - 0.25).toFixed(2)))}
                    aria-label="Zoom out"
                    title="Zoom out"
                    className="p-1.5 gv-text-secondary gv-row-hover gv-ring"
                  >
                    <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setLightboxZoom(1)}
                    title="Reset zoom"
                    className="px-2 py-1 text-[11px] font-mono tabular-nums gv-text border-x gv-border gv-row-hover"
                  >
                    {Math.round(lightboxZoom * 100)}%
                  </button>
                  <button
                    type="button"
                    onClick={() => setLightboxZoom((z) => Math.min(2, +(z + 0.25).toFixed(2)))}
                    aria-label="Zoom in"
                    title="Zoom in"
                    className="p-1.5 gv-text-secondary gv-row-hover gv-ring"
                  >
                    <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleLightboxExportSvg}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium gv-btn-secondary border rounded gv-ring"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  SVG
                </button>
                <button
                  type="button"
                  onClick={() => void handleLightboxExportPng()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium gv-btn-secondary border rounded gv-ring"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  PNG 300 DPI
                </button>
                <button
                  ref={lightboxCloseBtnRef}
                  type="button"
                  onClick={() => setEnlargedPanel(null)}
                  aria-label="Close enlarged visualization"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold gv-btn-primary rounded gv-ring"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  Close
                </button>
              </div>
            </div>

            <div className={`flex-1 overflow-auto p-4 sm:p-6 flex items-center justify-center ${stageBgClass}`}>
              <div
                className="w-full max-w-4xl flex items-center justify-center transition-transform duration-150 motion-reduce:transition-none origin-center"
                style={{ transform: `scale(${lightboxZoom})` }}
              >
                {renderPlot(enlargedPanel, lightboxSvgRef, style, false)}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
