import type { ScribbleMode } from '../../engine/ink/scribbleDetector';
import type { LassoMode } from '../../engine/ink/toolOptions';
/**
 * Global application settings, favorite pens, dock position, and feature-flag
 * store for "I Love Notes". Persisted automatically to SQLite `app_meta` so
 * preferences and CollaNote-style favorite pens stay consistent across every notebook!
 */

import { create } from 'zustand';
import { notesDb } from '../../data/db/database';
import { createId } from '../../data/models/id';
import type {
  FavoriteDockPosition,
  FavoritePenPreset,
  InkEffectId,
  PaperBackgroundId,
  PaperSizeId,
  PaperTemplateId,
  PenToolType,
  ViewMode,
} from '../../data/models/types';
import { readToolbarPlacement } from '../../ui/responsive/editorToolbar';
import type { AccentColorId, DeskToneId, ThemeMode, ToolbarPlacement } from '../../ui/theme/tokens';

const SETTINGS_KEY = 'user_settings_v2';

export const DEFAULT_FAVORITE_PENS: FavoritePenPreset[] = [
  { id: 'fav_black', label: 'Ink Black', tool: 'fountain', color: '#1A1B20', width: 2.8 },
  { id: 'fav_rose', label: 'Heart Rose', tool: 'fountain', color: '#E2556E', width: 3.2 },
  { id: 'fav_blue', label: 'Study Blue', tool: 'ballpoint', color: '#2D4B8E', width: 2.4 },
  { id: 'fav_yellow', label: 'Sunny Glow', tool: 'highlighter', color: '#FFE26A', width: 22 },
];

export interface FeatureFlags {
  isPro: boolean;
  freeMaxNotebooks: number;
  enableHandwritingOcr: boolean;
  enableMathAssist: boolean;
  enableAiAssistant: boolean;
  enableCloudSync: boolean;
}

interface PersistedSettingsPayload {
  themeMode: ThemeMode;
  accentColorId: AccentColorId;
  deskToneId: DeskToneId;
  toolbarPlacement: ToolbarPlacement;
  smartDarkMode: boolean;
  stylusOnlyMode: boolean;
  autoDetectStylus: boolean;
  leftHandedMode: boolean;
  hapticsEnabled: boolean;
  strokeSmoothingEnabled: boolean;
  stabilizerLevel: number;
  holdToSmoothEnabled: boolean;
  holdToSnapDelayMs: number;
  scribbleMode: ScribbleMode;
  scribbleRadius: number;
  lassoMode: LassoMode;
  laserWidth: number;
  laserFadeAfterLift: boolean;
  laserColor: string;
  laserDurationMs: number;
  scribbleToEraseEnabled: boolean;
  highlighterStraightAssist: boolean;
  defaultPaperSize: PaperSizeId;
  defaultTemplateId: PaperTemplateId;
  defaultPaperBackground: PaperBackgroundId;
  defaultViewMode: ViewMode;
  favoritePens: FavoritePenPreset[];
  favoriteDockPosition: FavoriteDockPosition;
  showFavoriteDock: boolean;
}

export interface SettingsState extends PersistedSettingsPayload {
  hydrated: boolean;
  featureFlags: FeatureFlags;

  hydrateSettings: () => Promise<void>;
  setThemeMode: (mode: ThemeMode) => void;
  setAccentColorId: (accent: AccentColorId) => void;
  setDeskToneId: (tone: DeskToneId) => void;
  setToolbarPlacement: (placement: ToolbarPlacement) => void;
  setSmartDarkMode: (enabled: boolean) => void;
  setStylusOnlyMode: (enabled: boolean) => void;
  setAutoDetectStylus: (enabled: boolean) => void;
  setLeftHandedMode: (enabled: boolean) => void;
  setHapticsEnabled: (enabled: boolean) => void;
  setStrokeSmoothingEnabled: (enabled: boolean) => void;
  setStabilizerLevel: (level: number) => void;
  setHoldToSmoothEnabled: (enabled: boolean) => void;
  setHoldToSnapDelayMs: (ms: number) => void;
  setScribbleMode: (value: ScribbleMode) => void;
  setScribbleRadius: (value: number) => void;
  setLassoMode: (value: LassoMode) => void;
  setLaserWidth: (value: number) => void;
  setLaserFadeAfterLift: (value: boolean) => void;
  setLaserColor: (color: string) => void;
  setLaserDurationMs: (ms: number) => void;
  setScribbleToEraseEnabled: (enabled: boolean) => void;
  setHighlighterStraightAssist: (enabled: boolean) => void;
  setDefaultPaperBackground: (bg: PaperBackgroundId) => void;
  setDefaultPaperSize: (size: PaperSizeId) => void;
  setDefaultTemplateId: (template: PaperTemplateId) => void;
  setDefaultViewMode: (mode: ViewMode) => void;
  addFavoritePen: (
    tool: PenToolType,
    color: string,
    width: number,
    label?: string,
    inkEffect?: InkEffectId,
  ) => boolean;
  removeFavoritePen: (id: string) => void;
  setFavoriteDockPosition: (pos: FavoriteDockPosition) => void;
  setShowFavoriteDock: (show: boolean) => void;
  resetToDefaults: () => void;
  updateFeatureFlags: (patch: Partial<FeatureFlags>) => void;
}

export const DEFAULT_SETTINGS_PAYLOAD: PersistedSettingsPayload = {
  themeMode: 'system',
  accentColorId: 'rose',
  deskToneId: 'linen',
  toolbarPlacement: 'fixed',
  smartDarkMode: false,
  stylusOnlyMode: false,
  autoDetectStylus: true,
  leftHandedMode: false,
  hapticsEnabled: true,
  strokeSmoothingEnabled: true,
  stabilizerLevel: 35,
  holdToSmoothEnabled: true,
  holdToSnapDelayMs: 460,
  scribbleMode: 'majority',
  scribbleRadius: 5,
  lassoMode: 'freehand',
  laserWidth: 3.4,
  laserFadeAfterLift: false,
  laserColor: '#FF2E54',
  laserDurationMs: 900,
  scribbleToEraseEnabled: true,
  highlighterStraightAssist: true,
  defaultPaperSize: 'a4',
  defaultTemplateId: 'lined',
  defaultPaperBackground: 'cream',
  defaultViewMode: 'vertical',
  favoritePens: DEFAULT_FAVORITE_PENS,
  favoriteDockPosition: 'mid-right',
  showFavoriteDock: true,
};

function extractPersisted(state: SettingsState): PersistedSettingsPayload {
  return {
    themeMode: state.themeMode,
    accentColorId: state.accentColorId,
    deskToneId: state.deskToneId,
    toolbarPlacement: state.toolbarPlacement,
    smartDarkMode: state.smartDarkMode,
    stylusOnlyMode: state.stylusOnlyMode,
    autoDetectStylus: state.autoDetectStylus,
    leftHandedMode: state.leftHandedMode,
    hapticsEnabled: state.hapticsEnabled,
    strokeSmoothingEnabled: state.strokeSmoothingEnabled,
    stabilizerLevel: state.stabilizerLevel,
    holdToSmoothEnabled: state.holdToSmoothEnabled,
    holdToSnapDelayMs: state.holdToSnapDelayMs,
    scribbleMode: state.scribbleMode,
    scribbleRadius: state.scribbleRadius,
    lassoMode: state.lassoMode,
    laserWidth: state.laserWidth,
    laserFadeAfterLift: state.laserFadeAfterLift,
    laserColor: state.laserColor,
    laserDurationMs: state.laserDurationMs,
    scribbleToEraseEnabled: state.scribbleToEraseEnabled,
    highlighterStraightAssist: state.highlighterStraightAssist,
    defaultPaperSize: state.defaultPaperSize,
    defaultTemplateId: state.defaultTemplateId,
    defaultPaperBackground: state.defaultPaperBackground,
    defaultViewMode: state.defaultViewMode,
    favoritePens: state.favoritePens,
    favoriteDockPosition: state.favoriteDockPosition,
    showFavoriteDock: state.showFavoriteDock,
  };
}

let persistTimer: ReturnType<typeof setTimeout> | null = null;
function schedulePersist(state: SettingsState): void {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    void notesDb.setSetting(SETTINGS_KEY, JSON.stringify(extractPersisted(state))).catch(() => {});
  }, 150);
  if (typeof persistTimer === 'object' && persistTimer && 'unref' in persistTimer) {
    (persistTimer as { unref: () => void }).unref();
  }
}

export const useSettingsStore = create<SettingsState>((set, get) => {
  const update = (patch: Partial<PersistedSettingsPayload>) => {
    set(patch);
    schedulePersist(get());
  };

  return {
    hydrated: false,
    themeMode: 'system',
    accentColorId: 'rose',
    deskToneId: 'linen',
    toolbarPlacement: 'fixed',
    smartDarkMode: false,
    stylusOnlyMode: false,
    autoDetectStylus: true,
    leftHandedMode: false,
    hapticsEnabled: true,
    strokeSmoothingEnabled: true,
    stabilizerLevel: 35,
    holdToSmoothEnabled: true,
    holdToSnapDelayMs: 460,
    scribbleMode: 'majority',
    scribbleRadius: 5,
    lassoMode: 'freehand',
    laserWidth: 3.4,
    laserFadeAfterLift: false,
    laserColor: '#FF2E54',
    laserDurationMs: 900,
    scribbleToEraseEnabled: true,
    highlighterStraightAssist: true,
    defaultPaperSize: 'a4',
    defaultTemplateId: 'lined',
    defaultPaperBackground: 'cream',
    defaultViewMode: 'vertical',
    favoritePens: DEFAULT_FAVORITE_PENS,
    favoriteDockPosition: 'mid-right',
    showFavoriteDock: true,
    featureFlags: {
      isPro: false,
      freeMaxNotebooks: 999,
      enableHandwritingOcr: false,
      enableMathAssist: false,
      enableAiAssistant: false,
      enableCloudSync: false,
    },

    hydrateSettings: async () => {
      if (get().hydrated) return;
      try {
        await notesDb.init();
        const raw = await notesDb.getSetting(SETTINGS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<PersistedSettingsPayload>;
          set({
            ...parsed,
            toolbarPlacement: readToolbarPlacement(parsed.toolbarPlacement),
            // Older editor toggles saved single-page view as a scroll direction.
            defaultViewMode: parsed.defaultViewMode === 'horizontal' ? 'horizontal' : 'vertical',
            favoritePens:
              Array.isArray(parsed.favoritePens)
                ? parsed.favoritePens
                : DEFAULT_FAVORITE_PENS,
            hydrated: true,
          });
          return;
        }
      } catch {
        // Ignore corrupt settings payload and keep defaults
      }
      set({ hydrated: true });
    },

    setThemeMode: (themeMode) => update({ themeMode }),
    setAccentColorId: (accentColorId) => update({ accentColorId }),
    setDeskToneId: (deskToneId) => update({ deskToneId }),
    setToolbarPlacement: (toolbarPlacement) => update({ toolbarPlacement }),
    setSmartDarkMode: (smartDarkMode) => update({ smartDarkMode }),
    setStylusOnlyMode: (stylusOnlyMode) => update({ stylusOnlyMode }),
    setAutoDetectStylus: (autoDetectStylus) => update({ autoDetectStylus }),
    setLeftHandedMode: (leftHandedMode) => update({ leftHandedMode }),
    setHapticsEnabled: (hapticsEnabled) => update({ hapticsEnabled }),
    setStrokeSmoothingEnabled: (strokeSmoothingEnabled) =>
      update({
        strokeSmoothingEnabled,
        stabilizerLevel: strokeSmoothingEnabled
          ? get().stabilizerLevel > 0
            ? get().stabilizerLevel
            : 35
          : 0,
      }),
    setStabilizerLevel: (level) => {
      const clamped = Math.max(0, Math.min(100, Math.round(level)));
      update({ stabilizerLevel: clamped, strokeSmoothingEnabled: clamped > 0 });
    },
    setHoldToSmoothEnabled: (holdToSmoothEnabled) =>
      update({
        holdToSmoothEnabled,
        holdToSnapDelayMs: holdToSmoothEnabled
          ? get().holdToSnapDelayMs > 0
            ? get().holdToSnapDelayMs
            : 460
          : 0,
      }),
    setHoldToSnapDelayMs: (ms) => {
      const clamped = ms <= 0 ? 0 : Math.max(180, Math.min(1000, Math.round(ms)));
      update({ holdToSnapDelayMs: clamped, holdToSmoothEnabled: clamped > 0 });
    },
    setScribbleMode: (scribbleMode) => update({ scribbleMode }),
    setScribbleRadius: (scribbleRadius) =>
      update({ scribbleRadius: Math.max(1, Math.min(20, scribbleRadius)) }),
    setLassoMode: (lassoMode) => update({ lassoMode }),
    setLaserWidth: (laserWidth) => update({ laserWidth: Math.max(1, Math.min(16, laserWidth)) }),
    setLaserFadeAfterLift: (laserFadeAfterLift) => update({ laserFadeAfterLift }),
    setLaserColor: (laserColor) => update({ laserColor }),
    setLaserDurationMs: (ms) =>
      update({ laserDurationMs: Math.max(400, Math.min(2000, Math.round(ms))) }),
    setScribbleToEraseEnabled: (scribbleToEraseEnabled) => update({ scribbleToEraseEnabled }),
    setHighlighterStraightAssist: (highlighterStraightAssist) =>
      update({ highlighterStraightAssist }),
    setDefaultPaperBackground: (defaultPaperBackground) => update({ defaultPaperBackground }),
    setDefaultPaperSize: (defaultPaperSize) => update({ defaultPaperSize }),
    setDefaultTemplateId: (defaultTemplateId) => update({ defaultTemplateId }),
    setDefaultViewMode: (defaultViewMode) => update({ defaultViewMode }),

    addFavoritePen: (tool, color, width, label, inkEffect = 'solid') => {
      const current = get().favoritePens;
      const normWidth = Number(width.toFixed(1));
      const normColor = color.toLowerCase();
      const normEffect: InkEffectId = inkEffect ?? 'solid';

      const alreadyExists = current.some(
        (p) =>
          p.tool === tool &&
          p.color.toLowerCase() === normColor &&
          Math.abs(p.width - normWidth) < 0.05 &&
          (p.inkEffect ?? 'solid') === normEffect,
      );
      if (alreadyExists) {
        return false;
      }

      const fxTag =
        normEffect !== 'solid' ? ` ${normEffect[0]!.toUpperCase()}${normEffect.slice(1)}` : '';
      const preset: FavoritePenPreset = {
        id: createId('fav'),
        label: label ?? `${tool[0]!.toUpperCase()}${tool.slice(1)}${fxTag} ${normWidth.toFixed(1)}`,
        tool,
        color,
        width: normWidth,
        inkEffect: normEffect,
      };
      update({ favoritePens: [preset, ...current].slice(0, 8) });
      return true;
    },

    removeFavoritePen: (id) => {
      const filtered = get().favoritePens.filter((p) => p.id !== id);
      update({ favoritePens: filtered });
    },

    setFavoriteDockPosition: (favoriteDockPosition) => update({ favoriteDockPosition }),
    setShowFavoriteDock: (showFavoriteDock) => update({ showFavoriteDock }),

    resetToDefaults: () => {
      const fresh: PersistedSettingsPayload = {
        ...DEFAULT_SETTINGS_PAYLOAD,
        favoritePens: DEFAULT_FAVORITE_PENS.map((p) => ({ ...p })),
      };
      set(fresh);
      schedulePersist(get());
    },

    updateFeatureFlags: (patch) =>
      set((state) => ({ featureFlags: { ...state.featureFlags, ...patch } })),
  };
});
