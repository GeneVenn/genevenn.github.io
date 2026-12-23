/**
 * @module components/InputsSection
 * Content-aware flex-wrap grid of gene-set input cards supporting pasted lists, local
 * `.txt`/`.csv`/`.tsv`/`.xlsx` drag-and-drop uploads, multi-column DEG table detection,
 * live unique/duplicate counts, and per-set color/label editing.
 */

import React, { useRef, useState } from 'react';
import { Trash2, Upload, X, FileUp, AlertCircle } from 'lucide-react';
import type { GeneSetInput, ParsedGeneSet, ParsedTableData } from '../types';
import { parseUploadedFile } from '../utils/parser';
import { computeInputCardWidth, INPUT_CARD_MAX_WIDTH } from '../utils/layoutHelpers';

interface InputsSectionProps {
  inputs: GeneSetInput[];
  parsedSets: ParsedGeneSet[];
  onUpdateInput: (id: string, patch: Partial<GeneSetInput>) => void;
  onRemoveSet: (id: string) => void;
  onClearAll: () => void;
  onOpenDegModal: (table: ParsedTableData) => void;
  onAnnounce: (msg: string) => void;
}

export const InputsSection: React.FC<InputsSectionProps> = ({
  inputs,
  parsedSets,
  onUpdateInput,
  onRemoveSet,
  onClearAll,
  onOpenDegModal,
  onAnnounce,
}) => {
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [densityMode, setDensityMode] = useState<'compact' | 'expanded'>('compact');
  const fileRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const processFileForSet = async (setInput: GeneSetInput, file: File) => {
    setFileError(null);
    const result = await parseUploadedFile(file);
    if (result.error) {
      setFileError(result.error);
      onAnnounce(`Import error: ${result.error}`);
      return;
    }

    if (result.kind === 'table' && result.headers && result.rows) {
      onOpenDegModal({
        fileName: result.fileName,
        headers: result.headers,
        rows: result.rows,
        targetSetId: setInput.id,
      });
      return;
    }

    if (result.listText !== undefined) {
      // 2007 Paper Fidelity: uploading a file in a card with existing text automatically merges them!
      const mergedUploaded = setInput.uploadedText
        ? `${setInput.uploadedText}\n${result.listText}`
        : result.listText;
      onUpdateInput(setInput.id, {
        uploadedText: mergedUploaded,
        uploadedFileName: result.fileName,
      });
      onAnnounce(`Merged file ${result.fileName} into ${setInput.name}.`);
    }
  };

  const emptyCount = parsedSets.filter((s) => s.uniqueCount === 0).length;

  return (
    <section id="inputs" aria-labelledby="inputs-heading" className="scroll-mt-20 space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2.5">
        <div>
          <h1 id="inputs-heading" className="text-xl sm:text-2xl font-semibold gv-text tracking-tight">
            Input Gene Lists
          </h1>
          <p className="text-body gv-text-muted mt-0.5">
            Paste gene symbols or drop <code className="font-mono gv-text">.txt</code>,{' '}
            <code className="font-mono gv-text">.csv</code>,{' '}
            <code className="font-mono gv-text">.tsv</code>, or{' '}
            <code className="font-mono gv-text">.xlsx</code> files. Typing and uploading in the same card automatically merges into one deduplicated set.
            {emptyCount > 0 && (
              <span className="ml-1.5 gv-text-muted">
                ({emptyCount} empty {emptyCount === 1 ? 'set' : 'sets'} excluded from plots &amp; stats.)
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Compact / Expanded Toggle */}
          <div
            role="group"
            aria-label="Input card layout density"
            className="inline-flex items-center p-0.5 gv-surface-alt border rounded-md"
          >
            <button
              type="button"
              aria-pressed={densityMode === 'compact'}
              onClick={() => setDensityMode('compact')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors gv-ring ${
                densityMode === 'compact'
                  ? 'gv-surface gv-text shadow-xs'
                  : 'gv-text-muted hover:gv-text'
              }`}
            >
              Compact
            </button>
            <button
              type="button"
              aria-pressed={densityMode === 'expanded'}
              onClick={() => setDensityMode('expanded')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors gv-ring ${
                densityMode === 'expanded'
                  ? 'gv-surface gv-text shadow-xs'
                  : 'gv-text-muted hover:gv-text'
              }`}
            >
              Expanded
            </button>
          </div>

          <button
            type="button"
            onClick={onClearAll}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium gv-btn-secondary border rounded-md transition-colors whitespace-nowrap gv-ring"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            Clear All
          </button>
        </div>
      </div>

      {fileError && (
        <div
          role="alert"
          className="px-3.5 py-2.5 text-xs text-rose-900 dark:text-rose-100 bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-700 rounded-lg flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-700 dark:text-rose-300 shrink-0" aria-hidden="true" />
            <span>{fileError}</span>
          </div>
          <button
            type="button"
            onClick={() => setFileError(null)}
            aria-label="Dismiss error"
            className="p-1 text-rose-700 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-900/50 rounded"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Auto-Sizing Compact Flex-Wrap Layout OR Wide Expanded Grid */}
      <div
        className={
          densityMode === 'compact'
            ? 'flex flex-wrap gap-2.5 items-stretch'
            : 'grid grid-cols-1 md:grid-cols-2 gap-3.5'
        }
      >
        {inputs.map((input, idx) => {
          const parsed = parsedSets[idx];
          const isDragOver = dragOverId === input.id;
          const isEmpty = !parsed || parsed.uniqueCount === 0;
          const autoWidth = computeInputCardWidth(input, parsed);

          const qualityLabel = isEmpty
            ? 'Empty — excluded'
            : parsed.duplicatesRemoved === 0 && parsed.rawCount === parsed.uniqueCount
            ? `${parsed.uniqueCount.toLocaleString()} unique`
            : `${parsed.rawCount.toLocaleString()} → ${parsed.uniqueCount.toLocaleString()} unique • ${parsed.duplicatesRemoved.toLocaleString()} dupes`;

          return (
            <div
              key={input.id}
              data-card-width={densityMode === 'compact' ? autoWidth : undefined}
              style={
                densityMode === 'compact'
                  ? {
                      flex: `1 1 ${autoWidth}px`,
                      minWidth: 0,
                      maxWidth: INPUT_CARD_MAX_WIDTH,
                    }
                  : undefined
              }
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverId(input.id);
              }}
              onDragLeave={() => setDragOverId(null)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverId(null);
                const file = e.dataTransfer.files?.[0];
                if (file) {
                  void processFileForSet(input, file);
                }
              }}
              className={`border rounded-lg p-2 flex flex-col gap-2 transition-colors ${
                isDragOver
                  ? 'gv-accent-soft'
                  : isEmpty
                  ? 'gv-surface-alt'
                  : 'gv-surface'
              }`}
            >
              {/* Compact Card Header: Color Swatch + Letter + Editable Name + Remove */}
              <div className="flex items-center gap-1">
                <label htmlFor={`color-${input.id}`} className="sr-only">
                  Choose color for set {input.letter}
                </label>
                <input
                  id={`color-${input.id}`}
                  type="color"
                  value={input.color}
                  onChange={(e) => onUpdateInput(input.id, { color: e.target.value })}
                  title={`Set ${input.letter} color`}
                  className="w-5 h-5 rounded border gv-border-strong cursor-pointer p-0.5 gv-input shrink-0"
                />
                <span className="text-xs font-bold gv-text-secondary font-mono shrink-0">
                  {input.letter}:
                </span>
                <label htmlFor={`name-${input.id}`} className="sr-only">
                  Set {input.letter} name
                </label>
                <input
                  id={`name-${input.id}`}
                  type="text"
                  value={input.name}
                  onChange={(e) => onUpdateInput(input.id, { name: e.target.value })}
                  placeholder={`Set ${input.letter}`}
                  className="flex-1 min-w-0 px-1 py-0.5 text-xs font-semibold gv-input border rounded"
                />
                {inputs.length > 2 && (
                  <button
                    type="button"
                    onClick={() => onRemoveSet(input.id)}
                    aria-label={`Remove ${input.name}`}
                    className="p-0.5 gv-text-muted hover:text-rose-600 rounded transition-colors gv-ring shrink-0"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              {/* Textarea with balanced vertical padding & crisp line-height */}
              <div>
                <label htmlFor={`genes-${input.id}`} className="sr-only">
                  Gene list for {input.name}
                </label>
                <textarea
                  id={`genes-${input.id}`}
                  rows={densityMode === 'compact' ? 4 : 6}
                  value={input.rawText}
                  onChange={(e) => onUpdateInput(input.id, { rawText: e.target.value })}
                  placeholder="Paste genes or drop file…"
                  className="block w-full px-2 py-1.5 text-sm font-mono gv-input border rounded-md resize-y leading-relaxed"
                />
              </div>

              {/* Merged File Indicator */}
              {input.uploadedFileName && (
                <div className="flex items-center justify-between gap-1.5 px-2 py-1 text-xs gv-accent-soft border rounded">
                  <div className="flex items-center gap-1 min-w-0">
                    <FileUp className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      Merged: <strong className="font-medium">{input.uploadedFileName}</strong>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateInput(input.id, {
                        uploadedText: '',
                        uploadedFileName: undefined,
                      })
                    }
                    aria-label={`Remove merged file ${input.uploadedFileName}`}
                    className="p-0.5 rounded shrink-0 hover:opacity-75"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
              )}

              {/* Compact Bottom Controls + Concise Quality / Empty Badge */}
              <div className="@container flex flex-wrap items-center justify-between gap-0.5 pt-0.5">
                <div className="flex items-center gap-1">
                  <input
                    ref={(el) => {
                      fileRefs.current[input.id] = el;
                    }}
                    type="file"
                    accept=".txt,.csv,.tsv,.xlsx,.xls"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void processFileForSet(input, file);
                      e.target.value = '';
                    }}
                    className="hidden"
                    aria-label={`Upload gene file for ${input.name}`}
                  />
                  <button
                    type="button"
                    onClick={() => fileRefs.current[input.id]?.click()}
                    className="inline-flex items-center gap-1 px-1 @min-[260px]:px-1.5 py-1 text-xs font-medium gv-btn-secondary border rounded transition-colors whitespace-nowrap gv-ring"
                  >
                    <Upload className="hidden @min-[260px]:block w-3 h-3" aria-hidden="true" />
                    Upload / Merge
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateInput(input.id, {
                        rawText: '',
                        uploadedText: '',
                        uploadedFileName: undefined,
                      })
                    }
                    aria-label={`Clear ${input.name}`}
                    title={`Clear ${input.name}`}
                    className="px-1 @min-[260px]:px-1.5 py-1 text-xs font-medium gv-text-muted hover:gv-text gv-row-hover rounded transition-colors gv-ring"
                  >
                    <Trash2 className="w-4 h-4 @min-[260px]:hidden" aria-hidden="true" />
                    <span className="hidden @min-[260px]:inline">Clear</span>
                  </button>
                </div>

                <span
                  aria-live="polite"
                  className={`inline-flex items-center max-w-full px-1 @min-[260px]:px-1.5 py-0.5 text-[12px] @min-[260px]:text-xs tabular-nums font-medium rounded-full border ${
                    isEmpty
                      ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-100 border-amber-300 dark:border-amber-700'
                      : 'gv-surface-alt gv-text-secondary'
                  }`}
                >
                  {qualityLabel}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
