/**
 * @module App
 * @license CC0-1.0
 *
 * Root workspace shell for GeneVenn 2.0. Orchestrates gene-set inputs, hygiene parsing,
 * exact overlap computation, `#gv2=` URL hash hydration/encoding, keyboard shortcuts, and
 * decoupled UI theme vs. figure export background state.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import type {
  BackgroundConfig,
  DatabaseTarget,
  GeneSetInput,
  HygieneOptions,
  LabelOffset,
  PaletteId,
  ParsedTableData,
  RegionMode,
  SpeciesId,
  StyleOptions,
  VizMode,
} from './types';
import {
  EXAMPLE_DATASETS,
  buildGeneSetInputsFromExample,
  type ExampleDataset,
} from './data/examples';
import { exampleBackground, exampleFromHash, exampleHash, exercise, matchingExercise, matchingExerciseLists } from './data/webExamples';
import { buildAnalysisBundle } from './utils/analysisBundle';
import { SET_LETTERS, getPaletteColor } from './utils/palettes';
import { parseGeneSetInput } from './utils/parser';
import { LICENSE_NOTICE, ORIGINAL_CITATION, SOFTWARE_ATTRIBUTION } from './utils/regionQuery';
import { computeOverlapAnalysis } from './utils/stats';
import { filterActiveParsedSets } from './utils/layoutHelpers';
import { decodeStateFromHash, encodeStateToHash } from './utils/shareLink';
import {
  applyThemeToDocument,
  persistThemePreferences,
  readStoredAccent,
  readStoredThemeMode,
  resolveThemeMode,
  type AccentId,
  type ThemeMode,
} from './utils/theme';
import {
  downloadBlob,
  buildMultiSetStatsCsv,
  buildPairwiseStatsCsv,
  exportBinaryMatrixCsv,
  exportBinaryMatrixXlsx,
  exportCompositeMultiPanelPng,
  exportCompositeMultiPanelSvg,
  exportPngFromSvg,
  exportSvgFile,
  exportTextFile,
  serializeSvgElement,
  type CompositePanelInput,
} from './utils/export';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { InputsSection } from './components/InputsSection';
import { DiagramSection } from './components/DiagramSection';
import { StatisticsSection } from './components/StatisticsSection';
import { ExplorerSection, type ExplorerSelection } from './components/ExplorerSection';
import { DegImporterModal } from './components/DegImporterModal';
import { CodeDrawerModal } from './components/CodeDrawerModal';
import { CiteModal } from './components/CiteModal';
import { OverlapModal, type OverlapModalState } from './components/OverlapModal';
import { TutorialOverlay } from './components/TutorialOverlay';

const DEFAULT_HYGIENE: HygieneOptions = {
  caseInsensitive: true,
  stripEnsemblVersion: true,
  trimQuotesWhitespace: true,
};

const DEFAULT_STYLE: StyleOptions = {
  title: EXAMPLE_DATASETS[0].title,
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

const DEFAULT_BACKGROUND: BackgroundConfig = {
  mode: 'size',
  universeSize: 20000,
  customListText: '',
};

interface NoticeBanner {
  kind: 'info' | 'warning' | 'error';
  message: string;
}

export default function App() {
  const [vizMode, setVizMode] = useState<VizMode>('venn');
  const [inputs, setInputs] = useState<GeneSetInput[]>(() =>
    buildGeneSetInputsFromExample(EXAMPLE_DATASETS[0], 'okabe-ito')
  );
  const [debouncedInputs, setDebouncedInputs] = useState<GeneSetInput[]>(inputs);
  const [hygiene, setHygiene] = useState<HygieneOptions>(DEFAULT_HYGIENE);
  const [style, setStyle] = useState<StyleOptions>(DEFAULT_STYLE);
  const [background, setBackground] = useState<BackgroundConfig>(DEFAULT_BACKGROUND);
  const [database, setDatabase] = useState<DatabaseTarget>('ncbi-gene');
  const [species, setSpecies] = useState<SpeciesId>('human');

  // UI Theme & Accent (completely independent of Figure Export Background)
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => readStoredThemeMode());
  const [accent, setAccent] = useState<AccentId>(() => readStoredAccent());
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  const resolvedTheme = useMemo(
    () => resolveThemeMode(themeMode, systemPrefersDark),
    [themeMode, systemPrefersDark]
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    applyThemeToDocument(resolvedTheme, accent);
    persistThemePreferences(themeMode, accent);
  }, [resolvedTheme, themeMode, accent]);

  const [explorerSelection, setExplorerSelection] = useState<ExplorerSelection>({ kind: 'core' });
  const [regionMode, setRegionMode] = useState<RegionMode>('exclusive');
  const [multiSetMode, setMultiSetMode] = useState<RegionMode>('inclusive');
  const [labelOffsets, setLabelOffsets] = useState<Record<string, LabelOffset>>({});

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [desktopSidebarCollapsed, setDesktopSidebarCollapsed] = useState(false);
  const [degTable, setDegTable] = useState<ParsedTableData | null>(null);
  const [codeDrawerOpen, setCodeDrawerOpen] = useState(false);
  const [citeModalOpen, setCiteModalOpen] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [overlapModal, setOverlapModal] = useState<OverlapModalState | null>(null);
  const [notice, setNotice] = useState<NoticeBanner | null>(null);
  const [liveStatus, setLiveStatus] = useState('');

  const svgRef = useRef<SVGSVGElement | null>(null);

  // Restore state from #gv2= URL hash on initial load (100% client-side, never transmitted)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.location.hash) return;
    const decoded = decodeStateFromHash(window.location.hash);
    if (!decoded.found) return;
    if (decoded.error) {
      setNotice({ kind: 'warning', message: decoded.error });
      return;
    }
    if (decoded.payload) {
      setVizMode(decoded.payload.vizMode);
      setInputs(decoded.payload.sets);
      setDebouncedInputs(decoded.payload.sets);
      setHygiene(decoded.payload.hygiene);
      setStyle(decoded.payload.style);
      const { backgroundExampleId, universeSize } = decoded.payload;
      setBackground(backgroundExampleId === exercise.id && universeSize === exercise.universeSize
        ? exampleBackground(exercise)
        : { mode: 'size', universeSize, customListText: '' });
      setDatabase(decoded.payload.database);
      setSpecies(decoded.payload.species);
      setNotice({
        kind: 'info',
        message: 'Loaded shared dataset strictly from the local URL #hash fragment.',
      });
    }
  }, []);

  // Adaptive debounce for smooth typing/pasting of 20k-50k gene lists
  useEffect(() => {
    const totalChars = inputs.reduce(
      (sum, s) => sum + s.rawText.length + s.uploadedText.length,
      0
    );
    if (totalChars < 4000) {
      setDebouncedInputs(inputs);
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedInputs(inputs);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [inputs]);

  const identifierType = useMemo(() => matchingExerciseLists(debouncedInputs)?.identifierType, [debouncedInputs]);
  const parsedSets = useMemo(
    () => debouncedInputs.map((inp) => parseGeneSetInput(inp, hygiene)),
    [debouncedInputs, hygiene]
  );

  // Automatically exclude empty (0-gene) sets from diagrams and overlap statistics
  const activeParsedSets = useMemo(
    () => filterActiveParsedSets(parsedSets),
    [parsedSets]
  );

  const analysis = useMemo(
    () => computeOverlapAnalysis(activeParsedSets, background, hygiene),
    [activeParsedSets, background, hygiene]
  );

  const announce = useCallback((msg: string) => {
    setLiveStatus(msg);
  }, []);

  // Set management handlers
  const handleSetPresetCount = useCallback(
    (targetCount: number) => {
      setInputs((prev) => {
        if (prev.length === targetCount) return prev;
        if (prev.length > targetCount) {
          return prev.slice(0, targetCount).map((s, idx) => ({
            ...s,
            letter: SET_LETTERS[idx] ?? `S${idx + 1}`,
          }));
        }
        const next = [...prev];
        while (next.length < targetCount) {
          const idx = next.length;
          const letter = SET_LETTERS[idx] ?? `S${idx + 1}`;
          next.push({
            id: `set-${Date.now()}-${idx}`,
            letter,
            name: `Set_${letter}`,
            color: getPaletteColor(style.palette, idx),
            rawText: '',
            uploadedText: '',
          });
        }
        return next;
      });
      setLabelOffsets({});
      setExplorerSelection({ kind: 'union' });
      announce(`Updated workspace to ${targetCount} sets.`);
    },
    [style.palette, announce]
  );

  const handleAddSet = useCallback(() => {
    setInputs((prev) => {
      if (prev.length >= 8) return prev;
      const idx = prev.length;
      const letter = SET_LETTERS[idx] ?? `S${idx + 1}`;
      return [
        ...prev,
        {
          id: `set-${Date.now()}-${idx}`,
          letter,
          name: `Set_${letter}`,
          color: getPaletteColor(style.palette, idx),
          rawText: '',
          uploadedText: '',
        },
      ];
    });
    setLabelOffsets({});
    announce('Added a new gene set.');
  }, [style.palette, announce]);

  const handleRemoveSet = useCallback(
    (id: string) => {
      setInputs((prev) => {
        if (prev.length <= 2) return prev;
        return prev
          .filter((s) => s.id !== id)
          .map((s, idx) => ({
            ...s,
            letter: SET_LETTERS[idx] ?? `S${idx + 1}`,
          }));
      });
      setLabelOffsets({});
      setExplorerSelection({ kind: 'union' });
      announce('Removed gene set.');
    },
    [announce]
  );

  const handleUpdateInput = useCallback((id: string, patch: Partial<GeneSetInput>) => {
    setInputs((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }, []);

  const handleClearAll = useCallback(() => {
    setInputs((prev) =>
      prev.map((s) => ({
        ...s,
        rawText: '',
        uploadedText: '',
        uploadedFileName: undefined,
      }))
    );
    setLabelOffsets({});
    setExplorerSelection({ kind: 'union' });
    announce('Cleared all gene lists.');
  }, [announce]);

  const handleLoadExample = useCallback(
    (example: ExampleDataset, palette: PaletteId) => {
      const nextInputs = buildGeneSetInputsFromExample(example, palette);
      setInputs(nextInputs);
      setDebouncedInputs(nextInputs);
      setVizMode(example.recommendedViz);
      setStyle((prev) => ({ ...prev, title: example.title }));
      setBackground(exampleBackground(example));
      setMultiSetMode('inclusive');
      setRegionMode('exclusive');
      setOverlapModal(null);
      if (example.provenance) {
        setSpecies('human');
        setDatabase('ncbi-gene');
      }
      setLabelOffsets({});
      setExplorerSelection({ kind: 'core' });
      setNotice({
        kind: 'info',
        message: example.provenance ? `${example.label}. ${example.description}` : `Loaded example dataset: ${example.label}.`,
      });
      announce(`Loaded example dataset ${example.label}.`);
    },
    [announce]
  );

  useEffect(() => {
    const restoreExample = () => {
      const example = exampleFromHash(window.location.hash);
      if (example) handleLoadExample(example, DEFAULT_STYLE.palette);
    };
    restoreExample();
    window.addEventListener('hashchange', restoreExample);
    return () => window.removeEventListener('hashchange', restoreExample);
  }, [handleLoadExample]);

  const handleApplyPalette = useCallback((paletteId: PaletteId) => {
    setStyle((prev) => ({ ...prev, palette: paletteId }));
    setInputs((prev) =>
      prev.map((s, idx) => ({
        ...s,
        color: getPaletteColor(paletteId, idx),
      }))
    );
  }, []);

  const handleDegImportSingle = useCallback(
    (targetSetId: string, genes: string[], fileName: string) => {
      setInputs((prev) =>
        prev.map((s) => {
          if (s.id !== targetSetId) return s;
          const merged = s.uploadedText
            ? `${s.uploadedText}\n${genes.join('\n')}`
            : genes.join('\n');
          return {
            ...s,
            uploadedText: merged,
            uploadedFileName: fileName,
          };
        })
      );
      announce(`Merged ${genes.length} filtered DEG genes from ${fileName}.`);
    },
    [announce]
  );

  const handleDegSplitUpDown = useCallback(
    (targetSetId: string, upGenes: string[], downGenes: string[], baseName: string) => {
      setInputs((prev) => {
        const idx = prev.findIndex((s) => s.id === targetSetId);
        if (idx === -1) return prev;
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          name: `${baseName}_Up`,
          rawText: upGenes.join('\n'),
          uploadedText: '',
          uploadedFileName: undefined,
        };

        const emptyIdx = next.findIndex(
          (s, i) => i !== idx && !s.rawText.trim() && !s.uploadedText.trim()
        );
        if (emptyIdx >= 0) {
          next[emptyIdx] = {
            ...next[emptyIdx],
            name: `${baseName}_Down`,
            rawText: downGenes.join('\n'),
            uploadedText: '',
            uploadedFileName: undefined,
          };
        } else if (next.length < 8) {
          const newIdx = next.length;
          next.push({
            id: `set-${Date.now()}-down`,
            letter: SET_LETTERS[newIdx] ?? `S${newIdx + 1}`,
            name: `${baseName}_Down`,
            color: getPaletteColor(style.palette, newIdx),
            rawText: downGenes.join('\n'),
            uploadedText: '',
          });
        } else {
          const fallbackIdx = idx === next.length - 1 ? idx - 1 : idx + 1;
          next[fallbackIdx] = {
            ...next[fallbackIdx],
            name: `${baseName}_Down`,
            rawText: downGenes.join('\n'),
            uploadedText: '',
            uploadedFileName: undefined,
          };
        }
        return next.map((s, i) => ({
          ...s,
          letter: SET_LETTERS[i] ?? `S${i + 1}`,
        }));
      });
      announce(
        `Split DEG table into ${baseName}_Up (${upGenes.length}) and ${baseName}_Down (${downGenes.length}).`
      );
    },
    [style.palette, announce]
  );

  const handleShareLink = useCallback(async () => {
    if (!analysis.background.isValid) {
      setNotice({ kind: 'warning', message: analysis.background.warning ?? 'Invalid background.' });
      return;
    }
    const example = matchingExercise(inputs, background);
    // Short links identify the original example. Customized workspaces retain
    // their settings in the standard payload and refer to the bundled background.
    const defaultView = example && vizMode === example.recommendedViz &&
      species === 'human' && database === 'ncbi-gene' &&
      JSON.stringify(style) === JSON.stringify({ ...DEFAULT_STYLE, title: example.title }) &&
      JSON.stringify(hygiene) === JSON.stringify(DEFAULT_HYGIENE) &&
      inputs.every((input, i) => input.color === getPaletteColor(DEFAULT_STYLE.palette, i));
    const hash = defaultView && exampleHash(example);
    const res = hash ? {
      ok: true, hash, url: new URL(hash, window.location.href).href, length: hash.length,
    } : encodeStateToHash({
      vizMode,
      sets: inputs,
      hygiene,
      style,
      background: { ...background, universeSize: analysis.background.effectiveN },
      backgroundExampleId: background.mode === 'list' && background.customListText === exercise.backgroundList
        ? exercise.id : undefined,
      database,
      species,
    });
    if (!res.ok || !res.hash || !res.url) {
      setNotice({
        kind: 'warning',
        message: res.warning || 'Could not generate a shareable #hash link.',
      });
      return;
    }

    try {
      window.history.replaceState(null, '', res.hash);
    } catch {
      // Ignore if restricted in sandboxed iframe
    }

    let copied = false;
    try {
      await navigator.clipboard.writeText(res.url);
      copied = true;
    } catch {
      copied = false;
    }

    const baseMsg = copied
      ? `Shareable #hash link copied to clipboard (${res.length.toLocaleString()} chars, 100% local URL fragment).`
      : `Shareable #hash updated in address bar (${res.length.toLocaleString()} chars). Copy the URL to share locally.`;

    setNotice({
      kind: res.warning ? 'warning' : 'info',
      message: res.warning ? `${baseMsg} ${res.warning}` : baseMsg,
    });
    announce(baseMsg);
  }, [vizMode, inputs, hygiene, style, background, analysis.background, database, species, announce]);

  const collectRenderedCompositePanels = useCallback((): CompositePanelInput[] => {
    const nodes = document.querySelectorAll<HTMLElement>('#diagram [data-composite-panel]');
    const panels: CompositePanelInput[] = [];
    nodes.forEach((node) => {
      const svg = node.querySelector('svg');
      if (svg) {
        panels.push({
          label: node.getAttribute('data-composite-panel') || String(panels.length + 1),
          subtitle: node.getAttribute('data-composite-title') || 'Panel',
          svgString: serializeSvgElement(svg),
        });
      }
    });
    return panels;
  }, []);

  // Export handlers (pure client-side Blob and canvas pipelines)
  const handleExportSvg = useCallback(() => {
    if (vizMode === 'all') {
      const panels = collectRenderedCompositePanels();
      if (panels.length > 0) {
        exportCompositeMultiPanelSvg(panels, style.title, style.background, 'genevenn-all-views.svg');
        announce(`Downloaded ${panels.length}-panel composite SVG diagram.`);
        return;
      }
    }
    if (!svgRef.current) {
      setNotice({ kind: 'warning', message: 'No active SVG diagram to export.' });
      return;
    }
    exportSvgFile(svgRef.current, `genevenn-${vizMode}.svg`);
    announce('Downloaded vector SVG diagram.');
  }, [vizMode, style.title, style.background, collectRenderedCompositePanels, announce]);

  const handleExportPng = useCallback(
    async (dpi: 300 | 600) => {
      if (vizMode === 'all') {
        const panels = collectRenderedCompositePanels();
        if (panels.length > 0) {
          try {
            await exportCompositeMultiPanelPng(
              panels,
              style.title,
              style.background,
              dpi,
              `genevenn-all-views-${dpi}dpi.png`
            );
            announce(`Downloaded ${panels.length}-panel composite PNG (${dpi} DPI).`);
          } catch (err) {
            setNotice({
              kind: 'error',
              message:
                err instanceof Error ? `PNG export failed: ${err.message}` : 'PNG export failed.',
            });
          }
          return;
        }
      }
      if (!svgRef.current) {
        setNotice({ kind: 'warning', message: 'No active SVG diagram to export.' });
        return;
      }
      try {
        const bg =
          style.background === 'dark'
            ? '#0F172A'
            : style.background === 'white'
            ? '#FFFFFF'
            : null;
        await exportPngFromSvg(
          svgRef.current,
          dpi,
          bg,
          `genevenn-${vizMode}-${dpi}dpi.png`
        );
        announce(`Downloaded ${dpi} DPI PNG diagram.`);
      } catch (err) {
        setNotice({
          kind: 'error',
          message:
            err instanceof Error
              ? `PNG export failed: ${err.message}`
              : 'PNG export failed.',
        });
      }
    },
    [style.background, style.title, vizMode, collectRenderedCompositePanels, announce]
  );

  const handleCopySvg = useCallback(async (): Promise<boolean> => {
    if (!svgRef.current) return false;
    try {
      const xml = serializeSvgElement(svgRef.current);
      await navigator.clipboard.writeText(xml);
      announce('Copied SVG markup to clipboard.');
      return true;
    } catch {
      return false;
    }
  }, [announce]);

  const handlePrintPdf = useCallback(() => {
    window.print();
  }, []);

  const handleExportBundle = () => {
    // A paste may still be waiting for the input debounce. Never mix new inputs with stale statistics.
    const current = inputs === debouncedInputs ? analysis : computeOverlapAnalysis(
      filterActiveParsedSets(inputs.map(input => parseGeneSetInput(input, hygiene))), background, hygiene
    );
    if (!current.background.isValid || current.sets.length < 2) {
      setNotice({ kind: 'warning', message: current.background.warning ?? 'Enter at least two gene lists to export an analysis.' });
      return;
    }
    const bundle = buildAnalysisBundle(current, {
      inputs, background, hygiene, style, vizMode, multiSetMode, regionMode, database, species,
      example: matchingExercise(inputs, background),
    });
    downloadBlob(bundle, 'genevenn-analysis.zip');
    announce('Downloaded the analysis bundle with complete inputs, settings and results.');
  };

  const handleExportBinaryCsv = useCallback(() => {
    exportBinaryMatrixCsv(analysis, 'genevenn-binary-matrix.csv');
    announce('Downloaded binary presence/absence matrix CSV.');
  }, [analysis, announce]);

  const handleExportBinaryXlsx = useCallback(() => {
    exportBinaryMatrixXlsx(analysis, 'genevenn-binary-matrix.xlsx');
    announce('Downloaded binary matrix and pairwise statistics Excel workbook.');
  }, [analysis, announce]);

  const handleExportPairwiseCsv = useCallback(() => {
    const csv = buildPairwiseStatsCsv(analysis.pairwise, analysis.background.effectiveN);
    exportTextFile(csv, 'genevenn-pairwise-stats.csv', 'text/csv;charset=utf-8');
    announce('Downloaded pairwise overlap statistics CSV.');
  }, [analysis, announce]);

  const handleExportMultiSetCsv = useCallback(() => {
    if (!analysis.background.isValid) {
      setNotice({ kind: 'warning', message: analysis.background.warning ?? 'Invalid background.' });
      return;
    }
    const rows =
      multiSetMode === 'exclusive'
        ? analysis.multiSetExclusive
        : analysis.multiSetInclusive;
    const csv = buildMultiSetStatsCsv(rows, multiSetMode, analysis.background.effectiveN);
    exportTextFile(
      csv,
      `genevenn-multiset-${multiSetMode}-stats.csv`,
      'text/csv;charset=utf-8'
    );
    announce('Downloaded multi-set exact statistics CSV.');
  }, [analysis, multiSetMode, announce]);

  const handleExportRegionTxt = useCallback(
    (slug: string, genes: string[]) => {
      exportTextFile(genes.join('\n'), `genevenn-region-${slug}.txt`);
      announce(`Downloaded ${genes.length} genes for region ${slug}.`);
    },
    [announce]
  );

  const handleInspectOverlap = useCallback(
    (mask: number, mode: RegionMode, family: 'pairwise' | 'multi' = 'pairwise') => {
      setExplorerSelection({ kind: 'mask', mask });
      setRegionMode(mode);
      setOverlapModal({ mask, initialMode: mode, family });
      const reg = analysis.regionsByMask.get(mask);
      if (reg) {
        const count = mode === 'exclusive' ? reg.exclusiveCount : reg.inclusiveCount;
        announce(`Opened overlap popup for ${reg.expression} with ${count} genes.`);
      }
    },
    [analysis.regionsByMask, announce]
  );

  const handleOpenInExplorer = useCallback(
    (mask: number, mode: RegionMode) => {
      setOverlapModal(null);
      setExplorerSelection({ kind: 'mask', mask });
      setRegionMode(mode);
      window.setTimeout(() => {
        document.getElementById('explorer')?.scrollIntoView({ behavior: 'smooth' });
      }, 40);
    },
    []
  );

  const selectedMask =
    explorerSelection.kind === 'mask'
      ? explorerSelection.mask
      : explorerSelection.kind === 'core' && analysis.sets.length > 0
      ? (1 << analysis.sets.length) - 1
      : null;

  return (
    <div className="min-h-screen gv-canvas flex flex-col">
      {/* Skip to Main Content Link (Section 508 / WCAG 2.1) */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:px-4 focus:py-2 gv-btn-primary focus:rounded-md focus:shadow-lg focus:text-xs focus:font-semibold"
      >
        Skip to Main Content
      </a>

      {/* Live region for screen-reader status announcements */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveStatus}
      </div>

      <Header
        onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
        desktopSidebarCollapsed={desktopSidebarCollapsed}
        onToggleDesktopSidebar={() => setDesktopSidebarCollapsed((c) => !c)}
        themeMode={themeMode}
        resolvedTheme={resolvedTheme}
        accent={accent}
        onChangeThemeMode={setThemeMode}
        onChangeAccent={setAccent}
        onLoadExample={example => {
          handleLoadExample(example, style.palette);
          window.history.replaceState(null, '', exampleHash(example));
        }}
        onShareLink={handleShareLink}
        onExportSvg={handleExportSvg}
        onExportPng={handleExportPng}
        onPrintPdf={handlePrintPdf}
        onExportBundle={handleExportBundle}
        onExportBinaryCsv={handleExportBinaryCsv}
        onExportBinaryXlsx={handleExportBinaryXlsx}
        onExportPairwiseCsv={handleExportPairwiseCsv}
        onExportMultiSetCsv={handleExportMultiSetCsv}
        onOpenCodeDrawer={() => setCodeDrawerOpen(true)}
        onOpenCiteModal={() => setCiteModalOpen(true)}
        onOpenTutorial={() => setTutorialOpen(true)}
      />

      <Sidebar
        isOpenMobile={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        isCollapsedDesktop={desktopSidebarCollapsed}
        onToggleDesktopCollapse={() => setDesktopSidebarCollapsed((c) => !c)}
        setCount={inputs.length}
        onSetPresetCount={handleSetPresetCount}
        onAddSet={handleAddSet}
        vizMode={vizMode}
        onChangeVizMode={setVizMode}
        style={style}
        onUpdateStyle={(patch) => setStyle((prev) => ({ ...prev, ...patch }))}
        onApplyPalette={handleApplyPalette}
        hygiene={hygiene}
        onUpdateHygiene={(patch) => setHygiene((prev) => ({ ...prev, ...patch }))}
        background={background}
        backgroundValidation={analysis.background}
        onUpdateBackground={(patch) => setBackground((prev) => ({ ...prev, ...patch }))}
        database={database}
        onChangeDatabase={setDatabase}
        species={species}
        onChangeSpecies={setSpecies}
      />

      {/* Main Content Area offset dynamically by expanded/collapsed left sidebar on lg+ */}
      <div
        className={`flex-1 flex flex-col transition-[padding] duration-200 motion-reduce:transition-none ${
          desktopSidebarCollapsed ? 'lg:pl-11' : 'lg:pl-72'
        }`}
      >
        <main
          id="main-content"
          tabIndex={-1}
          className={`flex-1 w-full mx-auto px-4 sm:px-5 lg:px-6 py-5 space-y-6 focus:outline-none ${
            desktopSidebarCollapsed ? 'max-w-[1440px]' : 'max-w-7xl'
          }`}
        >
          {/* Non-blocking status/share/hash banner */}
          {notice && (
            <div
              role={notice.kind === 'error' ? 'alert' : 'status'}
              className={`px-3.5 py-2.5 text-body rounded-lg border flex items-center justify-between gap-3 no-print ${
                notice.kind === 'error'
                  ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-700 text-rose-900 dark:text-rose-100'
                  : notice.kind === 'warning'
                  ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-100'
                  : 'gv-accent-soft'
              }`}
            >
              <div className="flex items-center gap-2">
                {notice.kind === 'info' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <span>{notice.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setNotice(null)}
                aria-label="Dismiss notification"
                className="p-1 rounded hover:bg-black/10"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Section 1: Input Gene Lists */}
          <InputsSection
            inputs={inputs}
            parsedSets={parsedSets}
            onUpdateInput={handleUpdateInput}
            onRemoveSet={handleRemoveSet}
            onClearAll={handleClearAll}
            onOpenDegModal={setDegTable}
            onAnnounce={announce}
          />

          {/* Section 2: Interactive Visualization Canvas */}
          <DiagramSection
            svgRef={svgRef}
            analysis={analysis}
            vizMode={vizMode}
            onChangeVizMode={setVizMode}
            style={style}
            selectedMask={selectedMask}
            onInspectOverlap={handleInspectOverlap}
            isOverlapModalOpen={overlapModal !== null}
            labelOffsets={labelOffsets}
            onUpdateLabelOffset={(key, offset) =>
              setLabelOffsets((prev) => ({ ...prev, [key]: offset }))
            }
            onResetLayout={() => setLabelOffsets({})}
            onExportSvg={handleExportSvg}
            onExportPng={handleExportPng}
            onCopySvg={handleCopySvg}
            onAnnounce={announce}
          />

          {/* Section 3: Deep Set Overlap Statistics */}
          <StatisticsSection
            analysis={analysis}
            multiSetMode={multiSetMode}
            onChangeMultiSetMode={setMultiSetMode}
            onExportPairwiseCsv={handleExportPairwiseCsv}
            onExportMultiSetCsv={handleExportMultiSetCsv}
            onInspectOverlap={handleInspectOverlap}
          />

          {/* Section 4: Interactive Gene & Region Explorer */}
          <ExplorerSection
            identifierType={identifierType}
            analysis={analysis}
            selection={explorerSelection}
            onChangeSelection={setExplorerSelection}
            regionMode={regionMode}
            onChangeRegionMode={setRegionMode}
            database={database}
            species={species}
            onExportRegionTxt={handleExportRegionTxt}
            onExportBinaryCsv={handleExportBinaryCsv}
            onExportBinaryXlsx={handleExportBinaryXlsx}
            onOpenCodeDrawer={() => setCodeDrawerOpen(true)}
            onAnnounce={announce}
          />
        </main>

        {/* Clean Plain-Text Attribution Footer */}
        <footer className="mt-8 border-t gv-border gv-surface py-5 px-4 sm:px-6 lg:px-8">
          <div className="max-w-6xl mx-auto space-y-2 text-body gv-text-secondary [overflow-wrap:anywhere]">
            <p className="gv-text">
              {LICENSE_NOTICE}{' '}
              <a
                href="https://github.com/genevenn/genevenn.github.io/blob/main/LICENSE"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium gv-accent-text underline underline-offset-2 gv-ring rounded"
              >
                Read the full license<span className="sr-only"> (opens in a new tab)</span>
              </a>
            </p>
            <p>{SOFTWARE_ATTRIBUTION}</p>
            <p>{ORIGINAL_CITATION}</p>
            <div className="flex flex-wrap items-center gap-3 no-print">
              <button
                type="button"
                onClick={() => setCiteModalOpen(true)}
                className="font-medium gv-accent-text hover:underline gv-ring rounded"
              >
                Cite
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setCodeDrawerOpen(true)}
                className="font-medium gv-accent-text hover:underline gv-ring rounded"
              >
                R / Python Code
              </button>
            </div>
          </div>
        </footer>
      </div>

      {/* Modals & Overlays */}
      <OverlapModal
        identifierType={identifierType}
        modalState={overlapModal}
        analysis={analysis}
        database={database}
        species={species}
        onClose={() => setOverlapModal(null)}
        onOpenInExplorer={handleOpenInExplorer}
        onDownloadTxt={handleExportRegionTxt}
        onAnnounce={announce}
      />
      <TutorialOverlay open={tutorialOpen} onClose={() => setTutorialOpen(false)} />
      <DegImporterModal
        table={degTable}
        onClose={() => setDegTable(null)}
        onImportSingle={handleDegImportSingle}
        onImportSplitUpDown={handleDegSplitUpDown}
      />
      <CodeDrawerModal
        open={codeDrawerOpen}
        onClose={() => setCodeDrawerOpen(false)}
        analysis={analysis}
        vizMode={vizMode}
        title={style.title}
      />
      <CiteModal open={citeModalOpen} onClose={() => setCiteModalOpen(false)} />
    </div>
  );
}
