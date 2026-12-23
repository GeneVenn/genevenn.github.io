/**
 * @module components/CiteModal
 * Citation modal providing copyable plain-text, BibTeX and CFF references for both the original
 * GeneVenn 2007 Bioinformation publication and GeneVenn 2.0.
 */

import React, { useEffect, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import { CITATION_BIBTEX, CITATION_CFF, CITATION_TEXT } from '../utils/regionQuery';

interface CiteModalProps {
  open: boolean;
  onClose: () => void;
}

const CITATIONS = [
  { id: 'plain', label: 'Plain Text Citation', text: CITATION_TEXT },
  { id: 'bibtex', label: 'BibTeX', text: CITATION_BIBTEX },
  { id: 'cff', label: 'CITATION.cff', text: CITATION_CFF },
] as const;

type CitationId = (typeof CITATIONS)[number]['id'];

export const CiteModal: React.FC<CiteModalProps> = ({ open, onClose }) => {
  const [copiedId, setCopiedId] = useState<CitationId | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const copyText = async (text: string, id: CitationId) => {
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
      <div className="gv-surface border gv-border rounded-lg shadow-xl w-full max-w-xl max-h-full flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 shrink-0 border-b gv-border flex items-center justify-between">
          <h2 id="cite-modal-title" className="text-section tracking-tight font-semibold gv-text">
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

        <div className="p-5 space-y-4 text-body gv-text-secondary overflow-y-auto">
          <span role="status" className="sr-only">
            {copiedId && `Copied ${CITATIONS.find(({ id }) => id === copiedId)?.label}`}
          </span>
          {CITATIONS.map(({ id, label, text }) => (
            <div key={id} className="space-y-1.5">
              <div className="flex flex-wrap gap-2 items-center justify-between">
                <h3 className="font-semibold gv-text">{label}</h3>
                <button
                  type="button"
                  onClick={() => copyText(text, id)}
                  aria-label={`Copy ${label}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium gv-accent-soft border rounded transition-colors focus-visible:outline-none gv-ring"
                >
                  {copiedId === id ? (
                    <Check className="w-3 h-3 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3 h-3" aria-hidden="true" />
                  )}
                  {copiedId === id ? 'Copied' : 'Copy'}
                </button>
              </div>
              {id === 'plain' ? (
                <p className="p-3 gv-surface-alt border gv-border rounded gv-text whitespace-pre-line [overflow-wrap:anywhere]">
                  {text}
                </p>
              ) : (
                <pre className="p-3 bg-slate-900 text-slate-100 rounded text-sm font-mono whitespace-pre-wrap [overflow-wrap:anywhere] leading-relaxed border border-slate-800">
                  <code>{text}</code>
                </pre>
              )}
            </div>
          ))}

          <p className="text-body gv-text-muted">
            GeneVenn 2.0 performs zero analytics or telemetry. Citations, GitHub stars/forks, and Zenodo DOIs are how community impact is measured.
          </p>
        </div>

        <div className="px-5 py-3 shrink-0 gv-surface-alt border-t gv-border flex justify-end">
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
