import React from 'react';
import type { PageMetadata } from '../../data/models/types';
import { getEffectivePaperPalette } from './smartDarkMode';

// Keep the background independent of the changing pen path. Use a single
// dashed path for the dot grid instead of thousands of individual SVG nodes.
export const WebPaper = React.memo(function WebPaper({
  page,
  dark,
}: {
  page: PageMetadata;
  dark: boolean;
}) {
  const { templateId, width: w, height: h } = page;
  const paper = getEffectivePaperPalette(page.background, dark);
  const step = Math.max(page.lineSpacing || 28, 12);
  let lines = '',
    margin = '';
  switch (templateId) {
    case 'lined':
      margin = 'M36 68H' + (w - 36) + 'M74 0V' + h;
      for (let y = 72; y < h - 32; y += step) lines += 'M36 ' + y + 'H' + (w - 36);
      break;
    case 'grid':
      for (let x = step; x <= w - step; x += step) lines += 'M' + x + ' ' + step + 'V' + (h - step);
      for (let y = step; y <= h - step; y += step) lines += 'M' + step + ' ' + y + 'H' + (w - step);
      break;
    case 'dotted':
      for (let y = step; y <= h - step; y += step)
        lines += 'M' + step + ' ' + y + 'H' + (w - step + 0.1);
      return (
        <path
          d={lines}
          stroke={paper.dotColor}
          strokeWidth={2.3}
          strokeLinecap="round"
          strokeDasharray={'0.01 ' + (step - 0.01)}
          fill="none"
        />
      );
    case 'cornell': {
      const cue = w * 0.28,
        end = h - 120;
      margin = 'M28 72H' + (w - 28) + 'M' + cue + ' 72V' + end + 'M28 ' + end + 'H' + (w - 28);
      for (let y = 72 + step; y < end; y += step)
        lines += 'M' + (cue + 8) + ' ' + y + 'H' + (w - 28);
      break;
    }
    case 'todo':
      for (let y = 72; y < h - 36; y += step * 1.25) {
        margin += 'M44 ' + (y - 14) + 'h13v13h-13Z';
        lines += 'M69 ' + y + 'H' + (w - 36);
      }
      break;
    default:
      return null;
  }
  return (
    <g fill="none" data-paper={templateId}>
      <path d={lines} stroke={paper.lineColor} strokeWidth={0.85} />
      {margin && <path d={margin} stroke={paper.marginColor} strokeWidth={1} />}
    </g>
  );
});
