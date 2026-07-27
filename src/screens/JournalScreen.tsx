import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { IconButton } from '@/components/IconButton';
import { Input } from '@/components/Input';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { selectJournalEntries, useJournalStore } from '@/store/journalStore';
import { confirmDialog, formatDate, haptic, relativeDay } from '@/utils';

/**
 * Free-form journaling — a compose area over a history of past entries. Distinct
 * from the mood check-in (structured) and the evening reflection (guided). Tap a
 * past entry to edit it in place.
 */
export function JournalScreen() {
  const theme = useTheme();
  const navigation = useNavigation();
  const entries = useJournalStore(selectJournalEntries);
  const add = useJournalStore((s) => s.add);
  const update = useJournalStore((s) => s.update);
  const remove = useJournalStore((s) => s.remove);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');

  const reset = () => {
    setEditingId(null);
    setTitle('');
    setBody('');
  };

  const save = () => {
    if (!body.trim()) return;
    haptic.success();
    if (editingId) update(editingId, { title, body });
    else void add({ title, body });
    reset();
  };

  const startEdit = (id: string, t: string | undefined, b: string) => {
    setEditingId(id);
    setTitle(t ?? '');
    setBody(b);
  };

  const confirmDelete = async (id: string) => {
    const ok = await confirmDialog({
      title: 'Delete entry',
      message: 'Remove this journal entry?',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    if (editingId === id) reset();
    void remove(id);
  };

  return (
    <Screen scroll>
      <View style={styles.header}>
        <IconButton icon="chevron-back" onPress={() => navigation.goBack()} />
        <Text variant="title">Journal</Text>
        <View style={{ width: 40 }} />
      </View>

      <Card padding={spacing.lg} style={styles.composer}>
        <Text variant="label" color="textMuted">
          {editingId ? 'Edit entry' : "What's on your mind?"}
        </Text>
        <Input value={title} onChangeText={setTitle} placeholder="Title (optional)" />
        <Input
          value={body}
          onChangeText={setBody}
          placeholder="Write freely — thoughts, feelings, whatever's here."
          multiline
          style={styles.bodyInput}
        />
        <View style={styles.composerActions}>
          {editingId && (
            <Button label="Cancel" variant="ghost" onPress={reset} style={styles.cancelBtn} />
          )}
          <Button
            label={editingId ? 'Save changes' : 'Save entry'}
            icon="checkmark"
            onPress={save}
            style={styles.saveBtn}
          />
        </View>
      </Card>

      {entries.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="book-outline" size={22} color={theme.colors.textFaint} />
          <Text variant="body" color="textMuted" center>
            No entries yet. Your first thought starts here.
          </Text>
        </View>
      ) : (
        <View style={styles.list}>
          {entries.map((e) => (
            <Pressable
              key={e.id}
              onPress={() => startEdit(e.id, e.title, e.body)}
              style={({ pressed }) => [pressed && { opacity: theme.interaction.pressedOpacity }]}
              accessibilityRole="button"
              accessibilityLabel={`Edit journal entry from ${formatDate(e.date)}`}
            >
              <Card padding={spacing.md}>
                <View style={styles.entryHead}>
                  <Text variant="caption" color="textMuted">
                    {relativeDay(e.date)}
                  </Text>
                  <Pressable
                    onPress={() => void confirmDelete(e.id)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Delete entry"
                  >
                    <Ionicons name="trash-outline" size={15} color={theme.colors.textFaint} />
                  </Pressable>
                </View>
                {e.title ? (
                  <Text variant="bodyStrong" numberOfLines={1}>
                    {e.title}
                  </Text>
                ) : null}
                <Text variant="body" color="textSecondary" numberOfLines={3}>
                  {e.body}
                </Text>
              </Card>
            </Pressable>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.sm,
    marginBottom: spacing.md,
  },
  composer: { gap: spacing.sm },
  bodyInput: { minHeight: 120 },
  composerActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  cancelBtn: { flex: 1 },
  saveBtn: { flex: 2 },
  empty: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing['2xl'] },
  list: { gap: spacing.sm, marginTop: spacing.lg },
  entryHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
});
