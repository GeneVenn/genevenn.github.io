/**
 * @module components/Sidebar
 * Collapsible left control rail (desktop + mobile drawer) configuring active sets, input
 * hygiene, statistical background universe (`N` or custom list), diagram mode, colorblind-safe
 * palette, figure export canvas background (decoupled from UI theme), and outbound database links.
 */

import React, { useEffect, useRef } from 'react';
import {
  Plus,
  Upload,
  X,
  AlertTriangle,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import type {
  BackgroundConfig,
  BackgroundValidation,
  CanvasBackground,
  DatabaseTarget,
  FontFamilyOption,
  HygieneOptions,
  PaletteId,
  SpeciesId,
  StyleOptions,
  VizMode,
} from '../types';
import { PALETTES } from '../utils/palettes';
import { DATABASE_OPTIONS, SPECIES_OPTIONS } from '../utils/links';

interface SidebarProps {
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  isCollapsedDesktop: boolean;
  onToggleDesktopCollapse: () => void;
  setCount: number;
  onSetPresetCount: (count: number) => void;
  onAddSet: () => void;
  vizMode: VizMode;
  onChangeVizMode: (mode: VizMode) => void;
  style: StyleOptions;
  onUpdateStyle: (patch: Partial<StyleOptions>) => void;
  onApplyPalette: (paletteId: PaletteId) => void;
  hygiene: HygieneOptions;
  onUpdateHygiene: (patch: Partial<HygieneOptions>) => void;
  background: BackgroundConfig;
  backgroundValidation: BackgroundValidation;
  onUpdateBackground: (patch: Partial<BackgroundConfig>) => void;
  database: DatabaseTarget;
  onChangeDatabase: (db: DatabaseTarget) => void;
  species: SpeciesId;
  onChangeSpecies: (sp: SpeciesId) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isOpenMobile,
  onCloseMobile,
  isCollapsedDesktop,
  onToggleDesktopCollapse,
  setCount,
  onSetPresetCount,
  onAddSet,
  vizMode,
  onChangeVizMode,
  style,
  onUpdateStyle,
  onApplyPalette,
  hygiene,
  onUpdateHygiene,
  background,
  backgroundValidation,
  onUpdateBackground,
  database,
  onChangeDatabase,
  species,
  onChangeSpecies,
}) => {
  const bgFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpenMobile) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpenMobile, onCloseMobile]);

  const handleBackgroundFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      onUpdateBackground({
        mode: 'list',
        customListText: text,
        customFileName: file.name,
      });
    } catch {
      // Handled silently if canceled
    } finally {
      e.target.value = '';
    }
  };

  const sidebarContent = (
    <div className="p-3.5 space-y-5 text-xs gv-text-secondary">
      {/* 1. Set Setup */}
      <div>
        <h2 className="text-[19px] leading-snug font-semibold gv-text tracking-tight mb-2">
          Set Setup ({setCount} Sets)
        </h2>
        <div className="grid grid-cols-3 gap-1.5">
          {[2, 3, 4].map((cnt) => (
            <button
              key={cnt}
              type="button"
              onClick={() => onSetPresetCount(cnt)}
              className={`py-1.5 px-2 text-xs font-medium rounded border transition-colors gv-ring ${
                setCount === cnt ? 'gv-btn-primary' : 'gv-btn-secondary'
              }`}
            >
              {cnt} Sets
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onAddSet}
          disabled={setCount >= 8}
          className="mt-2 w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 text-xs font-medium gv-surface-alt gv-text border gv-border-strong rounded hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed transition-colors gv-ring"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          Add Set {setCount >= 8 ? '(Max 8)' : `(${setCount + 1})`}
        </button>
      </div>

      {/* 2. Visualization Mode */}
      <div className="pt-3.5 border-t gv-border">
        <label htmlFor="sidebar-viz-mode" className="block text-[19px] leading-snug tracking-tight font-semibold gv-text mb-2">
          Visualization Mode
        </label>
        <div className="grid grid-cols-1 gap-1.5" role="radiogroup" aria-label="Visualization mode">
          {(
            [
              { id: 'all', label: 'All Views (Composite)' },
              { id: 'venn', label: 'Classic Venn' },
              { id: 'euler', label: 'Area-Proportional Euler' },
              { id: 'upset', label: 'UpSet Plot' },
              { id: 'heatmap', label: 'Pairwise Heatmap' },
            ] as Array<{ id: VizMode; label: string }>
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={vizMode === m.id}
              onClick={() => onChangeVizMode(m.id)}
              className={`text-left px-3 py-1.5 rounded border text-xs font-medium transition-colors gv-ring ${
                vizMode === m.id ? 'gv-accent-soft font-semibold' : 'gv-btn-secondary'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* 3. Figure Styling */}
      <div className="pt-3.5 border-t gv-border space-y-2.5">
        <h2 className="text-[19px] leading-snug font-semibold gv-text tracking-tight">Figure Styling</h2>

        <div>
          <label htmlFor="diagram-title-input" className="block text-xs font-medium gv-text-secondary mb-1">
            Diagram Title
          </label>
          <input
            id="diagram-title-input"
            type="text"
            value={style.title}
            onChange={(e) => onUpdateStyle({ title: e.target.value })}
            placeholder="Gene Set Overlap Analysis"
            className="w-full px-2.5 py-1.5 text-xs gv-input border rounded"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="font-family-select" className="block text-xs font-medium gv-text-secondary mb-1">
              Font Family
            </label>
            <select
              id="font-family-select"
              value={style.fontFamily}
              onChange={(e) => onUpdateStyle({ fontFamily: e.target.value as FontFamilyOption })}
              className="w-full px-2 py-1.5 text-xs gv-input border rounded"
            >
              <option value="sans">System Sans</option>
              <option value="serif">System Serif</option>
              <option value="mono">System Mono</option>
            </select>
          </div>

          <div>
            <label htmlFor="canvas-bg-select" className="block text-xs font-medium gv-text-secondary mb-1">
              Export Background
            </label>
            <select
              id="canvas-bg-select"
              value={style.background}
              onChange={(e) => onUpdateStyle({ background: e.target.value as CanvasBackground })}
              className="w-full px-2 py-1.5 text-xs gv-input border rounded"
            >
              <option value="white">White</option>
              <option value="transparent">Transparent</option>
              <option value="dark">Dark Slide</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="palette-select" className="block text-xs font-medium gv-text-secondary mb-1">
            Diagram Color Palette
          </label>
          <select
            id="palette-select"
            value={style.palette}
            onChange={(e) => onApplyPalette(e.target.value as PaletteId)}
            className="w-full px-2 py-1.5 text-xs gv-input border rounded"
          >
            {Object.values(PALETTES).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <div className="mt-1.5 flex items-center gap-1" aria-hidden="true">
            {PALETTES[style.palette].colors.slice(0, 6).map((c, i) => (
              <span
                key={i}
                className="h-2.5 flex-1 rounded-xs border border-black/15"
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </div>

        {/* Sliders */}
        <div className="space-y-2">
          <div>
            <div className="flex justify-between text-xs">
              <label htmlFor="title-size-range" className="font-medium gv-text-secondary">
                Title Size
              </label>
              <span className="font-mono tabular-nums gv-text-muted">{style.titleFontSize}px</span>
            </div>
            <input
              id="title-size-range"
              type="range"
              min={12}
              max={28}
              step={1}
              value={style.titleFontSize}
              onChange={(e) => onUpdateStyle({ titleFontSize: Number(e.target.value) })}
              className="w-full gv-accent-range"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs">
              <label htmlFor="label-size-range" className="font-medium gv-text-secondary">
                Label Size
              </label>
              <span className="font-mono tabular-nums gv-text-muted">{style.labelFontSize}px</span>
            </div>
            <input
              id="label-size-range"
              type="range"
              min={9}
              max={20}
              step={1}
              value={style.labelFontSize}
              onChange={(e) => onUpdateStyle({ labelFontSize: Number(e.target.value) })}
              className="w-full gv-accent-range"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs">
              <label htmlFor="stroke-width-range" className="font-medium gv-text-secondary">
                Stroke Width
              </label>
              <span className="font-mono tabular-nums gv-text-muted">{style.strokeWidth}px</span>
            </div>
            <input
              id="stroke-width-range"
              type="range"
              min={0.5}
              max={4}
              step={0.5}
              value={style.strokeWidth}
              onChange={(e) => onUpdateStyle({ strokeWidth: Number(e.target.value) })}
              className="w-full gv-accent-range"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs">
              <label htmlFor="fill-opacity-range" className="font-medium gv-text-secondary">
                Fill Opacity
              </label>
              <span className="font-mono tabular-nums gv-text-muted">
                {Math.round(style.fillOpacity * 100)}%
              </span>
            </div>
            <input
              id="fill-opacity-range"
              type="range"
              min={0.1}
              max={0.75}
              step={0.05}
              value={style.fillOpacity}
              onChange={(e) => onUpdateStyle({ fillOpacity: Number(e.target.value) })}
              className="w-full gv-accent-range"
            />
          </div>
        </div>

        {/* Display Checkboxes */}
        <div className="space-y-1.5 pt-1">
          <label className="flex items-center gap-2 cursor-pointer gv-text-secondary">
            <input
              type="checkbox"
              checked={style.usePatterns}
              onChange={(e) => onUpdateStyle({ usePatterns: e.target.checked })}
              className="rounded gv-accent-range"
            />
            <span>SVG pattern / hatch fills</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer gv-text-secondary">
            <input
              type="checkbox"
              checked={style.showCounts}
              onChange={(e) => onUpdateStyle({ showCounts: e.target.checked })}
              className="rounded gv-accent-range"
            />
            <span>Show region counts</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer gv-text-secondary">
            <input
              type="checkbox"
              checked={style.showPercentages}
              onChange={(e) => onUpdateStyle({ showPercentages: e.target.checked })}
              className="rounded gv-accent-range"
            />
            <span>Show percentages (% union)</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer gv-text-secondary">
            <input
              type="checkbox"
              checked={style.showSetNames}
              onChange={(e) => onUpdateStyle({ showSetNames: e.target.checked })}
              className="rounded gv-accent-range"
            />
            <span>Show set names</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer gv-text-secondary">
            <input
              type="checkbox"
              checked={style.showSetTotals}
              onChange={(e) => onUpdateStyle({ showSetTotals: e.target.checked })}
              className="rounded gv-accent-range"
            />
            <span>Show set totals (n = …)</span>
          </label>
        </div>
      </div>

      {/* 4. Data Hygiene & Background Universe */}
      <div className="pt-3.5 border-t gv-border space-y-2">
        <h2 className="text-[19px] leading-snug font-semibold gv-text tracking-tight">
          Data Hygiene &amp; Universe
        </h2>

        <label className="flex items-center gap-2 cursor-pointer gv-text-secondary">
          <input
            type="checkbox"
            checked={hygiene.caseInsensitive}
            onChange={(e) => onUpdateHygiene({ caseInsensitive: e.target.checked })}
            className="rounded gv-accent-range"
          />
          <span>Case-insensitive matching</span>
        </label>

        <label className="flex items-center gap-2 cursor-pointer gv-text-secondary">
          <input
            type="checkbox"
            checked={hygiene.stripEnsemblVersion}
            onChange={(e) => onUpdateHygiene({ stripEnsemblVersion: e.target.checked })}
            className="rounded gv-accent-range"
          />
          <span>Strip Ensembl versions (.18)</span>
        </label>

        <label className="flex items-center gap-2 cursor-pointer gv-text-secondary">
          <input
            type="checkbox"
            checked={hygiene.trimQuotesWhitespace}
            onChange={(e) => onUpdateHygiene({ trimQuotesWhitespace: e.target.checked })}
            className="rounded gv-accent-range"
          />
          <span>Trim quotes &amp; whitespace</span>
        </label>

        <div className="pt-1.5">
          <label htmlFor="universe-size-input" className="block text-xs font-medium gv-text-secondary mb-1">
            Background Universe Size (N)
          </label>
          <input
            id="universe-size-input"
            type="number"
            min={1}
            max={5000000}
            value={background.universeSize}
            disabled={background.mode === 'list' && background.customListText.trim().length > 0}
            onChange={(e) =>
              onUpdateBackground({
                mode: 'size',
                universeSize: Math.max(1, Number(e.target.value) || 1),
              })
            }
            className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums gv-input border rounded disabled:opacity-55"
          />

          <div className="mt-2">
            <input
              ref={bgFileInputRef}
              type="file"
              accept=".txt,.csv,.tsv"
              onChange={handleBackgroundFile}
              className="hidden"
              aria-label="Upload custom background gene list"
            />
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => bgFileInputRef.current?.click()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium gv-btn-secondary border rounded transition-colors gv-ring"
              >
                <Upload className="w-3 h-3" aria-hidden="true" />
                {background.customFileName ? 'Replace Background' : 'Upload Background (.txt/.csv)'}
              </button>
              {background.mode === 'list' && background.customListText.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateBackground({
                      mode: 'size',
                      customListText: '',
                      customFileName: undefined,
                    })
                  }
                  aria-label="Clear custom background list"
                  className="p-1.5 gv-btn-secondary border rounded gv-ring"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            {background.mode === 'list' && background.customListText.trim().length > 0 && (
              <p className="mt-1 text-body gv-text-muted truncate">
                Using <span className="font-medium gv-text">{background.customFileName || 'custom list'}</span> (
                {backgroundValidation.customListUniqueCount.toLocaleString()} unique)
              </p>
            )}

            {backgroundValidation.warning && (
              <div
                role="alert"
                className="mt-2 p-2 rounded bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 text-xs text-amber-900 dark:text-amber-100 flex items-start gap-1.5 leading-snug"
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700 dark:text-amber-300" aria-hidden="true" />
                <span>{backgroundValidation.warning}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 5. Outbound Gene Link Target */}
      <div className="pt-3.5 border-t gv-border space-y-2 pb-5">
        <h2 className="text-[19px] leading-snug font-semibold gv-text tracking-tight">
          Outbound Gene Link Target
        </h2>

        <div>
          <label htmlFor="outbound-db-select" className="block text-xs font-medium gv-text-secondary mb-1">
            Database
          </label>
          <select
            id="outbound-db-select"
            value={database}
            onChange={(e) => onChangeDatabase(e.target.value as DatabaseTarget)}
            className="w-full px-2 py-1.5 text-xs gv-input border rounded"
          >
            {DATABASE_OPTIONS.map((db) => (
              <option key={db.id} value={db.id}>
                {db.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="outbound-species-select" className="block text-xs font-medium gv-text-secondary mb-1">
            Species
          </label>
          <select
            id="outbound-species-select"
            value={species}
            onChange={(e) => onChangeSpecies(e.target.value as SpeciesId)}
            className="w-full px-2 py-1.5 text-xs gv-input border rounded"
          >
            {SPECIES_OPTIONS.map((sp) => (
              <option key={sp.id} value={sp.id}>
                {sp.label} ({sp.scientificName})
              </option>
            ))}
          </select>
        </div>

        <p className="text-body gv-text-muted">
          Passive links only — databases open in a new tab only when you click an individual gene.
        </p>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Left Sidebar (collapsible to slim vertical rail) */}
      <aside
        id="desktop-controls-sidebar"
        aria-label="Analysis settings and figure styling"
        className={`hidden lg:flex lg:flex-col fixed top-14 left-0 bottom-0 gv-surface border-r z-30 no-print transition-[width] duration-200 motion-reduce:transition-none ${
          isCollapsedDesktop ? 'w-11 items-center' : 'w-72'
        }`}
      >
        {isCollapsedDesktop ? (
          <div className="pt-3 flex flex-col items-center gap-3 w-full">
            <button
              type="button"
              onClick={onToggleDesktopCollapse}
              aria-expanded={false}
              aria-controls="desktop-controls-sidebar"
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="w-8 h-8 inline-flex items-center justify-center rounded-md border gv-btn-secondary transition-colors gv-ring"
            >
              <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
            </button>
            <span
              aria-hidden="true"
              className="text-xs font-semibold tracking-wider gv-text-muted [writing-mode:vertical-rl] rotate-180 select-none mt-2"
            >
              CONTROLS
            </span>
          </div>
        ) : (
          <>
            <div className="sticky top-0 z-10 flex items-center justify-between px-3.5 py-2.5 gv-surface border-b shrink-0">
              <span className="text-sm font-semibold gv-text">Controls &amp; Styling</span>
              <button
                type="button"
                onClick={onToggleDesktopCollapse}
                aria-expanded={true}
                aria-controls="desktop-controls-sidebar"
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                className="inline-flex items-center gap-1 px-1.5 py-1 text-xs font-medium gv-text-muted hover:gv-text gv-row-hover rounded transition-colors gv-ring"
              >
                <PanelLeftClose className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Hide</span>
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">{sidebarContent}</div>
          </>
        )}
      </aside>

      {/* Mobile / Tablet Collapsible Slide-Over Drawer */}
      {isOpenMobile && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Analysis settings drawer"
        >
          <div
            className="fixed inset-0 bg-slate-900/55"
            aria-hidden="true"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 w-80 max-w-[85vw] gv-surface h-full shadow-xl overflow-y-auto flex flex-col">
            <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-3 gv-surface border-b">
              <span className="text-sm font-semibold gv-text">Controls &amp; Styling</span>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close controls sidebar"
                className="p-1.5 rounded gv-text-muted gv-row-hover gv-ring"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
};
