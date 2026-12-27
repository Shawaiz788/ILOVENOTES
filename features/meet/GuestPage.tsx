import React, { useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView } from 'react-native';
import { Hand, Highlighter, PenLine, Undo2, ZoomIn, ZoomOut, Maximize } from 'lucide-react-native';
import { SkiaPageCanvas, type SkiaPageCanvasHandle } from '../../engine/rendering/SkiaPageCanvas';
import { DEFAULT_RULER_STATE } from '../../engine/gestures/rulerMath';
import { useTheme } from '../../ui/theme/ThemeProvider';
import { IconButton } from '../../ui/components/IconButton';
import { draw } from './session';
import type { Board } from './protocol';

const noop = () => {};
export function GuestPage({ board, edit }: { board: Board; edit: boolean }) {
  const { palette: p } = useTheme();
  const [tool, select] = useState<'pan' | 'ballpoint' | 'highlighter'>(edit ? 'ballpoint' : 'pan');
  const [color, change] = useState(board.page.background === 'dark' ? '#9ecaff' : '#2557c3');
  const canvas = useRef<SkiaPageCanvasHandle>(null);
  const pages = useMemo(() => [board.page], [board.page]);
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
          pages={pages}
          currentPageIndex={0}
          viewMode="single"
          strokesByPageId={{ [id]: board.strokes }}
          objectsByPageId={{ [id]: board.objects }}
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
          onActivePageChange={noop}
          onPrefetchPages={noop}
          onPullAddPage={noop}
          onUndoShortcut={edit ? undo : noop}
          onRedoShortcut={noop}
          canvasBgColor={p.bgCanvas}
        />
      </View>
      {board.missing ? (
        <Text style={{ textAlign: 'center', color: p.textSecondary }}>
          Some images could not be shared.
        </Text>
      ) : null}
      <View style={{ alignItems: 'center' }}>
        <ScrollView horizontal contentContainerStyle={{ alignItems: 'center', padding: 3 }}>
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
        </ScrollView>
      </View>
    </>
  );
}
