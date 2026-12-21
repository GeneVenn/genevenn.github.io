/**
 * @module components/CiteModal
 * Citation modal providing copyable plain-text and BibTeX references for both the original
 * GeneVenn 2007 Bioinformation publication and GeneVenn 2.0.
 */

import React, { useEffect, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';

interface CiteModalProps {
  open: boolean;
  onClose: () => void;
}

const PLAIN_CITATION =
  'GeneVenn 2.0 — Developed as an open-source, privacy-first bioinformatics tool for set overlap analysis (https://genevenn.github.io/). Original GeneVenn: Pirooznia M, Nagarajan V, Deng Y. GeneVenn - A web application for comparing gene lists using Venn diagrams. Bioinformation. 2007 Apr 10;1(10):420–422. doi: 10.6026/97320630001420.';

const BIBTEX_CITATION = `@article{pirooznia2007genevenn,
  title   = {GeneVenn - A web application for comparing gene lists using Venn diagrams},
  author  = {Pirooznia, Mehdi and Nagarajan, Vijayaraj and Deng, Youping},
  journal = {Bioinformation},
  volume  = {1},
  number  = {10},
  pages   = {420--422},
  year    = {2007},
  month   = {apr},
  doi     = {10.6026/97320630001420}
}

@software{genevenn2,
  title   = {GeneVenn 2.0: Privacy-First Client-Side Set Overlap Analysis},
  url     = {https://genevenn.github.io/},
  version = {2.0.0},
  year    = {2026}
}`;

export const CiteModal: React.FC<CiteModalProps> = ({ open, onClose }) => {
  const [copiedId, setCopiedId] = useState<'plain' | 'bibtex' | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const copyText = async (text: string, id: 'plain' | 'bibtex') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/60"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cite-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="gv-surface border gv-border rounded-lg shadow-xl w-full max-w-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b gv-border flex items-center justify-between">
          <h2 id="cite-modal-title" className="text-base font-semibold gv-text">
            Cite GeneVenn 2.0
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close citation dialog"
            className="p-1.5 gv-text-muted gv-row-hover rounded focus-visible:outline-none gv-ring"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs gv-text-secondary">
          <p className="leading-relaxed">
            GeneVenn 2.0 — Developed as an open-source, privacy-first bioinformatics tool for set overlap analysis. Original GeneVenn: Pirooznia M, Nagarajan V, Deng Y.{' '}
            <em>Bioinformation</em>. 2007 Apr 10;1(10):420–422. doi: 10.6026/97320630001420.
          </p>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold gv-text">Plain Text Citation</span>
              <button
                type="button"
                onClick={() => copyText(PLAIN_CITATION, 'plain')}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium gv-accent-soft border rounded transition-colors focus-visible:outline-none gv-ring"
              >
                {copiedId === 'plain' ? (
                  <Check className="w-3 h-3 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                ) : (
                  <Copy className="w-3 h-3" aria-hidden="true" />
                )}
                {copiedId === 'plain' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="p-3 gv-surface-alt border gv-border rounded font-sans leading-relaxed gv-text">
              {PLAIN_CITATION}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold gv-text">BibTeX</span>
              <button
                type="button"
                onClick={() => copyText(BIBTEX_CITATION, 'bibtex')}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium gv-accent-soft border rounded transition-colors focus-visible:outline-none gv-ring"
              >
                {copiedId === 'bibtex' ? (
                  <Check className="w-3 h-3 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                ) : (
                  <Copy className="w-3 h-3" aria-hidden="true" />
                )}
                {copiedId === 'bibtex' ? 'Copied' : 'Copy BibTeX'}
              </button>
            </div>
            <pre className="p-3 bg-slate-900 text-slate-100 rounded text-[11px] font-mono overflow-x-auto leading-relaxed border border-slate-800">
              <code>{BIBTEX_CITATION}</code>
            </pre>
          </div>

          <p className="text-[11px] gv-text-muted">
            GeneVenn 2.0 performs zero analytics or telemetry. Citations, GitHub stars/forks, and Zenodo DOIs are how community impact is measured.
          </p>
        </div>

        <div className="px-5 py-3 gv-surface-alt border-t gv-border flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium gv-btn-primary rounded-md focus-visible:outline-none gv-ring"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
