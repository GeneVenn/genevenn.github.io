// Vite embeds the source files at build time. The CLI and Node verification
// scripts can still import the original examples without a browser asset loader.
import sprint from '../../worked-example/ranked-signatures/GSE126296_ranked_entrez.txt?raw';
import ngt from '../../worked-example/ranked-signatures/GSE59363_ranked_entrez.txt?raw';
import untrained from '../../worked-example/ranked-signatures/GSE250122_ranked_entrez.txt?raw';
import sprintUp from '../../worked-example/step2/GSE126296_up_entrez.txt?raw';
import ngtUp from '../../worked-example/step2/GSE59363_up_entrez.txt?raw';
import untrainedUp from '../../worked-example/step2/GSE250122_up_entrez.txt?raw';
import background from '../../worked-example/step2/background_entrez.txt?raw';
import type { BackgroundConfig, GeneSetInput } from '../types';
import { EXAMPLE_DATASETS, type ExampleDataset } from './examples';

export const studies = ['GSE126296', 'GSE59363', 'GSE250122'];
export const rankingRule = 'Exploratory ranked signatures. In each study, keep positive recovery-minus-baseline log₂ fold changes and take the top 100 genes by descending moderated limma t statistic. Break ties by ascending Entrez Gene ID. No significance cutoff applies.';
export const thresholdRule = 'Threshold-based companion. Require within-study BH-adjusted P ≤ 0.05 and log₂ fold change ≥ log₂(1.5).';

function exerciseDataset(id: string, label: string, rule: string, lists: string[]): ExampleDataset {
  return {
    id, label, title: label, recommendedViz: 'venn', identifierType: 'ncbi-gene-id',
    description: rule === rankingRule
      ? 'Exploratory top 100 ranked genes per study, with a shared 17,380-gene background.'
      : thresholdRule,
    universeSize: 17380,
    backgroundList: background,
    provenance: { accessions: studies, rule },
    sets: lists.map((text, i) => ({ name: studies[i], genes: text.trim().split(/\r?\n/) })),
  };
}

export const exercise = exerciseDataset('exercise-recovery', 'Exercise recovery across three studies',
  rankingRule, [sprint, ngt, untrained]);
export const companion = exerciseDataset('exercise-recovery-threshold', 'Exercise recovery by significance threshold',
  thresholdRule, [sprintUp, ngtUp, untrainedUp]);
export const menuExamples = [...EXAMPLE_DATASETS, exercise];
const linkedExamples = [...menuExamples, companion];

export function exampleHash(example: ExampleDataset): string {
  return `#example=${example.id}`;
}

export function exampleFromHash(hash: string) {
  return linkedExamples.find(example => exampleHash(example) === hash);
}

export function exampleBackground(example: ExampleDataset): BackgroundConfig {
  return example.backgroundList
    ? { mode: 'list', universeSize: example.universeSize, customListText: example.backgroundList, customFileName: 'background_entrez.txt' }
    : { mode: 'size', universeSize: example.universeSize, customListText: '' };
}

// Renaming a set or changing the background doesn't change its identifiers.
export function matchingExerciseLists(inputs: GeneSetInput[]) {
  return [exercise, companion].find(ex => inputs.length === ex.sets.length &&
    ex.sets.every((set, i) => !inputs[i].uploadedText &&
      inputs[i].rawText === set.genes.join('\n')));
}

// Never describe edited inputs as the published signatures.
export function matchingExercise(inputs: GeneSetInput[], bg: BackgroundConfig) {
  if (bg.mode !== 'list' || bg.customListText !== background) return undefined;
  const example = matchingExerciseLists(inputs);
  return example?.sets.every((set, i) => inputs[i].name === set.name) ? example : undefined;
}
