import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Input } from '@/components/Input';
import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { normalizeTag } from '@/utils';

interface TagInputProps {
  value: string[];
  onChange: (tags: string[]) => void;
  /** Existing tags across all tasks, offered as quick-add suggestions. */
  suggestions?: string[];
}

/**
 * Compact editor for a task's free-form tags: existing tags render as removable
 * chips, an inline field adds new ones (normalised on submit), and any known
 * tags not yet applied show as tappable suggestions.
 */
export function TagInput({ value, onChange, suggestions = [] }: TagInputProps) {
  const theme = useTheme();
  const [draft, setDraft] = useState('');

  const add = (raw: string) => {
    const tag = normalizeTag(raw);
    if (!tag || value.includes(tag)) {
      setDraft('');
      return;
    }
    onChange([...value, tag]);
    setDraft('');
  };

  const remove = (tag: string) => onChange(value.filter((t) => t !== tag));

  const unused = suggestions.filter((s) => !value.includes(s)).slice(0, 8);

  return (
    <View style={styles.wrap}>
      {value.length > 0 && (
        <View style={styles.chips}>
          {value.map((tag) => (
            <Pressable
              key={tag}
              onPress={() => remove(tag)}
              accessibilityRole="button"
              accessibilityLabel={`Remove tag ${tag}`}
              style={[styles.chip, { backgroundColor: theme.colors.accentSoft }]}
            >
              <Text variant="caption" style={{ color: theme.colors.accentDeep, fontWeight: '600' }}>
                #{tag}
              </Text>
              <Ionicons name="close" size={12} color={theme.colors.accentDeep} />
            </Pressable>
          ))}
        </View>
      )}

      <Input
        value={draft}
        onChangeText={setDraft}
        placeholder="Add a tag…"
        icon="pricetag-outline"
        autoCapitalize="none"
        returnKeyType="done"
        onSubmitEditing={() => add(draft)}
        blurOnSubmit={false}
        accessibilityLabel="Add a tag"
      />

      {unused.length > 0 && (
        <View style={styles.chips}>
          {unused.map((tag) => (
            <Pressable
              key={tag}
              onPress={() => add(tag)}
              accessibilityRole="button"
              accessibilityLabel={`Add tag ${tag}`}
              style={[styles.suggestion, { borderColor: theme.colors.border }]}
            >
              <Text variant="caption" color="textMuted">
                #{tag}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing['xs+'] },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingLeft: spacing['sm+'],
    paddingRight: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.full,
  },
  suggestion: {
    paddingHorizontal: spacing['sm+'],
    paddingVertical: spacing.xs,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
