/**
 * @module components/CodeDrawerModal
 * Modal displaying reproducible R (`ggVennDiagram` / `UpSetR` / `SuperExactTest`) and Python
 * (`matplotlib-venn` / `upsetplot` / `scipy.stats.hypergeom`) scripts synced to the active sets,
 * with copy and `.R`/`.py` download actions.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import type { OverlapAnalysis, VizMode } from '../types';
import { generatePythonCode, generateRCode } from '../utils/codeGen';
import { exportTextFile } from '../utils/export';

interface CodeDrawerModalProps {
  open: boolean;
  onClose: () => void;
  analysis: OverlapAnalysis;
  vizMode: VizMode;
  title: string;
}

export const CodeDrawerModal: React.FC<CodeDrawerModalProps> = ({
  open,
  onClose,
  analysis,
  vizMode,
  title,
}) => {
  const [lang, setLang] = useState<'r' | 'python'>('r');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const code = useMemo(() => {
    if (!open) return '';
    return lang === 'r'
      ? generateRCode(analysis, vizMode, title)
      : generatePythonCode(analysis, vizMode, title);
  }, [open, lang, analysis, vizMode, title]);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore if clipboard blocked
    }
  };

  const handleDownload = () => {
    const ext = lang === 'r' ? 'R' : 'py';
    exportTextFile(code, `genevenn-analysis.${ext}`);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex justify-end bg-slate-950/55"
      role="dialog"
      aria-modal="true"
      aria-labelledby="code-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl gv-surface h-full shadow-2xl flex flex-col border-l gv-border">
        <div className="px-5 py-4 border-b gv-border flex items-center justify-between gap-3">
          <div>
            <h2 id="code-drawer-title" className="text-section tracking-tight font-semibold gv-text">
              Reproducible Analysis Code
            </h2>
            <p className="text-body gv-text-muted mt-0.5">
              Generated locally from your active sets ({analysis.sets.length} sets, {analysis.background.isValid ? `N = ${analysis.background.effectiveN.toLocaleString()}` : 'invalid background'}).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close reproducible code drawer"
            className="p-1.5 gv-text-muted gv-row-hover rounded focus-visible:outline-none gv-ring"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="px-5 py-3 gv-surface-alt border-b gv-border flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center p-0.5 gv-surface border gv-border-strong rounded-md">
            <button
              type="button"
              onClick={() => setLang('r')}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                lang === 'r' ? 'gv-btn-primary' : 'gv-text-secondary gv-row-hover'
              }`}
            >
              R (ggVennDiagram / UpSetR)
            </button>
            <button
              type="button"
              onClick={() => setLang('python')}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                lang === 'python' ? 'gv-btn-primary' : 'gv-text-secondary gv-row-hover'
              }`}
            >
              Python (matplotlib-venn / upsetplot)
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium gv-btn-secondary border rounded focus-visible:outline-none gv-ring"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {copied ? 'Copied' : 'Copy Code'}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium gv-btn-primary rounded focus-visible:outline-none gv-ring"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Download .{lang === 'r' ? 'R' : 'py'}
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-5 bg-slate-950 text-slate-100">
          <pre className="text-sm font-mono leading-relaxed whitespace-pre">
            <code>{code}</code>
          </pre>
        </div>
      </div>
    </div>
  );
};
