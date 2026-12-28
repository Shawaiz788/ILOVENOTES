/**
 * Design system tokens for "I Love Notes".
 * Follows the 8-point grid, 60/30/10 color balance, max 4 typography sizes / 2 weights,
 * soft tinted shadows, and 44pt minimum touch targets.
 */

import { Platform, type ViewStyle } from 'react-native';
import type { CoverStyleId, PaperBackgroundId } from '../../data/models/types';

export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';
export type AccentColorId = 'rose' | 'sage' | 'cobalt' | 'plum' | 'amber' | 'graphite';
export type DeskToneId = 'linen' | 'slate' | 'sand';
export type ToolbarPlacement = 'fixed' | 'collapsible' | 'floating';

export interface AccentPreset {
  id: AccentColorId;
  label: string;
  light: {
    accent: string;
    accentPressed: string;
    accentSoft: string;
    accentBorder: string;
  };
  dark: {
    accent: string;
    accentPressed: string;
    accentSoft: string;
    accentBorder: string;
  };
}

export const ACCENT_PRESETS: Record<AccentColorId, AccentPreset> = {
  rose: {
    id: 'rose',
    label: 'Heart Rose',
    light: {
      accent: '#E2556E',
      accentPressed: '#C9415A',
      accentSoft: 'rgba(226, 85, 110, 0.08)',
      accentBorder: 'rgba(226, 85, 110, 0.22)',
    },
    dark: {
      accent: '#F06E85',
      accentPressed: '#DC576F',
      accentSoft: 'rgba(240, 110, 133, 0.14)',
      accentBorder: 'rgba(240, 110, 133, 0.30)',
    },
  },
  sage: {
    id: 'sage',
    label: 'Botanical Sage',
    light: {
      accent: '#3E7D63',
      accentPressed: '#31654F',
      accentSoft: 'rgba(62, 125, 99, 0.09)',
      accentBorder: 'rgba(62, 125, 99, 0.24)',
    },
    dark: {
      accent: '#59A686',
      accentPressed: '#488F71',
      accentSoft: 'rgba(89, 166, 134, 0.15)',
      accentBorder: 'rgba(89, 166, 134, 0.32)',
    },
  },
  cobalt: {
    id: 'cobalt',
    label: 'Fountain Cobalt',
    light: {
      accent: '#3B6CC9',
      accentPressed: '#2F59AA',
      accentSoft: 'rgba(59, 108, 201, 0.09)',
      accentBorder: 'rgba(59, 108, 201, 0.24)',
    },
    dark: {
      accent: '#6393EB',
      accentPressed: '#4E7ED8',
      accentSoft: 'rgba(99, 147, 235, 0.15)',
      accentBorder: 'rgba(99, 147, 235, 0.32)',
    },
  },
  plum: {
    id: 'plum',
    label: 'Studio Plum',
    light: {
      accent: '#7D5BA6',
      accentPressed: '#66488A',
      accentSoft: 'rgba(125, 91, 166, 0.09)',
      accentBorder: 'rgba(125, 91, 166, 0.24)',
    },
    dark: {
      accent: '#A381CE',
      accentPressed: '#8F6DBA',
      accentSoft: 'rgba(163, 129, 206, 0.15)',
      accentBorder: 'rgba(163, 129, 206, 0.32)',
    },
  },
  amber: {
    id: 'amber',
    label: 'Warm Amber',
    light: {
      accent: '#C67B22',
      accentPressed: '#A86518',
      accentSoft: 'rgba(198, 123, 34, 0.10)',
      accentBorder: 'rgba(198, 123, 34, 0.25)',
    },
    dark: {
      accent: '#E39B45',
      accentPressed: '#CD8631',
      accentSoft: 'rgba(227, 155, 69, 0.15)',
      accentBorder: 'rgba(227, 155, 69, 0.32)',
    },
  },
  graphite: {
    id: 'graphite',
    label: 'Ink Graphite',
    light: {
      accent: '#3C4252',
      accentPressed: '#2B303C',
      accentSoft: 'rgba(60, 66, 82, 0.09)',
      accentBorder: 'rgba(60, 66, 82, 0.22)',
    },
    dark: {
      accent: '#98A2B8',
      accentPressed: '#818CA3',
      accentSoft: 'rgba(152, 162, 184, 0.16)',
      accentBorder: 'rgba(152, 162, 184, 0.32)',
    },
  },
};

export interface DeskTonePreset {
  id: DeskToneId;
  label: string;
  lightBg: string;
  darkBg: string;
}

export const DESK_TONES: Record<DeskToneId, DeskTonePreset> = {
  linen: {
    id: 'linen',
    label: 'Warm Linen',
    lightBg: '#ECE8DF',
    darkBg: '#111318',
  },
  slate: {
    id: 'slate',
    label: 'Cool Slate',
    lightBg: '#E4E8EE',
    darkBg: '#0F131A',
  },
  sand: {
    id: 'sand',
    label: 'Soft Sand',
    lightBg: '#F0E6D8',
    darkBg: '#171411',
  },
};

/** 8-point grid spacing scale (strictly multiples of 4 / 8) */
export const spacing = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
  xxxl: 64,
} as const;

export const radii = {
  xs: 6,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  pill: 9999,
} as const;

export const touchTarget = {
  minSize: 44,
} as const;

/**
 * Typography: strictly 4 sizes & 2 weights for effortless visual hierarchy.
 * Hierarchy is reinforced via size, weight, and ink opacity (100% / 80% / 64%).
 */
export const typography = {
  fontFamily: {
    sans: Platform.select({
      ios: 'System',
      android: 'Roboto',
      default: 'System',
    }) as string,
    mono: Platform.select({
      ios: 'Menlo',
      android: 'monospace',
      default: 'monospace',
    }) as string,
  },
  size: {
    display: 28,
    heading: 18,
    body: 15,
    caption: 12,
  },
  lineHeight: {
    display: 34,
    heading: 24,
    body: 22,
    caption: 16,
  },
  weight: {
    regular: '400' as const,
    semibold: '600' as const,
  },
} as const;

export interface ThemePalette {
  mode: ResolvedTheme;
  /** 60% Neutral base surfaces */
  bgCanvas: string;
  bgSurface: string;
  bgElevated: string;
  bgSidebar: string;
  bgSubtle: string;
  bgOverlay: string;

  /** 30% Complementary ink text & borders (with opacity hierarchy) */
  textPrimary: string; // 100%
  textBody: string; // 80%
  textSecondary: string; // 64%
  textMuted: string; // 45%
  textOnAccent: string;

  border: string;
  borderSubtle: string;

  /** 10% Brand heart accent */
  accent: string;
  accentPressed: string;
  accentSoft: string; // ~7% opacity tint for secondary buttons & active rows
  accentBorder: string; // ~18% opacity border

  /** Semantic states (used sparingly) */
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;

  /** Shadow tint */
  shadowColor: string;
  accentShadowColor: string;
}

export const lightPalette: ThemePalette = {
  mode: 'light',
  bgCanvas: '#F7F5F0',
  bgSurface: '#FFFFFF',
  bgElevated: '#FFFFFF',
  bgSidebar: '#F1EEE7',
  bgSubtle: '#ECE8DF',
  bgOverlay: 'rgba(26, 27, 32, 0.36)',

  textPrimary: '#1A1B20',
  textBody: 'rgba(26, 27, 32, 0.80)',
  textSecondary: 'rgba(26, 27, 32, 0.62)',
  textMuted: 'rgba(26, 27, 32, 0.42)',
  textOnAccent: '#FFFFFF',

  border: 'rgba(26, 27, 32, 0.11)',
  borderSubtle: 'rgba(26, 27, 32, 0.06)',

  accent: '#E2556E',
  accentPressed: '#C9415A',
  accentSoft: 'rgba(226, 85, 110, 0.08)',
  accentBorder: 'rgba(226, 85, 110, 0.22)',

  success: '#2A9361',
  successSoft: 'rgba(42, 147, 97, 0.10)',
  warning: '#C97B23',
  warningSoft: 'rgba(201, 123, 35, 0.12)',
  danger: '#D43B4B',
  dangerSoft: 'rgba(212, 59, 75, 0.10)',

  shadowColor: '#2E2620',
  accentShadowColor: '#E2556E',
};

export const darkPalette: ThemePalette = {
  mode: 'dark',
  bgCanvas: '#131419',
  bgSurface: '#1B1D24',
  bgElevated: '#232630',
  bgSidebar: '#171920',
  bgSubtle: '#262934',
  bgOverlay: 'rgba(0, 0, 0, 0.58)',

  textPrimary: '#F5F3EE',
  textBody: 'rgba(245, 243, 238, 0.82)',
  textSecondary: 'rgba(245, 243, 238, 0.62)',
  textMuted: 'rgba(245, 243, 238, 0.40)',
  textOnAccent: '#FFFFFF',

  border: 'rgba(245, 243, 238, 0.12)',
  borderSubtle: 'rgba(245, 243, 238, 0.06)',

  accent: '#F06E85',
  accentPressed: '#DC576F',
  accentSoft: 'rgba(240, 110, 133, 0.14)',
  accentBorder: 'rgba(240, 110, 133, 0.30)',

  success: '#46BA82',
  successSoft: 'rgba(70, 186, 130, 0.14)',
  warning: '#E59F47',
  warningSoft: 'rgba(229, 159, 71, 0.14)',
  danger: '#EC5E6D',
  dangerSoft: 'rgba(236, 94, 109, 0.14)',

  shadowColor: '#000000',
  accentShadowColor: '#F06E85',
};

/**
 * Builds a complete, accessible ThemePalette combining the resolved light/dark
 * mode with one of the curated accent color presets.
 */
export function buildThemePalette(
  resolvedTheme: ResolvedTheme,
  accentId: AccentColorId = 'rose',
): ThemePalette {
  const base = resolvedTheme === 'dark' ? darkPalette : lightPalette;
  const preset = ACCENT_PRESETS[accentId] ?? ACCENT_PRESETS.rose;
  const colors = resolvedTheme === 'dark' ? preset.dark : preset.light;
  return {
    ...base,
    accent: colors.accent,
    accentPressed: colors.accentPressed,
    accentSoft: colors.accentSoft,
    accentBorder: colors.accentBorder,
    accentShadowColor: colors.accent,
  };
}

/** Soft tinted elevation styles (never harsh pure-black drops on light surfaces) */
export function createSoftShadow(
  palette: ThemePalette,
  level: 'sm' | 'md' | 'lg' | 'accent' = 'md',
): ViewStyle {
  const isDark = palette.mode === 'dark';
  if (level === 'accent') {
    return Platform.select<ViewStyle>({
      ios: {
        shadowColor: palette.accentShadowColor,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: isDark ? 0.35 : 0.24,
        shadowRadius: 14,
      },
      android: { elevation: 4 },
      default: {
        shadowColor: palette.accentShadowColor,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.24,
        shadowRadius: 14,
      },
    })!;
  }

  const config = {
    sm: { height: 2, radius: 8, opacity: isDark ? 0.28 : 0.06, elevation: 2 },
    md: { height: 6, radius: 16, opacity: isDark ? 0.38 : 0.08, elevation: 4 },
    lg: { height: 12, radius: 28, opacity: isDark ? 0.48 : 0.12, elevation: 8 },
  }[level];

  return Platform.select<ViewStyle>({
    ios: {
      shadowColor: palette.shadowColor,
      shadowOffset: { width: 0, height: config.height },
      shadowOpacity: config.opacity,
      shadowRadius: config.radius,
    },
    android: { elevation: config.elevation },
    default: {
      shadowColor: palette.shadowColor,
      shadowOffset: { width: 0, height: config.height },
      shadowOpacity: config.opacity,
      shadowRadius: config.radius,
    },
  })!;
}

/** Paper theme definitions used by both the Skia canvas and the PDF exporter */
export interface PaperPalette {
  id: PaperBackgroundId;
  label: string;
  fill: string;
  borderColor: string;
  lineColor: string;
  dotColor: string;
  marginColor: string;
  defaultInk: string;
}

export const PAPER_PALETTES: Record<PaperBackgroundId, PaperPalette> = {
  white: {
    id: 'white',
    label: 'Crisp White',
    fill: '#FFFFFF',
    borderColor: '#D9DDE5',
    lineColor: '#E2E9F2',
    dotColor: '#B5C2D4',
    marginColor: '#F0B6C0',
    defaultInk: '#1A1B20',
  },
  cream: {
    id: 'cream',
    label: 'Warm Cream',
    fill: '#FCF9F2',
    borderColor: '#E1D9C8',
    lineColor: '#E7DFCE',
    dotColor: '#C5B89E',
    marginColor: '#E6B0B8',
    defaultInk: '#25211E',
  },
  dark: {
    id: 'dark',
    label: 'Dark Paper',
    fill: '#1C1F26',
    borderColor: '#303545',
    lineColor: '#2D3241',
    dotColor: '#484F66',
    marginColor: '#6E3F4D',
    defaultInk: '#F4F2EC',
  },
};

export interface NotebookCoverTheme {
  id: CoverStyleId;
  label: string;
  primary: string;
  spine: string;
  band: string;
  accent: string;
  textColor: string;
}

export const NOTEBOOK_COVERS: Record<CoverStyleId, NotebookCoverTheme> = {
  rose_quartz: {
    id: 'rose_quartz',
    label: 'Rose Quartz',
    primary: '#E86A80',
    spine: '#C84B62',
    band: '#FCE4E9',
    accent: '#FFFFFF',
    textColor: '#FFFFFF',
  },
  sage_botanical: {
    id: 'sage_botanical',
    label: 'Sage Botanical',
    primary: '#4E8C72',
    spine: '#396E58',
    band: '#DCEFE6',
    accent: '#F7FAF8',
    textColor: '#FFFFFF',
  },
  midnight_ink: {
    id: 'midnight_ink',
    label: 'Midnight Ink',
    primary: '#2A3854',
    spine: '#1C263B',
    band: '#D5E0F2',
    accent: '#F4C983',
    textColor: '#FFFFFF',
  },
  terracotta_clay: {
    id: 'terracotta_clay',
    label: 'Terracotta',
    primary: '#C96D4B',
    spine: '#A55132',
    band: '#F8E3D9',
    accent: '#FFF6F0',
    textColor: '#FFFFFF',
  },
  lavender_mist: {
    id: 'lavender_mist',
    label: 'Lavender',
    primary: '#7D6BA8',
    spine: '#604F8A',
    band: '#EAE4F7',
    accent: '#FFFFFF',
    textColor: '#FFFFFF',
  },
  honey_linen: {
    id: 'honey_linen',
    label: 'Honey Linen',
    primary: '#D49A3F',
    spine: '#B17B26',
    band: '#FDF0D5',
    accent: '#FFFDF7',
    textColor: '#FFFFFF',
  },
  classic_kraft: {
    id: 'classic_kraft',
    label: 'Classic Kraft',
    primary: '#A3835D',
    spine: '#826543',
    band: '#F2E7D8',
    accent: '#FAF4EC',
    textColor: '#FFFFFF',
  },
  deep_slate: {
    id: 'deep_slate',
    label: 'Deep Slate',
    primary: '#3B404E',
    spine: '#282C37',
    band: '#E2E5ED',
    accent: '#F06E85',
    textColor: '#FFFFFF',
  },
};

export const FOLDER_COLORS = [
  { id: 'rose', label: 'Rose', color: '#E2556E', soft: '#FCE8EC' },
  { id: 'sage', label: 'Sage', color: '#4E8C72', soft: '#E4F3EC' },
  { id: 'cobalt', label: 'Cobalt', color: '#3F6FC2', soft: '#E6EFFC' },
  { id: 'amber', label: 'Amber', color: '#D48A29', soft: '#FDF1DF' },
  { id: 'plum', label: 'Plum', color: '#8364AD', soft: '#EFE9F8' },
  { id: 'teal', label: 'Teal', color: '#2F8F9D', soft: '#E2F4F6' },
  { id: 'terracotta', label: 'Clay', color: '#C96D4B', soft: '#FAEBE4' },
  { id: 'slate', label: 'Slate', color: '#5D6577', soft: '#ECEEF3' },
] as const;

export const PEN_COLOR_SWATCHES = [
  '#1A1B20', // Ink Black
  '#2D4B8E', // Fountain Blue
  '#E2556E', // Heart Rose
  '#2A875C', // Botanical Green
  '#D47A20', // Warm Ochre
  '#7A56B3', // Violet Ink
  '#C93B3B', // Crimson Red
  '#F5F4F0', // Chalk White (for Dark Paper)
] as const;

export const HIGHLIGHTER_SWATCHES = [
  '#FFE26A', // Classic Sunny Yellow
  '#FFB3C6', // Soft Rose Pink
  '#A5F0C5', // Mint Leaf
  '#A6D8FF', // Sky Blue
  '#D9B8FF', // Soft Lavender
  '#FFD09B', // Peach
] as const;
