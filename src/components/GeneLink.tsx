import { ExternalLink } from 'lucide-react';
import type { DatabaseTarget, GeneIdentifierType, SpeciesId } from '../types';
import { buildGeneOutboundUrl, DATABASE_OPTIONS } from '../utils/links';

interface GeneLinkProps {
  gene: string;
  identifierType?: GeneIdentifierType;
  database: DatabaseTarget;
  species: SpeciesId;
  table?: boolean;
}

export function GeneLink({ gene, identifierType, database, species, table }: GeneLinkProps) {
  const href = buildGeneOutboundUrl(gene, database, species, identifierType);
  const label = DATABASE_OPTIONS.find(db => db.id === database)?.shortLabel;
  const chip = 'inline-flex items-center gap-1 px-2 py-0.5 text-sm leading-relaxed font-mono font-medium gv-surface-alt gv-text border rounded';
  if (!href) {
    return (
      <span className={table ? 'gv-text-muted' : chip}>
        {!table && <span>{gene}</span>}
        <span className="text-xs font-sans">Link unavailable</span>
      </span>
    );
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${gene} in ${label} (opens in a new tab)`}
      className={table
        ? 'inline-flex items-center gap-1 gv-accent-text hover:underline font-medium'
        : `${chip} hover:border-current hover:gv-accent-soft transition-colors gv-ring`}
    >
      <span>{table ? label : gene}</span>
      <ExternalLink className={table ? 'w-3 h-3' : 'w-2.5 h-2.5 gv-text-muted shrink-0'} aria-hidden="true" />
    </a>
  );
}
