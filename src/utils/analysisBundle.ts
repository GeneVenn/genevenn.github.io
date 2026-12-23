import { CFB } from 'xlsx';
import type { BackgroundConfig, DatabaseTarget, GeneSetInput, HygieneOptions, OverlapAnalysis,
  RegionMode, SpeciesId, StyleOptions, VizMode } from '../types';
import type { ExampleDataset } from '../data/examples';
import { GENEVENN_VERSION } from './regionQuery';
import { buildBinaryMatrixCsv, buildMultiSetStatsCsv, buildPairwiseStatsCsv } from './export';

interface BundleOptions {
  inputs: GeneSetInput[];
  background: BackgroundConfig;
  hygiene: HygieneOptions;
  style: StyleOptions;
  vizMode: VizMode;
  multiSetMode: RegionMode;
  regionMode: RegionMode;
  database: DatabaseTarget;
  species: SpeciesId;
  example?: ExampleDataset;
}

/** Create a local ZIP with fixed paths. User-supplied labels never become filenames. */
export function buildAnalysisBundle(analysis: OverlapAnalysis, options: BundleOptions): Blob {
  const { inputs, background, example, ...settings } = options;
  const archive = CFB.utils.cfb_new();
  const encoder = new TextEncoder();
  const add = (path: string, contents: string) => {
    CFB.utils.cfb_add(archive, path, encoder.encode(contents));
  };
  const sets = inputs.map(({ name, letter, rawText, uploadedText, color, id }, i) => {
    // Preserve order, duplicates and both input sources, including lists longer than the UI preview.
    const text = [rawText, uploadedText].filter(Boolean).join('\n');
    const file = `inputs/set-${i + 1}.txt`;
    add(file, text.endsWith('\n') ? text : text + '\n');
    return { name, letter, color, file, active: analysis.sets.some(set => set.id === id) };
  });
  const N = analysis.background.effectiveN;
  const file = background.mode === 'list' ? 'inputs/background.txt' : undefined;
  if (file) add(file, background.customListText);
  const metadata = {
    geneVennVersion: GENEVENN_VERSION, sets, ...settings,
    background: { mode: background.mode, universeSize: N, file },
    example: example && { id: example.id, title: example.label, ...example.provenance },
  };
  add('settings.json', JSON.stringify(metadata, null, 2));
  add('results/membership.csv', buildBinaryMatrixCsv(analysis));
  add('results/pairwise.csv', buildPairwiseStatsCsv(analysis.pairwise, N));
  add('results/inclusive.csv', buildMultiSetStatsCsv(analysis.multiSetInclusive, 'inclusive', N));
  add('results/exclusive.csv', buildMultiSetStatsCsv(analysis.multiSetExclusive, 'exclusive', N));
  add('results/statistics.json', JSON.stringify({
    unionCount: analysis.unionKeys.length, coreCount: analysis.coreKeys.length,
    pairwise: analysis.pairwise, inclusive: analysis.multiSetInclusive, exclusive: analysis.multiSetExclusive,
  }, null, 2));

  const source = example?.provenance
    ? `\n${example.label}\nGEO studies ${example.provenance.accessions.join(', ')}.\n${example.provenance.rule}\n`
    : '';
  add('README.txt', `GeneVenn ${GENEVENN_VERSION} analysis bundle
${source}
1. Open GeneVenn and clear the input cards. Set the number of lists to ${sets.length}.
2. Use settings.json for the set order, names and Data Hygiene options.
   Paste each inputs/set-*.txt file into its corresponding card. Empty cards are inactive.
3. ${file ? 'Upload inputs/background.txt as the custom background list' : 'Clear any custom background and enter the numeric background size'} (N = ${N}).
4. Compare the Statistics tables with results/. Pairwise counts include genes in other
   sets. Inclusive intersections require the named sets. Exclusive regions exclude
   every other set. The membership matrix identifies the contributing genes.
   Each table has a separate BH correction. statistics.json retains full precision.

This archive contains the complete input data. Share it only with intended recipients.
`);
  const bytes = new Uint8Array(CFB.write(archive, { fileType: 'zip', type: 'array', compression: true }));
  return new Blob([bytes], { type: 'application/zip' });
}
