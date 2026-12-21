/**
 * @module utils/links
 * Passive outbound lookup URL builders for external gene databases (NCBI Gene, NCBI Nucleotide,
 * Ensembl, UniProt, GeneCards, HGNC).
 *
 * URLs are strictly rendered as explicit user-clicked `<a href rel="noopener noreferrer">`
 * links; this module never initiates background network requests.
 */

import type { DatabaseTarget, SpeciesId } from '../types';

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
    description: 'Default NCBI Gene search scoped to selected organism.',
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

/**
 * Build a passive outbound HTTPS URL for a gene symbol.
 * Always safely encodes gene identifiers via encodeURIComponent.
 * Never performs any network request — only used as an explicit user-clicked <a href>.
 */
export function buildGeneOutboundUrl(
  geneSymbol: string,
  database: DatabaseTarget,
  species: SpeciesId
): string {
  const cleaned = geneSymbol.trim();
  const encodedGene = encodeURIComponent(cleaned);
  const sp = getSpeciesMeta(species);

  switch (database) {
    case 'ncbi-gene': {
      const term = encodeURIComponent(`${cleaned}[Gene Name] AND "${sp.scientificName}"[Organism]`);
      return `https://www.ncbi.nlm.nih.gov/gene/?term=${term}`;
    }
    case 'ncbi-nucleotide': {
      const term = encodeURIComponent(`${cleaned} AND "${sp.scientificName}"[Organism]`);
      return `https://www.ncbi.nlm.nih.gov/nuccore/?term=${term}`;
    }
    case 'ensembl': {
      return `https://www.ensembl.org/${sp.ensemblSlug}/Search/Results?q=${encodedGene}`;
    }
    case 'uniprot': {
      const query = encodeURIComponent(`gene:${cleaned} AND organism_id:${sp.taxonId}`);
      return `https://www.uniprot.org/uniprotkb?query=${query}`;
    }
    case 'genecards': {
      return `https://www.genecards.org/cgi-bin/carddisp.pl?gene=${encodedGene}`;
    }
    case 'hgnc': {
      return `https://www.genenames.org/tools/search/#!/?query=${encodedGene}`;
    }
    default: {
      const term = encodeURIComponent(`${cleaned}[Gene Name] AND "${sp.scientificName}"[Organism]`);
      return `https://www.ncbi.nlm.nih.gov/gene/?term=${term}`;
    }
  }
}
