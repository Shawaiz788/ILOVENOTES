import { useEffect, useMemo, useRef, useState } from 'react';
import { createId } from '../../data/models/id';
import { visibleLaserTrails, type LaserTrail } from '../ink/toolOptions';

export function useLaserTrails(duration: number) {
  const [frame, setFrame] = useState<{ now: number; trails: LaserTrail[] }>({ now: 0, trails: [] });
  const trails = useRef<LaserTrail[]>([]);
  const raf = useRef<number | null>(null);
  const controls = useMemo(() => {
    function schedule() {
      if (raf.current !== null) return;
      raf.current = requestAnimationFrame(() => {
        raf.current = null;
        const now = Date.now();
        const remaining = visibleLaserTrails(trails.current, now, duration);
        trails.current = remaining;
        setFrame({ now, trails: remaining });
        if (remaining.some((t) => t.liftedAt !== null || (!t.fadeAfterLift && t.points.length > 1)))
          schedule();
      });
    }
    function end(cancel = false) {
      const now = Date.now();
      trails.current = cancel
        ? trails.current.filter((t) => t.liftedAt !== null)
        : trails.current.map((t) => (t.liftedAt === null ? { ...t, liftedAt: now } : t));
      schedule();
    }
    return {
      begin(x: number, y: number, color: string, width: number, fadeAfterLift: boolean) {
        trails.current = [
          ...trails.current.filter((t) => t.liftedAt !== null),
          {
            id: createId('lsr'),
            color,
            width,
            fadeAfterLift,
            points: [{ x, y, t: Date.now() }],
            liftedAt: null,
          },
        ];
        schedule();
      },
      move(x: number, y: number) {
        const current = trails.current[trails.current.length - 1];
        if (!current || current.liftedAt !== null) return;
        const last = current.points[current.points.length - 1]!;
        if (Math.hypot(x - last.x, y - last.y) < 1.5) return;
        trails.current = [
          ...trails.current.slice(0, -1),
          { ...current, points: [...current.points, { x, y, t: Date.now() }] },
        ];
        schedule();
      },
      end,
    };
  }, [duration]);
  useEffect(
    () => () => {
      if (raf.current !== null) cancelAnimationFrame(raf.current);
      raf.current = null;
    },
    [],
  );
  return { controls, ...frame };
}
