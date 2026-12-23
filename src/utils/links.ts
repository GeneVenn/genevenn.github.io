/**
 * @module utils/links
 * Passive outbound lookup URL builders for external gene databases (NCBI Gene, NCBI Nucleotide,
 * Ensembl, UniProt, GeneCards, HGNC).
 *
 * URLs are strictly rendered as explicit user-clicked `<a href rel="noopener noreferrer">`
 * links; this module never initiates background network requests.
 */

import type { DatabaseTarget, GeneIdentifierType, SpeciesId } from '../types';
import rankedSignatures from '../../worked-example/ranked-signatures/ranked_signatures.tsv?raw';

// Only the published human Entrez/Symbol pairs are used, never a live lookup.
const humanSymbols = new Map(rankedSignatures.trim().split(/\r?\n/).slice(1).map(row => {
  const [id, symbol] = row.split('\t', 2);
  return [id, symbol] as const;
}));

export function geoSeriesUrl(accession: string): string {
  return `https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=${encodeURIComponent(accession)}`;
}

export interface DatabaseOption {
  id: DatabaseTarget;
  label: string;
  shortLabel: string;
  description: string;
}

export interface SpeciesOption {
  id: SpeciesId;
  label: string;
  scientificName: string;
  taxonId: number;
  ensemblSlug: string;
}

export const DATABASE_OPTIONS: DatabaseOption[] = [
  {
    id: 'ncbi-gene',
    label: 'NCBI Gene',
    shortLabel: 'NCBI Gene',
    description: 'Direct Gene ID records or organism-scoped symbol searches.',
  },
  {
    id: 'ncbi-nucleotide',
    label: 'NCBI Nucleotide (2007 Classic)',
    shortLabel: 'NCBI Nucleotide',
    description: 'Classic GeneVenn 2007 Entrez Nucleotide sequence search.',
  },
  {
    id: 'ensembl',
    label: 'Ensembl',
    shortLabel: 'Ensembl',
    description: 'Ensembl genome browser search for the selected species.',
  },
  {
    id: 'uniprot',
    label: 'UniProt',
    shortLabel: 'UniProt',
    description: 'UniProtKB protein search scoped to organism taxonomy ID.',
  },
  {
    id: 'genecards',
    label: 'GeneCards',
    shortLabel: 'GeneCards',
    description: 'GeneCards human gene compendium (best for human symbols).',
  },
  {
    id: 'hgnc',
    label: 'HGNC',
    shortLabel: 'HGNC',
    description: 'HUGO Gene Nomenclature Committee symbol lookup.',
  },
];

export const SPECIES_OPTIONS: SpeciesOption[] = [
  {
    id: 'human',
    label: 'Human',
    scientificName: 'Homo sapiens',
    taxonId: 9606,
    ensemblSlug: 'Homo_sapiens',
  },
  {
    id: 'mouse',
    label: 'Mouse',
    scientificName: 'Mus musculus',
    taxonId: 10090,
    ensemblSlug: 'Mus_musculus',
  },
  {
    id: 'rat',
    label: 'Rat',
    scientificName: 'Rattus norvegicus',
    taxonId: 10116,
    ensemblSlug: 'Rattus_norvegicus',
  },
  {
    id: 'drosophila',
    label: 'Drosophila',
    scientificName: 'Drosophila melanogaster',
    taxonId: 7227,
    ensemblSlug: 'Drosophila_melanogaster',
  },
  {
    id: 'zebrafish',
    label: 'Zebrafish',
    scientificName: 'Danio rerio',
    taxonId: 7955,
    ensemblSlug: 'Danio_rerio',
  },
  {
    id: 'yeast',
    label: 'Yeast',
    scientificName: 'Saccharomyces cerevisiae',
    taxonId: 559292,
    ensemblSlug: 'Saccharomyces_cerevisiae',
  },
];

export function getSpeciesMeta(species: SpeciesId): SpeciesOption {
  return SPECIES_OPTIONS.find((s) => s.id === species) ?? SPECIES_OPTIONS[0];
}

// Only these supported species use ENS-prefixed gene stable IDs.
const ensemblPrefixes: Partial<Record<SpeciesId, string>> = {
  human: 'ENSG', mouse: 'ENSMUSG', rat: 'ENSRNOG', zebrafish: 'ENSDARG',
};

function inferIdentifierType(value: string): GeneIdentifierType {
  // A number alone could also be a probe ID. Never guess its namespace.
  if (/^\d+$/.test(value)) return 'unknown';
  if (/^ENS[A-Z]*\d{6}/i.test(value)) return 'ensembl-gene-id';
  return 'symbol';
}

/** Return null when a lookup would require guessing a symbol or organism. */
export function buildGeneOutboundUrl(
  identifier: string,
  database: DatabaseTarget,
  species: SpeciesId,
  identifierType?: GeneIdentifierType
): string | null {
  const id = identifier.trim();
  const type = identifierType ?? inferIdentifierType(id);
  if (!id || type === 'unknown') return null;
  const sp = getSpeciesMeta(species);

  if (type === 'ensembl-gene-id') {
    const match = /^(ENS[A-Z]*G)\d{11}(?:\.\d+)?$/.exec(id.toUpperCase());
    if (!match || match[1] !== ensemblPrefixes[species] || database !== 'ensembl') return null;
    const stableId = match[0].split('.')[0];
    return `https://www.ensembl.org/${sp.ensemblSlug}/Gene/Summary?g=${stableId}`;
  }

  let symbol = id;
  if (type === 'ncbi-gene-id') {
    if (!/^[1-9]\d*$/.test(id)) return null;
    const mapped = humanSymbols.get(id);
    if (mapped && species !== 'human') return null;
    if (database === 'ncbi-gene') return `https://www.ncbi.nlm.nih.gov/gene/${id}`;
    if (!mapped) return null;
    symbol = mapped;
  }

  const encodedGene = encodeURIComponent(symbol);
  switch (database) {
    case 'ncbi-gene': {
      const term = encodeURIComponent(`${symbol}[Gene Name] AND "${sp.scientificName}"[Organism]`);
      return `https://www.ncbi.nlm.nih.gov/gene/?term=${term}`;
    }
    case 'ncbi-nucleotide': {
      const term = encodeURIComponent(`${symbol} AND "${sp.scientificName}"[Organism]`);
      return `https://www.ncbi.nlm.nih.gov/nuccore/?term=${term}`;
    }
    case 'ensembl': {
      return `https://www.ensembl.org/${sp.ensemblSlug}/Search/Results?q=${encodedGene}`;
    }
    case 'uniprot': {
      const query = encodeURIComponent(`gene:${symbol} AND organism_id:${sp.taxonId}`);
      return `https://www.uniprot.org/uniprotkb?query=${query}`;
    }
    case 'genecards': {
      if (species !== 'human') return null;
      return `https://www.genecards.org/cgi-bin/carddisp.pl?gene=${encodedGene}`;
    }
    case 'hgnc': {
      if (species !== 'human') return null;
      return `https://www.genenames.org/tools/search/#!/?query=${encodedGene}`;
    }
    default:
      return null;
  }
}
