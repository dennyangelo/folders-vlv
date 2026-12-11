export type PlaqueFontId =
  | 'Fraunces'
  | 'Playfair Display'
  | 'Cormorant Garamond'
  | 'Plus Jakarta Sans'
  | 'DM Sans'
  | 'Georgia';

export type WoodTextureId =
  | 'smoked-oak'
  | 'natural-oak'
  | 'dark-walnut'
  | 'ash-nordic'
  | 'travertine-stone';

export type PlankGrooveStyle = 'classic' | 'deep' | 'subtle' | 'seamless';

export type PlaqueStyleId = 'led-minimal' | 'linen-olive' | 'classic-brass';

export interface ShowroomTheme {
  /** Page & flipbook studio background */
  pageBg: string;
  /** Primary headings & UI text */
  pageText: string;
  /** Brass / gold accent highlights & active badges */
  accentColor: string;
  /** Selectable wood or stone tabletop surface texture */
  woodTexture: WoodTextureId;
  /** Selectable plank seam / V-groove style between tabletop planks */
  plankGrooveStyle: PlankGrooveStyle;
  /** Sub-plank recess / groove seam shadow color */
  plankGrooveColor: string;
  /** Tabletop wood / stone color tint */
  tableTint: string;
  /** Showroom stucco wall color behind the table */
  wallColor: string;
  /** Dark skirting / shadow reveal line behind the oak table */
  skirtingColor: string;
  /** Warm reflected showroom light color */
  lightColor: string;
  /** Curved inlaid nameplate style (minimal animated LED gradient vs classic brass) */
  plaqueStyle: PlaqueStyleId;
  /** Animated LED gradient start color (for led-minimal plaque rim, text & oak glow) */
  plaqueLedStart: string;
  /** Animated LED gradient end color (for led-minimal plaque rim, text & oak glow) */
  plaqueLedEnd: string;
  /** Curved inlaid nameplate background */
  plaqueBg: string;
  /** Curved inlaid nameplate brass bezel & inner border */
  plaqueBorder: string;
  /** Curved inlaid nameplate title text color */
  plaqueText: string;
  /** Curved inlaid nameplate subtitle text color */
  plaqueSubText: string;
  /** Display font family for headings & curved nameplate */
  plaqueFont: PlaqueFontId;
}

export interface ThemePreset {
  id: string;
  label: string;
  theme: ShowroomTheme;
}

export const WOOD_TEXTURE_OPTIONS: Array<{
  id: WoodTextureId;
  label: string;
  swatch: string;
  grainSwatch: string;
}> = [
  {
    id: 'smoked-oak',
    label: 'Gerookt Eiken',
    swatch: '#7b5534',
    grainSwatch: '#4c321b',
  },
  {
    id: 'natural-oak',
    label: 'Naturel Eiken',
    swatch: '#b88e5d',
    grainSwatch: '#866139',
  },
  {
    id: 'dark-walnut',
    label: 'Donker Walnoot',
    swatch: '#4a3122',
    grainSwatch: '#27170e',
  },
  {
    id: 'ash-nordic',
    label: 'Licht Essen',
    swatch: '#cfc1ab',
    grainSwatch: '#a9977f',
  },
  {
    id: 'travertine-stone',
    label: 'Travertin Steen',
    swatch: '#d7cab6',
    grainSwatch: '#b9aa93',
  },
];

export const PLANK_GROOVE_OPTIONS: Array<{
  id: PlankGrooveStyle;
  label: string;
}> = [
  { id: 'classic', label: 'Klassieke kier' },
  { id: 'deep', label: 'Diepe kier' },
  { id: 'subtle', label: 'Fijne haarlijn' },
  { id: 'seamless', label: 'Naadloos blad' },
];

export const PLAQUE_STYLE_OPTIONS: Array<{
  id: PlaqueStyleId;
  label: string;
}> = [
  { id: 'led-minimal', label: 'LED Gradient' },
  { id: 'linen-olive', label: 'Linnen Olijf' },
  { id: 'classic-brass', label: 'Klassiek Messing' },
];

export const LED_GRADIENT_PRESETS: Array<{
  id: string;
  label: string;
  start: string;
  end: string;
}> = [
  { id: 'sunset', label: 'Oranje–Geel', start: '#ff6600', end: '#ffbd14' },
  { id: 'emerald-gold', label: 'Smaragd–Goud', start: '#10b981', end: '#f6d365' },
  { id: 'arctic-cyan', label: 'Blauw–Cyaan', start: '#2563eb', end: '#38f9d7' },
  { id: 'coral-rose', label: 'Koraal–Roze', start: '#ff3b6b', end: '#ffb84d' },
];

export const PLAQUE_FONT_OPTIONS: Array<{ id: PlaqueFontId; label: string; cssStack: string }> = [
  { id: 'Fraunces', label: 'Fraunces (Serif)', cssStack: '"Fraunces", Georgia, serif' },
  {
    id: 'Playfair Display',
    label: 'Playfair Display',
    cssStack: '"Playfair Display", Georgia, serif',
  },
  {
    id: 'Cormorant Garamond',
    label: 'Cormorant Garamond',
    cssStack: '"Cormorant Garamond", Georgia, serif',
  },
  {
    id: 'Plus Jakarta Sans',
    label: 'Plus Jakarta Sans',
    cssStack: '"Plus Jakarta Sans", system-ui, sans-serif',
  },
  { id: 'DM Sans', label: 'DM Sans (Modern)', cssStack: '"DM Sans", system-ui, sans-serif' },
  { id: 'Georgia', label: 'Georgia (Klassiek)', cssStack: 'Georgia, serif' },
];

export function getFontCssStack(fontId: PlaqueFontId): string {
  return (
    PLAQUE_FONT_OPTIONS.find((f) => f.id === fontId)?.cssStack ?? '"Fraunces", Georgia, serif'
  );
}

export const DEFAULT_SHOWROOM_THEME: ShowroomTheme = {
  pageBg: '#f4eee1',
  pageText: '#00251b',
  accentColor: '#c6a064',
  woodTexture: 'smoked-oak',
  plankGrooveStyle: 'classic',
  plankGrooveColor: '#120a04',
  tableTint: '#f5ece2',
  wallColor: '#f3ebd4',
  skirtingColor: '#24170c',
  lightColor: '#ffe0a2',
  plaqueStyle: 'led-minimal',
  plaqueLedStart: '#ff6600',
  plaqueLedEnd: '#ffbd14',
  plaqueBg: '#0f1312',
  plaqueBorder: '#c6a064',
  plaqueText: '#faf6ee',
  plaqueSubText: '#ffcb6b',
  plaqueFont: 'Fraunces',
};

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'vlkt-warm',
    label: 'VLKT Warm',
    theme: DEFAULT_SHOWROOM_THEME,
  },
  {
    id: 'scandi-light',
    label: 'Licht Stuc',
    theme: {
      pageBg: '#f6f3ec',
      pageText: '#1e2824',
      accentColor: '#b79056',
      woodTexture: 'ash-nordic',
      plankGrooveStyle: 'subtle',
      plankGrooveColor: '#6f5f4d',
      tableTint: '#fbf7ef',
      wallColor: '#f6f1e4',
      skirtingColor: '#5c4938',
      lightColor: '#fff0cc',
      plaqueStyle: 'led-minimal',
      plaqueLedStart: '#ff6e00',
      plaqueLedEnd: '#ffc21a',
      plaqueBg: '#171918',
      plaqueBorder: '#cbb07f',
      plaqueText: '#fbf8f1',
      plaqueSubText: '#ffd175',
      plaqueFont: 'Playfair Display',
    },
  },
  {
    id: 'dark-atelier',
    label: 'Donker Atelier',
    theme: {
      pageBg: '#1c1f1d',
      pageText: '#f2ece0',
      accentColor: '#d4af6e',
      woodTexture: 'dark-walnut',
      plankGrooveStyle: 'deep',
      plankGrooveColor: '#090503',
      tableTint: '#e6d7c7',
      wallColor: '#36332d',
      skirtingColor: '#120e0a',
      lightColor: '#ffd48a',
      plaqueStyle: 'led-minimal',
      plaqueLedStart: '#ff6200',
      plaqueLedEnd: '#ffb812',
      plaqueBg: '#0d100f',
      plaqueBorder: '#d6b06c',
      plaqueText: '#fcf7ec',
      plaqueSubText: '#ffcf6e',
      plaqueFont: 'Cormorant Garamond',
    },
  },
  {
    id: 'linnengeluk',
    label: 'Linnengeluk',
    theme: {
      pageBg: '#ede6de',
      pageText: '#36422c',
      accentColor: '#556347',
      woodTexture: 'natural-oak',
      plankGrooveStyle: 'subtle',
      plankGrooveColor: '#7a6855',
      tableTint: '#f6efe6',
      wallColor: '#f0e9e0',
      skirtingColor: '#4c593f',
      lightColor: '#fff1d6',
      plaqueStyle: 'linen-olive',
      plaqueLedStart: '#ff6600',
      plaqueLedEnd: '#ffbd14',
      plaqueBg: '#556347',
      plaqueBorder: '#cbbba7',
      plaqueText: '#36422c',
      plaqueSubText: '#657258',
      plaqueFont: 'Plus Jakarta Sans',
    },
  },
];

const STORAGE_KEY = 'vlkt-showroom-theme-v1';

export function loadSavedTheme(): ShowroomTheme {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SHOWROOM_THEME;
    const parsed = JSON.parse(raw) as Partial<ShowroomTheme>;
    const merged = { ...DEFAULT_SHOWROOM_THEME, ...parsed };
    // Auto-upgrade legacy defaults to the richer deeper orange -> golden-amber LED gradient
    const sLow = merged.plaqueLedStart.toLowerCase();
    const eLow = merged.plaqueLedEnd.toLowerCase();
    if (
      (sLow === '#ff5510' && eLow === '#ffe44d') ||
      (sLow === '#ff8c0a' && eLow === '#ffda1f')
    ) {
      merged.plaqueLedStart = DEFAULT_SHOWROOM_THEME.plaqueLedStart;
      merged.plaqueLedEnd = DEFAULT_SHOWROOM_THEME.plaqueLedEnd;
    }
    return merged;
  } catch {
    return DEFAULT_SHOWROOM_THEME;
  }
}

export function saveTheme(theme: ShowroomTheme): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(theme));
  } catch {
    // ignore storage quota errors
  }
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 243, g: 235, b: 212 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function shiftHexLuminance(hex: string, factor: number): string {
  const { r, g, b } = hexToRgb(hex);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const nr = factor >= 0 ? clamp(r + (255 - r) * factor) : clamp(r * (1 + factor));
  const ng = factor >= 0 ? clamp(g + (255 - g) * factor) : clamp(g * (1 + factor));
  const nb = factor >= 0 ? clamp(b + (255 - b) * factor) : clamp(b * (1 + factor));
  return `#${nr.toString(16).padStart(2, '0')}${ng.toString(16).padStart(2, '0')}${nb.toString(16).padStart(2, '0')}`;
}

export function hexToRgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function isDarkHex(hex: string): boolean {
  const { r, g, b } = hexToRgb(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum < 0.45;
}
