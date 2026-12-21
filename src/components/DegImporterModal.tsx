/**
 * @module components/DegImporterModal
 * Interactive column-mapping and significance-threshold filter modal for differential expression
 * tables (DESeq2, edgeR, limma CSV/TSV/XLSX), with optional automatic Up/Down set splitting.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { X, Split, Check } from 'lucide-react';
import type { ParsedTableData } from '../types';
import { filterDegTable, guessDegColumns } from '../utils/parser';

interface DegImporterModalProps {
  table: ParsedTableData | null;
  onClose: () => void;
  onImportSingle: (targetSetId: string, genes: string[], fileName: string) => void;
  onImportSplitUpDown: (
    targetSetId: string,
    upGenes: string[],
    downGenes: string[],
    baseName: string
  ) => void;
}

export const DegImporterModal: React.FC<DegImporterModalProps> = ({
  table,
  onClose,
  onImportSingle,
  onImportSplitUpDown,
}) => {
  const guess = useMemo(() => (table ? guessDegColumns(table.headers) : null), [table]);

  const [geneCol, setGeneCol] = useState('');
  const [padjCol, setPadjCol] = useState('');
  const [usePadj, setUsePadj] = useState(false);
  const [padjCutoff, setPadjCutoff] = useState(0.05);
  const [log2FcCol, setLog2FcCol] = useState('');
  const [useLog2Fc, setUseLog2Fc] = useState(false);
  const [log2FcCutoff, setLog2FcCutoff] = useState(1.0);

  useEffect(() => {
    if (!table || !guess) return;
    setGeneCol(guess.geneCol);
    setPadjCol(guess.padjCol);
    setUsePadj(Boolean(guess.padjCol));
    setPadjCutoff(0.05);
    setLog2FcCol(guess.log2FcCol);
    setUseLog2Fc(Boolean(guess.log2FcCol));
    setLog2FcCutoff(1.0);
  }, [table, guess]);

  useEffect(() => {
    if (!table) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [table, onClose]);

  const filtered = useMemo(() => {
    if (!table || !geneCol) {
      return { allGenes: [], upGenes: [], downGenes: [], totalRows: 0, skippedNonNumeric: 0 };
    }
    return filterDegTable(table.rows, {
      geneCol,
      padjCol,
      usePadj,
      padjCutoff,
      log2FcCol,
      useLog2Fc,
      log2FcCutoff,
    });
  }, [table, geneCol, padjCol, usePadj, padjCutoff, log2FcCol, useLog2Fc, log2FcCutoff]);

  if (!table) return null;

  const baseName = table.fileName.replace(/\.[^.]+$/, '');

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/60"
      role="dialog"
      aria-modal="true"
      aria-labelledby="deg-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="gv-surface border gv-border rounded-lg shadow-xl w-full max-w-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b gv-border">
          <div>
            <h2 id="deg-modal-title" className="text-base font-semibold gv-text">
              Smart DEG Table Importer
            </h2>
            <p className="text-xs gv-text-muted mt-0.5">
              {table.fileName} · {table.rows.length.toLocaleString()} rows × {table.headers.length} columns
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close DEG importer"
            className="p-1.5 gv-text-muted gv-row-hover rounded focus-visible:outline-none gv-ring"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {/* Gene ID Column */}
          <div>
            <label htmlFor="deg-gene-col" className="block font-semibold gv-text mb-1">
              Gene ID / Symbol Column
            </label>
            <select
              id="deg-gene-col"
              value={geneCol}
              onChange={(e) => setGeneCol(e.target.value)}
              className="w-full px-3 py-2 gv-input border rounded focus-visible:outline-none gv-ring"
            >
              {table.headers.map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
            </select>
          </div>

          {/* Optional padj / FDR Filter */}
          <div className="p-3 gv-surface-alt border gv-border rounded-md space-y-2">
            <label className="flex items-center gap-2 font-semibold gv-text cursor-pointer">
              <input
                type="checkbox"
                checked={usePadj}
                onChange={(e) => setUsePadj(e.target.checked)}
                className="rounded gv-accent-range"
              />
              <span>Filter by adjusted p-value (padj / FDR)</span>
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="deg-padj-col" className="block text-[11px] gv-text-muted mb-1">
                  padj / FDR Column
                </label>
                <select
                  id="deg-padj-col"
                  value={padjCol}
                  disabled={!usePadj}
                  onChange={(e) => setPadjCol(e.target.value)}
                  className="w-full px-2.5 py-1.5 gv-input border rounded disabled:opacity-50"
                >
                  <option value="">-- Select column --</option>
                  {table.headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="deg-padj-cut" className="block text-[11px] gv-text-muted mb-1">
                  Max padj (≤)
                </label>
                <input
                  id="deg-padj-cut"
                  type="number"
                  step="0.01"
                  min="0"
                  max="1"
                  disabled={!usePadj}
                  value={padjCutoff}
                  onChange={(e) => setPadjCutoff(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-1.5 font-mono tabular-nums gv-input border rounded disabled:opacity-50"
                />
              </div>
            </div>
          </div>

          {/* Optional |log2FC| Filter */}
          <div className="p-3 gv-surface-alt border gv-border rounded-md space-y-2">
            <label className="flex items-center gap-2 font-semibold gv-text cursor-pointer">
              <input
                type="checkbox"
                checked={useLog2Fc}
                onChange={(e) => setUseLog2Fc(e.target.checked)}
                className="rounded gv-accent-range"
              />
              <span>Filter by |log2FoldChange|</span>
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="deg-lfc-col" className="block text-[11px] gv-text-muted mb-1">
                  log2FC Column
                </label>
                <select
                  id="deg-lfc-col"
                  value={log2FcCol}
                  onChange={(e) => setLog2FcCol(e.target.value)}
                  className="w-full px-2.5 py-1.5 gv-input border rounded"
                >
                  <option value="">-- Select column --</option>
                  {table.headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="deg-lfc-cut" className="block text-[11px] gv-text-muted mb-1">
                  Min |log2FC| (≥)
                </label>
                <input
                  id="deg-lfc-cut"
                  type="number"
                  step="0.25"
                  min="0"
                  disabled={!useLog2Fc}
                  value={log2FcCutoff}
                  onChange={(e) => setLog2FcCutoff(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-2.5 py-1.5 font-mono tabular-nums gv-input border rounded disabled:opacity-50"
                />
              </div>
            </div>
          </div>

          {/* Live Filtered Preview */}
          <div className="p-3.5 rounded-md gv-accent-soft border flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <div className="font-semibold">
                Matched Genes:{' '}
                <span className="font-mono tabular-nums">
                  {filtered.allGenes.length.toLocaleString()}
                </span>{' '}
                of {filtered.totalRows.toLocaleString()} rows
              </div>
              {log2FcCol && (
                <div className="text-[11px] font-mono tabular-nums opacity-90">
                  Up-regulated (&gt;0): {filtered.upGenes.length.toLocaleString()} · Down-regulated (&lt;0):{' '}
                  {filtered.downGenes.length.toLocaleString()}
                </div>
              )}
            </div>
            {filtered.skippedNonNumeric > 0 && (
              <span className="text-[11px] gv-text-muted">
                {filtered.skippedNonNumeric} NA/non-numeric rows skipped
              </span>
            )}
          </div>
        </div>

        <div className="px-5 py-3 gv-surface-alt border-t gv-border flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium gv-btn-secondary border rounded-md focus-visible:outline-none gv-ring"
          >
            Cancel
          </button>

          {log2FcCol && (
            <button
              type="button"
              disabled={filtered.upGenes.length === 0 && filtered.downGenes.length === 0}
              onClick={() => {
                onImportSplitUpDown(
                  table.targetSetId,
                  filtered.upGenes,
                  filtered.downGenes,
                  baseName
                );
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium gv-accent-soft border rounded-md disabled:opacity-45 transition-colors focus-visible:outline-none gv-ring"
            >
              <Split className="w-3.5 h-3.5" aria-hidden="true" />
              Split into Up &amp; Down Sets
            </button>
          )}

          <button
            type="button"
            disabled={filtered.allGenes.length === 0}
            onClick={() => {
              onImportSingle(table.targetSetId, filtered.allGenes, table.fileName);
              onClose();
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium gv-btn-primary rounded-md disabled:opacity-45 transition-colors focus-visible:outline-none gv-ring"
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            Merge {filtered.allGenes.length.toLocaleString()} Genes
          </button>
        </div>
      </div>
    </div>
  );
};
