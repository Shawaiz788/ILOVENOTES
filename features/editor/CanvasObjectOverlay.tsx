/**
 * Direct Tap-to-Edit Object Overlay for Images and Tables.
 *
 * Works in ANY tool (no need to switch to Lasso!):
 * - Drag anywhere inside the frame to move smoothly at 60fps.
 * - Drag any of the 4 large corner handles to resize smoothly (preserving aspect ratio
 *   on images, free sizing on tables).
 * - Floating capsule action bar right above/below the object for Crop, Rotate 90°,
 *   Edit Cells, +Row, +Col, Duplicate, Delete, and Done.
 */

import React, { useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
} from 'react-native';
import {
  Check,
  CopyPlus,
  Crop,
  Edit3,
  FlipHorizontal2,
  Palette,
  Plus,
  RotateCw,
  Trash2,
} from 'lucide-react-native';
import type { CanvasObject, ShapeObjectPayload } from '../../data/models/types';
import type { PageWorldRect } from '../../engine/gestures/cameraMath';
import { useTheme } from '../../ui/theme/ThemeProvider';
import { createSoftShadow, radii, spacing, typography } from '../../ui/theme/tokens';
import { hapticImpact, hapticSelection } from '../../ui/utils/haptics';

interface CanvasObjectOverlayProps {
  pageId: string;
  object: CanvasObject;
  pageRect: PageWorldRect;
  camera: { zoom: number; panX: number; panY: number; fitScale: number };
  viewport: { width: number; height: number };
  onCommitTransform: (
    pageId: string,
    objectId: string,
    nextTransform: CanvasObject['transform'],
  ) => void;
  onCropImage: () => void;
  onRotateImage: () => void;
  onEditShape: () => void;
  onRotateShape: () => void;
  onFlipSticker: () => void;
  onRotateSticker: () => void;
  onEditTable: () => void;
  onAddTableRow: () => void;
  onAddTableCol: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onDone: () => void;
}

type HandleMode = 'move' | 'tl' | 'tr' | 'bl' | 'br';

export function CanvasObjectOverlay({
  pageId,
  object,
  pageRect,
  camera,
  viewport,
  onCommitTransform,
  onCropImage,
  onRotateImage,
  onEditShape,
  onRotateShape,
  onFlipSticker,
  onRotateSticker,
  onEditTable,
  onAddTableRow,
  onAddTableCol,
  onDuplicate,
  onDelete,
  onDone,
}: CanvasObjectOverlayProps) {
  const { palette } = useTheme();
  const [liveTransform, setLiveTransform] = useState<CanvasObject['transform'] | null>(null);

  const dragRef = useRef<{
    mode: HandleMode;
    startPageX: number;
    startPageY: number;
    startTransform: CanvasObject['transform'];
  } | null>(null);

  const activeTransform = liveTransform ?? object.transform;
  const totalScale = Math.max(camera.fitScale * camera.zoom, 0.01);

  const screenLeft = camera.panX + (pageRect.x + activeTransform.x) * totalScale;
  const screenTop = camera.panY + (pageRect.y + activeTransform.y) * totalScale;
  const screenW = activeTransform.width * totalScale;
  const screenH = activeTransform.height * totalScale;

  const isImage = object.type === 'image';
  const isShape = object.type === 'shape';
  const isSticker = object.type === 'sticker';
  const shapeKind = isShape ? (object.payload as unknown as ShapeObjectPayload)?.kind : null;
  const lockAspect = isImage || isSticker || shapeKind === 'square' || shapeKind === 'circle';
  const minW = isImage || isShape || isSticker ? 36 : 120;
  const minH = isImage || isShape || isSticker ? 24 : 72;

  const beginDrag = (mode: HandleMode, evt: GestureResponderEvent) => {
    dragRef.current = {
      mode,
      startPageX: evt.nativeEvent.pageX,
      startPageY: evt.nativeEvent.pageY,
      startTransform: activeTransform,
    };
  };

  const updateDrag = (evt: GestureResponderEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dxWorld = (evt.nativeEvent.pageX - drag.startPageX) / totalScale;
    const dyWorld = (evt.nativeEvent.pageY - drag.startPageY) / totalScale;
    const st = drag.startTransform;

    if (drag.mode === 'move') {
      setLiveTransform({
        ...st,
        x: Math.max(0, Math.min(pageRect.width - st.width, st.x + dxWorld)),
        y: Math.max(0, Math.min(pageRect.height - st.height, st.y + dyWorld)),
      });
      return;
    }

    const aspect = st.width / Math.max(st.height, 1);
    let nextX = st.x;
    let nextY = st.y;
    let nextW = st.width;
    let nextH = st.height;

    if (drag.mode === 'br') {
      nextW = Math.max(minW, st.width + dxWorld);
      nextH = lockAspect ? nextW / aspect : Math.max(minH, st.height + dyWorld);
    } else if (drag.mode === 'bl') {
      nextW = Math.max(minW, st.width - dxWorld);
      nextH = lockAspect ? nextW / aspect : Math.max(minH, st.height + dyWorld);
      nextX = st.x + (st.width - nextW);
    } else if (drag.mode === 'tr') {
      nextW = Math.max(minW, st.width + dxWorld);
      nextH = lockAspect ? nextW / aspect : Math.max(minH, st.height - dyWorld);
      nextY = st.y + (st.height - nextH);
    } else if (drag.mode === 'tl') {
      nextW = Math.max(minW, st.width - dxWorld);
      nextH = lockAspect ? nextW / aspect : Math.max(minH, st.height - dyWorld);
      nextX = st.x + (st.width - nextW);
      nextY = st.y + (st.height - nextH);
    }

    setLiveTransform({
      ...st,
      x: nextX,
      y: nextY,
      width: Math.min(pageRect.width, nextW),
      height: Math.min(pageRect.height, nextH),
    });
  };

  const finishDrag = () => {
    const finalT = liveTransform;
    dragRef.current = null;
    if (finalT) {
      onCommitTransform(pageId, object.id, finalT);
      setLiveTransform(null);
    }
  };

  const showBarBelow = screenTop < 92;
  const barTop = showBarBelow
    ? Math.min(viewport.height - 76, screenTop + screenH + 14)
    : Math.max(12, screenTop - 52);

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {/* Interactive Frame (drag anywhere inside to move!) */}
      <View
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={(e) => beginDrag('move', e)}
        onResponderMove={updateDrag}
        onResponderRelease={finishDrag}
        onResponderTerminate={finishDrag}
        style={[
          styles.frame,
          {
            left: screenLeft,
            top: screenTop,
            width: Math.max(screenW, 36),
            height: Math.max(screenH, 36),
            borderColor: palette.accent,
          },
        ]}
      />

      {/* 4 Large Easy-to-Grab Corner Resize Handles */}
      {(
        [
          { key: 'tl' as HandleMode, left: screenLeft, top: screenTop },
          { key: 'tr' as HandleMode, left: screenLeft + screenW, top: screenTop },
          { key: 'bl' as HandleMode, left: screenLeft, top: screenTop + screenH },
          { key: 'br' as HandleMode, left: screenLeft + screenW, top: screenTop + screenH },
        ] as const
      ).map((h) => (
        <View
          key={h.key}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={(e) => beginDrag(h.key, e)}
          onResponderMove={updateDrag}
          onResponderRelease={finishDrag}
          onResponderTerminate={finishDrag}
          style={[styles.handleHit, { left: h.left - 18, top: h.top - 18 }]}
        >
          <View
            style={[
              styles.handleDot,
              createSoftShadow(palette, 'sm'),
              { borderColor: palette.accent },
            ]}
          />
        </View>
      ))}

      {/* Floating Capsule Action Bar */}
      <View pointerEvents="box-none" style={[styles.barAnchor, { top: barTop }]}>
        <View
          style={[
            styles.actionBar,
            createSoftShadow(palette, 'md'),
            { backgroundColor: palette.bgSurface, borderColor: palette.accentBorder },
          ]}
        >
          {isImage ? (
            <>
              <Pressable
                onPress={() => {
                  void hapticSelection();
                  onCropImage();
                }}
                style={styles.barBtn}
                accessibilityLabel="Crop image"
              >
                <Crop size={15} color={palette.textPrimary} />
                <Text style={[styles.barBtnText, { color: palette.textPrimary }]}>Crop</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  void hapticSelection();
                  onRotateImage();
                }}
                style={styles.barBtn}
                accessibilityLabel="Rotate image 90 degrees"
              >
                <RotateCw size={15} color={palette.textPrimary} />
              </Pressable>
            </>
          ) : isShape ? (
            <>
              <Pressable
                onPress={() => {
                  void hapticSelection();
                  onEditShape();
                }}
                style={styles.barBtn}
                accessibilityLabel="Customize shape style"
              >
                <Palette size={15} color={palette.accent} />
                <Text style={[styles.barBtnText, { color: palette.accent }]}>Style</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  void hapticSelection();
                  onRotateShape();
                }}
                style={styles.barBtn}
                accessibilityLabel="Rotate shape 45 degrees"
              >
                <RotateCw size={15} color={palette.textPrimary} />
              </Pressable>
            </>
          ) : isSticker ? (
            <>
              <Pressable
                onPress={() => {
                  void hapticSelection();
                  onFlipSticker();
                }}
                style={styles.barBtn}
                accessibilityLabel="Flip sticker horizontally"
              >
                <FlipHorizontal2 size={15} color={palette.accent} />
                <Text style={[styles.barBtnText, { color: palette.accent }]}>Flip</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  void hapticSelection();
                  onRotateSticker();
                }}
                style={styles.barBtn}
                accessibilityLabel="Rotate sticker 45 degrees"
              >
                <RotateCw size={15} color={palette.textPrimary} />
                <Text style={[styles.barBtnText, { color: palette.textPrimary }]}>45°</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Pressable
                onPress={() => {
                  void hapticSelection();
                  onEditTable();
                }}
                style={styles.barBtn}
                accessibilityLabel="Edit table cells"
              >
                <Edit3 size={15} color={palette.accent} />
                <Text style={[styles.barBtnText, { color: palette.accent }]}>Edit Cells</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  void hapticSelection();
                  onAddTableRow();
                }}
                style={styles.barBtn}
                accessibilityLabel="Add table row"
              >
                <Plus size={14} color={palette.textPrimary} />
                <Text style={[styles.barBtnText, { color: palette.textPrimary }]}>Row</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  void hapticSelection();
                  onAddTableCol();
                }}
                style={styles.barBtn}
                accessibilityLabel="Add table column"
              >
                <Plus size={14} color={palette.textPrimary} />
                <Text style={[styles.barBtnText, { color: palette.textPrimary }]}>Col</Text>
              </Pressable>
            </>
          )}

          <Pressable
            onPress={() => {
              void hapticImpact('light');
              onDuplicate();
            }}
            style={styles.barBtn}
            accessibilityLabel="Duplicate object"
          >
            <CopyPlus size={15} color={palette.textPrimary} />
          </Pressable>

          <Pressable
            onPress={() => {
              void hapticImpact('medium');
              onDelete();
            }}
            style={styles.barBtn}
            accessibilityLabel="Delete object"
          >
            <Trash2 size={15} color={palette.danger} />
          </Pressable>

          <Pressable
            onPress={() => {
              void hapticSelection();
              onDone();
            }}
            style={[styles.doneBtn, { backgroundColor: palette.accent }]}
            accessibilityLabel="Done editing object"
          >
            <Check size={14} color="#FFFFFF" />
            <Text style={styles.doneText}>Done</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    position: 'absolute',
    borderWidth: 2,
    borderRadius: 4,
    backgroundColor: 'rgba(226, 85, 110, 0.05)',
  },
  handleHit: {
    position: 'absolute',
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handleDot: {
    width: 16,
    height: 16,
    borderRadius: radii.pill,
    backgroundColor: '#FFFFFF',
    borderWidth: 2.5,
  },
  barAnchor: {
    position: 'absolute',
    left: spacing.sm,
    right: spacing.sm,
    alignItems: 'center',
    zIndex: 24,
  },
  actionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 2,
    padding: 4,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  barBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 34,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.pill,
  },
  barBtnText: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
  },
  doneBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 34,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.pill,
    marginLeft: 2,
  },
  doneText: {
    color: '#FFFFFF',
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
  },
});
