/**
 * @module components/OverlapModal
 * Accessible inspection dialog (`role="dialog"`, `aria-modal="true"`, `Escape` to close) opened
 * when clicking any Venn, Euler, UpSet, or Heatmap region to inspect, search, copy, export, or
 * look up its exact gene members.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownRight,
  Check,
  Copy,
  Download,
  Search,
  X,
} from 'lucide-react';
import type {
  DatabaseTarget,
  GeneIdentifierType,
  OverlapAnalysis,
  RegionMode,
  SpeciesId,
} from '../types';
import {
  DATABASE_OPTIONS,
  getSpeciesMeta,
} from '../utils/links';
import { GeneLink } from './GeneLink';
import { formatFoldEnrichment, formatPValue, formatRegionExpression } from '../utils/stats';

export interface OverlapModalState {
  mask: number;
  initialMode: RegionMode;
  family?: 'pairwise' | 'multi';
}

interface OverlapModalProps {
  modalState: OverlapModalState | null;
  analysis: OverlapAnalysis;
  identifierType?: GeneIdentifierType;
  database: DatabaseTarget;
  species: SpeciesId;
  onClose: () => void;
  onOpenInExplorer: (mask: number, mode: RegionMode) => void;
  onDownloadTxt: (slug: string, genes: string[]) => void;
  onAnnounce: (msg: string) => void;
}

export const OverlapModal: React.FC<OverlapModalProps> = ({
  modalState,
  analysis,
  identifierType,
  database,
  species,
  onClose,
  onOpenInExplorer,
  onDownloadTxt,
  onAnnounce,
}) => {
  const [mode, setMode] = useState<RegionMode>('exclusive');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedFormat, setCopiedFormat] = useState<'newline' | 'comma' | 'tab' | null>(null);
  const [displayLimit, setDisplayLimit] = useState(300);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  // Sync mode and manage focus + restoration on open/close
  useEffect(() => {
    if (!modalState) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    setMode(modalState.initialMode);
    setSearchQuery('');
    setCopiedFormat(null);
    setDisplayLimit(300);

    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 0);

    return () => {
      window.clearTimeout(timer);
      const prev = previousFocusRef.current;
      if (prev && typeof prev.focus === 'function' && document.contains(prev)) {
        prev.focus();
      }
    };
  }, [modalState]);

  // Focus trap + Escape key closing
  useEffect(() => {
    if (!modalState) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !dialogRef.current.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (document.activeElement === last || !dialogRef.current.contains(document.activeElement)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [modalState, onClose]);

  const region = modalState ? analysis.regionsByMask.get(modalState.mask) ?? null : null;

  const canToggleMode = useMemo(() => {
    if (!region) return false;
    return region.setIndices.length < analysis.sets.length;
  }, [region, analysis.sets.length]);

  const effectiveMode: RegionMode = canToggleMode ? mode : modalState?.initialMode ?? 'exclusive';

  const regionDetails = useMemo(() => {
    if (!region) return null;
    const keys =
      effectiveMode === 'exclusive' ? region.exclusiveKeys : region.inclusiveKeys;
    const genes = keys.map((k) => analysis.canonicalDisplay.get(k) ?? k);
    const pct =
      effectiveMode === 'exclusive' ? region.exclusivePctUnion : region.inclusivePctUnion;
    const { expression, label } = formatRegionExpression(
      region.setIndices,
      analysis.sets,
      effectiveMode
    );
    const slug = `${region.setIndices.map((i) => analysis.sets[i].letter).join('_')}_${effectiveMode}`;

    let statBadge: { expected: number; fe: number; p: number; fdr: number } | null = null;
    if (analysis.background.isValid && region.setIndices.length >= 2) {
      if (modalState?.family !== 'multi' && effectiveMode === 'inclusive' && region.setIndices.length === 2) {
        const [a, b] = region.setIndices;
        const pair = analysis.pairwise.find(
          (p) => (p.indexA === a && p.indexB === b) || (p.indexA === b && p.indexB === a)
        );
        if (pair && pair.expectedCount !== null && pair.foldEnrichment !== null && pair.fdr !== null && pair.pValue !== null) {
          statBadge = {
            expected: pair.expectedCount,
            fe: pair.foldEnrichment,
            p: pair.pValue,
            fdr: pair.fdr,
          };
        }
      }
      if (!statBadge) {
        const multiList =
          effectiveMode === 'exclusive'
            ? analysis.multiSetExclusive
            : analysis.multiSetInclusive;
        const multi = multiList.find((m) => m.mask === region.mask);
        if (multi) {
          statBadge = {
            expected: multi.expected,
            fe: multi.foldEnrichment,
            p: multi.pValue,
            fdr: multi.fdr,
          };
        }
      }
    }

    return { genes, pct, expression, label, slug, statBadge };
  }, [region, effectiveMode, analysis, modalState?.family]);

  const filteredGenes = useMemo(() => {
    if (!regionDetails) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return regionDetails.genes;
    return regionDetails.genes.filter((g) => g.toLowerCase().includes(q));
  }, [regionDetails, searchQuery]);

  if (!modalState || !region || !regionDetails) return null;

  const dbLabel =
    DATABASE_OPTIONS.find((d) => d.id === database)?.shortLabel ?? 'NCBI Gene';
  const spMeta = getSpeciesMeta(species);

  const handleCopy = async (format: 'newline' | 'comma' | 'tab') => {
    const sep = format === 'newline' ? '\n' : format === 'comma' ? ', ' : '\t';
    const text = filteredGenes.join(sep);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedFormat(format);
      onAnnounce(`Copied ${filteredGenes.length} genes (${format}-separated).`);
      window.setTimeout(() => setCopiedFormat(null), 1800);
    } catch {
      onAnnounce('Clipboard access was denied by browser.');
    }
  };

  const visibleGenes = filteredGenes.slice(0, displayLimit);

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-slate-950/65 no-print"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="overlap-modal-title"
        className="gv-surface border rounded-lg shadow-2xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-y-auto"
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b gv-border flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="overlap-modal-title"
                className="text-section tracking-tight font-semibold gv-text font-mono"
              >
                {effectiveMode === 'inclusive' ? 'Inclusive intersection' : 'Exclusive region'} · {regionDetails.expression}
              </h2>
              <span className="text-sm font-mono tabular-nums font-semibold gv-accent-soft border px-2 py-0.5 rounded">
                {regionDetails.genes.length.toLocaleString()} genes · {regionDetails.pct.toFixed(1)}% of union
              </span>
            </div>
            <p className="text-body gv-text-muted mt-1 truncate">{regionDetails.label}</p>

            {regionDetails.statBadge && (
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-mono tabular-nums gv-text-secondary">
                <span>
                  Expected:{' '}
                  <strong className="gv-text">
                    {regionDetails.statBadge.expected < 0.01 && regionDetails.statBadge.expected > 0
                      ? regionDetails.statBadge.expected.toExponential(2)
                      : regionDetails.statBadge.expected.toFixed(2)}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Fold Enrichment:{' '}
                  <strong className="gv-text">
                    {formatFoldEnrichment(regionDetails.statBadge.fe)}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  P = <strong className="gv-text">{formatPValue(regionDetails.statBadge.p)}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  BH FDR:{' '}
                  <strong
                    className={
                      regionDetails.statBadge.fdr < 0.05 ? 'gv-accent-text' : 'gv-text'
                    }
                  >
                    {formatPValue(regionDetails.statBadge.fdr)}
                  </strong>
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close overlap gene list popup"
            className="p-1.5 gv-text-muted gv-row-hover rounded gv-ring shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Search + Exclusive/Inclusive Toggle */}
        <div className="px-5 py-2.5 gv-surface-alt border-b gv-border flex flex-wrap items-center justify-between gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search
              className="w-3.5 h-3.5 gv-text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="overlap-modal-search" className="sr-only">
              Filter genes in this overlap
            </label>
            <input
              ref={searchInputRef}
              id="overlap-modal-search"
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setDisplayLimit(300);
              }}
              placeholder={`Search ${regionDetails.genes.length.toLocaleString()} genes…`}
              className="w-full pl-8 pr-3 py-1.5 text-xs gv-input border rounded"
            />
          </div>

          {canToggleMode && (
            <div
              role="group"
              aria-label="Overlap mode"
              className="inline-flex items-center p-0.5 gv-surface border gv-border-strong rounded-md"
            >
              <button
                type="button"
                aria-pressed={effectiveMode === 'exclusive'}
                onClick={() => setMode('exclusive')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                  effectiveMode === 'exclusive'
                    ? 'gv-btn-primary'
                    : 'gv-text-secondary gv-row-hover'
                }`}
              >
                Exclusive ({region.exclusiveCount.toLocaleString()})
              </button>
              <button
                type="button"
                aria-pressed={effectiveMode === 'inclusive'}
                onClick={() => setMode('inclusive')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                  effectiveMode === 'inclusive'
                    ? 'gv-btn-primary'
                    : 'gv-text-secondary gv-row-hover'
                }`}
              >
                Inclusive ({region.inclusiveCount.toLocaleString()})
              </button>
            </div>
          )}
        </div>

        {/* Gene List */}
        <div className="flex-1 min-h-28 overflow-y-auto px-5 py-3.5 space-y-2.5">
          <div className="flex items-center justify-between text-xs gv-text-muted">
            <span>
              Showing <strong className="font-mono tabular-nums gv-text">{filteredGenes.length.toLocaleString()}</strong>{' '}
              matching {identifierType === 'ncbi-gene-id' ? 'NCBI Gene IDs' : 'genes'}
            </span>
            <span>
              Links open <strong className="gv-text">{dbLabel}</strong> ({spMeta.label})
            </span>
          </div>

          {filteredGenes.length === 0 ? (
            <div className="py-8 text-center text-xs gv-text-muted border border-dashed gv-border-strong rounded-md">
              No genes match this filter.
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {visibleGenes.map((gene, idx) => (
                <GeneLink
                  key={`${gene}-${idx}`}
                  gene={gene}
                  identifierType={identifierType}
                  database={database}
                  species={species}
                />
              ))}
            </div>
          )}

          {filteredGenes.length > displayLimit && (
            <div className="pt-2 flex justify-center">
              <button
                type="button"
                onClick={() => setDisplayLimit((d) => d + 500)}
                className="px-3.5 py-1 text-xs font-medium gv-accent-soft border rounded"
              >
                Show more ({(filteredGenes.length - displayLimit).toLocaleString()} remaining)
              </button>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3 gv-surface-alt border-t gv-border flex shrink-0 flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'newline', label: 'Copy (Newline)' },
                { id: 'comma', label: 'Copy (Comma)' },
                { id: 'tab', label: 'Copy (Tab)' },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                disabled={filteredGenes.length === 0}
                onClick={() => void handleCopy(btn.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium gv-btn-secondary border rounded disabled:opacity-45 transition-colors gv-ring"
              >
                {copiedFormat === btn.id ? (
                  <Check className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                ) : (
                  <Copy className="w-3 h-3 gv-text-muted" aria-hidden="true" />
                )}
                {copiedFormat === btn.id ? 'Copied!' : btn.label}
              </button>
            ))}

            <button
              type="button"
              disabled={regionDetails.genes.length === 0}
              onClick={() => onDownloadTxt(regionDetails.slug, regionDetails.genes)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium gv-btn-secondary border rounded disabled:opacity-45 transition-colors gv-ring"
            >
              <Download className="w-3 h-3 gv-text-muted" aria-hidden="true" />
              Download .txt ({regionDetails.genes.length})
            </button>
            {filteredGenes.length > 0 && filteredGenes.length < regionDetails.genes.length && (
              <button
                type="button"
                onClick={() => onDownloadTxt(`${regionDetails.slug}_filtered`, filteredGenes)}
                className="px-2 py-1 text-xs gv-btn-secondary border rounded gv-ring"
              >
                Download filtered ({filteredGenes.length})
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => onOpenInExplorer(region.mask, effectiveMode)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium gv-btn-primary rounded transition-colors gv-ring"
          >
            Open in Explorer
            <ArrowDownRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
};
