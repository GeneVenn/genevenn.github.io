/**
 * @module components/ExplorerSection
 * Interactive region gene-list explorer with exclusive/inclusive mode toggle, instant symbol
 * search, passive outbound database lookup links (`<a href>`), clipboard/TXT/CSV/XLSX export,
 * and reproducible R/Python code drawer launch.
 */

import React, { useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Search,
} from 'lucide-react';
import type {
  DatabaseTarget,
  OverlapAnalysis,
  RegionMode,
  SpeciesId,
} from '../types';
import {
  DATABASE_OPTIONS,
  buildGeneOutboundUrl,
  getSpeciesMeta,
} from '../utils/links';

export type ExplorerSelection =
  | { kind: 'union' }
  | { kind: 'core' }
  | { kind: 'mask'; mask: number };

interface ExplorerSectionProps {
  analysis: OverlapAnalysis;
  selection: ExplorerSelection;
  onChangeSelection: (sel: ExplorerSelection) => void;
  regionMode: RegionMode;
  onChangeRegionMode: (mode: RegionMode) => void;
  database: DatabaseTarget;
  species: SpeciesId;
  onExportRegionTxt: (label: string, genes: string[]) => void;
  onExportBinaryCsv: () => void;
  onExportBinaryXlsx: () => void;
  onOpenCodeDrawer: () => void;
  onAnnounce: (msg: string) => void;
}

export const ExplorerSection: React.FC<ExplorerSectionProps> = ({
  analysis,
  selection,
  onChangeSelection,
  regionMode,
  onChangeRegionMode,
  database,
  species,
  onExportRegionTxt,
  onExportBinaryCsv,
  onExportBinaryXlsx,
  onOpenCodeDrawer,
  onAnnounce,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'chips' | 'table'>('chips');
  const [copyDelimiter, setCopyDelimiter] = useState<'newline' | 'comma' | 'tab'>('newline');
  const [copied, setCopied] = useState(false);
  const [displayLimit, setDisplayLimit] = useState(250);

  const dbLabel =
    DATABASE_OPTIONS.find((d) => d.id === database)?.shortLabel ?? 'NCBI Gene';
  const spMeta = getSpeciesMeta(species);

  const activeRegionData = useMemo(() => {
    if (selection.kind === 'union') {
      const genes = analysis.unionKeys.map(
        (k) => analysis.canonicalDisplay.get(k) ?? k
      );
      return {
        title: 'Union (All Unique Genes)',
        fileSlug: 'union',
        keys: analysis.unionKeys,
        genes,
      };
    }

    if (selection.kind === 'core') {
      const genes = analysis.coreKeys.map(
        (k) => analysis.canonicalDisplay.get(k) ?? k
      );
      return {
        title: `Core Overlap (${analysis.sets.map((s) => s.letter).join(' ∩ ')})`,
        fileSlug: 'core-overlap',
        keys: analysis.coreKeys,
        genes,
      };
    }

    const region = analysis.regionsByMask.get(selection.mask);
    if (!region) {
      const genes = analysis.unionKeys.map(
        (k) => analysis.canonicalDisplay.get(k) ?? k
      );
      return {
        title: 'Union (All Unique Genes)',
        fileSlug: 'union',
        keys: analysis.unionKeys,
        genes,
      };
    }

    const keys =
      regionMode === 'exclusive' ? region.exclusiveKeys : region.inclusiveKeys;
    const genes = keys.map((k) => analysis.canonicalDisplay.get(k) ?? k);
    const title =
      regionMode === 'exclusive'
        ? `${region.expression} — ${region.label}`
        : `${region.setIndices.map((i) => analysis.sets[i].letter).join(' ∩ ')} (Inclusive)`;
    const fileSlug = region.setIndices
      .map((i) => analysis.sets[i].letter)
      .join('_');

    return { title, fileSlug, keys, genes };
  }, [analysis, selection, regionMode]);

  const filteredGenes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeRegionData.genes;
    return activeRegionData.genes.filter((g) => g.toLowerCase().includes(q));
  }, [activeRegionData.genes, searchQuery]);

  // Sort chips: non-empty regions first (or all for <= 3 sets)
  const regionChips = useMemo(() => {
    const list = [...analysis.regions];
    list.sort((a, b) => {
      const cntA = regionMode === 'exclusive' ? a.exclusiveCount : a.inclusiveCount;
      const cntB = regionMode === 'exclusive' ? b.exclusiveCount : b.inclusiveCount;
      return cntB - cntA || b.setIndices.length - a.setIndices.length;
    });
    if (analysis.sets.length >= 4) {
      return list.filter((r) =>
        regionMode === 'exclusive' ? r.exclusiveCount > 0 : r.inclusiveCount > 0
      );
    }
    return list;
  }, [analysis.regions, analysis.sets.length, regionMode]);

  const handleCopyForEnrichment = async () => {
    const sep = copyDelimiter === 'newline' ? '\n' : copyDelimiter === 'comma' ? ', ' : '\t';
    const text = filteredGenes.join(sep);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      onAnnounce(`Copied ${filteredGenes.length} genes to clipboard.`);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onAnnounce('Clipboard access was denied by browser.');
    }
  };

  const visibleGenes = filteredGenes.slice(0, displayLimit);

  return (
    <section
      id="explorer"
      aria-labelledby="explorer-heading"
      className="scroll-mt-20 gv-surface border rounded-lg p-4 sm:p-5 space-y-3.5"
    >
      <div className="flex flex-wrap items-end justify-between gap-2.5 pb-3 border-b gv-border">
        <div>
          <h2 id="explorer-heading" className="text-section font-semibold gv-text tracking-tight">
            Interactive Gene &amp; Region Explorer
          </h2>
          <p className="text-body gv-text-muted mt-0.5">
            Clicking any gene opens <span className="font-medium gv-text">{dbLabel}</span> ({spMeta.label}) in a new tab. No automatic lookups are ever performed.
          </p>
        </div>

        {/* Exclusive vs Inclusive Mode Toggle */}
        <div
          role="group"
          aria-label="Region membership mode"
          className="inline-flex items-center p-0.5 gv-surface-alt border rounded-md"
        >
          <button
            type="button"
            onClick={() => onChangeRegionMode('exclusive')}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
              regionMode === 'exclusive'
                ? 'gv-surface gv-text shadow-xs'
                : 'gv-text-muted hover:gv-text'
            }`}
          >
            Exclusive
          </button>
          <button
            type="button"
            onClick={() => onChangeRegionMode('inclusive')}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
              regionMode === 'inclusive'
                ? 'gv-surface gv-text shadow-xs'
                : 'gv-text-muted hover:gv-text'
            }`}
          >
            Inclusive
          </button>
        </div>
      </div>

      {/* Compact Clickable Region Selector Chips */}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Select gene set region">
        <button
          type="button"
          onClick={() => {
            onChangeSelection({ kind: 'union' });
            setDisplayLimit(250);
          }}
          aria-pressed={selection.kind === 'union'}
          className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap gv-ring ${
            selection.kind === 'union' ? 'gv-btn-primary' : 'gv-btn-secondary'
          }`}
        >
          Union{' '}
          <span className="font-mono tabular-nums opacity-90">
            ({analysis.unionKeys.length.toLocaleString()})
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onChangeSelection({ kind: 'core' });
            setDisplayLimit(250);
          }}
          aria-pressed={selection.kind === 'core'}
          className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap gv-ring ${
            selection.kind === 'core' ? 'gv-btn-primary' : 'gv-btn-secondary'
          }`}
        >
          Core Overlap{' '}
          <span className="font-mono tabular-nums opacity-90">
            ({analysis.coreKeys.length.toLocaleString()})
          </span>
        </button>

        {regionChips.map((reg) => {
          const active = selection.kind === 'mask' && selection.mask === reg.mask;
          const cnt = regionMode === 'exclusive' ? reg.exclusiveCount : reg.inclusiveCount;
          const label =
            regionMode === 'exclusive'
              ? reg.expression
              : reg.setIndices.map((i) => analysis.sets[i].letter).join(' ∩ ');

          return (
            <button
              key={reg.mask}
              type="button"
              onClick={() => {
                onChangeSelection({ kind: 'mask', mask: reg.mask });
                setDisplayLimit(250);
              }}
              aria-pressed={active}
              className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap gv-ring ${
                active ? 'gv-btn-primary' : 'gv-surface-alt gv-text gv-row-hover'
              }`}
            >
              {label}{' '}
              <span className="font-mono tabular-nums opacity-85">
                ({cnt.toLocaleString()})
              </span>
            </button>
          );
        })}
      </div>

      {/* Compact Active Region Bar: Search + Copy + View Mode */}
      <div className="p-2.5 gv-surface-alt border rounded-md flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[200px]">
          <div className="relative flex-1 max-w-xs">
            <Search
              className="w-3.5 h-3.5 gv-text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="explorer-search" className="sr-only">
              Filter genes in active region
            </label>
            <input
              id="explorer-search"
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setDisplayLimit(250);
              }}
              placeholder={`Filter ${activeRegionData.genes.length.toLocaleString()} genes…`}
              className="w-full pl-8 pr-2.5 py-1 text-xs gv-input border rounded"
            />
          </div>

          <span className="text-xs font-medium gv-text-secondary">
            <strong className="gv-text">{activeRegionData.title}</strong> ·{' '}
            <span className="font-mono tabular-nums">
              {filteredGenes.length.toLocaleString()} shown
            </span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Copy for Enrichment Tools */}
          <div className="inline-flex items-center rounded-md border gv-border-strong gv-surface overflow-hidden">
            <label htmlFor="copy-delim-select" className="sr-only">
              Copy separator format
            </label>
            <select
              id="copy-delim-select"
              value={copyDelimiter}
              onChange={(e) =>
                setCopyDelimiter(e.target.value as 'newline' | 'comma' | 'tab')
              }
              className="px-2 py-1 text-xs gv-surface-alt border-r gv-border gv-text focus:outline-none"
            >
              <option value="newline">Newline</option>
              <option value="comma">Comma</option>
              <option value="tab">Tab</option>
            </select>
            <button
              type="button"
              onClick={handleCopyForEnrichment}
              disabled={filteredGenes.length === 0}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium gv-accent-text gv-row-hover disabled:opacity-45 transition-colors whitespace-nowrap gv-ring"
              title="Copy genes to paste into g:Profiler, Enrichr, clusterProfiler, or Metascape"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {copied ? 'Copied!' : 'Copy for Enrichment'}
            </button>
          </div>

          {/* Chips vs Table toggle */}
          <div className="inline-flex items-center p-0.5 gv-surface border gv-border-strong rounded-md">
            <button
              type="button"
              onClick={() => setViewMode('chips')}
              className={`px-2 py-0.5 text-xs font-medium rounded ${
                viewMode === 'chips' ? 'gv-btn-primary' : 'gv-text-secondary gv-row-hover'
              }`}
            >
              Chips
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-2 py-0.5 text-xs font-medium rounded ${
                viewMode === 'table' ? 'gv-btn-primary' : 'gv-text-secondary gv-row-hover'
              }`}
            >
              Table
            </button>
          </div>
        </div>
      </div>

      {/* Gene List Display (100% XSS-safe escaped React text nodes) */}
      {filteredGenes.length === 0 ? (
        <div className="py-8 text-center text-xs gv-text-muted border border-dashed gv-border-strong rounded-md">
          No genes match the current region or search filter.
        </div>
      ) : viewMode === 'chips' ? (
        <div className="flex flex-wrap gap-1.5 max-h-72 overflow-y-auto p-0.5">
          {visibleGenes.map((gene, idx) => (
            <a
              key={`${gene}-${idx}`}
              href={buildGeneOutboundUrl(gene, database, species)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2 py-0.5 text-sm leading-relaxed font-mono font-medium gv-surface-alt gv-text border rounded hover:border-current hover:gv-accent-soft transition-colors gv-ring"
            >
              <span>{gene}</span>
              <ExternalLink className="w-2.5 h-2.5 gv-text-muted shrink-0" aria-hidden="true" />
            </a>
          ))}
        </div>
      ) : (
        <div className="max-h-72 overflow-y-auto border gv-border rounded-md">
          <table className="w-full text-left border-collapse text-sm leading-relaxed">
            <caption className="sr-only">
              Genes in {activeRegionData.title} with set membership indicators and passive links to {dbLabel}.
            </caption>
            <thead className="sticky top-0 z-10 gv-surface-alt border-b gv-border gv-text-secondary">
              <tr>
                <th scope="col" className="py-1.5 px-2.5 font-semibold">Gene Symbol</th>
                {analysis.sets.map((s) => (
                  <th key={s.id} scope="col" className="py-1.5 px-2 font-semibold text-center font-mono">
                    {s.letter}
                  </th>
                ))}
                <th scope="col" className="py-1.5 px-2.5 font-semibold text-right">Lookup</th>
              </tr>
            </thead>
            <tbody className="divide-y gv-divider">
              {visibleGenes.map((gene, idx) => {
                const lookupKey =
                  analysis.sets.find((s) => s.genes.includes(gene)) ? gene : gene;
                return (
                  <tr key={`${gene}-${idx}`} className="gv-row-hover">
                    <th scope="row" className="py-1 px-2.5 font-mono font-semibold gv-text">
                      {gene}
                    </th>
                    {analysis.sets.map((s) => {
                      const present =
                        s.geneMap.has(gene) || s.geneMap.has(gene.toUpperCase());
                      return (
                        <td key={s.id} className="py-1 px-2 text-center font-mono">
                          {present ? (
                            <span className="font-bold text-emerald-700 dark:text-emerald-400" aria-label="Present">
                              1
                            </span>
                          ) : (
                            <span className="gv-text-muted opacity-40" aria-label="Absent">
                              0
                            </span>
                          )}
                        </td>
                      );
                    })}
                    <td className="py-1 px-2.5 text-right">
                      <a
                        href={buildGeneOutboundUrl(lookupKey, database, species)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 gv-accent-text hover:underline font-medium"
                      >
                        {dbLabel}
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {filteredGenes.length > displayLimit && (
        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={() => setDisplayLimit((d) => d + 500)}
            className="px-3.5 py-1 text-xs font-medium gv-accent-soft border rounded hover:opacity-90 transition-colors"
          >
            Show more ({(filteredGenes.length - displayLimit).toLocaleString()} remaining)
          </button>
        </div>
      )}

      {/* Exports & Reproducibility Footer Bar */}
      <div className="pt-3 border-t gv-border flex flex-wrap items-center justify-between gap-2 no-print">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={filteredGenes.length === 0}
            onClick={() => onExportRegionTxt(activeRegionData.fileSlug, filteredGenes)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium gv-btn-secondary border rounded-md disabled:opacity-45 transition-colors gv-ring"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Download Region (.txt)
          </button>
          <button
            type="button"
            onClick={onExportBinaryCsv}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium gv-btn-secondary border rounded-md transition-colors gv-ring"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            Binary Matrix (.csv)
          </button>
          <button
            type="button"
            onClick={onExportBinaryXlsx}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium gv-btn-secondary border rounded-md transition-colors gv-ring"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            Binary Matrix (.xlsx)
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenCodeDrawer}
          className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium gv-accent-soft border rounded-md hover:opacity-90 transition-colors gv-ring"
        >
          <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
          Reproducible R / Python Code
        </button>
      </div>
    </section>
  );
};
