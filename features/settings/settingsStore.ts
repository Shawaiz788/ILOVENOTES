/**
 * Global application settings and feature-flag store for "I Love Notes".
 * Keeps Free/Pro limits and future Phase 2–5 capabilities centralized behind
 * a single typed module.
 */

import { create } from 'zustand';
import type { PaperBackgroundId, PaperSizeId, PaperTemplateId, ViewMode } from '../../data/models/types';
import type { ThemeMode } from '../../ui/theme/tokens';

export interface FeatureFlags {
  /** Free tier placeholder limits — monetization hooks in cleanly here */
  isPro: boolean;
  freeMaxNotebooks: number;
  /** Phase 3–5 staged feature flags */
  enableHandwritingOcr: boolean;
  enableMathAssist: boolean;
  enableAiAssistant: boolean;
  enableCloudSync: boolean;
}

export interface SettingsState {
  themeMode: ThemeMode;
  stylusOnlyMode: boolean;
  autoDetectStylus: boolean;
  leftHandedMode: boolean;
  hapticsEnabled: boolean;
  highlighterStraightAssist: boolean;
  defaultPaperSize: PaperSizeId;
  defaultTemplateId: PaperTemplateId;
  defaultPaperBackground: PaperBackgroundId;
  defaultViewMode: ViewMode;
  featureFlags: FeatureFlags;

  setThemeMode: (mode: ThemeMode) => void;
  setStylusOnlyMode: (enabled: boolean) => void;
  setAutoDetectStylus: (enabled: boolean) => void;
  setLeftHandedMode: (enabled: boolean) => void;
  setHapticsEnabled: (enabled: boolean) => void;
  setHighlighterStraightAssist: (enabled: boolean) => void;
  setDefaultPaperBackground: (bg: PaperBackgroundId) => void;
  setDefaultPaperSize: (size: PaperSizeId) => void;
  setDefaultTemplateId: (template: PaperTemplateId) => void;
  setDefaultViewMode: (mode: ViewMode) => void;
  updateFeatureFlags: (patch: Partial<FeatureFlags>) => void;
}

export const useSettingsStore = create<SettingsState>((set) => ({
  themeMode: 'system',
  stylusOnlyMode: false,
  autoDetectStylus: true,
  leftHandedMode: false,
  hapticsEnabled: true,
  highlighterStraightAssist: true,
  defaultPaperSize: 'a4',
  defaultTemplateId: 'lined',
  defaultPaperBackground: 'cream',
  defaultViewMode: 'single',
  featureFlags: {
    isPro: false,
    freeMaxNotebooks: 999, // Generous during MVP; enforce paywall in Phase 5
    enableHandwritingOcr: false,
    enableMathAssist: false,
    enableAiAssistant: false,
    enableCloudSync: false,
  },

  setThemeMode: (themeMode) => set({ themeMode }),
  setStylusOnlyMode: (stylusOnlyMode) => set({ stylusOnlyMode }),
  setAutoDetectStylus: (autoDetectStylus) => set({ autoDetectStylus }),
  setLeftHandedMode: (leftHandedMode) => set({ leftHandedMode }),
  setHapticsEnabled: (hapticsEnabled) => set({ hapticsEnabled }),
  setHighlighterStraightAssist: (highlighterStraightAssist) => set({ highlighterStraightAssist }),
  setDefaultPaperBackground: (defaultPaperBackground) => set({ defaultPaperBackground }),
  setDefaultPaperSize: (defaultPaperSize) => set({ defaultPaperSize }),
  setDefaultTemplateId: (defaultTemplateId) => set({ defaultTemplateId }),
  setDefaultViewMode: (defaultViewMode) => set({ defaultViewMode }),
  updateFeatureFlags: (patch) =>
    set((state) => ({ featureFlags: { ...state.featureFlags, ...patch } })),
}));
