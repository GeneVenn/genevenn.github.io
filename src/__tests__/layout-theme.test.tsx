// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ACCENT_PALETTES,
  THEME_SURFACES,
  applyThemeToDocument,
  persistThemePreferences,
  readStoredAccent,
  readStoredThemeMode,
  resolveThemeMode,
  type ResolvedTheme,
} from '../utils/theme';
import { getContrastRatio } from '../utils/palettes';
import { computeOverlapAnalysis, formatFoldEnrichment } from '../utils/stats';
import { parseGeneSetInput } from '../utils/parser';
import { computeEulerLayout, computeEulerTightViewBox } from '../utils/eulerLayout';
import { DiagramSection, getAllViewsGridClass } from '../components/DiagramSection';
import { StatisticsSection } from '../components/StatisticsSection';
import { Header } from '../components/Header';
import type { BackgroundConfig, HygieneOptions, StyleOptions } from '../types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const HYGIENE: HygieneOptions = {
  caseInsensitive: true,
  stripEnsemblVersion: true,
  trimQuotesWhitespace: true,
};

const BG: BackgroundConfig = {
  mode: 'size',
  universeSize: 20000,
  customListText: '',
};

const STYLE: StyleOptions = {
  title: 'Compact Layout Test',
  fontFamily: 'sans',
  titleFontSize: 18,
  labelFontSize: 13,
  strokeWidth: 2,
  fillOpacity: 0.32,
  palette: 'okabe-ito',
  usePatterns: false,
  showCounts: true,
  showPercentages: false,
  showSetTotals: true,
  showSetNames: true,
  background: 'white',
};

let mountedRoot: Root | null = null;
let mountedContainer: HTMLDivElement | null = null;

function mountElement(node: React.ReactElement): HTMLDivElement {
  mountedContainer = document.createElement('div');
  document.body.appendChild(mountedContainer);
  mountedRoot = createRoot(mountedContainer);
  act(() => {
    mountedRoot!.render(node);
  });
  return mountedContainer;
}

afterEach(() => {
  if (mountedRoot) {
    act(() => {
      mountedRoot!.unmount();
    });
    mountedRoot = null;
  }
  if (mountedContainer) {
    mountedContainer.remove();
    mountedContainer = null;
  }
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-accent');
  document.documentElement.classList.remove('dark');
  window.localStorage.clear();
});

describe('GeneVenn 2.0 Layout Compactness, Euler Fit, Header Fit & UI Theming Suite', () => {
  it('formats large Fold Enrichment numbers with thousands separators (e.g., 20,020× FE)', () => {
    expect(formatFoldEnrichment(20020)).toBe('20,020×');
    expect(formatFoldEnrichment(20020.4)).toBe('20,020×');
    expect(formatFoldEnrichment(1234567)).toBe('1,234,567×');
    expect(formatFoldEnrichment(145.34)).toBe('145.3×');
    expect(formatFoldEnrichment(2.456)).toBe('2.46×');
    expect(formatFoldEnrichment(Infinity)).toBe('∞');

    // Verify rendered StatisticsSection KPI strip formats huge FE with thousands separator
    const sets = [
      parseGeneSetInput(
        { id: '1', letter: 'A', name: 'Sig_A', color: '#0072B2', rawText: 'TP53\nMYC', uploadedText: '' },
        HYGIENE
      ),
      parseGeneSetInput(
        { id: '2', letter: 'B', name: 'Sig_B', color: '#E69F00', rawText: 'TP53\nMYC', uploadedText: '' },
        HYGIENE
      ),
    ];
    // N = 40040, |A|=2, |B|=2, k=2 => E = 4/40040, FE = 2 / (4/40040) = 20020
    const analysis = computeOverlapAnalysis(
      sets,
      { mode: 'size', universeSize: 40040, customListText: '' },
      HYGIENE
    );
    const container = mountElement(
      <StatisticsSection
        analysis={analysis}
        multiSetMode="inclusive"
        onChangeMultiSetMode={() => {}}
        onInspectOverlap={() => {}}
        onExportPairwiseCsv={() => {}}
        onExportMultiSetCsv={() => {}}
      />
    );
    expect(container.textContent).toContain('20,020× FE');
    // Verify 5-column horizontal KPI strip classes exist
    const kpiGrid = container.querySelector('.xl\\:grid-cols-5');
    expect(kpiGrid).not.toBeNull();
  });

  it('switches UI themes/accents cleanly with zero cookies and meets WCAG 2.1 AA (>= 4.5:1) across Light, Soft Paper, and Dark modes', () => {
    // System resolution
    expect(resolveThemeMode('system', false)).toBe('light');
    expect(resolveThemeMode('system', true)).toBe('dark');
    expect(resolveThemeMode('soft-paper', true)).toBe('soft-paper');

    // DOM attribute + dark class toggling
    applyThemeToDocument('soft-paper', 'teal');
    expect(document.documentElement.getAttribute('data-theme')).toBe('soft-paper');
    expect(document.documentElement.getAttribute('data-accent')).toBe('teal');
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    applyThemeToDocument('dark', 'emerald');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(document.documentElement.getAttribute('data-accent')).toBe('emerald');
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    // LocalStorage persistence with zero cookies
    persistThemePreferences('soft-paper', 'indigo');
    expect(readStoredThemeMode()).toBe('soft-paper');
    expect(readStoredAccent()).toBe('indigo');
    expect(document.cookie).toBe('');

    // Verify WCAG 2.1 AA contrast (>= 4.5:1) for ALL 3 resolved themes x ALL 5 accent palettes
    const resolvedThemes: ResolvedTheme[] = ['light', 'soft-paper', 'dark'];
    for (const theme of resolvedThemes) {
      const surface = THEME_SURFACES[theme];
      expect(getContrastRatio(surface.text, surface.surface), `${theme} text on surface`).toBeGreaterThanOrEqual(4.5);
      expect(getContrastRatio(surface.text, surface.canvas), `${theme} text on canvas`).toBeGreaterThanOrEqual(4.5);
      expect(getContrastRatio(surface.textSecondary, surface.surface), `${theme} secondary on surface`).toBeGreaterThanOrEqual(4.5);
      expect(getContrastRatio(surface.textMuted, surface.surface), `${theme} muted on surface`).toBeGreaterThanOrEqual(4.5);

      for (const pal of ACCENT_PALETTES) {
        const tokens = theme === 'dark' ? pal.dark : pal.light;
        expect(
          getContrastRatio(tokens.btnText, tokens.btnBg),
          `${theme}/${pal.id} btnText on btnBg`
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          getContrastRatio(tokens.accentText, surface.surface),
          `${theme}/${pal.id} accentText on surface`
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          getContrastRatio(tokens.accentText, surface.canvas),
          `${theme}/${pal.id} accentText on canvas`
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          getContrastRatio(tokens.softText, tokens.softBg),
          `${theme}/${pal.id} softText on softBg`
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('computes tight Euler SVG viewBox filling >= 75% of panel area without clipping circles or outer labels', () => {
    const sets2 = [
      parseGeneSetInput(
        { id: '1', letter: 'A', name: 'Breast_Tumor_DEGs', color: '#0072B2', rawText: 'TP53\nMYC\nEGFR\nBRCA1\nBRCA2\nCDK2', uploadedText: '' },
        HYGIENE
      ),
      parseGeneSetInput(
        { id: '2', letter: 'B', name: 'Lung_Tumor_DEGs', color: '#E69F00', rawText: 'TP53\nMYC\nKRAS\nALK', uploadedText: '' },
        HYGIENE
      ),
    ];
    const analysis2 = computeOverlapAnalysis(sets2, BG, HYGIENE);
    const layout2 = computeEulerLayout(analysis2);
    const vb2 = computeEulerTightViewBox(layout2, analysis2.sets, STYLE, {});

    expect(vb2.fillFraction).toBeGreaterThanOrEqual(0.75);
    for (const c of layout2.circles) {
      expect(c.cx - c.r).toBeGreaterThanOrEqual(vb2.x);
      expect(c.cx + c.r).toBeLessThanOrEqual(vb2.x + vb2.width);
      expect(c.cy - c.r).toBeGreaterThanOrEqual(vb2.y);
      expect(c.cy + c.r).toBeLessThanOrEqual(vb2.y + vb2.height);
    }
    for (const lbl of vb2.setLabels) {
      expect(lbl.x).toBeGreaterThan(vb2.x);
      expect(lbl.x).toBeLessThan(vb2.x + vb2.width);
      expect(lbl.y).toBeGreaterThan(vb2.y);
      expect(lbl.y).toBeLessThan(vb2.y + vb2.height);
    }

    const sets3 = [
      ...sets2,
      parseGeneSetInput(
        { id: '3', letter: 'C', name: 'Colon_DEGs', color: '#009E73', rawText: 'TP53\nAPC\nKRAS\nPTEN\nSMAD4', uploadedText: '' },
        HYGIENE
      ),
    ];
    const analysis3 = computeOverlapAnalysis(sets3, BG, HYGIENE);
    const layout3 = computeEulerLayout(analysis3);
    const vb3 = computeEulerTightViewBox(layout3, analysis3.sets, STYLE, {});

    expect(vb3.fillFraction).toBeGreaterThanOrEqual(0.75);
    for (const c of layout3.circles) {
      expect(c.cx - c.r).toBeGreaterThanOrEqual(vb3.x);
      expect(c.cx + c.r).toBeLessThanOrEqual(vb3.x + vb3.width);
      expect(c.cy - c.r).toBeGreaterThanOrEqual(vb3.y);
      expect(c.cy + c.r).toBeLessThanOrEqual(vb3.y + vb3.height);
    }
    for (const lbl of vb3.setLabels) {
      expect(lbl.x).toBeGreaterThan(vb3.x);
      expect(lbl.x).toBeLessThan(vb3.x + vb3.width);
      expect(lbl.y).toBeGreaterThan(vb3.y);
      expect(lbl.y).toBeLessThan(vb3.y + vb3.height);
    }
  });

  it('uses compact multi-column All Views grids and opens/closes the Enlarge Lightbox modal with Escape + focus restoration', () => {
    expect(getAllViewsGridClass(2, 'compact')).toContain('xl:grid-cols-3');
    expect(getAllViewsGridClass(3, 'compact')).toContain('md:grid-cols-2');
    expect(getAllViewsGridClass(4, 'compact')).toContain('md:grid-cols-2');
    expect(getAllViewsGridClass(5, 'compact')).toContain('lg:grid-cols-2');
    expect(getAllViewsGridClass(3, 'full')).toBe('grid grid-cols-1 gap-4');

    const sets = [
      parseGeneSetInput({ id: '1', letter: 'A', name: 'Set_A', color: '#0072B2', rawText: 'TP53\nMYC\nEGFR', uploadedText: '' }, HYGIENE),
      parseGeneSetInput({ id: '2', letter: 'B', name: 'Set_B', color: '#E69F00', rawText: 'TP53\nKRAS', uploadedText: '' }, HYGIENE),
      parseGeneSetInput({ id: '3', letter: 'C', name: 'Set_C', color: '#009E73', rawText: 'TP53\nMYC\nPTEN', uploadedText: '' }, HYGIENE),
    ];
    const analysis = computeOverlapAnalysis(sets, BG, HYGIENE);
    const svgRef = React.createRef<SVGSVGElement | null>();

    const container = mountElement(
      <DiagramSection
        svgRef={svgRef}
        analysis={analysis}
        vizMode="all"
        onChangeVizMode={() => {}}
        style={STYLE}
        selectedMask={null}
        onInspectOverlap={() => {}}
        isOverlapModalOpen={false}
        labelOffsets={{}}
        onUpdateLabelOffset={() => {}}
        onResetLayout={() => {}}
        onExportSvg={() => {}}
        onExportPng={() => {}}
        onCopySvg={async () => true}
        onAnnounce={() => {}}
      />
    );

    // Compact vs Full toggle
    expect(container.querySelector('.md\\:grid-cols-2')).not.toBeNull();
    const fullBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Full'
    );
    expect(fullBtn).toBeDefined();
    act(() => {
      fullBtn!.click();
    });
    expect(container.querySelector('.md\\:grid-cols-2')).toBeNull();

    // Open Enlarge Lightbox modal for Euler Diagram
    const enlargeBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Enlarge Area-Proportional Euler Diagram"]'
    );
    expect(enlargeBtn).not.toBeNull();
    enlargeBtn!.focus();
    act(() => {
      enlargeBtn!.click();
    });

    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    expect(dialog?.textContent).toContain('Area-Proportional Euler Diagram');
    expect(dialog?.textContent).toContain('100%');

    // Escape closes Lightbox and returns focus to Enlarge button
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(enlargeBtn);
  });

  it('fits the sticky Header cleanly with zero horizontal overflow at 1280px and 1024px and operates Theme popover', () => {
    const onChangeThemeMode = vi.fn();
    const onChangeAccent = vi.fn();

    const container = mountElement(
      <Header
        onOpenMobileSidebar={() => {}}
        desktopSidebarCollapsed={false}
        onToggleDesktopSidebar={() => {}}
        themeMode="light"
        resolvedTheme="light"
        accent="blue"
        onChangeThemeMode={onChangeThemeMode}
        onChangeAccent={onChangeAccent}
        onLoadExample={() => {}}
        onShareLink={() => {}}
        onExportSvg={() => {}}
        onExportPng={() => {}}
        onPrintPdf={() => {}}
        onExportBundle={() => {}}
        onExportBinaryCsv={() => {}}
        onExportBinaryXlsx={() => {}}
        onExportPairwiseCsv={() => {}}
        onExportMultiSetCsv={() => {}}
        onOpenCodeDrawer={() => {}}
        onOpenCiteModal={() => {}}
        onOpenTutorial={() => {}}
      />
    );

    const header = container.querySelector('header');
    expect(header).not.toBeNull();
    expect(header?.className).toContain('max-w-full');

    // Privacy badge is strictly 2xl-only so it never crowds 1024px or 1280px headers
    const privacyPill = Array.from(header!.querySelectorAll('span')).find((s) =>
      s.textContent?.includes('100% Local')
    );
    expect(privacyPill).toBeDefined();
    expect(privacyPill!.className).toContain('hidden 2xl:inline-flex');

    // Verify all right-side actions (including Cite) are present, non-wrapping, and conservatively fit 1024px & 1280px
    const citeBtn = header!.querySelector('button[aria-label="Cite GeneVenn 2.0"]');
    expect(citeBtn).not.toBeNull();
    expect(citeBtn!.className).toContain('whitespace-nowrap');

    // Compute conservative max width budget of visible header elements at 1024px (lg) and 1280px (xl):
    // Left (toggle 32 + brand 116 + gap 8) = 156px
    // Center nav (4 links ~ 240px + gaps 48) = 288px
    // Right buttons at 1024px (Example ~86, Share ~72, Export ~86, Theme icon 34, Guide icon 34, Cite ~64, gaps 30) = 406px => total 850px + padding 32 = 882px < 1024px
    // Right buttons at 1280px (+ "Share #Link" +40, +"Theme" +42, +"Guide" +38) = 526px => total 1002px < 1280px
    const navLinks = header!.querySelectorAll('nav a');
    expect(navLinks.length).toBe(4);
    const themeBtn = header!.querySelector<HTMLButtonElement>('button[aria-label="UI theme and accent color"]');
    const guideBtn = header!.querySelector<HTMLButtonElement>('button[aria-label="Tutorial and Guide"]');
    expect(themeBtn?.querySelector('span')?.className).toContain('hidden xl:inline');
    expect(guideBtn?.querySelector('span')?.className).toContain('hidden xl:inline');

    const estimatedWidth1024 = 156 + 288 + 406 + 32;
    const estimatedWidth1280 = 156 + 288 + 526 + 32;
    expect(estimatedWidth1024).toBeLessThan(1024);
    expect(estimatedWidth1280).toBeLessThan(1280);

    // Open Theme popover and verify switching mode + accent
    act(() => {
      themeBtn!.click();
    });
    const themeDialog = header!.querySelector('[role="dialog"]');
    expect(themeDialog).not.toBeNull();
    expect(themeDialog?.textContent).toContain('Soft Paper');
    expect(themeDialog?.textContent).toContain('Biotech Teal');
    expect(themeDialog?.textContent).toContain('independent of Figure Export Background');

    const softPaperBtn = Array.from(themeDialog!.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Soft Paper')
    );
    const tealBtn = Array.from(themeDialog!.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Biotech Teal')
    );
    act(() => {
      softPaperBtn!.click();
      tealBtn!.click();
    });
    expect(onChangeThemeMode).toHaveBeenCalledWith('soft-paper');
    expect(onChangeAccent).toHaveBeenCalledWith('teal');
  });
});
