/**
 * Create Folder modal supporting custom folder colors and nested parent folders.
 */

import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Check, FolderPlus, X } from 'lucide-react-native';
import { AppButton } from '../../ui/components/AppButton';
import { IconButton } from '../../ui/components/IconButton';
import { useTheme } from '../../ui/theme/ThemeProvider';
import {
  createSoftShadow,
  FOLDER_COLORS,
  radii,
  spacing,
  touchTarget,
  typography,
} from '../../ui/theme/tokens';
import { hapticSelection } from '../../ui/utils/haptics';

interface CreateFolderModalProps {
  visible: boolean;
  parentFolderName?: string | null;
  onClose: () => void;
  onCreate: (name: string, color: string) => Promise<void>;
}

export function CreateFolderModal(props: CreateFolderModalProps) {
  if (!props.visible) return null;
  return <CreateFolderModalContent {...props} />;
}

function CreateFolderModalContent({
  visible,
  parentFolderName,
  onClose,
  onCreate,
}: CreateFolderModalProps) {
  const { palette } = useTheme();
  const [name, setName] = useState('');
  const [color, setColor] = useState<string>(FOLDER_COLORS[0].color);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await onCreate(name.trim() || 'Untitled Folder', color);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.backdrop, { backgroundColor: palette.bgOverlay }]}
      >
        <View
          style={[
            styles.card,
            createSoftShadow(palette, 'lg'),
            { backgroundColor: palette.bgSurface, borderColor: palette.border },
          ]}
        >
          <View style={[styles.header, { borderBottomColor: palette.borderSubtle }]}>
            <View>
              <Text style={[styles.title, { color: palette.textPrimary }]}>New Folder</Text>
              {parentFolderName ? (
                <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
                  Inside {parentFolderName}
                </Text>
              ) : null}
            </View>
            <IconButton
              icon={<X size={20} color={palette.textSecondary} />}
              onPress={onClose}
              accessibilityLabel="Close new folder dialog"
            />
          </View>

          <View style={styles.body}>
            <Text style={[styles.label, { color: palette.textSecondary }]}>Folder Name</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="e.g. University, Work, Sketchbooks"
              placeholderTextColor={palette.textMuted}
              autoFocus={Platform.OS !== 'web'}
              returnKeyType="done"
              onSubmitEditing={handleSave}
              style={[
                styles.input,
                {
                  backgroundColor: palette.bgCanvas,
                  borderColor: palette.border,
                  color: palette.textPrimary,
                },
              ]}
            />

            <Text style={[styles.label, { color: palette.textSecondary, marginTop: spacing.lg }]}>
              Folder Color
            </Text>
            <View style={styles.swatchRow}>
              {FOLDER_COLORS.map((swatch) => {
                const selected = swatch.color === color;
                return (
                  <Pressable
                    key={swatch.id}
                    onPress={() => {
                      void hapticSelection();
                      setColor(swatch.color);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Select ${swatch.label} folder color`}
                    style={[
                      styles.swatch,
                      {
                        backgroundColor: swatch.color,
                        borderColor: selected ? palette.textPrimary : 'transparent',
                      },
                    ]}
                  >
                    {selected ? <Check size={16} color="#FFFFFF" strokeWidth={2.5} /> : null}
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={[styles.footer, { borderTopColor: palette.borderSubtle }]}>
            <AppButton label="Cancel" variant="ghost" onPress={onClose} />
            <AppButton
              label="Create Folder"
              loading={saving}
              onPress={handleSave}
              icon={<FolderPlus size={16} color={palette.textOnAccent} />}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    borderRadius: radii.xl,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: spacing.lg,
    paddingRight: spacing.xs,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: {
    fontSize: typography.size.heading,
    fontWeight: typography.weight.semibold,
  },
  subtitle: {
    fontSize: typography.size.caption,
  },
  body: {
    padding: spacing.lg,
  },
  label: {
    fontSize: typography.size.caption,
    fontWeight: typography.weight.semibold,
    marginBottom: spacing.xs,
  },
  input: {
    minHeight: touchTarget.minSize,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    fontSize: typography.size.body,
  },
  swatchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  swatch: {
    width: 40,
    height: 40,
    borderRadius: radii.pill,
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    padding: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
