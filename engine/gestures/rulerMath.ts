/**
 * Pure geometry & magnetic edge-snapping math for the interactive Studio Ruler.
 * Operates in viewport screen-space so the ruler stays a consistent physical size
 * regardless of canvas zoom level (just like Apple PencilKit & Goodnotes).
 */

// Typed angles are exact, including values close to magnetic snap points.
export function parseRulerDegrees(text: string): number | null {
  if (!/^-?\d{1,3}(?:\.\d)?$/.test(text)) return null;
  const degrees = Number(text);
  return Math.abs(degrees) <= 360 ? degrees : null;
}

// A diagonal swipe can alternate dominant axes even when the fingers never reverse.
export function createRulerWheelFilter() {
  let lastTime = -Infinity;
  let horizontal = false;
  let direction = 0;
  let reverse = 0;
  return (dx: number, dy: number, time: number) => {
    if (!dx && !dy) return 0;
    if (time - lastTime > 160) {
      horizontal = Math.abs(dx) > Math.abs(dy);
      direction = 0;
      reverse = 0;
    }
    lastTime = time;
    let delta = horizontal ? dx : dy;
    if (!delta) return 0;
    // Keep tiny opposite samples from rocking the ruler, but retain a slow reversal.
    if (direction && Math.sign(delta) !== direction) {
      reverse += delta;
      if (Math.abs(reverse) < 2) return 0;
      delta = reverse;
    }
    reverse = 0;
    direction = Math.sign(delta);
    return delta * 0.15;
  };
}

export interface RulerState {
  visible: boolean;
  /** Center X in canvas viewport coordinates */
  cx: number;
  /** Center Y in canvas viewport coordinates */
  cy: number;
  /** Rotation angle in degrees */
  angleDeg: number;
  /** Ruler total length in screen dp */
  length: number;
  /** Ruler thickness in screen dp */
  thickness: number;
}

export const DEFAULT_RULER_STATE: RulerState = {
  visible: false,
  cx: 220,
  cy: 340,
  angleDeg: 0,
  length: 760,
  thickness: 58,
};

/**
 * Normalizes any angle into [-180, 180) and magnetically clicks within ±3.5°
 * of multiples of 15° (0°, 15°, 30°, 45°, 60°, 75°, 90°, ...).
 */
export function snapRulerAngle(rawDeg: number, thresholdDeg = 3.5): number {
  let norm = ((rawDeg % 360) + 360) % 360;
  if (norm > 180) norm -= 360;

  const nearest15 = Math.round(norm / 15) * 15;
  if (Math.abs(norm - nearest15) <= thresholdDeg) {
    const snapped = nearest15 === 180 || nearest15 === -180 ? 0 : nearest15;
    return snapped === 0 ? 0 : snapped;
  }
  const rounded = Math.round(norm * 10) / 10;
  return rounded === 0 ? 0 : rounded;
}

/**
 * Tests whether a screen-space point `(sx, sy)` starts near the top (`-1`) or
 * bottom (`+1`) straight edge of the ruler. Returns the locked edge & snapped point,
 * or `null` if the user is drawing freely away from the ruler.
 */
export function hitTestRulerEdge(
  sx: number,
  sy: number,
  ruler: RulerState,
  snapDistance = 26,
): { edge: -1 | 1; snappedX: number; snappedY: number } | null {
  if (!ruler.visible) return null;

  const rad = (ruler.angleDeg * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  const nx = -uy;
  const ny = ux;

  const dx = sx - ruler.cx;
  const dy = sy - ruler.cy;
  const along = dx * ux + dy * uy;
  const halfLen = ruler.length * 0.5 + 18;
  if (Math.abs(along) > halfLen) return null;

  const perp = dx * nx + dy * ny;
  const halfT = ruler.thickness * 0.5;
  const distTop = Math.abs(perp - -halfT);
  const distBottom = Math.abs(perp - halfT);

  if (distTop <= snapDistance && distTop <= distBottom) {
    const pt = projectPointOntoRulerEdge(sx, sy, ruler, -1);
    return { edge: -1, snappedX: pt.x, snappedY: pt.y };
  }
  if (distBottom <= snapDistance) {
    const pt = projectPointOntoRulerEdge(sx, sy, ruler, 1);
    return { edge: 1, snappedX: pt.x, snappedY: pt.y };
  }
  return null;
}

/**
 * Orthogonally projects a screen-space point `(sx, sy)` onto the locked top (`-1`)
 * or bottom (`+1`) edge of the ruler for razor-straight strokes.
 */
export function projectPointOntoRulerEdge(
  sx: number,
  sy: number,
  ruler: RulerState,
  edge: -1 | 1,
): { x: number; y: number } {
  const rad = (ruler.angleDeg * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  const nx = -uy;
  const ny = ux;

  const dx = sx - ruler.cx;
  const dy = sy - ruler.cy;
  const along = dx * ux + dy * uy;
  const edgeOffset = edge * (ruler.thickness * 0.5 + 1.5);

  return {
    x: ruler.cx + along * ux + edgeOffset * nx,
    y: ruler.cy + along * uy + edgeOffset * ny,
  };
}
