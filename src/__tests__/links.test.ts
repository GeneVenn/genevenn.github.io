import { describe, expect, it } from 'vitest';
import { DATABASE_OPTIONS, SPECIES_OPTIONS, buildGeneOutboundUrl } from '../utils/links';
import type { DatabaseTarget, GeneIdentifierType, SpeciesId } from '../types';

describe('Passive outbound gene lookups', () => {
  it.each([
    ['10746', 'human', 'https://www.ncbi.nlm.nih.gov/gene/10746'],
    ['22059', 'mouse', 'https://www.ncbi.nlm.nih.gov/gene/22059'],
  ] as const)('links declared Gene ID %s directly (%s)', (id, species, expected) => {
    expect(buildGeneOutboundUrl(id, 'ncbi-gene', species, 'ncbi-gene-id')).toBe(expected);
  });

  // Assert the actual decoded field, including the organism constraint, rather
  // than checking whether the identifier occurs somewhere in the URL.
  const searches: [string, GeneIdentifierType, SpeciesId, DatabaseTarget, string, string, string][] = [
    ['TP53', 'symbol', 'human', 'ncbi-gene', 'www.ncbi.nlm.nih.gov/gene/', 'term', 'TP53[Gene Name] AND "Homo sapiens"[Organism]'],
    ['Trp53', 'symbol', 'mouse', 'ncbi-gene', 'www.ncbi.nlm.nih.gov/gene/', 'term', 'Trp53[Gene Name] AND "Mus musculus"[Organism]'],
    ['Trp53', 'symbol', 'mouse', 'ncbi-nucleotide', 'www.ncbi.nlm.nih.gov/nuccore/', 'term', 'Trp53 AND "Mus musculus"[Organism]'],
    ['Trp53', 'symbol', 'mouse', 'ensembl', 'www.ensembl.org/Mus_musculus/Search/Results', 'q', 'Trp53'],
    ['Trp53', 'symbol', 'mouse', 'uniprot', 'www.uniprot.org/uniprotkb', 'query', 'gene:Trp53 AND organism_id:10090'],
    ['TP53', 'symbol', 'human', 'genecards', 'www.genecards.org/cgi-bin/carddisp.pl', 'gene', 'TP53'],
    ['TP53', 'symbol', 'human', 'hgnc', 'www.genenames.org/tools/search/', 'query', 'TP53'],
    ['10746', 'ncbi-gene-id', 'human', 'ncbi-nucleotide', 'www.ncbi.nlm.nih.gov/nuccore/', 'term', 'MAP3K2 AND "Homo sapiens"[Organism]'],
    ['10746', 'ncbi-gene-id', 'human', 'ensembl', 'www.ensembl.org/Homo_sapiens/Search/Results', 'q', 'MAP3K2'],
    ['10746', 'ncbi-gene-id', 'human', 'uniprot', 'www.uniprot.org/uniprotkb', 'query', 'gene:MAP3K2 AND organism_id:9606'],
    ['10746', 'ncbi-gene-id', 'human', 'genecards', 'www.genecards.org/cgi-bin/carddisp.pl', 'gene', 'MAP3K2'],
    ['10746', 'ncbi-gene-id', 'human', 'hgnc', 'www.genenames.org/tools/search/', 'query', 'MAP3K2'],
    ['10891', 'ncbi-gene-id', 'human', 'hgnc', 'www.genenames.org/tools/search/', 'query', 'PPARGC1A'],
  ];
  it.each(searches)('routes %s (%s, %s) to %s', (id, type, species, db, destination, key, expected) => {
    const url = new URL(buildGeneOutboundUrl(id, db, species, type)!);
    expect(url.origin + url.pathname).toBe('https://' + destination);
    if (db === 'hgnc') expect(url.hash).toMatch(/^#!\/\?/);
    const params = db === 'hgnc' ? new URLSearchParams(url.hash.split('?')[1]) : url.searchParams;
    expect(Array.from(params)).toEqual([[key, expected]]);
  });

  it.each([
    ['ENSG00000141510', 'human', 'Homo_sapiens', 'ENSG00000141510'],
    ['ENSG00000141510.18', 'human', 'Homo_sapiens', 'ENSG00000141510'],
    ['ENSMUSG00000059552', 'mouse', 'Mus_musculus', 'ENSMUSG00000059552'],
    ['ensmusg00000059552.12', 'mouse', 'Mus_musculus', 'ENSMUSG00000059552'],
  ] as const)('uses the versionless Ensembl gene record for %s', (id, species, slug, stable) => {
    const expected = `https://www.ensembl.org/${slug}/Gene/Summary?g=${stable}`;
    expect(buildGeneOutboundUrl(id, 'ensembl', species)).toBe(expected);
    expect(buildGeneOutboundUrl(id, 'ensembl', species, 'ensembl-gene-id')).toBe(expected);
    for (const db of DATABASE_OPTIONS.filter(db => db.id !== 'ensembl')) {
      expect(buildGeneOutboundUrl(id, db.id, species)).toBeNull();
    }
  });

  it.each(DATABASE_OPTIONS)('does not invent a mapping or a species for $label', ({ id }) => {
    for (const value of ['', '10746', 'ENST00000269305.9', 'ENSG00000141510.bad', 'ENSMUSG00000059552']) {
      expect(buildGeneOutboundUrl(value, id, 'human')).toBeNull();
    }
    expect(buildGeneOutboundUrl('probe-7', id, 'human', 'unknown')).toBeNull();
    expect(buildGeneOutboundUrl('10746', id, 'mouse', 'ncbi-gene-id')).toBeNull();
    expect(buildGeneOutboundUrl('10746/extra', id, 'human', 'ncbi-gene-id')).toBeNull();
    if (id !== 'ncbi-gene') {
      expect(buildGeneOutboundUrl('22059', id, 'mouse', 'ncbi-gene-id')).toBeNull();
      expect(buildGeneOutboundUrl('999999999', id, 'human', 'ncbi-gene-id')).toBeNull();
    }
  });

  it.each(SPECIES_OPTIONS)('uses only supported symbol destinations for $label', ({ id }) => {
    for (const db of DATABASE_OPTIONS) {
      const url = buildGeneOutboundUrl('TP53', db.id, id);
      if (id !== 'human' && ['hgnc', 'genecards'].includes(db.id)) {
        expect(url).toBeNull();
      } else {
        expect(new URL(url!).protocol).toBe('https:');
        expect(url).toContain('TP53');
      }
    }
  });

  it('safely encodes punctuation, spaces, and XSS payloads', () => {
    for (const sym of ['HLA-A', 'BRCA1/2', 'NKX2-1', 'GENE WITH SPACE', '<script>alert(1)</script>']) {
      for (const db of DATABASE_OPTIONS) {
        const url = buildGeneOutboundUrl(sym, db.id, 'human');
        expect(new URL(url!).protocol).toBe('https:');
        expect(url).toContain(encodeURIComponent(sym));
        expect(url).not.toMatch(/<script>| /);
      }
    }
  });
});
