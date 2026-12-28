import { useEffect, useRef, useState } from 'react';
import { Platform, type View } from 'react-native';
import { createRulerWheelFilter, parseRulerDegrees, type RulerState } from '../../engine/gestures/rulerMath';

export function useRulerInput(
  ruler: RulerState,
  onChange: (next: RulerState) => void,
  canvasWrapRef: React.RefObject<React.ComponentRef<typeof View> | null>,
) {
  const bar = useRef<React.ComponentRef<typeof View>>(null);
  const latest = useRef({ ruler, onChange });
  const [label, setLabel] = useState<string | null>(null);
  useEffect(() => {
    latest.current = { ruler, onChange };
  }, [ruler, onChange]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !bar.current || !canvasWrapRef.current) return;
    const canvas = canvasWrapRef.current as unknown as HTMLElement;
    const node = bar.current as unknown as HTMLElement;
    node.title =
      'Scroll anywhere on the page to rotate or type an angle from -360° to 360° (one decimal). Enter applies, Esc cancels.';
    let draft = '';
    let timer: ReturnType<typeof setTimeout>;
    function clear() {
      clearTimeout(timer);
      draft = '';
      setLabel(null);
    }
    function apply(angleDeg: number) {
      const next = { ...latest.current.ruler, angleDeg };
      latest.current.ruler = next;
      latest.current.onChange(next);
    }
    function commit() {
      const value = parseRulerDegrees(draft);
      clear();
      if (value !== null) apply(value);
    }
    let filter = createRulerWheelFilter();
    let frame: number | null = null;
    // React can commit an older frame while a newer one is pending.
    // Integrate from our own position so no wheel distance is lost.
    let position: number | null = null;
    let remaining = 0;
    let previousTime = 0;
    function stopRotation() {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      remaining = 0;
      position = null;
      filter = createRulerWheelFilter();
    }
    function interrupt() {
      stopRotation();
      clear();
    }
    function animate(now: number) {
      const elapsed = Math.max(1, now - previousTime);
      previousTime = now;
      // Ease the outstanding distance, so a turn across 180° takes the short path.
      const step = Math.abs(remaining) < 0.04
        ? remaining
        : remaining * (1 - Math.exp(-elapsed / 25));
      remaining -= step;
      position = (position ?? latest.current.ruler.angleDeg) + step;
      apply((((position % 360) + 540) % 360) - 180);
      frame = remaining ? requestAnimationFrame(animate) : null;
    }
    function wheel(e: WheelEvent) {
      // Keep trackpad pinch zoom available. Consume scroll before the camera pans.
      if (e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      e.stopPropagation();
      if (draft) clear();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1;
      const delta = filter(e.deltaX * unit, e.deltaY * unit, e.timeStamp);
      if (!delta) return;
      remaining += delta;
      if (frame === null) {
        previousTime = performance.now();
        frame = requestAnimationFrame(animate);
      }
    }
    function key(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.isComposing ||
        document.querySelector('[aria-modal="true"], [role="dialog"]') ||
        (e.target instanceof HTMLElement &&
          (e.target.isContentEditable ||
            e.target.closest('input, textarea, select, [role="textbox"]')))
      )
        return;
      if (draft && (e.key === 'Enter' || e.key === 'Escape') && e.repeat) {
        e.preventDefault();
        return;
      }
      if (draft && (e.key === 'Enter' || e.key === 'Escape')) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape') clear();
        else if (parseRulerDegrees(draft) !== null) commit();
        return;
      }
      if (draft && e.key === 'Backspace') draft = draft.slice(0, -1);
      else if (/^[0-9.-]$/.test(e.key)) {
        if (draft.length >= 7) return;
        if (!draft) stopRotation();
        draft += e.key;
      } else return;
      e.preventDefault();
      if (!draft) return clear();
      const valid = parseRulerDegrees(draft) !== null;
      const partial = draft === '-' || /^-?\d{1,3}\.$/.test(draft);
      setLabel(valid || partial ? draft + '°' : '−360° to 360°');
      clearTimeout(timer);
      timer = setTimeout(commit, 1500);
    }
    canvas.addEventListener('wheel', wheel, { capture: true, passive: false });
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', interrupt);
    window.addEventListener('blur', interrupt);
    return () => {
      stopRotation();
      clearTimeout(timer);
      canvas.removeEventListener('wheel', wheel, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('pointerdown', interrupt);
      window.removeEventListener('blur', interrupt);
    };
  }, [canvasWrapRef]);
  return { bar, label };
}
