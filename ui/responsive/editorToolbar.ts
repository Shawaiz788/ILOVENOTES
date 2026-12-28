import type { ToolbarPlacement } from '../theme/tokens';

export function readToolbarPlacement(value: unknown): ToolbarPlacement {
  if (value === 'bottom' || value === 'floating') return 'floating';
  return value === 'collapsible' ? 'collapsible' : 'fixed';
}

// Equal side regions keep the tool strip on the centerline even as titles and Meet change.
export function fixedHeaderLayout(width: number, left = 0, right = 0) {
  const inset = Math.max(left, right) + (width < 360 ? 2 : 6);
  const available = width - 2 * inset;
  const showTitle = available >= 610;
  const showQuick = available >= 520;
  const showRedo = available >= 440;
  const showOptions = available >= 520;
  const showExport = available >= 980;
  const iconMeet = available < 840;
  const wing = showExport
    ? 286
    : !iconMeet
      ? 242
      : showTitle
        ? 206
        : showOptions
          ? 176
          : showRedo
            ? 132
            : 88;
  const center = available - 2 * wing;
  return {
    wing,
    inset,
    center,
    modeWidth: center >= 472 ? 100 : center >= 184 ? 44 : 0,
    showTitle,
    showQuick,
    showRedo,
    showOptions,
    showExport,
    iconMeet,
  };
}

// Reserve space for More and, on floating docks, the collapse control.
// The input-mode pill stays in More on vertical docks to keep them narrow.
export function visibleToolCount(
  available: number,
  mode: 'inline' | 'side' | 'bottom' | 'docked-top',
  widths: number[],
) {
  const side = mode === 'side';
  let remaining = available - (mode === 'inline' ? 8 + 44 : 10 + 88);
  for (let i = 0; i < widths.length; i++) {
    const width = widths[i]!;
    if (side && width > 44) return i;
    remaining -= side ? 44 : width;
    if (remaining < 0) return i;
  }
  return widths.length;
}
