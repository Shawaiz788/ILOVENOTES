import React from 'react';
import { View, Text, Pressable, StyleSheet, Switch } from 'react-native';
import { StudioSlider } from '../../ui/components/StudioSlider';
import { useTheme } from '../../ui/theme/ThemeProvider';
import { editorPalette } from './editorAppearance';
import { useSettingsStore } from '../settings/settingsStore';

type Props = { setIsSliding: (active: boolean) => void };

function Choices<T extends string>({
  title,
  choices,
  value,
  onChange,
}: {
  title: string;
  choices: readonly (readonly [T, string])[];
  value: T;
  onChange: (value: T) => void;
}) {
  const colors = editorPalette(useTheme().palette);
  return (
    <View style={styles.block}>
      <Text style={[styles.title, { color: colors.textPrimary }]}>{title}</Text>
      <View style={styles.row}>
        {choices.map(([id, label]) => {
          const selected = value === id;
          return (
            <Pressable
              key={id}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => onChange(id)}
              style={[
                styles.choice,
                { backgroundColor: selected ? colors.accentSoft : colors.group },
              ]}
            >
              <Text
                style={[styles.label, { color: selected ? colors.accent : colors.textPrimary }]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function LassoOptions() {
  const { lassoMode, setLassoMode } = useSettingsStore();
  return (
    <Choices
      title="Lasso shape"
      value={lassoMode}
      onChange={setLassoMode}
      choices={[
        ['freehand', 'Freehand'],
        ['rectangle', 'Rectangle'],
        ['square', 'Square'],
      ]}
    />
  );
}

export function ScribbleOptions({ setIsSliding }: Props) {
  const {
    scribbleMode,
    setScribbleMode,
    scribbleRadius,
    setScribbleRadius,
    scribbleToEraseEnabled,
  } = useSettingsStore();
  const colors = editorPalette(useTheme().palette);
  if (!scribbleToEraseEnabled) return null;
  return (
    <>
      <Choices
        title="Which strokes to erase"
        value={scribbleMode}
        onChange={setScribbleMode}
        choices={[
          ['majority', 'Mostly covered'],
          ['touch', 'Touched'],
          ['radius', 'Radius'],
        ]}
      />
      <Text style={[styles.caption, { color: colors.textSecondary }]}>
        {
          {
            majority: 'Erase a stroke only when the scribble covers at least 60% of its length.',
            touch: 'Erase a whole stroke as soon as the scribble touches it.',
            radius: 'Also erase strokes within the selected distance of the scribble.',
          }[scribbleMode]
        }
      </Text>
      {scribbleMode === 'radius' && (
        <StudioSlider
          label="Extra radius"
          valueLabel={scribbleRadius + ' pt'}
          min={1}
          max={20}
          step={1}
          value={scribbleRadius}
          onChange={setScribbleRadius}
          onSlidingStart={() => setIsSliding(true)}
          onSlidingEnd={() => setIsSliding(false)}
        />
      )}
    </>
  );
}

export function LaserOptions({ setIsSliding }: Props) {
  const { laserWidth, setLaserWidth, laserFadeAfterLift, setLaserFadeAfterLift } =
    useSettingsStore();
  const colors = editorPalette(useTheme().palette);
  return (
    <View style={styles.block}>
      <StudioSlider
        label="Laser thickness"
        valueLabel={laserWidth.toFixed(1) + ' pt'}
        min={1}
        max={16}
        step={0.1}
        value={laserWidth}
        onChange={setLaserWidth}
        onSlidingStart={() => setIsSliding(true)}
        onSlidingEnd={() => setIsSliding(false)}
      />
      <View style={styles.row}>
        <Text style={[styles.title, { flex: 1, color: colors.textPrimary }]}>
          Start fading after pen lift
        </Text>
        <Switch
          accessibilityLabel="Start fading after pen lift"
          value={laserFadeAfterLift}
          onValueChange={setLaserFadeAfterLift}
          trackColor={{ false: colors.bgSubtle, true: colors.accent }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 8, marginTop: 12, marginBottom: 8 },
  title: { fontSize: 14, fontWeight: '600' },
  row: { flexDirection: 'row', gap: 6, alignItems: 'center', minHeight: 44, flexWrap: 'wrap' },
  choice: {
    minHeight: 44,
    flexGrow: 1,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  label: { fontSize: 13, fontWeight: '500' },
  caption: { fontSize: 12, lineHeight: 17, marginBottom: 10 },
});
