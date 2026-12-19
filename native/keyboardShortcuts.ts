/**
 * Hardware keyboard shortcut listener for iPadOS / Android tablets / Web.
 * Supports Cmd/Ctrl+Z (undo), Cmd/Ctrl+Shift+Z (redo), Cmd/Ctrl+F (search),
 * Cmd/Ctrl+E (export), and Cmd/Ctrl+N (new page / notebook).
 *
 * Note on React Native native platforms: React Native core does not expose global
 * hardware keydown events on iOS/Android without a small native key-command bridge
 * (added in Phase 4 with iPadOS UIKeyCommand). On Web / desktop previews this binds
 * directly to window keydown safely.
 */

import { useEffect } from 'react';
import { Platform } from 'react-native';

export interface ShortcutHandlers {
  onUndo?: () => void;
  onRedo?: () => void;
  onSearch?: () => void;
  onNew?: () => void;
  onExport?: () => void;
}

export function useKeyboardShortcuts(handlers: ShortcutHandlers): void {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || target?.isContentEditable) {
        return;
      }

      const mod = event.metaKey || event.ctrlKey;
      if (!mod) return;

      const key = event.key.toLowerCase();
      if (key === 'z' && !event.shiftKey) {
        event.preventDefault();
        handlers.onUndo?.();
      } else if ((key === 'z' && event.shiftKey) || key === 'y') {
        event.preventDefault();
        handlers.onRedo?.();
      } else if (key === 'f') {
        event.preventDefault();
        handlers.onSearch?.();
      } else if (key === 'n') {
        event.preventDefault();
        handlers.onNew?.();
      } else if (key === 'e') {
        event.preventDefault();
        handlers.onExport?.();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlers]);
}
