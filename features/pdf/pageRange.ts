/**
 * Pure page-range parser & formatter for custom PDF exports.
 * Supports inputs like "1-3, 5, 7-9", descending ranges ("4-2"),
 * deduplication, sorting, and clear validation errors.
 */

export interface PageRangeResult {
  indices: number[];
  error: string | null;
}

export function parsePageRange(input: string, totalPages: number): PageRangeResult {
  if (totalPages <= 0) {
    return { indices: [], error: 'Notebook has no pages to export.' };
  }

  const trimmed = input.trim();
  if (!trimmed) {
    return { indices: [], error: 'Enter at least one page number (e.g. 1-3, 5).' };
  }

  const tokens = trimmed
    .split(',')
    .map((t) => t.trim())
    .filter((t) => t.length > 0);

  if (tokens.length === 0) {
    return { indices: [], error: 'Enter at least one page number (e.g. 1-3, 5).' };
  }

  const indexSet = new Set<number>();

  for (const token of tokens) {
    if (token.includes('-')) {
      const parts = token.split('-').map((p) => p.trim());
      if (parts.length !== 2 || !/^\d+$/.test(parts[0]!) || !/^\d+$/.test(parts[1]!)) {
        return { indices: [], error: `Invalid range "${token}". Use format like 1-3.` };
      }
      const startNum = parseInt(parts[0]!, 10);
      const endNum = parseInt(parts[1]!, 10);
      if (startNum < 1 || startNum > totalPages || endNum < 1 || endNum > totalPages) {
        return {
          indices: [],
          error: `Pages in "${token}" must be between 1 and ${totalPages}.`,
        };
      }
      const lo = Math.min(startNum, endNum);
      const hi = Math.max(startNum, endNum);
      for (let p = lo; p <= hi; p++) {
        indexSet.add(p - 1);
      }
    } else {
      if (!/^\d+$/.test(token)) {
        return { indices: [], error: `Invalid page number "${token}".` };
      }
      const pageNum = parseInt(token, 10);
      if (pageNum < 1 || pageNum > totalPages) {
        return {
          indices: [],
          error: `Page ${pageNum} is out of bounds (1–${totalPages}).`,
        };
      }
      indexSet.add(pageNum - 1);
    }
  }

  const indices = Array.from(indexSet).sort((a, b) => a - b);
  return { indices, error: null };
}

/**
 * Formats 0-based page indices into a compact human-readable 1-based range string.
 * Example: [0, 1, 2, 4] -> "1-3, 5"
 */
export function formatPageIndices(indices: number[]): string {
  if (indices.length === 0) return '';
  const sorted = Array.from(new Set(indices)).sort((a, b) => a - b);
  const parts: string[] = [];
  let start = sorted[0]!;
  let prev = sorted[0]!;

  for (let i = 1; i < sorted.length; i++) {
    const curr = sorted[i]!;
    if (curr === prev + 1) {
      prev = curr;
    } else {
      parts.push(start === prev ? `${start + 1}` : `${start + 1}-${prev + 1}`);
      start = curr;
      prev = curr;
    }
  }
  parts.push(start === prev ? `${start + 1}` : `${start + 1}-${prev + 1}`);
  return parts.join(', ');
}
