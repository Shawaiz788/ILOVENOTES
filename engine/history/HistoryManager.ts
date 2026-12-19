/**
 * Deep command-pattern Undo/Redo history engine for "I Love Notes".
 * Supports both vector strokes and canvas objects (images, tables, lasso transforms).
 */

import type { CanvasObject, Stroke } from '../../data/models/types';

export interface PageSnapshot {
  strokes: Stroke[];
  objects: CanvasObject[];
}

export type HistoryCommand =
  | {
      type: 'add_stroke';
      stroke: Stroke;
    }
  | {
      type: 'remove_strokes';
      removed: { index: number; stroke: Stroke }[];
    }
  | {
      type: 'replace_strokes';
      before: Stroke[];
      after: Stroke[];
      label?: string;
    }
  | {
      type: 'replace_page_state';
      beforeStrokes: Stroke[];
      beforeObjects: CanvasObject[];
      afterStrokes: Stroke[];
      afterObjects: CanvasObject[];
      label?: string;
    }
  | {
      type: 'clear_page';
      previousStrokes: Stroke[];
      previousObjects?: CanvasObject[];
    };

export class HistoryManager {
  private undoStack: HistoryCommand[] = [];
  private redoStack: HistoryCommand[] = [];
  private readonly maxDepth: number;

  constructor(maxDepth = 150) {
    this.maxDepth = maxDepth;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  get undoCount(): number {
    return this.undoStack.length;
  }

  get redoCount(): number {
    return this.redoStack.length;
  }

  push(command: HistoryCommand): void {
    this.undoStack.push(command);
    if (this.undoStack.length > this.maxDepth) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
  }

  undo(
    currentStrokes: Stroke[],
    currentObjects: CanvasObject[] = [],
  ): { strokes: Stroke[]; objects: CanvasObject[]; didUndo: boolean } {
    const command = this.undoStack.pop();
    if (!command) {
      return { strokes: currentStrokes, objects: currentObjects, didUndo: false };
    }

    this.redoStack.push(command);
    const next = applyInverseCommand(currentStrokes, currentObjects, command);
    return { ...next, didUndo: true };
  }

  redo(
    currentStrokes: Stroke[],
    currentObjects: CanvasObject[] = [],
  ): { strokes: Stroke[]; objects: CanvasObject[]; didRedo: boolean } {
    const command = this.redoStack.pop();
    if (!command) {
      return { strokes: currentStrokes, objects: currentObjects, didRedo: false };
    }

    this.undoStack.push(command);
    const next = applyForwardCommand(currentStrokes, currentObjects, command);
    return { ...next, didRedo: true };
  }
}

export function applyForwardCommand(
  strokes: Stroke[],
  objects: CanvasObject[],
  command: HistoryCommand,
): PageSnapshot {
  switch (command.type) {
    case 'add_stroke':
      return { strokes: [...strokes, command.stroke], objects };

    case 'remove_strokes': {
      const ids = new Set(command.removed.map((item) => item.stroke.id));
      return { strokes: strokes.filter((s) => !ids.has(s.id)), objects };
    }

    case 'replace_strokes':
      return { strokes: command.after.slice(), objects };

    case 'replace_page_state':
      return {
        strokes: command.afterStrokes.slice(),
        objects: command.afterObjects.slice(),
      };

    case 'clear_page':
      return { strokes: [], objects: [] };
  }
}

export function applyInverseCommand(
  strokes: Stroke[],
  objects: CanvasObject[],
  command: HistoryCommand,
): PageSnapshot {
  switch (command.type) {
    case 'add_stroke':
      return { strokes: strokes.filter((s) => s.id !== command.stroke.id), objects };

    case 'remove_strokes': {
      const next = strokes.slice();
      const sorted = command.removed.slice().sort((a, b) => a.index - b.index);
      for (const item of sorted) {
        const insertAt = Math.min(Math.max(item.index, 0), next.length);
        next.splice(insertAt, 0, item.stroke);
      }
      return { strokes: next, objects };
    }

    case 'replace_strokes':
      return { strokes: command.before.slice(), objects };

    case 'replace_page_state':
      return {
        strokes: command.beforeStrokes.slice(),
        objects: command.beforeObjects.slice(),
      };

    case 'clear_page':
      return {
        strokes: command.previousStrokes.slice(),
        objects: (command.previousObjects ?? objects).slice(),
      };
  }
}
