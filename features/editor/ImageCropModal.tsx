/**
 * Visual Image Crop Studio modal for "I Love Notes".
 * Uses native Responder events on 4 draggable corner handles + aspect presets
 * (Free, 1:1, 4:3, 16:9, Reset) so users can crop any placed photo cleanly.
 */

import React, { useRef, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';
import { Check, RotateCcw, X } from 'lucide-react-native';
import type { CanvasObject, ImageCropRect, ImageObjectPayload } from '../../data/models/types';
import { AppButton } from '../../ui/components/AppButton';
import { IconButton } from '../../ui/components/IconButton';
import { useTheme } from '../../ui/theme/ThemeProvider';
import { radii, spacing, touchTarget, typography } from '../../ui/theme/tokens';
import { hapticSelection } from '../../ui/utils/haptics';

interface ImageCropModalProps {
  visible: boolean;
  object: CanvasObject | null;
  onClose: () => void;
  onApply: (crop: ImageCropRect, newAspectRatio: number) => void;
}

type CornerKey = 'tl' | 'tr' | 'bl' | 'br';

const FULL_CROP: ImageCropRect = { x: 0, y: 0, width: 1, height: 1 };
const MIN_CROP_FRAC = 0.15;

export function ImageCropModal(props: ImageCropModalProps) {
  if (!props.visible || !props.object || props.object.type !== 'image') return null;
  return (
    <ImageCropModalContent
      key={props.object.id}
      object={props.object}
      onClose={props.onClose}
      onApply={props.onApply}
    />
  );
}

function ImageCropModalContent({
  object,
  onClose,
  onApply,
}: {
  object: CanvasObject;
  onClose: () => void;
  onApply: (crop: ImageCropRect, newAspectRatio: number) => void;
}) {
  const { palette } = useTheme();
  const payload = object.payload as unknown as ImageObjectPayload;
  const origAspect = payload.aspectRatio > 0.1 ? payload.aspectRatio : 1.33;

  const [crop, setCrop] = useState<ImageCropRect>(payload.crop ?? FULL_CROP);
  const [stageSize, setStageSize] = useState({ width: 300, height: 300 });
  const dragStartRef = useRef<{
    pageX: number;
    pageY: number;
    startCrop: ImageCropRect;
  } | null>(null);

  // Compute exact displayed image box inside stage
  const imgBox = (() => {
    const availW = Math.max(stageSize.width - 32, 120);
    const availH = Math.max(stageSize.height - 32, 120);
    let w = availW;
    let h = w / origAspect;
    if (h > availH) {
      h = availH;
      w = h * origAspect;
    }
    return {
      width: w,
      height: h,
      left: (stageSize.width - w) * 0.5,
      top: (stageSize.height - h) * 0.5,
    };
  })();

  const onStageLayout = (e: LayoutChangeEvent) => {
    setStageSize({
      width: e.nativeEvent.layout.width,
      height: e.nativeEvent.layout.height,
    });
  };

  const applyAspectPreset = (targetRatio: number | null) => {
    void hapticSelection();
    if (targetRatio === null) {
      setCrop(FULL_CROP);
      return;
    }
    // Fit centered crop rect with target visual ratio = (origAspect * cw) / ch
    let cw = 1;
    let ch = origAspect / targetRatio;
    if (ch > 1) {
      ch = 1;
      cw = targetRatio / origAspect;
    }
    cw = Math.min(1, Math.max(MIN_CROP_FRAC, cw));
    ch = Math.min(1, Math.max(MIN_CROP_FRAC, ch));
    setCrop({
      x: (1 - cw) * 0.5,
      y: (1 - ch) * 0.5,
      width: cw,
      height: ch,
    });
  };

  const handleCornerGrant = (evt: GestureResponderEvent) => {
    dragStartRef.current = {
      pageX: evt.nativeEvent.pageX,
      pageY: evt.nativeEvent.pageY,
      startCrop: crop,
    };
  };

  const handleCornerMove = (corner: CornerKey, evt: GestureResponderEvent) => {
    const start = dragStartRef.current;
    if (!start) return;
    const dx = (evt.nativeEvent.pageX - start.pageX) / Math.max(imgBox.width, 1);
    const dy = (evt.nativeEvent.pageY - start.pageY) / Math.max(imgBox.height, 1);
    const s = start.startCrop;
    const right = s.x + s.width;
    const bottom = s.y + s.height;

    let nextX = s.x;
    let nextY = s.y;
    let nextRight = right;
    let nextBottom = bottom;

    if (corner === 'tl' || corner === 'bl') {
      nextX = Math.max(0, Math.min(right - MIN_CROP_FRAC, s.x + dx));
    }
    if (corner === 'tr' || corner === 'br') {
      nextRight = Math.min(1, Math.max(s.x + MIN_CROP_FRAC, right + dx));
    }
    if (corner === 'tl' || corner === 'tr') {
      nextY = Math.max(0, Math.min(bottom - MIN_CROP_FRAC, s.y + dy));
    }
    if (corner === 'bl' || corner === 'br') {
      nextBottom = Math.min(1, Math.max(s.y + MIN_CROP_FRAC, bottom + dy));
    }

    setCrop({
      x: nextX,
      y: nextY,
      width: Math.max(MIN_CROP_FRAC, nextRight - nextX),
      height: Math.max(MIN_CROP_FRAC, nextBottom - nextY),
    });
  };

  const handleApply = () => {
    const newAspect = (origAspect * crop.width) / Math.max(crop.height, 0.05);
    onApply(crop, newAspect);
    onClose();
  };

  const cropPx = {
    left: crop.x * imgBox.width,
    top: crop.y * imgBox.height,
    width: crop.width * imgBox.width,
    height: crop.height * imgBox.height,
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.root}>
        {/* Header */}
        <View style={styles.header}>
          <IconButton
            icon={<X size={22} color="#FFFFFF" />}
            onPress={onClose}
            accessibilityLabel="Cancel crop"
          />
          <Text style={styles.headerTitle}>Crop Image</Text>
          <IconButton
            icon={<RotateCcw size={20} color="#FFFFFF" />}
            onPress={() => applyAspectPreset(null)}
            accessibilityLabel="Reset crop"
          />
        </View>

        {/* Interactive Image Stage */}
        <View style={styles.stage} onLayout={onStageLayout}>
          <View
            style={{
              position: 'absolute',
              left: imgBox.left,
              top: imgBox.top,
              width: imgBox.width,
              height: imgBox.height,
            }}
          >
            <Image
              source={{ uri: payload.uri }}
              style={StyleSheet.absoluteFill}
              resizeMode="stretch"
            />

            {/* Dimmed outside mask */}
            <View
              pointerEvents="none"
              style={[styles.dimMask, { top: 0, left: 0, right: 0, height: cropPx.top }]}
            />
            <View
              pointerEvents="none"
              style={[
                styles.dimMask,
                {
                  top: cropPx.top + cropPx.height,
                  left: 0,
                  right: 0,
                  bottom: 0,
                },
              ]}
            />
            <View
              pointerEvents="none"
              style={[
                styles.dimMask,
                {
                  top: cropPx.top,
                  left: 0,
                  width: cropPx.left,
                  height: cropPx.height,
                },
              ]}
            />
            <View
              pointerEvents="none"
              style={[
                styles.dimMask,
                {
                  top: cropPx.top,
                  left: cropPx.left + cropPx.width,
                  right: 0,
                  height: cropPx.height,
                },
              ]}
            />

            {/* Active Crop Frame + rule-of-thirds grid */}
            <View
              pointerEvents="none"
              style={[
                styles.cropFrame,
                {
                  left: cropPx.left,
                  top: cropPx.top,
                  width: cropPx.width,
                  height: cropPx.height,
                },
              ]}
            >
              <View style={[styles.thirdLineH, { top: '33.3%' }]} />
              <View style={[styles.thirdLineH, { top: '66.6%' }]} />
              <View style={[styles.thirdLineV, { left: '33.3%' }]} />
              <View style={[styles.thirdLineV, { left: '66.6%' }]} />
            </View>

            {/* 4 Draggable Corner Crop Handles (36×36pt touch targets) */}
            {(
              [
                { key: 'tl' as CornerKey, left: cropPx.left, top: cropPx.top },
                { key: 'tr' as CornerKey, left: cropPx.left + cropPx.width, top: cropPx.top },
                { key: 'bl' as CornerKey, left: cropPx.left, top: cropPx.top + cropPx.height },
                {
                  key: 'br' as CornerKey,
                  left: cropPx.left + cropPx.width,
                  top: cropPx.top + cropPx.height,
                },
              ] as const
            ).map((h) => (
              <View
                key={h.key}
                onStartShouldSetResponder={() => true}
                onMoveShouldSetResponder={() => true}
                onResponderGrant={handleCornerGrant}
                onResponderMove={(e) => handleCornerMove(h.key, e)}
                onResponderRelease={() => {
                  dragStartRef.current = null;
                }}
                style={[styles.cornerHit, { left: h.left - 18, top: h.top - 18 }]}
              >
                <View style={[styles.cornerDot, { borderColor: palette.accent }]} />
              </View>
            ))}
          </View>
        </View>

        {/* Aspect Ratio Presets + Apply Footer */}
        <View style={styles.footer}>
          <View style={styles.presetRow}>
            {[
              { label: 'Free', ratio: null },
              { label: '1:1', ratio: 1 },
              { label: '4:3', ratio: 4 / 3 },
              { label: '16:9', ratio: 16 / 9 },
            ].map((p) => (
              <Pressable
                key={p.label}
                onPress={() => applyAspectPreset(p.ratio)}
                style={styles.presetChip}
              >
                <Text style={styles.presetText}>{p.label}</Text>
              </Pressable>
            ))}
          </View>

          <AppButton
            label="Apply Crop"
            fullWidth
            icon={<Check size={17} color="#FFFFFF" />}
            onPress={handleApply}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#101217',
    paddingTop: spacing.xxl,
    paddingBottom: spacing.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    minHeight: 52,
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: typography.size.heading,
    fontWeight: typography.weight.semibold,
  },
  stage: {
    flex: 1,
    position: 'relative',
  },
  dimMask: {
    position: 'absolute',
    backgroundColor: 'rgba(0, 0, 0, 0.58)',
  },
  cropFrame: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  thirdLineH: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255,255,255,0.4)',
  },
  thirdLineV: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255,255,255,0.4)',
  },
  cornerHit: {
    position: 'absolute',
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cornerDot: {
    width: 18,
    height: 18,
    borderRadius: radii.pill,
    backgroundColor: '#FFFFFF',
    borderWidth: 3,
  },
  footer: {
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  presetRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  presetChip: {
    minHeight: touchTarget.minSize,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetText: {
    color: '#FFFFFF',
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
  },
});
