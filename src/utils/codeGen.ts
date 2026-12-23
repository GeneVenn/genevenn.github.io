/**
 * @module utils/codeGen
 * Reproducible R (`ggVennDiagram` / `UpSetR` / `SuperExactTest`) and Python
 * (`matplotlib-venn` / `upsetplot` / `scipy.stats.hypergeom`) script generators.
 *
 * Previews are capped at 30 genes per set inline to keep generated scripts readable while
 * preserving exact background universe size `N` and escaped string literals.
 */

import type { OverlapAnalysis, VizMode } from '../types';

function escapeRString(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function escapePyString(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function previewList(genes: string[], maxItems = 40): { items: string[]; truncated: boolean } {
  if (genes.length <= maxItems) {
    return { items: genes, truncated: false };
  }
  return { items: genes.slice(0, maxItems), truncated: true };
}

/**
 * Generate reproducible R script using ggVennDiagram or UpSetR matching the active sets.
 */
export function generateRCode(
  analysis: OverlapAnalysis,
  vizMode: VizMode,
  title: string
): string {
  const lines: string[] = [
    '# Reproducible GeneVenn 2.0 Overlap Analysis Script (R)',
    `# Sets: ${analysis.sets.length} | Union: ${analysis.unionKeys.length} genes | Background N = ${analysis.background.isValid ? analysis.background.effectiveN : 'invalid'}`,
    '',
  ];

  const useUpset = vizMode === 'upset' || analysis.sets.length > 4;
  if (useUpset) {
    lines.push('# Install if needed: install.packages(c("UpSetR", "SuperExactTest"))');
    lines.push('library(UpSetR)');
    lines.push('library(SuperExactTest)');
  } else {
    lines.push('# Install if needed: install.packages(c("ggVennDiagram", "ggplot2", "SuperExactTest"))');
    lines.push('library(ggVennDiagram)');
    lines.push('library(ggplot2)');
    lines.push('library(SuperExactTest)');
  }

  lines.push('');
  lines.push('# Define input gene sets (replace truncated previews with readLines() for full lists)');
  lines.push('gene_sets <- list(');

  analysis.sets.forEach((s, idx) => {
    const { items, truncated } = previewList(s.genes, 30);
    const vec = items.map((g) => `"${escapeRString(g)}"`).join(', ');
    const comma = idx < analysis.sets.length - 1 ? ',' : '';
    const note = truncated ? ` # showing first 30 of ${s.uniqueCount} unique genes` : '';
    lines.push(`  "${escapeRString(s.name)}" = c(${vec})${comma}${note}`);
  });
  lines.push(')');
  lines.push('');

  if (useUpset) {
    lines.push('# Generate UpSet plot');
    lines.push('upset(');
    lines.push('  fromList(gene_sets),');
    lines.push(`  nsets = ${analysis.sets.length},`);
    lines.push('  order.by = "freq",');
    lines.push('  mainbar.y.label = "Intersection Size",');
    lines.push('  sets.x.label = "Set Size"');
    lines.push(')');
  } else {
    lines.push('# Generate publication-ready Venn diagram');
    lines.push('p <- ggVennDiagram(gene_sets, label_alpha = 0) +');
    lines.push('  scale_fill_gradient(low = "#F8FAFC", high = "#0072B2") +');
    lines.push(`  ggtitle("${escapeRString(title || 'Gene Set Overlap Analysis')}") +`);
    lines.push('  theme(legend.position = "right")');
    lines.push('print(p)');
    lines.push('# ggsave("genevenn_plot.svg", plot = p, width = 7, height = 5)');
  }

  lines.push('');
  if (!analysis.background.isValid) {
    lines.push('# Enrichment omitted because the background is invalid.');
    return lines.join('\n');
  }
  lines.push('# Exact multi-set intersection significance (SuperExactTest)');
  lines.push(`res <- supertest(gene_sets, n = ${analysis.background.effectiveN})`);
  lines.push('summary(res)');

  return lines.join('\n');
}

/**
 * Generate reproducible Python script using matplotlib-venn or upsetplot matching the active sets.
 */
export function generatePythonCode(
  analysis: OverlapAnalysis,
  vizMode: VizMode,
  title: string
): string {
  const lines: string[] = [
    '# Reproducible GeneVenn 2.0 Overlap Analysis Script (Python)',
    `# Sets: ${analysis.sets.length} | Union: ${analysis.unionKeys.length} genes | Background N = ${analysis.background.isValid ? analysis.background.effectiveN : 'invalid'}`,
    '',
  ];

  const useUpset = vizMode === 'upset' || analysis.sets.length > 3;
  if (useUpset) {
    lines.push('# pip install matplotlib upsetplot scipy');
    lines.push('import matplotlib.pyplot as plt');
    lines.push('from upsetplot import from_contents, UpSet');
  } else {
    lines.push('# pip install matplotlib matplotlib-venn scipy');
    lines.push('import matplotlib.pyplot as plt');
    lines.push(
      analysis.sets.length === 2
        ? 'from matplotlib_venn import venn2'
        : 'from matplotlib_venn import venn3'
    );
  }
  lines.push('from scipy.stats import hypergeom');
  lines.push('');
  lines.push('gene_sets = {');

  analysis.sets.forEach((s) => {
    const { items, truncated } = previewList(s.genes, 30);
    const vec = items.map((g) => `"${escapePyString(g)}"`).join(', ');
    const note = truncated ? `  # showing first 30 of ${s.uniqueCount} unique genes` : '';
    lines.push(`    "${escapePyString(s.name)}": {${vec}},${note}`);
  });
  lines.push('}');
  lines.push('');

  if (useUpset) {
    lines.push('data = from_contents(gene_sets)');
    lines.push('fig = plt.figure(figsize=(10, 6))');
    lines.push('UpSet(data, subset_size="count", sort_by="cardinality", show_counts=True).plot(fig=fig)');
    lines.push(`plt.suptitle("${escapePyString(title || 'Gene Set Overlap Analysis')}")`);
    lines.push('plt.savefig("genevenn_upset.svg", bbox_inches="tight")');
    lines.push('plt.show()');
  } else if (analysis.sets.length === 2) {
    lines.push('names = list(gene_sets.keys())');
    lines.push('fig, ax = plt.subplots(figsize=(7, 5))');
    lines.push('venn2([gene_sets[names[0]], gene_sets[names[1]]], set_labels=names, ax=ax)');
    lines.push(`ax.set_title("${escapePyString(title || 'Gene Set Overlap Analysis')}")`);
    lines.push('plt.savefig("genevenn_venn2.svg", bbox_inches="tight")');
    lines.push('plt.show()');
  } else {
    lines.push('names = list(gene_sets.keys())');
    lines.push('fig, ax = plt.subplots(figsize=(7, 5))');
    lines.push(
      'venn3([gene_sets[names[0]], gene_sets[names[1]], gene_sets[names[2]]], set_labels=names, ax=ax)'
    );
    lines.push(`ax.set_title("${escapePyString(title || 'Gene Set Overlap Analysis')}")`);
    lines.push('plt.savefig("genevenn_venn3.svg", bbox_inches="tight")');
    lines.push('plt.show()');
  }

  lines.push('');
  if (!analysis.background.isValid) {
    lines.push('# Enrichment omitted because the background is invalid.');
    return lines.join('\n');
  }
  lines.push(`# Pairwise exact hypergeometric upper-tail p-values (N = ${analysis.background.effectiveN})`);
  lines.push(`N = ${analysis.background.effectiveN}`);
  lines.push('names = list(gene_sets.keys())');
  lines.push('for i in range(len(names)):');
  lines.push('    for j in range(i + 1, len(names)):');
  lines.push('        A, B = gene_sets[names[i]], gene_sets[names[j]]');
  lines.push('        k = len(A & B)');
  lines.push('        pval = hypergeom.sf(k - 1, N, len(A), len(B)) if k > 0 else 1.0');
  lines.push('        print(f"{names[i]} vs {names[j]}: shared={k}, p={pval:.3e}")');

  return lines.join('\n');
}
