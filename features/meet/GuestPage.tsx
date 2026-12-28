import React, { useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView } from 'react-native';
import { ZoomPanel } from '../../ui/components/ZoomPanel';
import {
  SlidersHorizontal,
  Hand,
  Highlighter,
  PenLine,
  Undo2,
  ZoomIn,
  ZoomOut,
  Maximize,
} from 'lucide-react-native';
import { SkiaPageCanvas, type SkiaPageCanvasHandle } from '../../engine/rendering/SkiaPageCanvas';
import { DEFAULT_RULER_STATE } from '../../engine/gestures/rulerMath';
import { useTheme } from '../../ui/theme/ThemeProvider';
import { IconButton } from '../../ui/components/IconButton';
import { draw, usePreview } from './session';
import type { Board } from './protocol';

const noop = () => {};
export function GuestPage({
  boards,
  focus,
  edit,
}: {
  boards: Board[];
  focus: string;
  edit: boolean;
}) {
  const { palette: p } = useTheme();
  const [zoomOpen, setZoomOpen] = useState(false);
  const [percent, setPercent] = useState(100);
  const [index, setIndex] = useState(0);
  const board = boards[index] ?? boards[0]!;
  const live = usePreview();
  const [tool, select] = useState<'pan' | 'ballpoint' | 'highlighter'>(edit ? 'ballpoint' : 'pan');
  const [color, change] = useState(board.page.background === 'dark' ? '#9ecaff' : '#2557c3');
  const canvas = useRef<SkiaPageCanvasHandle>(null);
  const pages = useMemo(() => boards.map((b) => b.page), [boards]);
  const strokes = useMemo(
    () =>
      Object.fromEntries(
        boards.map((b) => [
          b.page.id,
          live?.page === b.page.id ? [...b.strokes, live.stroke] : b.strokes,
        ]),
      ),
    [boards, live],
  );
  const objects = useMemo(
    () => Object.fromEntries(boards.map((b) => [b.page.id, b.objects])),
    [boards],
  );
  const hostIndex = boards.findIndex((b) => b.page.id === focus);
  const { id } = board.page;
  const undo = () => draw(id);
  const highlight = tool === 'highlighter';
  const action = (label: string, Icon: typeof Hand, run: () => void, active = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      onPress={run}
      style={{
        height: 44,
        minWidth: 44,
        paddingHorizontal: 10,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: active ? p.accentSoft : 'transparent',
      }}
    >
      <Icon size={20} color={active ? p.accent : p.textPrimary} />
    </Pressable>
  );
  return (
    <>
      <View style={{ flex: 1 }}>
        <SkiaPageCanvas
          ref={canvas}
          hideAddPage
          hintColor={p.accent}
          onZoomChange={setPercent}
          onCanvasTapOutside={() => setZoomOpen(false)}
          pages={pages}
          currentPageIndex={Math.min(index, boards.length - 1)}
          hostPageId={focus}
          viewMode="vertical"
          strokesByPageId={strokes}
          objectsByPageId={objects}
          tool={tool}
          color={highlight ? '#ffcc37' : color}
          strokeWidth={highlight ? 17 : 2.5}
          inkEffect="solid"
          eraserRadius={10}
          eraserHighlighterOnly={false}
          strokeSmoothingEnabled
          stabilizerLevel={2}
          holdToSmoothEnabled={false}
          holdToSnapDelayMs={500}
          scribbleMode="touch"
          scribbleRadius={8}
          lassoMode="freehand"
          laserWidth={3}
          laserFadeAfterLift
          laserColor="#ff0000"
          laserDurationMs={450}
          rulerState={DEFAULT_RULER_STATE}
          scribbleToEraseEnabled={false}
          highlighterStraightAssist
          stylusOnlyMode={false}
          autoDetectStylus
          lassoSelection={null}
          selectedObject={null}
          onSelectLasso={noop}
          onSelectObject={noop}
          onCommitStroke={draw}
          onLiveErasePreview={noop}
          onCommitEraseBatch={noop}
          onScribbleErase={noop}
          onPreviewPageState={noop}
          onCommitPageState={noop}
          onActivePageChange={setIndex}
          onPrefetchPages={noop}
          onPullAddPage={noop}
          onUndoShortcut={edit ? undo : noop}
          onRedoShortcut={noop}
          canvasBgColor={p.bgCanvas}
        />
        {zoomOpen && (
          <ZoomPanel bottom={10} percent={percent} onChange={(z) => canvas.current?.setZoom(z)} />
        )}
      </View>
      {board.missing ? (
        <Text style={{ textAlign: 'center', color: p.textSecondary }}>
          Some images could not be shared.
        </Text>
      ) : null}
      <View style={{ alignItems: 'center' }}>
        <ScrollView horizontal contentContainerStyle={{ alignItems: 'center', padding: 3 }}>
          {hostIndex >= 0 && (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setIndex(hostIndex);
                canvas.current?.scrollToPage(hostIndex);
              }}
              style={{ padding: 12 }}
            >
              <Text style={{ color: p.accent, fontWeight: '600' }}>
                Host p. {boards[hostIndex]!.number}
              </Text>
            </Pressable>
          )}
          {edit && (
            <>
              {action('Pan', Hand, () => select('pan'), tool === 'pan')}
              {action('Pen', PenLine, () => select('ballpoint'), tool === 'ballpoint')}
              {action('Highlighter', Highlighter, () => select('highlighter'), highlight)}
              {action('Undo my last stroke', Undo2, undo)}
              {[
                [board.page.background === 'dark' ? '#9ecaff' : '#2557c3', 'Blue'],
                ['#e2556e', 'Rose'],
              ].map(([c, label]) => (
                <Pressable
                  key={c}
                  accessibilityRole="button"
                  accessibilityLabel={label + ' ink'}
                  accessibilityState={{ selected: c === color }}
                  style={{ width: 44, height: 44, justifyContent: 'center', alignItems: 'center' }}
                  onPress={() => {
                    change(c!);
                    select('ballpoint');
                  }}
                >
                  <View
                    style={{
                      padding: 3,
                      borderRadius: 18,
                      borderWidth: 2,
                      borderColor: c === color ? c : 'transparent',
                    }}
                  >
                    <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: c }} />
                  </View>
                </Pressable>
              ))}
            </>
          )}
          <IconButton
            accessibilityLabel="Zoom out"
            icon={<ZoomOut size={20} color={p.textPrimary} />}
            onPress={() => canvas.current?.zoomBy(0.8)}
          />
          <IconButton
            accessibilityLabel="Fit page"
            icon={<Maximize size={20} color={p.textPrimary} />}
            onPress={() => canvas.current?.resetZoom()}
          />
          <IconButton
            accessibilityLabel="Zoom in"
            icon={<ZoomIn size={20} color={p.textPrimary} />}
            onPress={() => canvas.current?.zoomBy(1.25)}
          />
          {action(
            zoomOpen ? 'Close zoom slider' : 'Open zoom slider',
            SlidersHorizontal,
            () => setZoomOpen((open) => !open),
            zoomOpen,
          )}
        </ScrollView>
      </View>
    </>
  );
}
