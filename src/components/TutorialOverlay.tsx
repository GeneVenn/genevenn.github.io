/**
 * Full-screen Tutorial, Methods, Offline Installation, and CLI/MCP/LLM Guide overlay.
 *
 * Keeps pasted user gene lists intact in React state while open, restores keyboard
 * focus on close/Escape, and announces clipboard copy actions via an aria-live region.
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Calculator,
  Check,
  Copy,
  HardDriveDownload,
  Keyboard,
  ShieldCheck,
  Terminal,
} from 'lucide-react';

import { companion, exampleHash, exercise, rankingRule, studies, thresholdRule } from '../data/webExamples';
import { geoSeriesUrl } from '../utils/links';

interface TutorialOverlayProps {
  open: boolean;
  onClose: () => void;
}

const TOC_ITEMS = [
  { id: 'guide-architecture', label: 'System Architecture' },
  { id: 'guide-quickstart', label: '1. Quick Start & Workflow' },
  { id: 'guide-visualizations', label: '2. Choosing the Right Visualization' },
  { id: 'guide-metrics', label: '3. Metrics & Exact Formulas' },
  { id: 'guide-worked-example', label: '4. Worked Mini-Example' },
  { id: 'guide-exercise', label: exercise.label },
  { id: 'guide-interpretation', label: '5. Interpretation & Common Pitfalls' },
  { id: 'guide-privacy', label: '6. Privacy, Zero-Network & Verification' },
  { id: 'guide-accessibility', label: '7. Accessibility, Keyboard & FAQ' },
  { id: 'guide-offline-install', label: '8. Local / Offline Install' },
  { id: 'guide-cli-mcp-llm', label: '9. CLI, MCP Server & LLM Guide' },
];

const ARCHITECTURE_SRC = './images/genevenn2-architecture.svg';
const ARCHITECTURE_ALT =
  'GeneVenn 2.0 compares 2 to 8 gene sets in the browser, command line or local stdio MCP server. ' +
  'Each interface cleans inputs, computes overlaps, tests significance and summarizes results locally. ' +
  'The browser supports keyboard navigation, screen readers, table alternatives and colorblind-safe plots. ' +
  'A strict content security policy blocks network connections during analysis. There are no cookies or analytics. ' +
  'Share links contain data, gene links send IDs to external databases, and AI clients may forward results. ' +
  'GeneVenn is free and public domain under CC0. Optional AI apps may require a separate plan.';

const OFFLINE_GUIDES = [
  { href: './guides/genevenn2-offline-python-guide-method1.html', label: 'Method 1: Pre-built genevenn2-dist.zip + Python (No Node, No Admin)' },
  { href: './guides/genevenn2-offline-conda-guide-method2.html', label: 'Method 2: Source + Conda/Mamba + Node 24 LTS' },
  { href: './guides/genevenn2-offline-nvm-guide-method3.html', label: 'Method 3: Source + nvm / Portable Node ZIP' },
  { href: './guides/genevenn2-offline-container-guide-method4.html', label: 'Method 4: Podman / Docker Container (with HTTP CSP check)' },
  { href: './guides/genevenn2-offline-cli-mcp-guide-method5.html', label: 'Method 5: CLI & Local stdio MCP Server (ChatGPT Desktop, Codex, Claude, Cursor, VS Code)' },
];

interface CommandBlockProps {
  id: string;
  label: string;
  command: string;
  copiedId: string | null;
  onCopy: (id: string, command: string) => void;
}

const CommandBlock: React.FC<CommandBlockProps> = ({
  id,
  label,
  command,
  copiedId,
  onCopy,
}) => {
  const isCopied = copiedId === id;
  return (
    <div className="rounded-md border border-slate-700 bg-slate-900 text-slate-100 overflow-hidden max-w-full">
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-slate-800 border-b border-slate-700">
        <span className="text-xs font-semibold text-slate-200 truncate">{label}</span>
        <button
          type="button"
          onClick={() => onCopy(id, command)}
          aria-label={`Copy ${label} command`}
          className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium text-slate-100 bg-slate-700 hover:bg-slate-600 border border-slate-500 rounded transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-1 focus-visible:ring-offset-slate-800"
        >
          {isCopied ? (
            <Check className="w-3 h-3 text-emerald-300" aria-hidden="true" />
          ) : (
            <Copy className="w-3 h-3 text-slate-200" aria-hidden="true" />
          )}
          <span>{isCopied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-3 text-sm font-mono leading-relaxed text-slate-100 overflow-x-auto max-w-full">
        <code>{command}</code>
      </pre>
    </div>
  );
};

export const TutorialOverlay: React.FC<TutorialOverlayProps> = ({ open, onClose }) => {
  const backButtonRef = useRef<HTMLButtonElement | null>(null);
  const architectureDialogRef = useRef<HTMLDialogElement>(null);
  const enlargeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [liveStatus, setLiveStatus] = useState<string>('');

  const handleCopyCommand = async (id: string, command: string) => {
    try {
      await navigator.clipboard.writeText(command);
      setCopiedId(id);
      setLiveStatus('Copied command');
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === id ? null : cur));
      }, 1800);
    } catch {
      setLiveStatus('Clipboard unavailable; please select and copy the command manually.');
    }
  };

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const t = window.setTimeout(() => backButtonRef.current?.focus(), 0);

    const onKeyDown = (e: KeyboardEvent) => {
      // The native lightbox handles its own Escape and keeps the tutorial open.
      if (e.key === 'Escape' && !architectureDialogRef.current?.open) {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('keydown', onKeyDown);
      const prev = previousFocusRef.current;
      if (prev && typeof prev.focus === 'function' && document.contains(prev)) {
        prev.focus();
      }
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[65] gv-canvas overflow-y-auto no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tutorial-title"
    >
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveStatus}
      </div>
      {/* Sticky Guide Header */}
      <div className="sticky top-0 z-20 gv-header backdrop-blur-xs border-b gv-border px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            ref={backButtonRef}
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold gv-btn-primary rounded-md transition-colors whitespace-nowrap focus-visible:outline-none gv-ring"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Back to App
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen className="w-4 h-4 gv-accent-text shrink-0" aria-hidden="true" />
            <h1 id="tutorial-title" className="text-sm sm:text-base font-semibold gv-text truncate">
              GeneVenn 2.0 — Tutorial, Methods &amp; Interpretation Guide
            </h1>
          </div>
        </div>
        <span className="hidden xl:inline text-xs gv-text-muted whitespace-nowrap">
          Your pasted gene lists stay intact in memory while reading.
        </span>
      </div>

      {/* Main Content + Internal Sticky TOC */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-8 items-start">
        <nav
          aria-label="Tutorial table of contents"
          className="lg:sticky lg:top-20 gv-surface border gv-border rounded-lg p-4 space-y-1.5"
        >
          <div className="text-xs font-semibold gv-text pb-2 border-b gv-border">
            Contents
          </div>
          {TOC_ITEMS.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className="block px-2 py-1.5 text-xs font-medium gv-text-secondary gv-row-hover rounded transition-colors focus-visible:outline-none gv-ring"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <article className="min-w-0 space-y-6 text-body gv-text-secondary max-w-3xl">
          <section id="guide-architecture" className="scroll-mt-20 gv-surface border gv-border rounded-lg p-4 sm:p-6 space-y-3">
            <h2 className="text-section tracking-tight font-semibold gv-text">System Architecture</h2>
            <button
              ref={enlargeButtonRef}
              type="button"
              aria-haspopup="dialog"
              aria-label="Enlarge system architecture diagram"
              aria-describedby="architecture-preview"
              onClick={() => architectureDialogRef.current?.showModal()}
              className="block w-full rounded-lg cursor-zoom-in gv-ring"
            >
              <img
                id="architecture-preview"
                src={ARCHITECTURE_SRC}
                alt={ARCHITECTURE_ALT}
                width="1800"
                height="1273"
                className="block w-full h-auto bg-white rounded-lg border border-slate-300 p-2"
              />
              <span className="inline-block mt-2 text-sm font-medium gv-accent-text underline underline-offset-2">
                Enlarge diagram
              </span>
            </button>
            <dialog
              ref={architectureDialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="architecture-dialog-title"
              onClose={() => enlargeButtonRef.current?.focus({ preventScroll: true })}
              className="m-auto w-[96vw] max-w-[1800px] max-h-[96dvh] rounded-lg bg-white text-slate-900 p-2 backdrop:bg-slate-950/75"
            >
              <div className="flex flex-col max-h-[calc(96dvh-1rem)]">
                <div className="flex flex-wrap items-center gap-2 px-2 pb-2">
                  <h3 id="architecture-dialog-title" className="mr-auto font-semibold">System Architecture</h3>
                  <button
                    type="button"
                    onClick={() => architectureDialogRef.current?.close()}
                    className="rounded-md bg-slate-900 text-white px-3 py-1.5 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                  >
                    Close
                  </button>
                </div>
                <img src={ARCHITECTURE_SRC} alt={ARCHITECTURE_ALT} className="min-h-0 w-full object-contain" />
              </div>
            </dialog>
          </section>

          {/* Section 1 */}
          <section id="guide-quickstart" className="scroll-mt-20 gv-surface border gv-border rounded-lg p-6 space-y-3">
            <h2 className="text-section tracking-tight font-semibold gv-text">1. Quick Start &amp; Using GeneVenn 2.0</h2>
            <ol className="list-decimal pl-5 space-y-2 text-body">
              <li>
                <strong>Enter or Upload Gene Lists:</strong> Paste gene symbols separated by newlines,
                tabs, commas, semicolons, or spaces into any set card, or drag-and-drop{' '}
                <code className="font-mono text-slate-900">.txt</code>,{' '}
                <code className="font-mono text-slate-900">.csv</code>,{' '}
                <code className="font-mono text-slate-900">.tsv</code>, or{' '}
                <code className="font-mono text-slate-900">.xlsx</code> files. Following the 2007
                GeneVenn workflow, typing genes and uploading a file in the same card{' '}
                <strong>automatically merges</strong> both into one deduplicated set. Empty cards
                (0 genes) are automatically excluded from diagrams and statistics.
              </li>
              <li>
                <strong>Smart DEG Table Importer:</strong> Uploading a multi-column differential
                expression table (<code className="font-mono">DESeq2</code>,{' '}
                <code className="font-mono">edgeR</code>, <code className="font-mono">limma</code>)
                opens an interactive filter modal where you select the Gene ID column, apply optional{' '}
                <code className="font-mono">padj / FDR</code> and{' '}
                <code className="font-mono">|log2FC|</code> cutoffs, and optionally click{' '}
                <strong>Split into Up &amp; Down Sets</strong>.
              </li>
              <li>
                <strong>Inspect Overlaps Instantly:</strong> Click any overlap count on Venn, Euler,
                UpSet, Heatmap, or Statistics tables to open the instant{' '}
                <strong>Overlap Gene List Popup</strong> with live search, passive database links,
                Exclusive/Inclusive toggle, and one-click Copy buttons.
              </li>
              <li>
                <strong>Workspace &amp; Exports:</strong> Collapse the left control sidebar anytime
                for full-width viewing. Switch between <strong>All Views</strong> (composite multi-panel
                dashboard with labeled <code className="font-mono">A, B, C, …</code> SVG/PNG export)
                and individual plot tabs. Export 300/600 DPI PNGs, Vector SVGs, Binary Presence/Absence
                Matrices (<code className="font-mono">.csv</code>/<code className="font-mono">.xlsx</code>),
                reproducible <strong>R / Python</strong> scripts, or compress small/medium sessions into
                a local <strong>Share #Link</strong> URL fragment.
              </li>
            </ol>
          </section>

          {/* Section 2 */}
          <section id="guide-visualizations" className="scroll-mt-20 gv-surface border gv-border rounded-lg p-6 space-y-3">
            <h2 className="text-section tracking-tight font-semibold gv-text">2. Choosing the Right Visualization</h2>
            <p className="text-body">
              Classic Venn diagrams are intuitive for 2–3 sets, but visual clutter grows exponentially
              (2<sup>k</sup> − 1 regions: 15 regions at 4 sets, 31 at 5 sets, 63 at 6 sets). Use the
              cheat-sheet below or switch to <strong>All Views</strong> to see the optimal combination automatically.
            </p>
            <div className="overflow-x-auto border gv-border rounded-md">
              <table className="w-full text-left border-collapse text-sm leading-relaxed">
                <caption className="sr-only">Visualization selection guide by number of active gene sets.</caption>
                <thead className="gv-surface-alt border-b gv-border gv-text">
                  <tr>
                    <th scope="col" className="py-2 px-3 font-semibold">Active Sets</th>
                    <th scope="col" className="py-2 px-3 font-semibold">Best Plot(s)</th>
                    <th scope="col" className="py-2 px-3 font-semibold">Why</th>
                  </tr>
                </thead>
                <tbody className="divide-y gv-divider">
                  <tr>
                    <th scope="row" className="py-2 px-3 font-mono font-semibold gv-text">2 Sets</th>
                    <td className="py-2 px-3 font-medium gv-text">Euler + Classic Venn</td>
                    <td className="py-2 px-3">Exact analytical proportional circles accurately show relative set sizes and shared magnitude at a glance.</td>
                  </tr>
                  <tr>
                    <th scope="row" className="py-2 px-3 font-mono font-semibold gv-text">3 Sets</th>
                    <td className="py-2 px-3 font-medium gv-text">Classic Venn, Euler, UpSet, Heatmap</td>
                    <td className="py-2 px-3">All 7 regions remain readable; Euler highlights size imbalance while UpSet ranks exact intersection sizes quantitatively.</td>
                  </tr>
                  <tr>
                    <th scope="row" className="py-2 px-3 font-mono font-semibold gv-text">4 Sets</th>
                    <td className="py-2 px-3 font-medium gv-text">UpSet + Clustered Heatmap + 4-Ellipse Venn</td>
                    <td className="py-2 px-3">Circular Euler diagrams cannot represent all 15 regions proportionally; UpSet ranks non-empty overlaps without distortion.</td>
                  </tr>
                  <tr>
                    <th scope="row" className="py-2 px-3 font-mono font-semibold gv-text">5–6+ Sets</th>
                    <td className="py-2 px-3 font-medium gv-text">UpSet Plot + Clustered Heatmap</td>
                    <td className="py-2 px-3">With 31–63+ possible regions, overlapping ellipses obscure small intersections. UpSet scales cleanly and UPGMA clustering groups similar cohorts.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* Section 3 */}
          <section id="guide-metrics" className="scroll-mt-20 gv-surface border gv-border rounded-lg p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Calculator className="w-4 h-4 gv-accent-text" aria-hidden="true" />
              <h2 className="text-section tracking-tight font-semibold gv-text">3. What Every Metric Means &amp; How It&apos;s Calculated</h2>
            </div>
            <p className="text-body">
              All factorials, binomial coefficients, and probability sums execute strictly in{' '}
              <strong>log-space</strong> using the Lanczos <code className="font-mono">logGamma</code>{' '}
              approximation, a cached <code className="font-mono">logFactorial</code> table, and{' '}
              <code className="font-mono">logSumExp</code>—preventing numerical overflow or{' '}
              <code className="font-mono">NaN</code> even when <code className="font-mono">N ≥ 50,000</code>.
            </p>
            <dl className="space-y-3 text-body">
              <div className="p-3 gv-surface-alt border gv-border rounded-md">
                <dt className="font-semibold gv-text">Exclusive vs. Inclusive Intersections</dt>
                <dd className="mt-1">
                  <strong>Exclusive</strong> (<code className="font-mono">A ∩ B \ C</code>) counts genes present in A and B <em>only</em> (absent from C)—matching classic Venn interior slices.{' '}
                  <strong>Inclusive</strong> (<code className="font-mono">A ∩ B</code>) counts every gene present in both A and B regardless of whether it also appears in C—matching pairwise tables and heatmaps.
                </dd>
              </div>
              <div className="p-3 gv-surface-alt border gv-border rounded-md">
                <dt className="font-semibold gv-text">Jaccard Index vs. Overlap (Szymkiewicz–Simpson) Coefficient</dt>
                <dd className="mt-1">
                  <code className="font-mono gv-text">Jaccard = |A ∩ B| / |A ∪ B|</code> measures overall set identity (penalizes size differences).{' '}
                  <code className="font-mono gv-text">Overlap Coeff = |A ∩ B| / min(|A|, |B|)</code> equals <code className="font-mono">1.0</code> whenever the smaller set is a strict subset of the larger set.
                </dd>
              </div>
              <div className="p-3 gv-surface-alt border gv-border rounded-md">
                <dt className="font-semibold gv-text">Expected Overlap &amp; Fold Enrichment (FE)</dt>
                <dd className="mt-1">
                  Under random independent draws from universe <code className="font-mono">N</code>:{' '}
                  <code className="font-mono gv-text">E = |A| · |B| / N</code> (for <em>m</em> sets:{' '}
                  <code className="font-mono gv-text">E = N · ∏(|Sᵢ| / N)</code>).{' '}
                  <code className="font-mono gv-text">FE = Observed / E</code>. Values <code className="font-mono">&gt; 1</code> indicate enrichment above chance; <code className="font-mono">&lt; 1</code> indicate depletion.
                </dd>
              </div>
              <div className="p-3 gv-surface-alt border gv-border rounded-md">
                <dt className="font-semibold gv-text">Exact Hypergeometric / One-Sided Fisher&apos;s Exact p-value</dt>
                <dd className="mt-1">
                  Upper-tail probability of observing at least <code className="font-mono">k</code> shared genes by chance without replacement:{' '}
                  <code className="font-mono gv-text">P(X ≥ k) = Σ<sub>x=k..min(|A|,|B|)</sub> C(|A|, x)·C(N−|A|, |B|−x) / C(N, |B|)</code>.
                </dd>
              </div>
              <div className="p-3 gv-surface-alt border gv-border rounded-md">
                <dt className="font-semibold gv-text">Multi-Set Exact Intersection Test (SuperExactTest-style)</dt>
                <dd className="mt-1">
                  For 3–8 independent sets of fixed sizes, GeneVenn computes{' '}
                  <code className="font-mono">P(|S₁ ∩ … ∩ Sₘ| ≥ k)</code> by combining successive
                  hypergeometric draws in log-space (Wang et al., 2015). The sum includes every
                  feasible intersection size that can reach k. For exclusive regions, both the
                  expected count and the upper tail include each excluded set’s complement of size <code className="font-mono">N − |Sⱼ|</code>.
                </dd>
              </div>
              <div className="p-3 gv-surface-alt border gv-border rounded-md">
                <dt className="font-semibold gv-text">Benjamini–Hochberg FDR (q-value)</dt>
                <dd className="mt-1">
                  GeneVenn adjusts three families separately. These are all pairs, all inclusive
                  subsets of at least two sets, and all exclusive subsets of at least two sets.
                  Each family includes zero overlaps with p = 1, even when hidden. For m tests
                  ordered by increasing p-value,{' '}
                  <code className="font-mono gv-text">q<sub>(i)</sub> = min<sub>j ≥ i</sub>(min(1, p<sub>(j)</sub> · m / j))</code>.
                </dd>
              </div>
            </dl>
          </section>

          {/* Section 4 */}
          <section id="guide-worked-example" className="scroll-mt-20 gv-surface border gv-border rounded-lg p-6 space-y-3">
            <h2 className="text-section tracking-tight font-semibold gv-text">4. Worked Mini-Example (Verify by Hand)</h2>
            <p className="text-body">
              Suppose your background universe has <strong className="font-mono">N = 20</strong> genes,
              Set A has <strong className="font-mono">|A| = 5</strong> genes, Set B has{' '}
              <strong className="font-mono">|B| = 4</strong> genes, and they share{' '}
              <strong className="font-mono">k = |A ∩ B| = 2</strong> genes:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm font-mono">
              <div className="p-3 gv-surface-alt border gv-border rounded">
                <div className="font-sans font-semibold gv-text mb-1">Set Similarity</div>
                <div>Union = 5 + 4 − 2 = 7</div>
                <div>Jaccard = 2 / 7 = <strong>0.2857</strong></div>
                <div>Overlap Coeff = 2 / min(5, 4) = 2 / 4 = <strong>0.5000</strong></div>
              </div>
              <div className="p-3 gv-surface-alt border gv-border rounded">
                <div className="font-sans font-semibold gv-text mb-1">Enrichment &amp; Exact p-value</div>
                <div>Expected E = (5 × 4) / 20 = <strong>1.00</strong></div>
                <div>Fold Enrichment = 2 / 1.00 = <strong>2.00×</strong></div>
                <div>P(X ≥ 2) = (1050 + 150 + 5) / 4845 = <strong>0.2487</strong></div>
              </div>
            </div>
            <p className="text-body gv-text-muted">
              Here <code className="font-mono">C(20,4) = 4,845</code>,{' '}
              <code className="font-mono">C(5,2)·C(15,2) = 1,050</code>,{' '}
              <code className="font-mono">C(5,3)·C(15,1) = 150</code>, and{' '}
              <code className="font-mono">C(5,4)·C(15,0) = 5</code>. Although Fold Enrichment is 2×,
              with tiny set sizes an overlap of 2 happens ~24.9% of the time by chance (not significant at α = 0.05).
            </p>
          </section>

          <section id="guide-exercise" className="scroll-mt-20 gv-surface border gv-border rounded-lg p-6 space-y-3 text-body">
            <h2 className="text-section tracking-tight font-semibold gv-text">{exercise.label}</h2>
            <p>
              <a href={exampleHash(exercise)} target="_blank" rel="noopener noreferrer" className="gv-accent-text underline gv-ring">
                Open the exploratory example in a new tab
              </a>{' '}
              or choose it from <strong>Example</strong>. The three human muscle studies compare recovery with baseline
              using paired limma models and a background of 17,380 Entrez Gene IDs tested in all three studies.
            </p>
            <ul className="list-disc pl-5 space-y-1">
              {[
                'Sprint exercise, 140 minutes after the last sprint',
                'Normal glucose tolerance, 3 hours after cycling',
                'Untrained participants, 3 hours after cycling with baseline 24 hours before the bout',
              ].map((description, i) => (
                <li key={studies[i]}>
                  <strong>{'ABC'[i]}</strong> ·{' '}
                  <a className="gv-accent-text underline gv-ring" href={geoSeriesUrl(studies[i])} target="_blank" rel="noopener noreferrer">
                    {studies[i]}
                  </a>{' '}— {description}
                </li>
              ))}
            </ul>
            <p>{rankingRule}</p>
            <ol className="list-decimal pl-5 space-y-2">
              <li>
                In <strong>Statistics</strong>, select <strong>35</strong> for A ∩ C in the pairwise table.
                This inclusive intersection includes 13 genes also present in B. Select <strong>Exclusive</strong> in
                the inspector to see the <strong>22</strong> genes in A and C only. Choose <strong>Download .txt</strong>
                {' '}to save those IDs.
              </li>
              <li>
                Close the inspector and select <strong>13</strong> under <strong>Core Overlap</strong>.
                These genes rank in the top 100 in all three studies. The joint test compares that count with
                independent random lists of the same sizes. It does not establish individual gene significance.
              </li>
            </ol>
            <p>
              <strong>Shared genes (Entrez ID)</strong>{' '}
              ETS2 (2114), IFRD1 (3475), JUNB (3726), KCNQ4 (9132), MAP3K2 (10746), NFIL3 (4783),
              NR4A3 (8013), PCNT (5116), PPARGC1A (10891), PRKAG2 (51422), SLC38A1 (81539),
              STOM (2040) and VEGFA (7422).
            </p>
            <p>
              <a href={exampleHash(companion)} target="_blank" rel="noopener noreferrer" className="gv-accent-text underline gv-ring">
                Open the original companion analysis in a new tab
              </a>. {thresholdRule} The three lists have 110, 1 and 557 genes respectively.
              Only PPARGC1A (10891) meets both thresholds in all three.
            </p>
            <p>Use <strong>Export → Analysis bundle (.zip)</strong> to save the lists, background, settings and results together.</p>
          </section>

          {/* Section 5 */}
          <section id="guide-interpretation" className="scroll-mt-20 gv-surface border gv-border rounded-lg p-6 space-y-3">
            <h2 className="text-section tracking-tight font-semibold gv-text">5. How to Interpret Results &amp; Common Pitfalls</h2>
            <ul className="list-disc pl-5 space-y-2 text-body">
              <li>
                <strong>Choosing the Right Background Universe (N):</strong> Use the set of genes{' '}
                <em>actually measured/expressed</em> in your assay (upload a custom background{' '}
                <code className="font-mono">.txt/.csv</code> in the sidebar whenever possible). Using
                the entire genome (~20,000–60,000 transcripts) when only 11,000 genes were detectable
                artificially inflates <code className="font-mono">N</code>, making random overlaps look
                far more statistically significant than they really are. A numeric background must
                be a positive integer at least as large as the observed union. A custom list must
                contain every observed identifier. Otherwise, GeneVenn withholds enrichment results.
              </li>
              <li>
                <strong>Unequal Set Sizes:</strong> Comparing a 20-gene signature against a 4,000-gene
                DEG list will yield a tiny Jaccard Index even if all 20 genes overlap. Inspect the{' '}
                <strong>Overlap Coefficient</strong> alongside Jaccard and Fold Enrichment.
              </li>
              <li>
                <strong>Statistical Significance vs. Biological Magnitude:</strong> With very large lists,
                a tiny 1.15× enrichment can achieve <code className="font-mono">q &lt; 10⁻⁵</code>. Always
                report both <strong>Fold Enrichment</strong> and <strong>BH FDR</strong>.
              </li>
              <li>
                <strong>Identifier Hygiene &amp; Excel Pitfalls:</strong> Keep{' '}
                <em>Case-insensitive matching</em> and <em>Strip Ensembl versions</em> enabled when
                comparing across GENCODE releases (<code className="font-mono">ENSG00000141510.18</code>{' '}
                vs <code className="font-mono">ENSG00000141510</code>). Watch out for spreadsheets that
                auto-converted symbols like <code className="font-mono">MARCH1</code> or{' '}
                <code className="font-mono">SEPT2</code> into calendar dates before import, and check that
                human (<code className="font-mono">TP53</code>) and mouse (<code className="font-mono">Trp53</code>)
                orthologs are mapped consistently.
              </li>
              <li>
                <strong>Downstream Enrichment (ORA) Handoff:</strong> GeneVenn 2.0 intentionally stays
                100% local and does not run pathway databases. Use <strong>Copy (Newline)</strong> inside
                any Overlap Popup or Explorer region to paste your exact gene subset into{' '}
                <em>g:Profiler</em>, <em>Enrichr</em>, <em>clusterProfiler</em>, or <em>Metascape</em> on your own.
              </li>
            </ul>
          </section>

          {/* Section 6 */}
          <section id="guide-privacy" className="scroll-mt-20 gv-surface border gv-border rounded-lg p-6 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              <h2 className="text-section tracking-tight font-semibold gv-text">6. Privacy, Zero-Network &amp; How to Verify It Yourself</h2>
            </div>
            <p className="text-body">
              GeneVenn 2.0 enforces a strict browser Content-Security-Policy:{' '}
              <code className="font-mono gv-text gv-surface-alt px-1.5 py-0.5 rounded border gv-border">
                default-src &apos;self&apos;; connect-src &apos;none&apos;; img-src &apos;self&apos; data: blob:; script-src &apos;self&apos;;
              </code>
              . No gene lists, uploaded files, cookies, analytics, or font requests ever leave your browser.
            </p>
            <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-md text-body text-emerald-950 dark:text-emerald-100 space-y-1.5">
              <div className="font-semibold">3-Step Self-Verification (Browser DevTools)</div>
              <ol className="list-decimal pl-5 space-y-1">
                <li>Open Browser DevTools (<kbd className="px-1 py-0.5 gv-surface border gv-border rounded font-mono">F12</kbd> or <kbd className="px-1 py-0.5 gv-surface border gv-border rounded font-mono">Cmd+Opt+I</kbd>) and select the <strong>Network</strong> tab.</li>
                <li>Click <strong>Clear</strong>, then paste gene lists, upload a CSV/XLSX table, switch diagrams, and export SVG/PNG/CSV files.</li>
                <li>Confirm <strong>0 network requests</strong> appear—and check <strong>Application → Cookies</strong> to confirm zero cookies are set.</li>
              </ol>
            </div>
          </section>

          {/* Section 7 */}
          <section id="guide-accessibility" className="scroll-mt-20 gv-surface border gv-border rounded-lg p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Keyboard className="w-4 h-4 gv-accent-text" aria-hidden="true" />
              <h2 className="text-section tracking-tight font-semibold gv-text">7. Accessibility, Keyboard Guide &amp; FAQ</h2>
            </div>
            <ul className="list-disc pl-5 space-y-1.5 text-body">
              <li><strong>Skip Link:</strong> Press <kbd className="px-1 py-0.5 gv-surface-alt border gv-border-strong rounded font-mono">Tab</kbd> on page load to jump straight to Main Content.</li>
              <li><strong>Diagram Navigation:</strong> Use <kbd className="px-1 py-0.5 gv-surface-alt border gv-border-strong rounded font-mono">ArrowLeft</kbd> / <kbd className="px-1 py-0.5 gv-surface-alt border gv-border-strong rounded font-mono">ArrowRight</kbd> to switch diagram tabs, <kbd className="px-1 py-0.5 gv-surface-alt border gv-border-strong rounded font-mono">Tab</kbd> to focus any Venn region / UpSet bar / Heatmap cell, and <kbd className="px-1 py-0.5 gv-surface-alt border gv-border-strong rounded font-mono">Enter</kbd> or <kbd className="px-1 py-0.5 gv-surface-alt border gv-border-strong rounded font-mono">Space</kbd> to open its Overlap Gene List popup.</li>
              <li><strong>Modals &amp; Colorblind Support:</strong> Press <kbd className="px-1 py-0.5 gv-surface-alt border gv-border-strong rounded font-mono">Escape</kbd> to close any modal or drawer. Enable <em>SVG pattern / hatch fills</em> in the sidebar alongside the default Okabe-Ito palette for color-independent publication figures.</li>
            </ul>

            <div className="pt-2 border-t gv-border space-y-2.5 text-body">
              <h3 className="font-semibold gv-text">Frequently Asked Questions</h3>
              <div>
                <p className="font-semibold gv-text">Why does Share #Link warn on very large datasets?</p>
                <p className="gv-text-muted">
                  <code className="font-mono">Share #Link</code> uses a short link for the original exercise example.
                  Other workspaces store the lists in the URL fragment, with a practical limit of about 8,000 characters.
                  For large lists or a custom background, use <strong>Export → Analysis bundle (.zip)</strong>.
                  The ZIP contains all input identifiers and should be shared only with intended recipients.
                </p>
              </div>
              <div>
                <p className="font-semibold gv-text">Why does Area-Proportional Euler fall back for 4+ sets or extreme ratios?</p>
                <p className="gv-text-muted">
                  Exact circle-area representation is mathematically impossible for general 4+ set overlaps. GeneVenn 2.0 reports this honestly and guides you to UpSet Plot or Classic Venn rather than drawing misleading circles.
                </p>
              </div>
            </div>
          </section>

          {/* Section 8: Local / Offline Personal Installation */}
          <section id="guide-offline-install" className="scroll-mt-20 gv-surface border gv-border rounded-lg p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <HardDriveDownload className="w-4 h-4 gv-accent-text shrink-0" aria-hidden="true" />
                <h2 className="text-section tracking-tight font-semibold gv-text">8. Local / Offline Personal Installation</h2>
              </div>
              <span className="inline-flex items-center px-2 py-0.5 text-xs font-semibold gv-accent-soft border rounded">
                100% Offline · 127.0.0.1 Localhost Only
              </span>
            </div>

            <p className="text-body">
              You can run GeneVenn 2.0 strictly on your own laptop, lab workstation, or air-gapped computer—even with Wi-Fi turned completely off. Every command below binds to{' '}
              <code className="font-mono gv-text">127.0.0.1</code> (localhost) so the local server is strictly private to your machine and never reachable by other devices on your network.
            </p>

            {/* Quick Note: Why not double-click index.html? */}
            <div className="p-3.5 gv-surface-alt border gv-border rounded-md text-body space-y-1">
              <div className="font-semibold gv-text">
                Why not double-click <code className="font-mono">index.html</code> directly?
              </div>
              <p>
                Modern browsers block ES module scripts (<code className="font-mono">&lt;script type=&quot;module&quot;&gt;</code>) when opened via <code className="font-mono">file://</code> URLs. Serving the folder over <code className="font-mono">http://127.0.0.1</code> satisfies browser module rules while remaining <strong>100% offline with zero external network traffic</strong>.
              </p>
            </div>

            <div className="space-y-2" aria-labelledby="offline-guides-title">
              <h3 id="offline-guides-title" className="text-sm font-semibold gv-text">
                Interactive Step-by-Step Offline Guides (Methods 1–5)
              </h3>
              <p className="text-body gv-text-muted">Each guide opens in a new tab.</p>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {OFFLINE_GUIDES.map(({ href, label }) => (
                  <li key={href} className="min-w-0">
                    <a href={href} target="_blank" rel="noopener noreferrer"
                      className="block h-full p-3 border gv-border rounded-md gv-surface-alt gv-accent-text underline underline-offset-2 text-xs focus-visible:outline-none gv-ring">
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            {/* Comparison Quick Table */}
            <div className="overflow-x-auto border gv-border rounded-md">
              <table className="w-full text-left border-collapse text-sm leading-relaxed">
                <caption className="sr-only">Comparison of local and offline installation methods for GeneVenn 2.0.</caption>
                <thead className="gv-surface-alt border-b gv-border gv-text">
                  <tr>
                    <th scope="col" className="py-2 px-2.5 font-semibold">Method</th>
                    <th scope="col" className="py-2 px-2.5 font-semibold">Admin Rights?</th>
                    <th scope="col" className="py-2 px-2.5 font-semibold">Best For</th>
                    <th scope="col" className="py-2 px-2.5 font-semibold">Setup Time</th>
                    <th scope="col" className="py-2 px-2.5 font-semibold">Air-Gapped</th>
                    <th scope="col" className="py-2 px-2.5 font-semibold">Customizable</th>
                  </tr>
                </thead>
                <tbody className="divide-y gv-divider">
                  <tr>
                    <th scope="row" className="py-2 px-2.5 font-semibold gv-text">1. ZIP + Python</th>
                    <td className="py-2 px-2.5 font-medium text-emerald-700 dark:text-emerald-400">No</td>
                    <td className="py-2 px-2.5">Fastest run without Node/Docker</td>
                    <td className="py-2 px-2.5 whitespace-nowrap">~1 min</td>
                    <td className="py-2 px-2.5">Yes (USB ZIP)</td>
                    <td className="py-2 px-2.5">No</td>
                  </tr>
                  <tr>
                    <th scope="row" className="py-2 px-2.5 font-semibold gv-text">2–3. Source (Conda/nvm)</th>
                    <td className="py-2 px-2.5 font-medium text-emerald-700 dark:text-emerald-400">No</td>
                    <td className="py-2 px-2.5">Bioinformatics users, tests, edits</td>
                    <td className="py-2 px-2.5 whitespace-nowrap">~3–5 min</td>
                    <td className="py-2 px-2.5">Yes (post-build)</td>
                    <td className="py-2 px-2.5">Yes</td>
                  </tr>
                  <tr>
                    <th scope="row" className="py-2 px-2.5 font-semibold gv-text">4. Docker / Podman</th>
                    <td className="py-2 px-2.5">No (rootless Podman)</td>
                    <td className="py-2 px-2.5">Isolated container + HTTP CSP</td>
                    <td className="py-2 px-2.5 whitespace-nowrap">~2–4 min</td>
                    <td className="py-2 px-2.5">Yes (image tar)</td>
                    <td className="py-2 px-2.5">Yes (rebuild)</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Method 1 */}
            <div className="space-y-2.5 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm sm:text-base font-semibold gv-text">
                  Method 1 — Quickest: Pre-Built Release + Python
                </h3>
                <span className="inline-flex items-center px-2 py-0.5 text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/70 text-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 rounded">
                  No Admin Rights · No Node · No Docker
                </span>
              </div>
              <p className="text-body">
                <strong>Prerequisite:</strong> Python 3. Download <code className="font-mono gv-text">genevenn2-dist.zip</code> from Releases → Assets at{' '}
                <a
                  href="https://github.com/genevenn/genevenn.github.io/releases"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="gv-accent-text underline underline-offset-2 font-medium gv-ring rounded"
                >
                  github.com/genevenn/genevenn.github.io/releases
                </a>{' '}
                <strong>Choose genevenn2-dist.zip, NOT Source code (zip) or Code → Download ZIP.</strong> (Or unzip a saved <code className="font-mono gv-text">dist/</code> folder), then serve locally:
              </p>
              <CommandBlock
                id="m1-unix"
                label="macOS / Linux (Python 3)"
                command={`cd genevenn2-dist\npython3 -m http.server 8000 --bind 127.0.0.1`}
                copiedId={copiedId}
                onCopy={handleCopyCommand}
              />
              <CommandBlock
                id="m1-win"
                label="Windows PowerShell / Command Prompt (No Admin)"
                command={`cd genevenn2-dist\npy -3 -m http.server 8000 --bind 127.0.0.1`}
                copiedId={copiedId}
                onCopy={handleCopyCommand}
              />
              <p className="text-body gv-text-muted">
                Open <code className="font-mono gv-text">http://127.0.0.1:8000</code> in any browser (works with Wi-Fi OFF). Press <kbd className="px-1 py-0.5 gv-surface-alt border gv-border-strong rounded font-mono">Ctrl+C</kbd> to stop; delete the <code className="font-mono">genevenn2-dist</code> folder to uninstall; download a newer release ZIP to update.
              </p>
            </div>

            {/* Method 2 */}
            <div className="space-y-2.5 pt-2 border-t gv-border">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm sm:text-base font-semibold gv-text">
                  Methods 2–3 — Build from Source with Node.js (Conda or nvm)
                </h3>
                <span className="inline-flex items-center px-2 py-0.5 text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/70 text-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 rounded">
                  No Admin Rights
                </span>
              </div>
              <p className="text-body">
                Use Node 22.22+ / <strong>Node 24 LTS</strong> (recommended) to avoid the Node 20 <code className="font-mono">undici</code> error in <code className="font-mono">jsdom@31</code>. Run <code className="font-mono">npm run build</code> before <code className="font-mono">npx vitest run</code>; tests inspect built artifacts.
              </p>
              <p className="text-body">
                <strong>Option A — Conda / Mamba (popular in bioinformatics, user-level):</strong>
              </p>
              <CommandBlock
                id="m2-conda"
                label="Install Node 24 LTS + Git via Conda (No Admin)"
                command={`conda create -n genevenn -c conda-forge nodejs=24 git -y\nconda activate genevenn`}
                copiedId={copiedId}
                onCopy={handleCopyCommand}
              />
              <p className="text-body gv-text-muted">
                <strong>Option B — User-level <code className="font-mono">nvm</code> or portable Windows Node zip:</strong> On macOS/Linux without Conda, install Node 24 LTS in your home directory via <code className="font-mono">nvm install 24 &amp;&amp; nvm use 24</code> (no <code className="font-mono">sudo</code>). On Windows without admin rights, unzip the official Node.js 24 LTS portable <code className="font-mono">.zip</code> into a user folder and add it to your user <code className="font-mono">PATH</code>.
              </p>
              <CommandBlock
                id="m2-build"
                label="Clone, Build, Test & Serve Locally (127.0.0.1)"
                command={`git clone https://github.com/genevenn/genevenn.github.io.git\ncd genevenn.github.io\nnpm ci\nnpm run build\nnpx vitest run\nnpx vite preview --host 127.0.0.1 --port 4173`}
                copiedId={copiedId}
                onCopy={handleCopyCommand}
              />
              <p className="text-body gv-text-muted">
                Open <code className="font-mono gv-text">http://127.0.0.1:4173</code>. Developers wanting to edit or customize the app can run <code className="font-mono gv-text">npm run dev -- --host 127.0.0.1</code>. Update via <code className="font-mono">git pull &amp;&amp; npm ci &amp;&amp; npm run build</code>; stop with <kbd className="px-1 py-0.5 gv-surface-alt border gv-border-strong rounded font-mono">Ctrl+C</kbd>; uninstall by deleting the folder.
              </p>
            </div>

            {/* Method 3 */}
            <div className="space-y-2.5 pt-2 border-t gv-border">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm sm:text-base font-semibold gv-text">
                  Method 4 — Docker or Rootless Podman (Isolated &amp; Reproducible)
                </h3>
                <span className="inline-flex items-center px-2 py-0.5 text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/70 text-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 rounded">
                  Non-Root UID 101 · Rootless Podman Ready
                </span>
              </div>
              <p className="text-body">
                The repository&apos;s <code className="font-mono gv-text">Dockerfile</code> builds a minimal, <strong>non-root</strong>{' '}
                <code className="font-mono gv-text">nginxinc/nginx-unprivileged:alpine</code> container on port <code className="font-mono">8080</code> with full HTTP CSP headers (<code className="font-mono">connect-src &apos;none&apos;</code>).
              </p>
              <CommandBlock
                id="m3-docker"
                label="Docker (Bound Strictly to 127.0.0.1)"
                command={`git clone https://github.com/genevenn/genevenn.github.io.git\ncd genevenn.github.io\ndocker build -t genevenn2:local .\ndocker run --rm -p 127.0.0.1:8080:8080 genevenn2:local`}
                copiedId={copiedId}
                onCopy={handleCopyCommand}
              />
              <CommandBlock
                id="m3-podman"
                label="Rootless Podman (No Admin Rights on Managed Linux Workstations)"
                command={`podman build -t genevenn2:local .\npodman run --rm -p 127.0.0.1:8080:8080 genevenn2:local`}
                copiedId={copiedId}
                onCopy={handleCopyCommand}
              />
              <CommandBlock
                id="m3-airgap"
                label="Export / Import Tarball for Air-Gapped Lab Machines"
                command={`# On a connected machine:\ndocker save -o genevenn2-local.tar genevenn2:local\n\n# On an air-gapped machine (works identically with podman load/run):\ndocker load -i genevenn2-local.tar\ndocker run --rm -p 127.0.0.1:8080:8080 genevenn2:local`}
                copiedId={copiedId}
                onCopy={handleCopyCommand}
              />
              <p className="text-body gv-text-muted">
                Open <code className="font-mono gv-text">http://127.0.0.1:8080</code>. Stop with <kbd className="px-1 py-0.5 gv-surface-alt border gv-border-strong rounded font-mono">Ctrl+C</kbd>; update by pulling &amp; rebuilding; uninstall via <code className="font-mono">docker rmi genevenn2:local</code> (or <code className="font-mono">podman rmi genevenn2:local</code>) and deleting the folder.
              </p>
            </div>

            {/* Troubleshooting & Safety Checklist */}
            <div className="pt-2 border-t gv-border space-y-2">
              <h3 className="text-sm font-semibold gv-text">Troubleshooting &amp; Safety Checklist</h3>
              <ul className="list-disc pl-5 space-y-1.5 text-body">
                <li>
                  <strong>Port already in use:</strong> Change <code className="font-mono">8000</code> → <code className="font-mono">8001</code> (Python) or <code className="font-mono">8080</code> → <code className="font-mono">8090</code> (Docker/Podman: <code className="font-mono">-p 127.0.0.1:8090:8080</code>) and open the matching URL.
                </li>
                <li>
                  <strong>Windows <code className="font-mono">python3</code> opens Microsoft Store:</strong> Run <code className="font-mono">py -3 -m http.server 8000 --bind 127.0.0.1</code> instead.
                </li>
                <li>
                  <strong>Verify truly offline:</strong> Turn off Wi-Fi or check Browser DevTools → <strong>Network</strong> tab (0 external requests) and <strong>Application → Cookies</strong> (0 cookies).
                </li>
                <li>
                  <strong>Safe shutdown &amp; clean removal:</strong> Press <kbd className="px-1 py-0.5 gv-surface-alt border gv-border-strong rounded font-mono">Ctrl+C</kbd> to stop the server anytime. Delete the local folder (and run <code className="font-mono">docker rmi genevenn2:local</code> if using containers) to uninstall completely.
                </li>
              </ul>
            </div>
          </section>

          {/* Section 9: CLI, MCP Server & LLM Integration */}
          <section id="guide-cli-mcp-llm" className="scroll-mt-20 gv-surface border gv-border rounded-lg p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Terminal className="w-4 h-4 gv-accent-text shrink-0" aria-hidden="true" />
                <h2 className="text-section tracking-tight font-semibold gv-text">9. CLI, MCP Server &amp; LLM Integration</h2>
              </div>
              <span className="inline-flex items-center px-2 py-0.5 text-xs font-semibold gv-accent-soft border rounded">
                100% Local · Shared Exact Engine
              </span>
            </div>

            {/* Why No Hosted Public REST API */}
            <div className="p-3.5 gv-surface-alt border gv-border rounded-md text-body space-y-1">
              <div className="font-semibold gv-text">Why No Hosted Public REST API?</div>
              <p>
                GeneVenn 2.0 intentionally has <strong>no hosted cloud REST API</strong>: static hosting ensures <strong>$0 long-term sustainability</strong>, <strong>zero link rot</strong>, and <strong>100% privacy for unpublished genomic data</strong>. The local CLI, local <code className="font-mono">stdio</code> MCP server, and static <code className="font-mono">llms.txt</code> + <code className="font-mono">#gv2=</code> deep links solve pipeline and AI workflows better without any data leaving your machine.
              </p>
            </div>

            {/* CLI Quick Start & Pipelines */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm sm:text-base font-semibold gv-text">
                  Local CLI Quick Start &amp; Bioinformatics Pipelines
                </h3>
                <span className="inline-flex items-center px-2 py-0.5 text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/70 text-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 rounded">
                  No Admin Rights (Conda / nvm)
                </span>
              </div>
              <p className="text-body">
                Build the standalone CLI once (<code className="font-mono gv-text">npm ci &amp;&amp; npm run build:cli</code>) and run directly via <code className="font-mono gv-text">node cli/dist/index.js</code> (or run <code className="font-mono gv-text">cd cli &amp;&amp; npm link</code> inside your Conda/<code className="font-mono">nvm</code> environment).
              </p>
              <CommandBlock
                id="cli-compare"
                label="Compare 3 DEG Files → JSON + CSVs + Okabe-Ito Venn SVG + #hash Link"
                command={`node cli/dist/index.js compare breast.txt lung.txt colon.txt \\\n  --names Breast_DEGs,Lung_DEGs,Colon_DEGs --bg 20000 \\\n  --format json --out overlap-summary.json \\\n  --pairwise-csv pairwise.csv --multiset-csv multiset.csv \\\n  --matrix-csv binary-matrix.csv \\\n  --svg venn-okabe-ito.svg --chart venn --palette okabe-ito --share-link`}
                copiedId={copiedId}
                onCopy={handleCopyCommand}
              />
              <CommandBlock
                id="cli-region-link"
                label="Extract Core / Exclusive Genes for Bash Piping & Build #hash Link"
                command={`# Pipe core genes shared across all 3 cohorts\nnode cli/dist/index.js region breast.txt lung.txt colon.txt --core | wc -l\n\n# Extract exclusive A & B genes (excluding C)\nnode cli/dist/index.js region breast.txt lung.txt colon.txt --expr "A&B" --mode exclusive\n\n# Emit a clickable local browser deep link from a pipeline\nnode cli/dist/index.js link breast.txt lung.txt colon.txt --names Breast,Lung,Colon`}
                copiedId={copiedId}
                onCopy={handleCopyCommand}
              />
              <CommandBlock
                id="cli-snakemake"
                label="Snakemake Rule Example"
                command={`rule genevenn_overlap:\n    input:  a="breast.csv", b="lung.csv", c="colon.csv"\n    output: json="overlap/summary.json", svg="overlap/upset.svg", core="overlap/core.txt"\n    shell:\n        """\n        node /ABSOLUTE/PATH/TO/genevenn.github.io/cli/dist/index.js compare \\\n          {input.a} {input.b} {input.c} --bg 20000 --format json \\\n          --out {output.json} --svg {output.svg} --chart upset --palette okabe-ito\n        node /ABSOLUTE/PATH/TO/genevenn.github.io/cli/dist/index.js region \\\n          {input.a} {input.b} {input.c} --core --out {output.core}\n        """`}
                copiedId={copiedId}
                onCopy={handleCopyCommand}
              />
              <CommandBlock
                id="cli-nextflow"
                label="Nextflow Process Example"
                command={`process GENEVENN_COMPARE {\n    input:\n    path set_a\n    path set_b\n    path set_c\n    output:\n    path "overlap.json"\n    path "venn.svg"\n    script:\n    """\n    node /ABSOLUTE/PATH/TO/genevenn.github.io/cli/dist/index.js compare \\\n      \${set_a} \${set_b} \${set_c} --bg 20000 --format json \\\n      --out overlap.json --svg venn.svg --chart venn --palette okabe-ito\n    """\n}`}
                copiedId={copiedId}
                onCopy={handleCopyCommand}
              />
            </div>

            {/* Local stdio MCP Server */}
            <div className="space-y-2.5 pt-2 border-t gv-border">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm sm:text-base font-semibold gv-text">
                  Local <code className="font-mono">stdio</code> MCP Server (ChatGPT Desktop, Codex, Claude Desktop, Cursor, Gemini CLI, VS Code)
                </h3>
                <span className="inline-flex items-center px-2 py-0.5 text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/70 text-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 rounded">
                  5 Tools · Zero Network · No Admin
                </span>
              </div>
              <p className="text-body">
                Build once via <code className="font-mono gv-text">npm ci &amp;&amp; npm run build:mcp</code>, then register <code className="font-mono gv-text">mcp/dist/server.js</code> in your MCP client (replace <code className="font-mono">/ABSOLUTE/PATH/TO/genevenn.github.io</code> with your local folder path):
              </p>
              <h4 className="text-sm font-semibold gv-text">ChatGPT Desktop GUI (local STDIO)</h4>
              <p className="text-body">
                Open Settings → MCP servers → Add server (in some versions, Plugins / MCPs → Connect to a custom MCP).
                Name: genevenn2. Type: STDIO. Enter your real, plain absolute paths in the fields below,
                with no $ variables, no quotes, and no [ ] brackets. Leave environment variables blank; save and restart.
                Replace the example paths with your Node executable and built server paths (on Windows, use full drive paths).
              </p>
              <dl className="text-xs space-y-2 break-words">
                <div><dt className="font-semibold gv-text">Command to launch</dt><dd><code>/Users/alex/.nvm/versions/node/v24.12.0/bin/node</code></dd></div>
                <div><dt className="font-semibold gv-text">Arguments</dt><dd><code>/Users/alex/genevenn.github.io/mcp/dist/server.js</code></dd></div>
              </dl>
              <CommandBlock
                id="mcp-codex"
                label="OpenAI Codex CLI (replace example absolute paths)"
                command={`codex mcp add genevenn -- /Users/alex/.nvm/versions/node/v24.12.0/bin/node /Users/alex/genevenn.github.io/mcp/dist/server.js\ncodex mcp list`}
                copiedId={copiedId}
                onCopy={handleCopyCommand}
              />
              <CommandBlock
                id="mcp-codex-config"
                label="Alternative: ~/.codex/config.toml (TOML requires quotes and brackets)"
                command={`[mcp_servers.genevenn]\ncommand = "/Users/alex/.nvm/versions/node/v24.12.0/bin/node"\nargs = ["/Users/alex/genevenn.github.io/mcp/dist/server.js"]`}
                copiedId={copiedId}
                onCopy={handleCopyCommand}
              />
              <p className="text-body"><a href="https://learn.chatgpt.com/docs/extend/mcp" target="_blank" rel="noopener noreferrer" className="gv-accent-text underline gv-ring rounded">Official OpenAI MCP setup documentation</a></p>
              <CommandBlock
                id="mcp-claude"
                label="Claude Desktop (claude_desktop_config.json)"
                command={`{\n  "mcpServers": {\n    "genevenn": {\n      "command": "node",\n      "args": ["/ABSOLUTE/PATH/TO/genevenn.github.io/mcp/dist/server.js"]\n    }\n  }\n}`}
                copiedId={copiedId}
                onCopy={handleCopyCommand}
              />
              <CommandBlock
                id="mcp-cursor"
                label="Cursor (.cursor/mcp.json)"
                command={`{\n  "mcpServers": {\n    "genevenn": {\n      "command": "node",\n      "args": ["/ABSOLUTE/PATH/TO/genevenn.github.io/mcp/dist/server.js"]\n    }\n  }\n}`}
                copiedId={copiedId}
                onCopy={handleCopyCommand}
              />
              <CommandBlock
                id="mcp-gemini-vscode"
                label="Gemini CLI (~/.gemini/settings.json) / VS Code (.vscode/mcp.json)"
                command={`{\n  "mcpServers": {\n    "genevenn": {\n      "command": "node",\n      "args": ["/ABSOLUTE/PATH/TO/genevenn.github.io/mcp/dist/server.js"]\n    }\n  }\n}`}
                copiedId={copiedId}
                onCopy={handleCopyCommand}
              />
              <div className="p-3.5 gv-surface-alt border gv-border rounded-md text-body space-y-1.5">
                <div className="font-semibold gv-text">5 Example Prompts for Your MCP-Connected AI Assistant</div>
                <ol className="list-decimal pl-5 space-y-1">
                  <li>&ldquo;Compare my 3 local DEG files <code className="font-mono">breast.csv</code>, <code className="font-mono">lung.csv</code>, and <code className="font-mono">colon.csv</code> against 18,500 expressed genes and report the exact 3-way p-value and BH-FDR.&rdquo;</li>
                  <li>&ldquo;List the exact core genes present in all three cohorts, plus genes exclusive to Breast ∩ Lung.&rdquo;</li>
                  <li>&ldquo;Render a colorblind-safe Okabe-Ito UpSet SVG of these 5 immune cohorts and save it to <code className="font-mono">./figures/immune-upset.svg</code>.&rdquo;</li>
                  <li>&ldquo;Build a clickable GeneVenn 2.0 <code className="font-mono">#hash</code> link so I can inspect these sets interactively in my browser.&rdquo;</li>
                  <li>&ldquo;Return the BibTeX citation and exact log-space formulas used by GeneVenn 2.0.&rdquo;</li>
                </ol>
              </div>
            </div>

            {/* Using llms.txt & Deep Links Without Installing Anything */}
            <div className="space-y-2.5 pt-2 border-t gv-border">
              <h3 className="text-sm sm:text-base font-semibold gv-text">
                Using <code className="font-mono">llms.txt</code> &amp; <code className="font-mono">#hash</code> Deep Links (Zero Install)
              </h3>
              <p className="text-body">
                Point any cloud or web LLM to{' '}
                <a
                  href="https://genevenn.github.io/llms.txt"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="gv-accent-text underline underline-offset-2 font-medium gv-ring rounded"
                >
                  https://genevenn.github.io/llms.txt
                </a>{' '}
                for the machine-readable schema, formulas, and CLI/MCP reference. You can also generate clickable <code className="font-mono gv-text">#gv2=</code> links directly from Python or JavaScript (URL fragments are never sent to servers):
              </p>
              <CommandBlock
                id="deeplink-python"
                label="Python #gv2= Deep-Link Generator (pip install lzstring)"
                command={`import json, lzstring\n\npayload = {\n    "v": 2, "vizMode": "venn",\n    "sets": [\n        {"name": "Breast_DEGs", "color": "#0072B2", "text": "\\n".join(["TP53", "MYC", "EGFR"])},\n        {"name": "Lung_DEGs", "color": "#E69F00", "text": "\\n".join(["TP53", "KRAS", "EGFR"])},\n    ],\n    "hygiene": {"caseInsensitive": True, "stripEnsemblVersion": True, "trimQuotesWhitespace": True},\n    "style": {"title": "DEG Overlap", "palette": "okabe-ito", "background": "white"},\n    "background": {"mode": "size", "universeSize": 20000},\n    "database": "ncbi-gene", "species": "human",\n}\nurl = "https://genevenn.github.io/#gv2=" + lzstring.LZString().compressToEncodedURIComponent(json.dumps(payload, separators=(",", ":")))`}
                copiedId={copiedId}
                onCopy={handleCopyCommand}
              />
              <CommandBlock
                id="deeplink-js"
                label="JavaScript #gv2= Deep-Link Generator (lz-string)"
                command={`import LZString from 'lz-string';\n\nconst payload = {\n  v: 2, vizMode: 'venn',\n  sets: [\n    { name: 'Breast_DEGs', color: '#0072B2', text: ['TP53', 'MYC', 'EGFR'].join('\\n') },\n    { name: 'Lung_DEGs', color: '#E69F00', text: ['TP53', 'KRAS', 'EGFR'].join('\\n') },\n  ],\n  hygiene: { caseInsensitive: true, stripEnsemblVersion: true, trimQuotesWhitespace: true },\n  style: { title: 'DEG Overlap', palette: 'okabe-ito', background: 'white' },\n  background: { mode: 'size', universeSize: 20000 },\n  database: 'ncbi-gene', species: 'human',\n};\nconst url = 'https://genevenn.github.io/#gv2=' + LZString.compressToEncodedURIComponent(JSON.stringify(payload));`}
                copiedId={copiedId}
                onCopy={handleCopyCommand}
              />
            </div>

            {/* Security, Privacy & Troubleshooting */}
            <div className="pt-2 border-t gv-border space-y-2">
              <h3 className="text-sm font-semibold gv-text">Security, Privacy &amp; Troubleshooting</h3>
              <ul className="list-disc pl-5 space-y-1.5 text-body">
                <li>
                  <strong>Clean <code className="font-mono">stdio</code> protocol:</strong> The MCP server never prints logs to <code className="font-mono">stdout</code> (zero <code className="font-mono">console.log</code>), ensuring valid JSON-RPC framing across every MCP client.
                </li>
                <li>
                  <strong>Remote URLs blocked:</strong> Both CLI and MCP explicitly reject <code className="font-mono">http://</code> and <code className="font-mono">https://</code> paths—all files must be local.
                </li>
                <li>
                  <strong>Zero admin rights &amp; clean isolation:</strong> <code className="font-mono">.dockerignore</code> excludes <code className="font-mono">test-artifacts/</code>, <code className="font-mono">cli/node_modules</code>, and <code className="font-mono">mcp/node_modules</code>; GitHub Pages and the non-root Nginx container serve only static <code className="font-mono">dist/</code> (including <code className="font-mono">llms.txt</code>).
                </li>
                <li>
                  <strong>Stop &amp; uninstall:</strong> Close your MCP client to stop the server; delete the cloned directory and remove the config entry to uninstall completely.
                </li>
              </ul>
            </div>

            <div className="pt-4">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold gv-btn-primary rounded-md transition-colors focus-visible:outline-none gv-ring"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                Back to App
              </button>
            </div>
          </section>
        </article>
      </div>
    </div>
  );
};
