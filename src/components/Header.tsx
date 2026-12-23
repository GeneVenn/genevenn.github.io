/**
 * @module components/Header
 * Single-row sticky application header providing sidebar toggle, section jump navigation,
 * built-in example loader, UI theme/accent switcher, tutorial trigger, share-link generator,
 * and figure/table export menu.
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  Code2,
  Download,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  HelpCircle,
  Link2,
  Menu,
  Monitor,
  Moon,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Printer,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import type { ExampleDataset } from '../data/examples';
import { menuExamples } from '../data/webExamples';
import {
  ACCENT_PALETTES,
  THEME_MODE_OPTIONS,
  type AccentId,
  type ResolvedTheme,
  type ThemeMode,
} from '../utils/theme';

interface HeaderProps {
  onOpenMobileSidebar: () => void;
  desktopSidebarCollapsed: boolean;
  onToggleDesktopSidebar: () => void;
  themeMode: ThemeMode;
  resolvedTheme: ResolvedTheme;
  accent: AccentId;
  onChangeThemeMode: (mode: ThemeMode) => void;
  onChangeAccent: (accent: AccentId) => void;
  onLoadExample: (example: ExampleDataset) => void;
  onShareLink: () => void;
  onExportSvg: () => void;
  onExportPng: (dpi: 300 | 600) => void;
  onPrintPdf: () => void;
  onExportBinaryCsv: () => void;
  onExportBinaryXlsx: () => void;
  onExportPairwiseCsv: () => void;
  onExportMultiSetCsv: () => void;
  onExportBundle: () => void;
  onOpenCodeDrawer: () => void;
  onOpenCiteModal: () => void;
  onOpenTutorial: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  onOpenMobileSidebar,
  desktopSidebarCollapsed,
  onToggleDesktopSidebar,
  themeMode,
  resolvedTheme,
  accent,
  onChangeThemeMode,
  onChangeAccent,
  onLoadExample,
  onShareLink,
  onExportSvg,
  onExportPng,
  onPrintPdf,
  onExportBinaryCsv,
  onExportBinaryXlsx,
  onExportPairwiseCsv,
  onExportMultiSetCsv,
  onExportBundle,
  onOpenCodeDrawer,
  onOpenCiteModal,
  onOpenTutorial,
}) => {
  const [openMenu, setOpenMenu] = useState<'example' | 'export' | 'theme' | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, []);

  return (
    <header className="sticky top-0 z-50 w-full max-w-full gv-header backdrop-blur-xs border-b no-print">
      <div className="h-14 px-1 sm:px-4 flex items-center justify-between gap-1 sm:gap-2 max-w-full">
        {/* Left: Mobile drawer button + Desktop sidebar toggle + Brand */}
        <div className="flex items-center gap-1 sm:gap-2 min-w-0 shrink-0">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            aria-label="Open analysis controls sidebar"
            className="lg:hidden inline-flex items-center justify-center w-8 h-8 rounded-md border gv-btn-secondary gv-ring shrink-0"
          >
            <Menu className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onToggleDesktopSidebar}
            aria-expanded={!desktopSidebarCollapsed}
            aria-controls="desktop-controls-sidebar"
            aria-label={desktopSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={desktopSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:inline-flex items-center justify-center w-8 h-8 rounded-md border gv-btn-secondary transition-colors gv-ring shrink-0"
          >
            {desktopSidebarCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
            )}
          </button>

          <a
            href="#inputs"
            className="text-sm min-[400px]:text-base font-bold tracking-tight gv-text whitespace-nowrap shrink-0 gv-ring rounded"
          >
            GeneVenn <span className="gv-accent-text">2.0</span>
          </a>

          <span className="hidden 2xl:inline-flex items-center px-2 py-0.5 text-xs font-medium gv-accent-soft border rounded-full whitespace-nowrap shrink-0">
            100% Local • Zero Upload • Zero Cookies
          </span>
        </div>

        {/* Center: Smooth-scroll anchor navigation */}
        <nav
          aria-label="Primary sections"
          className="hidden md:flex items-center gap-1 lg:gap-4 text-xs lg:text-sm font-medium gv-text-secondary shrink-0"
        >
          <a
            href="#inputs"
            className="hover:gv-text hover:underline underline-offset-4 whitespace-nowrap shrink-0 gv-ring rounded px-1"
          >
            Inputs
          </a>
          <a
            href="#diagram"
            className="hover:gv-text hover:underline underline-offset-4 whitespace-nowrap shrink-0 gv-ring rounded px-1"
          >
            Diagram
          </a>
          <a
            href="#statistics"
            className="hover:gv-text hover:underline underline-offset-4 whitespace-nowrap shrink-0 gv-ring rounded px-1"
          >
            Statistics
          </a>
          <a
            href="#explorer"
            className="hover:gv-text hover:underline underline-offset-4 whitespace-nowrap shrink-0 gv-ring rounded px-1"
          >
            Explorer
          </a>
        </nav>

        {/* Right: Compact Quick Actions (zero horizontal clipping at 1024px–1440px & 200% zoom) */}
        <div ref={menuContainerRef} className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
          {/* Load Example Dropdown */}
          <div className="sm:relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'example' ? null : 'example'))}
              aria-expanded={openMenu === 'example'}
              aria-haspopup="menu"
              aria-label="Load example dataset"
              title="Load example dataset"
              className="inline-flex items-center gap-1 px-1 min-[400px]:px-1.5 lg:px-2.5 py-1.5 text-xs font-medium gv-btn-secondary border rounded-md transition-colors whitespace-nowrap gv-ring"
            >
              <FlaskConical className="w-3.5 h-3.5 gv-text-muted shrink-0" aria-hidden="true" />
              <span className="hidden lg:inline">Example</span>
              <ChevronDown className="hidden min-[440px]:inline w-3 h-3 gv-text-muted shrink-0" aria-hidden="true" />
            </button>

            {openMenu === 'example' && (
              <div
                role="menu"
                className="absolute right-0 mt-1.5 w-72 max-sm:right-2 max-h-[calc(100dvh-4rem)] overflow-y-auto gv-surface border rounded-lg shadow-xl py-1.5 z-50"
              >
                {menuExamples.map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onLoadExample(ex);
                      setOpenMenu(null);
                    }}
                    className="w-full text-left px-3.5 py-2 gv-row-hover focus:outline-none gv-ring"
                  >
                    <div className="text-xs font-semibold gv-text">{ex.label}</div>
                    <div className="text-body gv-text-muted mt-0.5">
                      {ex.description}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Share #Link */}
          <button
            type="button"
            onClick={onShareLink}
            aria-label="Share local URL hash link"
            title="Share local #hash link (never leaves browser)"
            className="inline-flex items-center gap-1 px-1 min-[400px]:px-1.5 lg:px-2.5 py-1.5 text-xs font-medium gv-btn-secondary border rounded-md transition-colors whitespace-nowrap gv-ring"
          >
            <Link2 className="w-3.5 h-3.5 gv-text-muted shrink-0" aria-hidden="true" />
            <span className="hidden xl:inline">Share #Link</span>
            <span className="hidden min-[880px]:inline xl:hidden">Share</span>
          </button>

          {/* Export Dropdown (Primary Accent CTA) */}
          <div className="sm:relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'export' ? null : 'export'))}
              aria-expanded={openMenu === 'export'}
              aria-haspopup="menu"
              aria-label="Export"
              className="inline-flex items-center gap-1 px-1 min-[400px]:px-1.5 lg:px-2.5 py-1.5 text-xs font-medium gv-btn-primary rounded-md transition-colors whitespace-nowrap gv-ring"
            >
              <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden min-[440px]:inline">Export</span>
              <ChevronDown className="hidden min-[440px]:inline w-3 h-3 shrink-0" aria-hidden="true" />
            </button>

            {openMenu === 'export' && (
              <div
                role="menu"
                className="absolute right-0 mt-1.5 w-72 max-sm:right-2 max-h-[calc(100dvh-4rem)] overflow-y-auto gv-surface border rounded-lg shadow-xl py-1.5 z-50 text-xs"
              >
                <div className="px-3 py-1 text-xs font-semibold gv-text-muted">
                  Publication Figures
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onExportSvg();
                    setOpenMenu(null);
                  }}
                  className="w-full text-left px-3 py-2 gv-row-hover gv-text flex items-center gap-2"
                >
                  <Download className="w-3.5 h-3.5 gv-text-muted" aria-hidden="true" />
                  Vector SVG (.svg)
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onExportPng(300);
                    setOpenMenu(null);
                  }}
                  className="w-full text-left px-3 py-2 gv-row-hover gv-text flex items-center gap-2"
                >
                  <Download className="w-3.5 h-3.5 gv-text-muted" aria-hidden="true" />
                  High-Res PNG (300 DPI)
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onExportPng(600);
                    setOpenMenu(null);
                  }}
                  className="w-full text-left px-3 py-2 gv-row-hover gv-text flex items-center gap-2"
                >
                  <Download className="w-3.5 h-3.5 gv-text-muted" aria-hidden="true" />
                  Journal Print PNG (600 DPI)
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onPrintPdf();
                    setOpenMenu(null);
                  }}
                  className="w-full text-left px-3 py-2 gv-row-hover gv-text flex items-center gap-2"
                >
                  <Printer className="w-3.5 h-3.5 gv-text-muted" aria-hidden="true" />
                  Print / Save PDF
                </button>

                <div className="my-1 border-t gv-divider" />
                <div className="px-3 py-1 text-xs font-semibold gv-text-muted">
                  Tables &amp; Matrices
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onExportBundle();
                    setOpenMenu(null);
                  }}
                  className="w-full text-left px-3 py-2 gv-row-hover gv-text flex items-center gap-2"
                >
                  <Download className="w-3.5 h-3.5 gv-text-muted" aria-hidden="true" />
                  Analysis bundle (.zip)
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onExportBinaryCsv();
                    setOpenMenu(null);
                  }}
                  className="w-full text-left px-3 py-2 gv-row-hover gv-text flex items-center gap-2"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 gv-text-muted" aria-hidden="true" />
                  Binary Matrix (.csv)
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onExportBinaryXlsx();
                    setOpenMenu(null);
                  }}
                  className="w-full text-left px-3 py-2 gv-row-hover gv-text flex items-center gap-2"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 gv-text-muted" aria-hidden="true" />
                  Binary Matrix + Stats (.xlsx)
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onExportPairwiseCsv();
                    setOpenMenu(null);
                  }}
                  className="w-full text-left px-3 py-2 gv-row-hover gv-text flex items-center gap-2"
                >
                  <FileText className="w-3.5 h-3.5 gv-text-muted" aria-hidden="true" />
                  Pairwise Overlap Stats (.csv)
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onExportMultiSetCsv();
                    setOpenMenu(null);
                  }}
                  className="w-full text-left px-3 py-2 gv-row-hover gv-text flex items-center gap-2"
                >
                  <FileText className="w-3.5 h-3.5 gv-text-muted" aria-hidden="true" />
                  Multi-Set Exact Stats (.csv)
                </button>

                <div className="my-1 border-t gv-divider" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onOpenCodeDrawer();
                    setOpenMenu(null);
                  }}
                  className="w-full text-left px-3 py-2 gv-row-hover gv-accent-text font-medium flex items-center gap-2"
                >
                  <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                  R / Python Reproducible Code
                </button>
              </div>
            )}
          </div>

          {/* Theme & Accent Picker Popover */}
          <div className="sm:relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'theme' ? null : 'theme'))}
              aria-expanded={openMenu === 'theme'}
              aria-haspopup="dialog"
              aria-label="UI theme and accent color"
              title="UI Theme & Accent Color"
              className="inline-flex items-center gap-1 px-1 min-[400px]:px-1.5 lg:px-2.5 py-1.5 text-xs font-medium gv-btn-secondary border rounded-md transition-colors whitespace-nowrap gv-ring"
            >
              <Palette className="w-3.5 h-3.5 gv-accent-text shrink-0" aria-hidden="true" />
              <span className="hidden xl:inline">Theme</span>
            </button>

            {openMenu === 'theme' && (
              <div
                role="dialog"
                aria-label="UI Appearance and Accent Picker"
                className="absolute right-0 mt-1.5 w-72 max-sm:right-2 max-h-[calc(100dvh-4rem)] overflow-y-auto gv-surface border rounded-lg shadow-xl p-3.5 space-y-3.5 z-50 text-xs"
              >
                <div>
                  <div className="text-xs font-semibold gv-text mb-1.5">
                    UI Appearance Mode
                  </div>
                  <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Appearance mode">
                    {THEME_MODE_OPTIONS.map((opt) => {
                      const active = themeMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => onChangeThemeMode(opt.id)}
                          className={`flex items-center gap-1 px-1.5 py-1.5 rounded border text-left text-xs font-medium transition-colors gv-ring ${
                            active ? 'gv-accent-soft font-semibold' : 'gv-btn-secondary'
                          }`}
                        >
                          {opt.id === 'dark' ? (
                            <Moon className="w-3 h-3 shrink-0" aria-hidden="true" />
                          ) : opt.id === 'system' ? (
                            <Monitor className="w-3 h-3 shrink-0" aria-hidden="true" />
                          ) : (
                            <Sun className="w-3 h-3 shrink-0" aria-hidden="true" />
                          )}
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2.5 border-t gv-border">
                  <div className="text-xs font-semibold gv-text mb-1.5">
                    UI Accent Palette (WCAG AA)
                  </div>
                  <div className="space-y-1" role="radiogroup" aria-label="UI accent palette">
                    {ACCENT_PALETTES.map((pal) => {
                      const active = accent === pal.id;
                      const swatchColor =
                        resolvedTheme === 'dark' ? pal.dark.accentText : pal.light.btnBg;
                      return (
                        <button
                          key={pal.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => onChangeAccent(pal.id)}
                          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded border text-xs font-medium transition-colors gv-ring ${
                            active ? 'gv-accent-soft font-semibold' : 'gv-btn-secondary'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                              style={{ backgroundColor: swatchColor }}
                              aria-hidden="true"
                            />
                            <span>{pal.label}</span>
                          </span>
                          {active && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <p className="text-body gv-text-muted pt-2 border-t gv-border">
                  UI theme is independent of Figure Export Background (White / Transparent / Dark Slide in Figure Styling).
                </p>
              </div>
            )}
          </div>

          {/* Tutorial & Guide */}
          <button
            type="button"
            onClick={onOpenTutorial}
            aria-label="Tutorial and Guide"
            title="Tutorial, Methods & Interpretation Guide"
            className="inline-flex items-center gap-1 px-1 min-[400px]:px-1.5 lg:px-2.5 py-1.5 text-xs font-medium gv-btn-secondary border rounded-md transition-colors whitespace-nowrap gv-ring"
          >
            <HelpCircle className="w-3.5 h-3.5 gv-accent-text shrink-0" aria-hidden="true" />
            <span className="hidden xl:inline">Guide</span>
          </button>

          {/* Cite */}
          <button
            type="button"
            onClick={onOpenCiteModal}
            aria-label="Cite GeneVenn 2.0"
            title="Cite GeneVenn 2.0"
            className="inline-flex items-center gap-1 px-1 min-[400px]:px-1.5 lg:px-2.5 py-1.5 text-xs font-medium gv-btn-secondary border rounded-md transition-colors whitespace-nowrap gv-ring"
          >
            <BookOpen className="w-3.5 h-3.5 gv-text-muted shrink-0" aria-hidden="true" />
            <span className="hidden lg:inline">Cite</span>
          </button>

          {/* Compact mobile controls shortcut */}
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            aria-label="Controls"
            title="Controls"
            className="hidden sm:inline-flex md:hidden items-center gap-1 px-2 py-1.5 text-xs font-medium gv-surface-alt border rounded-md gv-text gv-ring"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
};
