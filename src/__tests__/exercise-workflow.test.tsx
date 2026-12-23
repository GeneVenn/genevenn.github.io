// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { CFB } from 'xlsx';
import App from '../App';
import { parseGeneSetInput } from '../utils/parser';
import { computeOverlapAnalysis } from '../utils/stats';
import { buildBinaryMatrixCsv, buildMultiSetStatsCsv, buildPairwiseStatsCsv } from '../utils/export';
import type { GeneSetInput } from '../types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
const source = (file: string) => fs.readFileSync(path.resolve(__dirname, '../../worked-example', file), 'utf8');
const studies = ['GSE126296', 'GSE59363', 'GSE250122'];
const originals = studies.map(id => source(`ranked-signatures/${id}_ranked_entrez.txt`));
const background = source('step2/background_entrez.txt');
const core = ['2114','3475','3726','9132','10746','4783','8013','5116','10891','51422','81539','2040','7422'];
const lines = (text: string) => text.trim().split(/\r?\n/);
let root: Root;
function openApp(hash: string) {
  window.history.replaceState(null, '', '/subpath/' + hash);
  root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() => root.render(<App />));
}
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  window.history.replaceState(null, '', '/');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function click(selector: string, prefix = '') {
  const button = Array.from(document.querySelectorAll<HTMLButtonElement>(selector))
    .find(el => el.textContent?.trim().startsWith(prefix));
  expect(button, selector + ' ' + prefix).toBeDefined();
  act(() => button!.click());
}
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!;
const displayed = () => Array.from(dialog().querySelectorAll('a'), a => a.textContent).sort();
const cards = () => Array.from(document.querySelectorAll<HTMLTextAreaElement>('textarea[id^="genes-"]'), el => el.value);
const close = () => click('[aria-label="Close overlap gene list popup"]');
const geneLink = (container: string, identifier: string) =>
  Array.from(document.querySelectorAll<HTMLAnchorElement>(container + ' a'))
    .find(link => link.textContent === identifier)!;

function chooseTarget(selector: string, value: string) {
  const select = document.querySelector<HTMLSelectElement>(selector)!;
  act(() => {
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

it('keeps TP53 scoped to the selected organism in the symbol example', () => {
  openApp('');
  const tp53 = new URL(geneLink('#explorer', 'TP53').href);
  expect(tp53.pathname).toBe('/gene/');
  expect(tp53.searchParams.get('term')).toBe('TP53[Gene Name] AND "Homo sapiens"[Organism]');
  chooseTarget('#outbound-species-select', 'mouse');
  expect(new URL(geneLink('#explorer', 'TP53').href).searchParams.get('term'))
    .toBe('TP53[Gene Name] AND "Mus musculus"[Organism]');
});

it('uses MAP3K2 for symbol lookups and shows unavailable links without changing exercise IDs', () => {
  openApp('#example=exercise-recovery');
  chooseTarget('#outbound-db-select', 'genecards');
  const card = 'https://www.genecards.org/cgi-bin/carddisp.pl?gene=MAP3K2';
  expect(geneLink('#explorer', '10746').href).toBe(card);
  click('button[aria-label="Inspect 13 genes shared by all sets"]');
  expect(geneLink('[role="dialog"]', '10746').href).toBe(card);
  close();
  chooseTarget('#outbound-species-select', 'mouse');
  click('button[aria-label="Inspect 13 genes shared by all sets"]');
  for (const selector of ['#explorer', '[role="dialog"]']) {
    const view = document.querySelector(selector)!;
    expect(view.textContent).toContain('10746');
    expect(view.textContent).toContain('Link unavailable');
    expect(view.querySelector('a')).toBeNull();
  }
  expect(cards()).toEqual(originals.map(s => s.trim()));
});

it('restores the ranked example in a fresh app, exports distinct regions and reproduces full results from its ZIP', async () => {
  const downloads: { name: string; blob: Blob }[] = [];
  let blob: Blob;
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL(value: Blob) { blob = value; return 'blob:local'; }
    static revokeObjectURL() {}
  });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push({ name: this.download, blob });
  });
  openApp('#example=exercise-recovery');
  const record = 'https://www.ncbi.nlm.nih.gov/gene/10746';
  expect(geneLink('#explorer', '10746').href).toBe(record);
  click('#explorer button', 'Table');
  const row = Array.from(document.querySelectorAll('#explorer tbody tr'))
    .find(tr => tr.querySelector('th')?.textContent === '10746');
  expect(row?.querySelector('a')?.href).toBe(record);
  click('#explorer button', 'Chips');
  expect(downloads).toHaveLength(0);
  expect(cards()).toEqual(originals.map(s => s.trim()));
  expect(cards().map(s => new Set(lines(s)).size)).toEqual([100,100,100]);
  const bg = document.querySelector<HTMLInputElement>('#universe-size-input')!;
  expect(bg.disabled).toBe(true);
  expect(bg.value).toBe('17380');
  const counts = () => Array.from(document.querySelectorAll('#statistics table'), table =>
    Array.from(table.querySelectorAll('tbody td button[aria-label*=" genes"]'), button => Number(button.textContent)));
  expect(counts()[0]).toEqual([20, 35, 20]);
  const [a,b,c] = originals.map(lines);
  const ac = a.filter(id => c.includes(id)).sort();
  const acOnly = ac.filter(id => !b.includes(id));
  expect(ac).toHaveLength(35);
  expect(acOnly).toHaveLength(22);

  // Follow the tutorial, starting on the actual pairwise probability.
  click('button[aria-label^="Inspect inclusive intersection of GSE126296 and GSE250122, P ="]');
  expect(dialog().querySelector('h2')?.textContent).toContain('Inclusive intersection');
  expect(displayed()).toEqual(ac);
  const link = geneLink('[role="dialog"]', '10746');
  expect(link.href).toBe(record);
  expect(link.target).toBe('_blank');
  expect(link.rel).toBe('noopener noreferrer');
  click('[role="dialog"] button', 'Download .txt');
  click('[role="dialog"] button', 'Exclusive');
  expect(dialog().querySelector('h2')?.textContent).toContain('Exclusive region');
  expect(displayed()).toEqual(acOnly);
  click('[role="dialog"] button', 'Download .txt');
  expect(downloads.map(d => d.name)).toEqual(['genevenn-region-A_C_inclusive.txt','genevenn-region-A_C_exclusive.txt']);
  expect(lines(await downloads[0].blob.text()).sort()).toEqual(ac);
  expect(lines(await downloads[0].blob.text())).toContain('10746');
  expect(await downloads[0].blob.text()).not.toContain('MAP3K2');
  expect(lines(await downloads[1].blob.text()).sort()).toEqual(acOnly);
  close();
  click('#statistics button', 'Exclusive');
  expect(counts()[1].sort((a, b) => a - b)).toEqual([7, 7, 13, 22]);
  click('button[aria-label^="Inspect 22 genes in exclusive A ∩ C"]');
  expect(displayed()).toEqual(acOnly);
  close();
  click('button[aria-label="Inspect 13 genes shared by all sets"]');
  expect(displayed()).toEqual([...core].sort());
  close();

  click('header button[aria-label="Export"]');
  click('header [role="menuitem"]', 'Analysis bundle');
  expect(downloads[2].name).toBe('genevenn-analysis.zip');
  const zip = CFB.read(new Uint8Array(await downloads[2].blob.arrayBuffer()), { type: 'buffer' });
  const read = (file: string): string => {
    const entry = CFB.find(zip, '/' + file);
    expect(entry, file).toBeTruthy();
    return new TextDecoder().decode(entry.content);
  };
  const meta = JSON.parse(read('settings.json'));
  const stats = JSON.parse(read('results/statistics.json'));
  expect(meta.geneVennVersion).toBe(JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../package.json'),'utf8')).version);
  expect(meta.example.accessions).toEqual(studies);
  expect(meta.example.rule).toMatch(/top 100.*moderated limma t/);
  expect(meta.multiSetMode).toBe('exclusive');
  expect(read('README.txt')).toMatch(/Upload inputs\/background.txt/);
  expect(meta.background.mode).toBe('list');
  const customListText = read(meta.background.file);
  expect(customListText).toBe(background);
  expect(new Set(lines(customListText)).size).toBe(17380);
  const rerun = computeOverlapAnalysis(
    meta.sets.map((set: Pick<GeneSetInput,'name'|'letter'|'color'> & {file: string}, i: number) => {
      const rawText = read(set.file);
      expect(rawText).toBe(originals[i]);
      return parseGeneSetInput({ ...set, id: String(i), rawText, uploadedText: '' }, meta.hygiene);
    }),
    { ...meta.background, customListText }, meta.hygiene
  );
  expect(rerun.background.isValid).toBe(true);
  expect(rerun.background.customKeys).toEqual(new Set(lines(background)));
  expect(rerun.pairwise.map(r => r.sharedCount)).toEqual([20,35,20]);
  expect([3,5,6].map(mask => rerun.regionsByMask.get(mask)?.exclusiveCount)).toEqual([7,22,7]);
  expect(rerun.coreKeys).toEqual([...core].sort());
  expect(stats).toEqual({
    unionCount: 238, coreCount: 13, pairwise: rerun.pairwise,
    inclusive: rerun.multiSetInclusive, exclusive: rerun.multiSetExclusive,
  });
  expect(rerun.multiSetInclusive.find(row => row.mask === 7)!.pValue / 8.053661565348468e-44).toBeCloseTo(1, 9);
  expect(read('results/membership.csv')).toBe(buildBinaryMatrixCsv(rerun));
  expect(read('results/pairwise.csv')).toBe(buildPairwiseStatsCsv(rerun.pairwise,17380));
  expect(read('results/inclusive.csv')).toBe(buildMultiSetStatsCsv(rerun.multiSetInclusive,'inclusive',17380));
  expect(read('results/exclusive.csv')).toBe(buildMultiSetStatsCsv(rerun.multiSetExclusive,'exclusive',17380));
});

it('loads the threshold companion separately and restores the ranked lists through the example menu', () => {
  openApp('#example=exercise-recovery-threshold');
  expect(cards()).toEqual(studies.map(id => source(`step2/${id}_up_entrez.txt`).trim()));
  click('[aria-label="Inspect 1 gene shared by all sets"]');
  expect(displayed()).toEqual(['10891']);
  expect(geneLink('[role="dialog"]', '10891').pathname).toBe('/gene/10891');
  close();
  click('header [aria-label="Load example dataset"]');
  click('header [role="menuitem"]', 'Exercise recovery across three studies');
  expect(cards()).toEqual(originals.map(s => s.trim()));
  expect(window.location.hash).toBe('#example=exercise-recovery');
  click('header [aria-label="Tutorial and Guide"]');
  const guide = document.querySelector('#guide-exercise')!;
  for (const id of studies) expect(guide.querySelector(`a[href$="acc=${id}"]`)).toBeTruthy();
  for (const id of core) expect(guide.textContent).toContain(`(${id})`);
  expect(guide.querySelector('a[href="#example=exercise-recovery"]')).toBeTruthy();
  expect(guide.querySelector('a[href="#example=exercise-recovery-threshold"]')).toBeTruthy();
});

it('shares the short example link and restores the list background after a view change', async () => {
  openApp('#example=exercise-recovery');
  const share = async () => {
    await act(async () => {
      document.querySelector<HTMLButtonElement>('header [aria-label="Share local URL hash link"]')!.click();
    });
    return window.location.hash;
  };
  expect(await share()).toBe('#example=exercise-recovery');
  const select = document.querySelector<HTMLSelectElement>('#canvas-bg-select')!;
  act(() => {
    select.value = 'transparent';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const link = await share();
  expect(link).toMatch(/^#gv2=/);
  act(() => root.unmount());
  openApp(link);
  expect(document.querySelector<HTMLSelectElement>('#canvas-bg-select')!.value).toBe('transparent');
  expect(document.querySelector<HTMLInputElement>('#universe-size-input')!.disabled).toBe(true);
  expect(cards()).toEqual(originals.map(s => s.trim()));
});
