/**
 * Categorical figure palettes, WCAG 2.1 luminance/contrast calculations, alpha compositing,
 * sequential heatmap ramps, and zero-CDN system font stacks.
 *
 * Defaults to the colorblind-safe Okabe-Ito palette (`#0072B2`, `#E69F00`, `#009E73`, ...).
 * Pure and DOM-free so both React SVG components and standalone CLI/MCP SVGs share identical colors.
 */
import type { CanvasBackground, PaletteId } from '../types';

/** Named categorical palette metadata and hex swatch list. */
export interface PaletteDefinition {
  id: PaletteId;
  name: string;
  description: string;
  colors: string[];
}

export const PALETTES: Record<PaletteId, PaletteDefinition> = {
  'okabe-ito': {
    id: 'okabe-ito',
    name: 'Okabe-Ito (Colorblind-Safe)',
    description: 'Default WCAG-friendly palette distinguishable across deuteranopia, protanopia, and tritanopia.',
    colors: ['#0072B2', '#E69F00', '#009E73', '#CC79A7', '#D55E00', '#56B4E9', '#F0E442', '#332288'],
  },
  nature: {
    id: 'nature',
    name: 'Nature (NPG)',
    description: 'High-contrast journal palette inspired by Nature Publishing Group figures.',
    colors: ['#3C5488', '#E64B35', '#00A087', '#4DBBD5', '#F39B7F', '#8491B4', '#91D1C2', '#7E6148'],
  },
  cell: {
    id: 'cell',
    name: 'Cell / Lancet',
    description: 'Editorial biomedical palette balanced for vector print output.',
    colors: ['#00468B', '#ED0000', '#42B540', '#0099B4', '#925E9F', '#FDAF91', '#AD002A', '#1B1919'],
  },
  viridis: {
    id: 'viridis',
    name: 'Viridis Discrete',
    description: 'Perceptually uniform palette ordered from deep indigo to bright amber.',
    colors: ['#440154', '#3B528B', '#21918C', '#5EC962', '#FDE725', '#31688E', '#35B779', '#482878'],
  },
  pastel: {
    id: 'pastel',
    name: 'Classic Pastel',
    description: 'Soft publication tints reminiscent of the classic 2007 GeneVenn aesthetic.',
    colors: ['#3B82F6', '#F59E0B', '#10B981', '#EC4899', '#8B5CF6', '#06B6D4', '#EF4444', '#64748B'],
  },
  grayscale: {
    id: 'grayscale',
    name: 'Grayscale (Print / B&W)',
    description: 'Monochrome shades designed to pair with SVG hatch patterns for print.',
    colors: ['#1E293B', '#475569', '#64748B', '#94A3B8', '#334155', '#0F172A', '#78716C', '#52525B'],
  },
};

/** Canonical set index letters (`A`–`H`) used in expressions, legends, and keyboard labels. */
export const SET_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

/** Return the palette hex color for 0-based set `index`, falling back to Okabe-Ito. */
export function getPaletteColor(paletteId: PaletteId, index: number): string {
  const palette = PALETTES[paletteId] ?? PALETTES['okabe-ito'];
  return palette.colors[index % palette.colors.length];
}

/** Parse a 3- or 6-digit sRGB hex string into 0–255 channel values. */
export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const cleaned = hex.replace(/^#/, '').trim();
  if (cleaned.length === 3) {
    const r = parseInt(cleaned[0] + cleaned[0], 16);
    const g = parseInt(cleaned[1] + cleaned[1], 16);
    const b = parseInt(cleaned[2] + cleaned[2], 16);
    return { r: isNaN(r) ? 0 : r, g: isNaN(g) ? 0 : g, b: isNaN(b) ? 0 : b };
  }
  const full = cleaned.length === 6 ? cleaned : '0072B2';
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return { r: isNaN(r) ? 0 : r, g: isNaN(g) ? 0 : g, b: isNaN(b) ? 0 : b };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

/** WCAG 2.1 relative luminance for sRGB hex color */
export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/** WCAG 2.1 contrast ratio (1 to 21) between two sRGB hex colors */
export function getContrastRatio(hex1: string, hex2: string): number {
  const l1 = getRelativeLuminance(hex1);
  const l2 = getRelativeLuminance(hex2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Alpha-composite one or more translucent fills over a base canvas color */
export function compositeColorsOverBackground(
  fillHexes: string[],
  alpha: number,
  background: CanvasBackground
): string {
  const baseHex = background === 'dark' ? '#0F172A' : '#FFFFFF';
  let { r, g, b } = hexToRgb(baseHex);
  const a = Math.max(0, Math.min(1, alpha));
  for (const hex of fillHexes) {
    const fg = hexToRgb(hex);
    r = fg.r * a + r * (1 - a);
    g = fg.g * a + g * (1 - a);
    b = fg.b * a + b * (1 - a);
  }
  return rgbToHex(r, g, b);
}

/** Automatically choose dark or light high-contrast ink over an arbitrary background hex */
export function getAccessibleInkColor(bgHex: string): {
  ink: string;
  halo: string;
  contrast: number;
} {
  const darkInk = '#0F172A';
  const lightInk = '#F8FAFC';
  const darkRatio = getContrastRatio(bgHex, darkInk);
  const lightRatio = getContrastRatio(bgHex, lightInk);
  if (darkRatio >= lightRatio) {
    return { ink: darkInk, halo: 'rgba(255,255,255,0.85)', contrast: darkRatio };
  }
  return { ink: lightInk, halo: 'rgba(15,23,42,0.82)', contrast: lightRatio };
}

/** Interpolate Viridis-inspired accessible sequential ramp for heatmaps (0..1) */
export function getHeatmapColor(t: number, isDark: boolean): string {
  const clamped = Math.max(0, Math.min(1, t));
  const stops = isDark
    ? [
        { t: 0, hex: '#1E293B' },
        { t: 0.25, hex: '#1D4E89' },
        { t: 0.55, hex: '#0081A7' },
        { t: 0.8, hex: '#00AFB9' },
        { t: 1, hex: '#FDE725' },
      ]
    : [
        { t: 0, hex: '#F8FAFC' },
        { t: 0.25, hex: '#DBEAFE' },
        { t: 0.5, hex: '#60A5FA' },
        { t: 0.78, hex: '#1D4ED8' },
        { t: 1, hex: '#1E3A8A' },
      ];

  for (let i = 0; i < stops.length - 1; i++) {
    const s0 = stops[i];
    const s1 = stops[i + 1];
    if (clamped >= s0.t && clamped <= s1.t) {
      const f = (clamped - s0.t) / (s1.t - s0.t || 1);
      const c0 = hexToRgb(s0.hex);
      const c1 = hexToRgb(s1.hex);
      return rgbToHex(
        c0.r + (c1.r - c0.r) * f,
        c0.g + (c1.g - c0.g) * f,
        c0.b + (c1.b - c0.b) * f
      );
    }
  }
  return stops[stops.length - 1].hex;
}

export interface PatternSpec {
  id: string;
  kind: 'diag-right' | 'diag-left' | 'dots' | 'crosshatch' | 'horizontal' | 'vertical';
}

export const PATTERN_KINDS: PatternSpec['kind'][] = [
  'diag-right',
  'diag-left',
  'dots',
  'crosshatch',
  'horizontal',
  'vertical',
];

/**
 * Return a local system font stack (zero external Google Fonts / CDN requests).
 * Used in both browser SVGs and standalone CLI/MCP SVG exports.
 */
export function getFontFamilyStack(font: 'sans' | 'serif' | 'mono'): string {
  switch (font) {
    case 'serif':
      return 'ui-serif, Georgia, Cambria, "Times New Roman", Times, serif';
    case 'mono':
      return 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
    case 'sans':
    default:
      return 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  }
}
