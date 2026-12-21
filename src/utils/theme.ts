/**
 * @module utils/theme
 * Workspace UI theme (`light`, `soft-paper`, `dark`, `system`) and WCAG 2.1 AA accent tokens.
 *
 * UI appearance is intentionally decoupled from Figure Export Canvas Background (`style.background`)
 * so users working in Dark or Soft Paper mode still export white-background figures suitable for
 * manuscripts unless they explicitly opt into a transparent or dark figure canvas.
 *
 * Preferences use `localStorage` wrapped in `try/catch` (zero cookies) so strict private browsing
 * or sandboxed iframes degrade gracefully to defaults.
 */

export type ThemeMode = 'light' | 'soft-paper' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'soft-paper' | 'dark';
export type AccentId = 'blue' | 'teal' | 'indigo' | 'emerald' | 'graphite';

export interface ThemeSurfaceTokens {
  canvas: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textSecondary: string;
  textMuted: string;
}

export interface AccentModeTokens {
  btnBg: string;
  btnHover: string;
  btnText: string;
  accentText: string;
  softBg: string;
  softBorder: string;
  softText: string;
  ring: string;
}

export interface AccentDefinition {
  id: AccentId;
  label: string;
  swatch: string;
  light: AccentModeTokens;
  dark: AccentModeTokens;
}

export const THEME_MODE_OPTIONS: Array<{
  id: ThemeMode;
  label: string;
  description: string;
}> = [
  { id: 'light', label: 'Default (Light)', description: 'Crisp high-contrast laboratory white' },
  { id: 'soft-paper', label: 'Soft Paper', description: 'Warm low-glare neutral tint' },
  { id: 'dark', label: 'Dark', description: 'Low-glare dark workspace' },
  { id: 'system', label: 'System', description: 'Follows OS preference' },
];

export const THEME_SURFACES: Record<ResolvedTheme, ThemeSurfaceTokens> = {
  light: {
    canvas: '#F8FAFC',
    surface: '#FFFFFF',
    surfaceAlt: '#F1F5F9',
    border: '#E2E8F0',
    text: '#0F172A',
    textSecondary: '#334155',
    textMuted: '#475569',
  },
  'soft-paper': {
    canvas: '#F5F2EB',
    surface: '#FBF9F4',
    surfaceAlt: '#EFECE3',
    border: '#DFD9CC',
    text: '#1C1917',
    textSecondary: '#3D3833',
    textMuted: '#57514A',
  },
  dark: {
    canvas: '#0B1120',
    surface: '#111827',
    surfaceAlt: '#1E293B',
    border: '#1F2937',
    text: '#F8FAFC',
    textSecondary: '#CBD5E1',
    textMuted: '#94A3B8',
  },
};

/**
 * Curated WCAG 2.1 AA compliant UI accent palettes (>= 4.5:1 text/button contrast
 * verified across Default Light, Soft Paper, and Dark modes).
 */
export const ACCENT_PALETTES: AccentDefinition[] = [
  {
    id: 'blue',
    label: 'GeneVenn Blue',
    swatch: '#1D4ED8',
    light: {
      btnBg: '#1D4ED8',
      btnHover: '#1E40AF',
      btnText: '#FFFFFF',
      accentText: '#1D4ED8',
      softBg: '#EFF6FF',
      softBorder: '#BFDBFE',
      softText: '#1E3A8A',
      ring: '#1D4ED8',
    },
    dark: {
      btnBg: '#2563EB',
      btnHover: '#1D4ED8',
      btnText: '#FFFFFF',
      accentText: '#60A5FA',
      softBg: '#172554',
      softBorder: '#1D4ED8',
      softText: '#DBEAFE',
      ring: '#60A5FA',
    },
  },
  {
    id: 'teal',
    label: 'Biotech Teal',
    swatch: '#0F766E',
    light: {
      btnBg: '#0F766E',
      btnHover: '#115E59',
      btnText: '#FFFFFF',
      accentText: '#0F766E',
      softBg: '#F0FDFA',
      softBorder: '#99F6E4',
      softText: '#134E4A',
      ring: '#0F766E',
    },
    dark: {
      btnBg: '#0F766E',
      btnHover: '#115E59',
      btnText: '#FFFFFF',
      accentText: '#2DD4BF',
      softBg: '#134E4A',
      softBorder: '#0F766E',
      softText: '#CCFBF1',
      ring: '#2DD4BF',
    },
  },
  {
    id: 'indigo',
    label: 'Editorial Indigo',
    swatch: '#4338CA',
    light: {
      btnBg: '#4338CA',
      btnHover: '#3730A3',
      btnText: '#FFFFFF',
      accentText: '#4338CA',
      softBg: '#EEF2FF',
      softBorder: '#C7D2FE',
      softText: '#312E81',
      ring: '#4338CA',
    },
    dark: {
      btnBg: '#4338CA',
      btnHover: '#3730A3',
      btnText: '#FFFFFF',
      accentText: '#A5B4FC',
      softBg: '#1E1B4B',
      softBorder: '#4338CA',
      softText: '#E0E7FF',
      ring: '#A5B4FC',
    },
  },
  {
    id: 'emerald',
    label: 'Forest Emerald',
    swatch: '#047857',
    light: {
      btnBg: '#047857',
      btnHover: '#065F46',
      btnText: '#FFFFFF',
      accentText: '#047857',
      softBg: '#ECFDF5',
      softBorder: '#A7F3D0',
      softText: '#064E3B',
      ring: '#047857',
    },
    dark: {
      btnBg: '#047857',
      btnHover: '#065F46',
      btnText: '#FFFFFF',
      accentText: '#34D399',
      softBg: '#064E3B',
      softBorder: '#047857',
      softText: '#D1FAE5',
      ring: '#34D399',
    },
  },
  {
    id: 'graphite',
    label: 'Graphite Mono',
    swatch: '#1E293B',
    light: {
      btnBg: '#1E293B',
      btnHover: '#0F172A',
      btnText: '#FFFFFF',
      accentText: '#1E293B',
      softBg: '#F1F5F9',
      softBorder: '#CBD5E1',
      softText: '#0F172A',
      ring: '#1E293B',
    },
    dark: {
      btnBg: '#E2E8F0',
      btnHover: '#F8FAFC',
      btnText: '#0F172A',
      accentText: '#E2E8F0',
      softBg: '#1E293B',
      softBorder: '#64748B',
      softText: '#F8FAFC',
      ring: '#E2E8F0',
    },
  },
];

const THEME_STORAGE_KEY = 'genevenn_ui_theme_v2';
const ACCENT_STORAGE_KEY = 'genevenn_ui_accent_v2';

export function resolveThemeMode(mode: ThemeMode, systemPrefersDark: boolean): ResolvedTheme {
  if (mode === 'system') {
    return systemPrefersDark ? 'dark' : 'light';
  }
  return mode;
}

export function applyThemeToDocument(resolvedTheme: ResolvedTheme, accent: AccentId): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', resolvedTheme);
  root.setAttribute('data-accent', accent);
  if (resolvedTheme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

export function readStoredThemeMode(): ThemeMode {
  try {
    const val = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (val === 'light' || val === 'soft-paper' || val === 'dark' || val === 'system') {
      return val;
    }
  } catch {
    // Ignore storage restriction
  }
  return 'light';
}

export function readStoredAccent(): AccentId {
  try {
    const val = window.localStorage.getItem(ACCENT_STORAGE_KEY);
    if (
      val === 'blue' ||
      val === 'teal' ||
      val === 'indigo' ||
      val === 'emerald' ||
      val === 'graphite'
    ) {
      return val;
    }
  } catch {
    // Ignore storage restriction
  }
  return 'blue';
}

export function persistThemePreferences(mode: ThemeMode, accent: AccentId): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, mode);
    window.localStorage.setItem(ACCENT_STORAGE_KEY, accent);
  } catch {
    // Ignore storage restriction
  }
}
