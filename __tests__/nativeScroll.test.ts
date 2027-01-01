/// <reference types="node" />
import { transformFileSync } from '@babel/core';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import type { PullAddPageInput } from '../engine/gestures/cameraMath';

// ts-jest runs normal JS, so arithmetic tests alone cannot catch a call from
// a native pan worklet to a helper that only exists on the JS thread.
test('the iOS pan handler can check the page boundary in the UI runtime', () => {
  const caller = { name: 'metro', platform: 'ios', isDev: false };
  const output = transformFileSync(join(__dirname, '../engine/gestures/cameraMath.ts'), {
    caller,
    envName: 'production',
  });
  const context = { exports: {} as Record<string, { __initData?: { code: string } }> };
  runInNewContext(output!.code!, { ...context, require });
  const code = context.exports.shouldTriggerPullAddPage?.__initData?.code;
  expect(code).toBeDefined();
  const check = runInNewContext(code!) as (input: PullAddPageInput) => boolean;
  const drag: PullAddPageInput = {
    viewMode: 'vertical',
    pageCount: 2,
    wasPinch: false,
    dragDeltaX: 0,
    dragDeltaY: -100,
    viewport: { width: 768, height: 900 },
    layout: { totalWidth: 600, totalHeight: 1800 },
    panX: 0,
    panY: -100,
    scale: 1,
  };
  expect(check(drag)).toBe(false);
  expect(check({ ...drag, panY: -1100 })).toBe(true);
});
