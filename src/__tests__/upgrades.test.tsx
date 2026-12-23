// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  INPUT_CARD_MAX_WIDTH,
  INPUT_CARD_MIN_WIDTH,
  computeInputCardWidth,
  filterActiveParsedSets,
  getAllViewsPanels,
} from '../utils/layoutHelpers';
import { parseGeneSetInput } from '../utils/parser';
import {
  computeFoldEnrichment,
  computeJaccard,
  computeOverlapAnalysis,
  computeOverlapCoefficient,
  hypergeomUpperTail,
  formatPValue,
} from '../utils/stats';
import { buildCompositeMultiPanelSvg, buildStandaloneSummarySvg } from '../utils/export';
import { OverlapModal } from '../components/OverlapModal';
import { StatisticsSection } from '../components/StatisticsSection';
import { Sidebar } from '../components/Sidebar';
import { InputsSection } from '../components/InputsSection';
import { TutorialOverlay } from '../components/TutorialOverlay';
import type { BackgroundConfig, GeneSetInput, HygieneOptions, StyleOptions } from '../types';

// Enable React act environment in jsdom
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
  title: 'Test Overlap',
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
});

describe('GeneVenn 2.0 UX, Multi-Panel & Documentation Upgrade Suite', () => {
  it('computes content-aware auto-sized input card widths clamped between 195px and 400px', () => {
    const emptyW = computeInputCardWidth({ name: 'Set_D', rawText: '', uploadedText: '' });
    expect(emptyW).toBe(INPUT_CARD_MIN_WIDTH);

    const shortW = computeInputCardWidth({
      name: 'Set_A',
      rawText: 'TP53\nATM\nMYC',
      uploadedText: '',
    });
    expect(shortW).toBe(INPUT_CARD_MIN_WIDTH);

    const ensemblW = computeInputCardWidth({
      name: 'Cohort_1',
      rawText: 'ENSG00000141510.18\nENSG00000139618.14',
      uploadedText: '',
    });
    expect(ensemblW).toBeGreaterThan(shortW);
    expect(ensemblW).toBeLessThanOrEqual(INPUT_CARD_MAX_WIDTH);

    const hugeIdW = computeInputCardWidth({
      name: 'Extremely_Long_Differential_Expression_Comparison_Title_2026',
      rawText: 'SUPER_LONG_TRANSCRIPT_IDENTIFIER_VERSION_00000000123456789.99',
      uploadedText: '',
    });
    expect(hugeIdW).toBe(INPUT_CARD_MAX_WIDTH);
  });

  it('automatically excludes empty sets from stats/diagrams while rendering Empty — excluded badge', () => {
    const inputs: GeneSetInput[] = [
      { id: '1', letter: 'A', name: 'Set_A', color: '#0072B2', rawText: 'TP53\nMYC\nEGFR', uploadedText: '' },
      { id: '2', letter: 'B', name: 'Set_B', color: '#E69F00', rawText: 'TP53\nKRAS', uploadedText: '' },
      { id: '3', letter: 'C', name: 'Set_C', color: '#009E73', rawText: 'TP53\nMYC\nPTEN', uploadedText: '' },
      { id: '4', letter: 'D', name: 'Set_D', color: '#CC79A7', rawText: '', uploadedText: '' },
    ];
    const parsedAll = inputs.map((i) => parseGeneSetInput(i, HYGIENE));
    const active = filterActiveParsedSets(parsedAll);
    expect(active.map((s) => s.letter)).toEqual(['A', 'B', 'C']);

    const analysis = computeOverlapAnalysis(active, BG, HYGIENE);
    expect(analysis.sets.length).toBe(3);
    expect(analysis.pairwise.length).toBe(3); // 3 choose 2 = 3 (not 6)
    expect(analysis.regions.length).toBe(7); // 2^3 - 1 = 7 (not 15)

    // Verify InputsSection displays concise pills and Empty — excluded badge
    const container = mountElement(
      <InputsSection
        inputs={inputs}
        parsedSets={parsedAll}
        onUpdateInput={() => {}}
        onRemoveSet={() => {}}
        onClearAll={() => {}}
        onOpenDegModal={() => {}}
        onAnnounce={() => {}}
      />
    );
    expect(container.textContent).toContain('3 unique');
    expect(container.textContent).toContain('Empty — excluded');
  });

  it('selects optimal All Views panels for 2, 3, 4, 5, and 6 active sets and builds valid composite SVG', () => {
    expect(getAllViewsPanels(1).panels).toEqual([]);
    expect(getAllViewsPanels(2).panels).toEqual(['venn', 'euler', 'heatmap']);
    expect(getAllViewsPanels(3).panels).toEqual(['venn', 'euler', 'upset', 'heatmap']);

    const plan4 = getAllViewsPanels(4);
    expect(plan4.panels).toEqual(['venn', 'upset', 'heatmap']);
    expect(plan4.note).toMatch(/Euler/i);

    const plan5 = getAllViewsPanels(5);
    expect(plan5.panels).toEqual(['upset', 'heatmap']);
    expect(plan5.note).toMatch(/Classic Venn/i);
    expect(getAllViewsPanels(6).panels).toEqual(['upset', 'heatmap']);

    // Build and parse composite multi-panel SVG XML
    const sets = [
      parseGeneSetInput({ id: '1', letter: 'A', name: 'Alpha', color: '#0072B2', rawText: 'TP53\nMYC', uploadedText: '' }, HYGIENE),
      parseGeneSetInput({ id: '2', letter: 'B', name: 'Beta', color: '#E69F00', rawText: 'TP53\nEGFR', uploadedText: '' }, HYGIENE),
    ];
    const analysis = computeOverlapAnalysis(sets, BG, HYGIENE);
    const sampleSvg = buildStandaloneSummarySvg(analysis, 'Panel');
    const compositeXml = buildCompositeMultiPanelSvg(
      [
        { label: 'A', subtitle: 'Classic Venn Diagram', svgString: sampleSvg },
        { label: 'B', subtitle: 'Area-Proportional Euler Diagram', svgString: sampleSvg },
        { label: 'C', subtitle: 'Pairwise Similarity Heatmap', svgString: sampleSvg },
      ],
      'Multi-Panel Test Figure',
      'white'
    );
    const doc = new DOMParser().parseFromString(compositeXml, 'image/svg+xml');
    expect(doc.querySelector('parsererror')).toBeNull();
    expect(compositeXml).toContain('A.');
    expect(compositeXml).toContain('B.');
    expect(compositeXml).toContain('C.');
  });

  it('verifies the Tutorial worked mini-example math (N=20, |A|=5, |B|=4, k=2)', () => {
    expect(computeJaccard(2, 5, 4)).toBeCloseTo(2 / 7, 10);
    expect(computeOverlapCoefficient(2, 5, 4)).toBeCloseTo(0.5, 10);
    expect(computeFoldEnrichment(2, (5 * 4) / 20)).toBeCloseTo(2.0, 10);
    expect(hypergeomUpperTail(2, 20, 5, 4)).toBeCloseTo(1205 / 4845, 10);
  });

  it('keeps descriptive counts but hides significance in the dashboard and popup for invalid backgrounds', () => {
    const sets = ['A', 'B'].map(letter => parseGeneSetInput({
      id: letter, letter, name: letter, color: '#0072B2', rawText: 'TP53\nMYC', uploadedText: '',
    }, HYGIENE));
    const analysis = computeOverlapAnalysis(sets, { ...BG, universeSize: 1 }, HYGIENE);
    const container = mountElement(
      <>
        <StatisticsSection
          analysis={analysis}
          multiSetMode="inclusive"
          onChangeMultiSetMode={() => {}}
          onInspectOverlap={() => {}}
          onExportPairwiseCsv={() => {}}
          onExportMultiSetCsv={() => {}}
        />
        <OverlapModal
          modalState={{ mask: 3, initialMode: 'inclusive' }}
          analysis={analysis}
          database="ncbi-gene"
          species="human"
          onClose={() => {}}
          onOpenInExplorer={() => {}}
          onDownloadTxt={() => {}}
          onAnnounce={() => {}}
        />
      </>
    );
    expect(container.querySelector('[role="alert"]')?.textContent).toMatch(/unavailable/i);
    const cells = Array.from(container.querySelectorAll('table:first-of-type tbody tr:first-child td'));
    expect(cells[0].textContent).toBe('2');
    expect(cells.slice(3, 7).map(cell => cell.textContent)).toEqual(['—', '—', '—', '—']);
    const popup = container.querySelector('[role="dialog"]');
    expect(popup?.textContent).toContain('TP53');
    expect(popup?.textContent).not.toContain('BH FDR');
  });

  it('handles OverlapModal opening, Exclusive/Inclusive toggle, search, Copy actions, focus trap, and Escape close', async () => {
    const sets = [
      parseGeneSetInput({ id: '1', letter: 'A', name: 'Breast', color: '#0072B2', rawText: 'TP53\nMYC\nBRCA1', uploadedText: '' }, HYGIENE),
      parseGeneSetInput({ id: '2', letter: 'B', name: 'Lung', color: '#E69F00', rawText: 'TP53\nMYC\nEGFR', uploadedText: '' }, HYGIENE),
      parseGeneSetInput({ id: '3', letter: 'C', name: 'Colon', color: '#009E73', rawText: 'TP53\nAPC', uploadedText: '' }, HYGIENE),
    ];
    const analysis = computeOverlapAnalysis(sets, BG, HYGIENE);

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const onClose = vi.fn();
    const onOpenInExplorer = vi.fn();
    // Mask 3 = A & B: exclusive = [MYC], inclusive = [MYC, TP53]
    const container = mountElement(
      <OverlapModal
        modalState={{ mask: 3, initialMode: 'exclusive', family: 'multi' }}
        analysis={analysis}
        database="ncbi-gene"
        species="human"
        onClose={onClose}
        onOpenInExplorer={onOpenInExplorer}
        onDownloadTxt={() => {}}
        onAnnounce={() => {}}
      />
    );

    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.getAttribute('aria-modal')).toBe('true');

    // Exclusive mode has 1 gene (MYC) with passive outbound link
    let links = Array.from(container.querySelectorAll('a'));
    expect(links.map((a) => a.textContent)).toEqual(['MYC']);
    expect(links[0].getAttribute('rel')).toBe('noopener noreferrer');
    expect(links[0].getAttribute('target')).toBe('_blank');

    // Switch to Inclusive mode -> 2 genes (MYC, TP53)
    const incBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.startsWith('Inclusive')
    );
    expect(incBtn).toBeDefined();
    act(() => {
      incBtn!.click();
    });
    links = Array.from(container.querySelectorAll('a'));
    expect(links.map((a) => a.textContent)).toEqual(['MYC', 'TP53']);
    const inclusive = analysis.multiSetInclusive.find(row => row.mask === 3)!;
    expect(formatPValue(inclusive.fdr)).not.toBe(formatPValue(analysis.pairwise[0].fdr));
    expect(dialog?.textContent).toContain(formatPValue(inclusive.fdr));

    // Test Copy (Comma) action
    const copyCommaBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Copy (Comma)'
    );
    expect(copyCommaBtn).toBeDefined();
    await act(async () => {
      copyCommaBtn!.click();
    });
    expect(writeText).toHaveBeenCalledWith('MYC, TP53');

    // Test focus trap (Tab on last button wraps to first focusable inside dialog)
    const focusables = Array.from(
      dialog!.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled])')
    );
    expect(focusables.length).toBeGreaterThan(2);
    focusables[focusables.length - 1].focus();
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    });
    expect(document.activeElement).toBe(focusables[0]);

    // Test Escape closes modal
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('toggles Sidebar desktop collapse/expand ARIA attributes and renders TutorialOverlay cleanly', () => {
    const onToggle = vi.fn();
    const container = mountElement(
      <Sidebar
        isOpenMobile={false}
        onCloseMobile={() => {}}
        isCollapsedDesktop={false}
        onToggleDesktopCollapse={onToggle}
        setCount={3}
        onSetPresetCount={() => {}}
        onAddSet={() => {}}
        vizMode="all"
        onChangeVizMode={() => {}}
        style={STYLE}
        onUpdateStyle={() => {}}
        onApplyPalette={() => {}}
        hygiene={HYGIENE}
        onUpdateHygiene={() => {}}
        background={BG}
        backgroundValidation={{
          effectiveN: 20000,
          declaredN: 20000,
          unionCount: 10,
          isValid: true,
          warning: null,
          customListUniqueCount: 0,
          customKeys: null,
        }}
        onUpdateBackground={() => {}}
        database="ncbi-gene"
        onChangeDatabase={() => {}}
        species="human"
        onChangeSpecies={() => {}}
      />
    );

    const collapseBtn = container.querySelector('button[aria-label="Collapse sidebar"]');
    expect(collapseBtn).not.toBeNull();
    expect(collapseBtn?.getAttribute('aria-expanded')).toBe('true');
    expect(collapseBtn?.getAttribute('aria-controls')).toBe('desktop-controls-sidebar');

    // Re-render collapsed state and verify aria-expanded="false" + Expand sidebar label
    act(() => {
      mountedRoot!.render(
        <Sidebar
          isOpenMobile={false}
          onCloseMobile={() => {}}
          isCollapsedDesktop={true}
          onToggleDesktopCollapse={onToggle}
          setCount={3}
          onSetPresetCount={() => {}}
          onAddSet={() => {}}
          vizMode="all"
          onChangeVizMode={() => {}}
          style={STYLE}
          onUpdateStyle={() => {}}
          onApplyPalette={() => {}}
          hygiene={HYGIENE}
          onUpdateHygiene={() => {}}
          background={BG}
          backgroundValidation={{
            effectiveN: 20000,
            declaredN: 20000,
            unionCount: 10,
            isValid: true,
            warning: null,
            customListUniqueCount: 0,
            customKeys: null,
          }}
          onUpdateBackground={() => {}}
          database="ncbi-gene"
          onChangeDatabase={() => {}}
          species="human"
          onChangeSpecies={() => {}}
        />
      );
    });

    const expandBtn = container.querySelector('button[aria-label="Expand sidebar"]');
    expect(expandBtn).not.toBeNull();
    expect(expandBtn?.getAttribute('aria-expanded')).toBe('false');
    expect(expandBtn?.getAttribute('aria-controls')).toBe('desktop-controls-sidebar');

    // Verify TutorialOverlay renders worked example & closes via Back to App
    const onCloseTutorial = vi.fn();
    act(() => {
      mountedRoot!.render(<TutorialOverlay open={true} onClose={onCloseTutorial} />);
    });
    expect(container.textContent).toContain('Worked Mini-Example');
    expect(container.textContent).toContain('0.2487');
    const backBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Back to App')
    );
    expect(backBtn).toBeDefined();
    act(() => {
      backBtn!.click();
    });
    expect(onCloseTutorial).toHaveBeenCalledTimes(1);
  });
});
