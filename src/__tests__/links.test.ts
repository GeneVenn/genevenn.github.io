import { describe, expect, it } from 'vitest';
import {
  DATABASE_OPTIONS,
  SPECIES_OPTIONS,
  buildGeneOutboundUrl,
} from '../utils/links';

describe('Passive Outbound Gene Link Suite (6 Databases × 6 Species)', () => {
  it('generates valid HTTPS URLs across all 36 database × species combinations', () => {
    for (const db of DATABASE_OPTIONS) {
      for (const sp of SPECIES_OPTIONS) {
        const url = buildGeneOutboundUrl('TP53', db.id, sp.id);
        expect(url.startsWith('https://')).toBe(true);
        expect(() => new URL(url)).not.toThrow();
        expect(url).toContain('TP53');
      }
    }
  });

  it('safely encodes special characters, slashes, spaces, and XSS payloads with encodeURIComponent', () => {
    const trickySymbols = ['HLA-A', 'BRCA1/2', 'NKX2-1', 'GENE WITH SPACE', '<script>alert(1)</script>'];
    for (const sym of trickySymbols) {
      for (const db of DATABASE_OPTIONS) {
        const url = buildGeneOutboundUrl(sym, db.id, 'human');
        expect(url.startsWith('https://')).toBe(true);
        expect(url).not.toContain('<script>');
        expect(url).not.toContain(' ');
        expect(() => new URL(url)).not.toThrow();
      }
    }
  });
});
