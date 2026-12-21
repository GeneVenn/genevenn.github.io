/**
 * @module components/diagrams/SvgPatterns
 * SVG `<pattern>` definitions (diagonal hatching, cross-hatching, dots, horizontal/vertical lines)
 * overlaid on Venn/Euler regions when pattern fills are enabled so sets remain distinguishable
 * without relying solely on color (WCAG 1.4.1 & grayscale print compatibility).
 */

import React from 'react';
import type { ParsedGeneSet } from '../../types';
import { PATTERN_KINDS } from '../../utils/palettes';

interface SvgPatternsProps {
  sets: ParsedGeneSet[];
  prefix?: string;
}

export const SvgPatterns: React.FC<SvgPatternsProps> = ({ sets, prefix = 'gv-pat' }) => {
  return (
    <defs>
      {sets.map((s, idx) => {
        const kind = PATTERN_KINDS[idx % PATTERN_KINDS.length];
        const id = `${prefix}-${idx}`;
        const stroke = s.color;

        if (kind === 'diag-right') {
          return (
            <pattern
              key={id}
              id={id}
              width="10"
              height="10"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <line x1="0" y1="0" x2="0" y2="10" stroke={stroke} strokeWidth="2.2" strokeOpacity="0.55" />
            </pattern>
          );
        }
        if (kind === 'diag-left') {
          return (
            <pattern
              key={id}
              id={id}
              width="10"
              height="10"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(-45)"
            >
              <line x1="0" y1="0" x2="0" y2="10" stroke={stroke} strokeWidth="2.2" strokeOpacity="0.55" />
            </pattern>
          );
        }
        if (kind === 'dots') {
          return (
            <pattern key={id} id={id} width="10" height="10" patternUnits="userSpaceOnUse">
              <circle cx="5" cy="5" r="1.8" fill={stroke} fillOpacity="0.6" />
            </pattern>
          );
        }
        if (kind === 'crosshatch') {
          return (
            <pattern key={id} id={id} width="12" height="12" patternUnits="userSpaceOnUse">
              <path
                d="M0 6 H12 M6 0 V12"
                stroke={stroke}
                strokeWidth="1.4"
                strokeOpacity="0.48"
              />
            </pattern>
          );
        }
        if (kind === 'horizontal') {
          return (
            <pattern key={id} id={id} width="10" height="8" patternUnits="userSpaceOnUse">
              <line x1="0" y1="4" x2="10" y2="4" stroke={stroke} strokeWidth="1.8" strokeOpacity="0.52" />
            </pattern>
          );
        }
        return (
          <pattern key={id} id={id} width="8" height="10" patternUnits="userSpaceOnUse">
            <line x1="4" y1="0" x2="4" y2="10" stroke={stroke} strokeWidth="1.8" strokeOpacity="0.52" />
          </pattern>
        );
      })}
    </defs>
  );
};
