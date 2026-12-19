/**
 * Deep command-pattern Undo/Redo history engine for "I Love Notes".
 * Operates on pure immutable stroke arrays so it is fast, deterministic,
 * and completely decoupled from React or Skia.
 */

import type { Stroke } from '../../data/models/types';

export type HistoryCommand =
  | {
      type: 'add_stroke';
      stroke: Stroke;
    }
  | {
      type: 'remove_strokes';
      /** Preserves original array indices so undo restores exact z-order */
      removed: { index: number; stroke: Stroke }[];
    }
  | {
      type: 'replace_strokes';
      before: Stroke[];
      after: Stroke[];
      label?: string;
    }
  | {
      type: 'clear_page';
      previousStrokes: Stroke[];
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

  undo(currentStrokes: Stroke[]): { strokes: Stroke[]; didUndo: boolean } {
    const command = this.undoStack.pop();
    if (!command) {
      return { strokes: currentStrokes, didUndo: false };
    }

    this.redoStack.push(command);
    return {
      strokes: applyInverseCommand(currentStrokes, command),
      didUndo: true,
    };
  }

  redo(currentStrokes: Stroke[]): { strokes: Stroke[]; didRedo: boolean } {
    const command = this.redoStack.pop();
    if (!command) {
      return { strokes: currentStrokes, didRedo: false };
    }

    this.undoStack.push(command);
    return {
      strokes: applyForwardCommand(currentStrokes, command),
      didRedo: true,
    };
  }
}

export function applyForwardCommand(strokes: Stroke[], command: HistoryCommand): Stroke[] {
  switch (command.type) {
    case 'add_stroke':
      return [...strokes, command.stroke];

    case 'remove_strokes': {
      const ids = new Set(command.removed.map((item) => item.stroke.id));
      return strokes.filter((s) => !ids.has(s.id));
    }

    case 'replace_strokes':
      return command.after.slice();

    case 'clear_page':
      return [];
  }
}

export function applyInverseCommand(strokes: Stroke[], command: HistoryCommand): Stroke[] {
  switch (command.type) {
    case 'add_stroke':
      return strokes.filter((s) => s.id !== command.stroke.id);

    case 'remove_strokes': {
      const next = strokes.slice();
      const sorted = command.removed.slice().sort((a, b) => a.index - b.index);
      for (const item of sorted) {
        const insertAt = Math.min(Math.max(item.index, 0), next.length);
        next.splice(insertAt, 0, item.stroke);
      }
      return next;
    }

    case 'replace_strokes':
      return command.before.slice();

    case 'clear_page':
      return command.previousStrokes.slice();
  }
}
