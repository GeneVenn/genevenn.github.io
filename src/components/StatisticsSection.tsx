/**
 * @module components/StatisticsSection
 * Statistical summary dashboard displaying KPI cards, pairwise exact hypergeometric overlap
 * table, multi-set SuperExactTest-style significance table (exclusive/inclusive toggle),
 * collapsible Methods & Formulas reference, and direct CSV exports.
 */

import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Download, AlertTriangle } from 'lucide-react';
import type { OverlapAnalysis, RegionMode } from '../types';
import { formatFoldEnrichment, formatPValue } from '../utils/stats';

interface StatisticsSectionProps {
  analysis: OverlapAnalysis;
  multiSetMode: RegionMode;
  onChangeMultiSetMode: (mode: RegionMode) => void;
  onExportPairwiseCsv: () => void;
  onExportMultiSetCsv: () => void;
  onInspectOverlap: (mask: number, mode: RegionMode, family?: 'pairwise' | 'multi') => void;
}

function InspectProbability({ value, metric, region, inspect }: {
  value: number | null;
  metric: 'P' | 'BH q';
  region: string;
  inspect: () => void;
}) {
  if (value === null) return <>—</>;
  return (
    <button
      type="button"
      aria-label={`Inspect ${region}, ${metric} = ${formatPValue(value)}`}
      className="underline decoration-dotted underline-offset-4 hover:decoration-solid gv-ring rounded"
      onClick={inspect}
    >
      {formatPValue(value)}
    </button>
  );
}

export const StatisticsSection: React.FC<StatisticsSectionProps> = ({
  analysis,
  multiSetMode,
  onChangeMultiSetMode,
  onExportPairwiseCsv,
  onExportMultiSetCsv,
  onInspectOverlap,
}) => {
  const [showMethods, setShowMethods] = useState(false);

  const kpis = useMemo(() => {
    const largestSet =
      analysis.sets.length > 0
        ? analysis.sets.reduce(
            (best, cur) => (cur.uniqueCount > best.uniqueCount ? cur : best),
            analysis.sets[0]
          )
        : undefined;
    const mostSimilarPair = analysis.pairwise.reduce(
      (best, cur) => (!best || cur.jaccard > best.jaccard ? cur : best),
      analysis.pairwise[0] as (typeof analysis.pairwise)[number] | undefined
    );
    const activeMulti =
      multiSetMode === 'exclusive'
        ? analysis.multiSetExclusive
        : analysis.multiSetInclusive;
    const mostSigMulti = activeMulti[0];

    return { largestSet, mostSimilarPair, mostSigMulti };
  }, [analysis, multiSetMode]);

  const multiRows =
    multiSetMode === 'exclusive'
      ? analysis.multiSetExclusive
      : analysis.multiSetInclusive;

  return (
    <section
      id="statistics"
      aria-labelledby="statistics-heading"
      className="scroll-mt-20 gv-surface border rounded-lg p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-end justify-between gap-2 pb-3 border-b gv-border">
        <div>
          <h2 id="statistics-heading" className="text-section font-semibold gv-text tracking-tight">
            Deep Set Overlap Statistics
          </h2>
          {analysis.background.isValid && (
            <p className="text-body gv-text-muted mt-0.5">
              Exact log-space Hypergeometric / Fisher&apos;s Exact pairwise tests and SuperExactTest-style multi-set probabilities against background universe{' '}
              <span className="font-mono font-semibold gv-text">
                N = {analysis.background.effectiveN.toLocaleString()}
              </span>
              .
            </p>
          )}
        </div>
      </div>

      {analysis.background.warning && (
        <div
          role="alert"
          className="px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-100 bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 rounded-md flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-300" aria-hidden="true" />
          <span>{analysis.background.warning}</span>
        </div>
      )}

      {/* Compact Single-Strip Horizontal KPI Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3">
        <div className="p-3.5 gv-surface-alt border rounded-md">
          <div className="text-xs font-medium gv-text-muted">Total Union Genes</div>
          <div className="mt-0.5 text-xl font-mono tabular-nums font-bold gv-text leading-tight">
            {analysis.unionKeys.length.toLocaleString()}
          </div>
          <div className="mt-0.5 text-xs gv-text-muted">
            Across {analysis.sets.length} active sets
          </div>
        </div>

        <div className="p-3.5 gv-surface-alt border rounded-md">
          <div className="text-xs font-medium gv-text-muted">Core Overlap (All Sets)</div>
          <div className="mt-0.5 text-xl font-mono tabular-nums font-bold gv-text leading-tight">
            {analysis.sets.length >= 2 ? (
              <button
                type="button"
                aria-label={`Inspect ${analysis.coreKeys.length} ${analysis.coreKeys.length === 1 ? 'gene' : 'genes'} shared by all sets`}
                onClick={() => onInspectOverlap((1 << analysis.sets.length) - 1, multiSetMode, 'multi')}
                className="gv-accent-text hover:underline gv-ring rounded"
              >
                {analysis.coreKeys.length.toLocaleString()}
              </button>
            ) : analysis.coreKeys.length.toLocaleString()}
          </div>
          <div className="mt-0.5 text-sm font-mono tabular-nums gv-text-muted">
            {analysis.unionKeys.length > 0
              ? `${((analysis.coreKeys.length / analysis.unionKeys.length) * 100).toFixed(1)}% of union`
              : '0.0% of union'}
          </div>
        </div>

        <div className="p-3.5 gv-surface-alt border rounded-md">
          <div className="text-xs font-medium gv-text-muted">Largest Set</div>
          <div className="mt-0.5 text-xl font-mono tabular-nums font-bold gv-text leading-tight">
            {kpis.largestSet ? kpis.largestSet.uniqueCount.toLocaleString() : '0'}
          </div>
          <div className="mt-0.5 text-xs gv-text-muted truncate">
            {kpis.largestSet ? `${kpis.largestSet.letter}: ${kpis.largestSet.name}` : '—'}
          </div>
        </div>

        <div className="p-3.5 gv-surface-alt border rounded-md">
          <div className="text-xs font-medium gv-text-muted">Most Similar Pair (Jaccard)</div>
          <div className="mt-0.5 text-xl font-mono tabular-nums font-bold gv-text leading-tight">
            {kpis.mostSimilarPair ? kpis.mostSimilarPair.jaccard.toFixed(3) : '—'}
          </div>
          <div className="mt-0.5 text-xs gv-text-muted truncate">
            {kpis.mostSimilarPair
              ? `${kpis.mostSimilarPair.letterA} ∩ ${kpis.mostSimilarPair.letterB} (${kpis.mostSimilarPair.sharedCount.toLocaleString()} shared)`
              : '—'}
          </div>
        </div>

        <div className="p-3.5 gv-surface-alt border rounded-md col-span-2 sm:col-span-1">
          <div className="text-xs font-medium gv-text-muted">Lowest Multi-Set p-value</div>
          <div className="mt-0.5 text-base font-mono tabular-nums font-bold gv-text leading-tight">
            {kpis.mostSigMulti ? (
              <button
                type="button"
                className="hover:underline gv-ring rounded"
                aria-label={`Inspect lowest ${multiSetMode} P value for ${kpis.mostSigMulti.expression}`}
                onClick={() => onInspectOverlap(kpis.mostSigMulti.mask, multiSetMode, 'multi')}
              >
                p = {formatPValue(kpis.mostSigMulti.pValue)}
              </button>
            ) : '—'}
          </div>
          <div className="mt-1 text-xs gv-text-muted truncate font-mono tabular-nums">
            {kpis.mostSigMulti
              ? `${kpis.mostSigMulti.expression} (${formatFoldEnrichment(kpis.mostSigMulti.foldEnrichment)} FE)`
              : analysis.background.isValid ? 'No multi-set overlap' : 'Invalid background'}
          </div>
        </div>
      </div>

      <p className="text-body gv-text-muted">
        Select a count, P value or BH q value to inspect and download its genes.
        Inclusive intersections can include other sets. Exclusive regions contain only the selected sets.
      </p>

      {/* Pairwise Overlap Table */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold gv-text">Pairwise Overlap Matrix (Inclusive)</h3>
          <button
            type="button"
            onClick={onExportPairwiseCsv}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium gv-btn-secondary border rounded transition-colors gv-ring no-print"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export Pairwise CSV
          </button>
        </div>

        <div className="max-h-72 overflow-auto border gv-border rounded-md">
          <table className="w-full text-left border-collapse text-sm leading-relaxed">
            <caption className="sr-only">
              Pairwise gene set overlap metrics including shared count, Jaccard index, overlap coefficient, fold enrichment, exact hypergeometric p-value, and Benjamini-Hochberg FDR.
            </caption>
            <thead className="sticky top-0 z-10 gv-surface-alt gv-text-secondary border-b gv-border">
              <tr>
                <th scope="col" className="py-2 px-2.5 font-semibold whitespace-nowrap">Pair</th>
                <th scope="col" className="py-2 px-2.5 font-semibold text-right whitespace-nowrap">Shared</th>
                <th scope="col" className="py-2 px-2.5 font-semibold text-right whitespace-nowrap">Jaccard</th>
                <th scope="col" className="py-2 px-2.5 font-semibold text-right whitespace-nowrap">Overlap Coeff</th>
                <th scope="col" className="py-2 px-2.5 font-semibold text-right whitespace-nowrap">Expected</th>
                <th scope="col" className="py-2 px-2.5 font-semibold text-right whitespace-nowrap">Fold Enrich.</th>
                <th scope="col" className="py-2 px-2.5 font-semibold text-right whitespace-nowrap">Hypergeom p</th>
                <th scope="col" className="py-2 px-2.5 font-semibold text-right whitespace-nowrap">BH FDR (q)</th>
              </tr>
            </thead>
            <tbody className="divide-y gv-divider">
              {analysis.pairwise.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-5 text-center gv-text-muted">
                    Provide genes in at least 2 active sets to compute pairwise overlap statistics.
                  </td>
                </tr>
              ) : (
                analysis.pairwise.map((row) => {
                  const pairMask = (1 << row.indexA) | (1 << row.indexB);
                  const inspect = () => onInspectOverlap(pairMask, 'inclusive');
                  const region = `inclusive intersection of ${row.nameA} and ${row.nameB}`;
                  const sig = row.fdr !== null && row.fdr < 0.05 && row.sharedCount > 0;
                  return (
                    <tr
                      key={`${row.indexA}-${row.indexB}`}
                      className="gv-row-hover transition-colors"
                    >
                      <th scope="row" className="py-1.5 px-2.5 font-medium gv-text whitespace-nowrap">
                        <button
                          type="button"
                          onClick={inspect}
                          className="text-left hover:underline gv-accent-text gv-ring rounded"
                        >
                          <span className="font-mono font-bold">{row.letterA}</span> ({row.nameA}) ∩{' '}
                          <span className="font-mono font-bold">{row.letterB}</span> ({row.nameB})
                        </button>
                      </th>
                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-semibold gv-text">
                        <button
                          type="button"
                          onClick={inspect}
                          aria-label={`Inspect ${row.sharedCount} shared genes between ${row.nameA} and ${row.nameB}`}
                          className="inline-flex items-center justify-end px-1.5 py-0.5 rounded gv-accent-text hover:underline gv-ring"
                        >
                          {row.sharedCount.toLocaleString()}
                        </button>
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums gv-text-secondary">
                        {row.jaccard.toFixed(4)}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums gv-text-secondary">
                        {row.overlapCoeff.toFixed(4)}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums gv-text-muted">
                        {row.expectedCount?.toFixed(2) ?? '—'}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums gv-text-secondary">
                        {formatFoldEnrichment(row.foldEnrichment)}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums gv-text-secondary">
                        <InspectProbability value={row.pValue} metric="P" region={region} inspect={inspect} />
                      </td>
                      <td
                        className={`py-1.5 px-2.5 text-right font-mono tabular-nums ${
                          sig ? 'font-bold gv-accent-text' : 'gv-text-muted'
                        }`}
                      >
                        <InspectProbability value={row.fdr} metric="BH q" region={region} inspect={inspect} />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Multi-Set Exact Intersection Analysis Table */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-sm font-semibold gv-text">
              Multi-Set Exact Intersection Analysis
            </h3>
            <div
              role="group"
              aria-label="Multi-set intersection mode"
              className="inline-flex items-center p-0.5 gv-surface-alt border rounded no-print"
            >
              <button
                type="button"
                aria-pressed={multiSetMode === 'inclusive'}
                onClick={() => onChangeMultiSetMode('inclusive')}
                className={`px-2 py-0.5 text-xs font-medium rounded transition-colors ${
                  multiSetMode === 'inclusive'
                    ? 'gv-surface gv-text shadow-xs'
                    : 'gv-text-muted hover:gv-text'
                }`}
              >
                Inclusive (A ∩ B …)
              </button>
              <button
                type="button"
                aria-pressed={multiSetMode === 'exclusive'}
                onClick={() => onChangeMultiSetMode('exclusive')}
                className={`px-2 py-0.5 text-xs font-medium rounded transition-colors ${
                  multiSetMode === 'exclusive'
                    ? 'gv-surface gv-text shadow-xs'
                    : 'gv-text-muted hover:gv-text'
                }`}
              >
                Exclusive (Region Only)
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onExportMultiSetCsv}
            disabled={!analysis.background.isValid}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium gv-btn-secondary border rounded transition-colors gv-ring no-print"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export Multi-Set CSV
          </button>
        </div>

        <div className="max-h-72 overflow-auto border gv-border rounded-md">
          <table className="w-full text-left border-collapse text-sm leading-relaxed">
            <caption className="sr-only">
              Exact multi-set intersection significance table showing observed counts, expected counts under independence, fold enrichment, SuperExactTest exact probability, and BH-FDR.
            </caption>
            <thead className="sticky top-0 z-10 gv-surface-alt gv-text-secondary border-b gv-border">
              <tr>
                <th scope="col" className="py-2 px-2.5 font-semibold whitespace-nowrap">Combination</th>
                <th scope="col" className="py-2 px-2.5 font-semibold text-right whitespace-nowrap">Degree</th>
                <th scope="col" className="py-2 px-2.5 font-semibold text-right whitespace-nowrap">Observed</th>
                <th scope="col" className="py-2 px-2.5 font-semibold text-right whitespace-nowrap">Expected</th>
                <th scope="col" className="py-2 px-2.5 font-semibold text-right whitespace-nowrap">Fold Enrich.</th>
                <th scope="col" className="py-2 px-2.5 font-semibold text-right whitespace-nowrap">Exact Multi-Set p</th>
                <th scope="col" className="py-2 px-2.5 font-semibold text-right whitespace-nowrap">BH FDR (q)</th>
              </tr>
            </thead>
            <tbody className="divide-y gv-divider">
              {multiRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-5 text-center gv-text-muted">
                    {analysis.background.isValid
                      ? 'No non-empty multi-set intersections (degree ≥ 2) found for this mode.'
                      : 'A valid background is required for enrichment statistics.'}
                  </td>
                </tr>
              ) : (
                multiRows.map((row) => {
                  const inspect = () => onInspectOverlap(row.mask, multiSetMode, 'multi');
                  const region = `${multiSetMode} ${row.expression}`;
                  const sig = row.fdr < 0.05;
                  return (
                    <tr key={row.mask} className="gv-row-hover transition-colors">
                      <th scope="row" className="py-1.5 px-2.5 font-medium gv-text">
                        <button
                          type="button"
                          onClick={inspect}
                          className="text-left hover:underline gv-accent-text gv-ring rounded"
                        >
                          <span className="font-mono font-semibold">{row.expression}</span>
                          <span className="ml-2 gv-text-muted font-normal">{row.label}</span>
                        </button>
                      </th>
                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums gv-text-secondary">
                        {row.degree}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums font-semibold gv-text">
                        <button
                          type="button"
                          onClick={inspect}
                          aria-label={`Inspect ${row.observed} genes in ${region}`}
                          className="inline-flex items-center justify-end px-1.5 py-0.5 rounded gv-accent-text hover:underline gv-ring"
                        >
                          {row.observed.toLocaleString()}
                        </button>
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums gv-text-muted">
                        {row.expected < 0.01 && row.expected > 0
                          ? row.expected.toExponential(2)
                          : row.expected.toFixed(2)}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums gv-text-secondary">
                        {formatFoldEnrichment(row.foldEnrichment)}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums gv-text-secondary">
                        <InspectProbability value={row.pValue} metric="P" region={region} inspect={inspect} />
                      </td>
                      <td
                        className={`py-1.5 px-2.5 text-right font-mono tabular-nums ${
                          sig ? 'font-bold gv-accent-text' : 'gv-text-muted'
                        }`}
                      >
                        <InspectProbability value={row.fdr} metric="BH q" region={region} inspect={inspect} />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Expandable Methods & Formulas Note */}
      <div className="border gv-border rounded-md gv-surface-alt">
        <button
          type="button"
          onClick={() => setShowMethods((s) => !s)}
          aria-expanded={showMethods}
          className="w-full px-3.5 py-2 flex items-center justify-between text-xs font-semibold gv-text gv-row-hover rounded-md transition-colors gv-ring"
        >
          <span>Methods &amp; Statistical Formulas (Log-Space Exact Engine)</span>
          {showMethods ? (
            <ChevronDown className="w-4 h-4 gv-text-muted" aria-hidden="true" />
          ) : (
            <ChevronRight className="w-4 h-4 gv-text-muted" aria-hidden="true" />
          )}
        </button>

        {showMethods && (
          <div className="px-3.5 pb-3.5 pt-2 text-body gv-text-secondary space-y-2 border-t gv-border">
            <p>
              <strong>Pairwise Overlap Metrics:</strong> Jaccard Index{' '}
              <code className="font-mono gv-text">J(A,B) = |A ∩ B| / |A ∪ B|</code>; Overlap
              (Szymkiewicz–Simpson) Coefficient{' '}
              <code className="font-mono gv-text">O(A,B) = |A ∩ B| / min(|A|, |B|)</code>;
              Expected Overlap <code className="font-mono gv-text">E = |A|·|B| / N</code>;
              Fold Enrichment <code className="font-mono gv-text">FE = Observed / E</code>.
            </p>
            <p>
              <strong>Exact Pairwise Hypergeometric / One-Sided Fisher&apos;s Exact Test:</strong>{' '}
              Upper-tail enrichment probability{' '}
              <code className="font-mono gv-text">
                P(X ≥ k) = Σ<sub>x=k..min(|A|,|B|)</sub> C(|A|, x)·C(N−|A|, |B|−x) / C(N, |B|)
              </code>
              .
            </p>
            <p>
              <strong>Exact Multi-Set Intersection Probability (SuperExactTest formulation):</strong>{' '}
              For <code className="font-mono">m</code> independent sets of sizes{' '}
              <code className="font-mono">s₁,…,sₘ</code> sampled without replacement from universe{' '}
              <code className="font-mono">N</code>, expected inclusive overlap is{' '}
              <code className="font-mono gv-text">E = N · ∏(sᵢ / N)</code>. Exact{' '}
              <code className="font-mono gv-text">P(|S₁ ∩ … ∩ Sₘ| ≥ k)</code> is evaluated via
              log-space hypergeometric recursion over all feasible intersection sizes that can
              reach k. For exclusive regions, both E and the upper tail include each excluded
              set’s complement of size <code className="font-mono">N − sⱼ</code>.
              A valid background must contain the entire observed union.
            </p>
            <p>
              <strong>Numerical Stability &amp; Multiple Testing:</strong> All factorials and binomial
              coefficients are evaluated strictly in log-space using Lanczos{' '}
              <code className="font-mono">logGamma</code> / cached{' '}
              <code className="font-mono">logFactorial</code> and{' '}
              <code className="font-mono">logSumExp</code>, preventing overflow even at{' '}
              <code className="font-mono">N ≥ 50,000</code>. Benjamini–Hochberg adjustment uses{' '}
              <code className="font-mono">q<sub>(i)</sub> = min<sub>j ≥ i</sub>(min(1, p<sub>(j)</sub> · m / j))</code> for m tests
              in each family. All pairs, all inclusive subsets of at least two sets, and all
              exclusive subsets of at least two sets are adjusted separately. Zero overlaps
              count as p = 1 even when omitted from the table.
            </p>
          </div>
        )}
      </div>
    </section>
  );
};
