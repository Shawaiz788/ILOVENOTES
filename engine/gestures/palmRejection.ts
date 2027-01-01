/**
 * Pure stylus / palm-rejection routing logic for "I Love Notes".
 *
 * Keeps pointer classification deterministic and unit-testable:
 * - When a stylus (Apple Pencil, S Pen, USI, etc.) is active, it always draws/erases.
 * - When `stylusOnlyMode` is enabled, finger touches NEVER draw — they pan/zoom cleanly.
 * - When `autoDetectStylus` is enabled and a stylus has been detected in this session,
 *   finger touches automatically route to pan/zoom for natural Goodnotes-style palm rejection.
 */

import type { PenToolType, ToolType } from '../../data/models/types';

export type PointerKind = 'touch' | 'stylus' | 'mouse' | 'other';
export type PointerAction = 'draw' | 'erase' | 'lasso' | 'laser' | 'pan' | 'ignore';

export interface PalmRejectionContext {
  pointerKind: PointerKind;
  tool: ToolType;
  stylusOnlyMode: boolean;
  autoDetectStylus: boolean;
  hasDetectedStylus: boolean;
}

/**
 * Maps react-native-gesture-handler `PointerType` numeric enum values to PointerKind.
 * Enum values: TOUCH = 0, STYLUS = 1, MOUSE = 2, KEY = 3, OTHER = 4.
 */
export function classifyPointerType(pointerType?: number): PointerKind {
  'worklet';
  switch (pointerType) {
    case 0:
      return 'touch';
    case 1:
      return 'stylus';
    case 2:
      return 'mouse';
    default:
      return 'other';
  }
}

export function isEraserTool(tool: ToolType): tool is 'eraser_stroke' | 'eraser_pixel' {
  return tool === 'eraser_stroke' || tool === 'eraser_pixel';
}

export function isPenTool(tool: ToolType): tool is PenToolType {
  return (
    tool === 'fountain' ||
    tool === 'ballpoint' ||
    tool === 'brush' ||
    tool === 'pencil' ||
    tool === 'highlighter'
  );
}

export function isPanPointer(ctx: PalmRejectionContext) {
  'worklet';
  return ctx.tool === 'pan' || (ctx.pointerKind === 'touch' &&
    (ctx.stylusOnlyMode || (ctx.autoDetectStylus && ctx.hasDetectedStylus)));
}

export function decidePointerAction(ctx: PalmRejectionContext): PointerAction {
  if (isPanPointer(ctx)) {
    return 'pan';
  }

  const resolveToolAction = (): PointerAction => {
    if (ctx.tool === 'lasso') return 'lasso';
    if (ctx.tool === 'laser') return 'laser';
    return isEraserTool(ctx.tool) ? 'erase' : 'draw';
  };

  // Stylus and mouse always perform the active ink/eraser/lasso tool
  if (ctx.pointerKind === 'stylus' || ctx.pointerKind === 'mouse') {
    return resolveToolAction();
  }

  if (ctx.pointerKind === 'touch') return resolveToolAction();

  // Fallback for simulators/devices that emit OTHER (4)
  if (ctx.stylusOnlyMode) {
    return 'ignore';
  }
  return resolveToolAction();
}
