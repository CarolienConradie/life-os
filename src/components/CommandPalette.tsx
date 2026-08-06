import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { useResponsive } from '@/hooks/useResponsive';
import { useTheme } from '@/hooks/useTheme';

import { Text } from './Text';

/**
 * Small global signal that any component (e.g. the sidebar's Quick find pill)
 * can call to open the palette without needing a ref or context.
 */
type Listener = () => void;
const listeners = new Set<Listener>();
export function openCommandPalette() {
  listeners.forEach((l) => l());
}

export interface Command {
  id: string;
  label: string;
  hint?: string;
  icon: keyof typeof Ionicons.glyphMap;
  group: string;
  keywords?: string[];
  onRun: () => void;
}

interface CommandPaletteProps {
  commands: Command[];
  /** When set, a non-empty query offers a top "Create task …" row that captures
   *  whatever was typed (parsed for date/time/#tag/!priority downstream). */
  onCreateTask?: (text: string) => void;
}

/**
 * Desktop command palette (⌘K / Ctrl+K). Quick navigation, capture, and ritual
 * triggers without touching the mouse. Hidden on mobile.
 */
export function CommandPalette({ commands, onCreateTask }: CommandPaletteProps) {
  const theme = useTheme();
  const { isWide } = useResponsive();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);

  // Bind global ⌘K / Ctrl+K to open
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    function handler(e: KeyboardEvent) {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((v) => !v);
      } else if (e.key === 'Escape' && open) {
        setOpen(false);
      }
    }
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open]);

  // Subscribe to the imperative open signal (used by the sidebar pill).
  useEffect(() => {
    const l = () => setOpen(true);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);

  const filtered = useMemo(() => {
    const trimmed = query.trim();
    const q = trimmed.toLowerCase();
    const matches = !q
      ? commands
      : commands.filter((c) => {
          const haystack = [c.label, c.hint, c.group, ...(c.keywords ?? [])]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return haystack.includes(q);
        });
    // A non-empty query offers task capture as the first, pre-selected row —
    // type the task and press Enter, the classic quick-add gesture.
    if (trimmed && onCreateTask) {
      const capture: Command = {
        id: '__capture__',
        label: `Create task “${trimmed}”`,
        hint: '↵',
        icon: 'add-circle-outline',
        group: 'Capture',
        onRun: () => onCreateTask(trimmed),
      };
      return [capture, ...matches];
    }
    return matches;
  }, [commands, query, onCreateTask]);

  useEffect(() => setActiveIdx(0), [query]);

  // Group commands by group for display
  const grouped = useMemo(() => {
    const out: { group: string; items: Command[] }[] = [];
    let lastGroup = '';
    filtered.forEach((cmd) => {
      if (cmd.group !== lastGroup) {
        out.push({ group: cmd.group, items: [cmd] });
        lastGroup = cmd.group;
      } else {
        out[out.length - 1]?.items.push(cmd);
      }
    });
    return out;
  }, [filtered]);

  if (!isWide || Platform.OS !== 'web') return null;

  // Handles both the RN synthetic key event (native) and the DOM KeyboardEvent
  // (web) — their shapes differ, so this is a legitimate cross-platform escape.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function handleKey(e: any) {
    const k = e.nativeEvent?.key ?? e.key;
    if (k === 'ArrowDown') {
      e.preventDefault?.();
      setActiveIdx((i) => Math.min(i + 1, filtered.length - 1));
    } else if (k === 'ArrowUp') {
      e.preventDefault?.();
      setActiveIdx((i) => Math.max(i - 1, 0));
    } else if (k === 'Enter') {
      e.preventDefault?.();
      const cmd = filtered[activeIdx];
      if (cmd) {
        setOpen(false);
        setQuery('');
        cmd.onRun();
      }
    }
  }

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
      <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
        <Pressable
          onPress={(e) => e.stopPropagation()}
          style={[
            styles.panel,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              ...(theme.shadow.lg as object),
            },
          ]}
        >
          <View style={[styles.searchRow, { borderBottomColor: theme.colors.borderSoft }]}>
            <Ionicons name="search" size={18} color={theme.colors.textMuted} />
            <TextInput
              autoFocus
              value={query}
              onChangeText={setQuery}
              onKeyPress={handleKey}
              placeholder={
                onCreateTask ? 'Search, or type a new task…' : 'Type a command or search…'
              }
              placeholderTextColor={theme.colors.textFaint}
              style={[styles.input, { color: theme.colors.text }]}
            />
            <View style={[styles.kbd, { borderColor: theme.colors.border }]}>
              <Text variant="caption" color="textMuted" style={{ fontWeight: '600' }}>
                esc
              </Text>
            </View>
          </View>

          <View style={styles.results}>
            {filtered.length === 0 ? (
              <View style={styles.emptyRow}>
                <Text variant="body" color="textMuted">
                  No matches.
                </Text>
              </View>
            ) : (
              grouped.map((g) => (
                <View key={g.group}>
                  <Text variant="label" color="textFaint" style={styles.groupLabel}>
                    {g.group}
                  </Text>
                  {g.items.map((cmd) => {
                    const flatIdx = filtered.indexOf(cmd);
                    const active = flatIdx === activeIdx;
                    return (
                      <Pressable
                        key={cmd.id}
                        onPress={() => {
                          setOpen(false);
                          setQuery('');
                          cmd.onRun();
                        }}
                        onHoverIn={() => setActiveIdx(flatIdx)}
                        style={[
                          styles.row,
                          { backgroundColor: active ? theme.colors.accentSoft : 'transparent' },
                        ]}
                      >
                        <Ionicons
                          name={cmd.icon}
                          size={16}
                          color={active ? theme.colors.accentDeep : theme.colors.textSecondary}
                        />
                        <Text
                          variant="body"
                          style={{
                            flex: 1,
                            color: active ? theme.colors.accentDeep : theme.colors.text,
                            fontWeight: active ? '600' : '400',
                          }}
                        >
                          {cmd.label}
                        </Text>
                        {cmd.hint && (
                          <Text variant="caption" color="textMuted">
                            {cmd.hint}
                          </Text>
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              ))
            )}
          </View>

          <View style={[styles.footer, { borderTopColor: theme.colors.borderSoft }]}>
            <View style={styles.hint}>
              <View style={[styles.kbd, { borderColor: theme.colors.border }]}>
                <Text variant="caption" color="textMuted" style={{ fontWeight: '600' }}>
                  ↑↓
                </Text>
              </View>
              <Text variant="caption" color="textMuted">
                navigate
              </Text>
            </View>
            <View style={styles.hint}>
              <View style={[styles.kbd, { borderColor: theme.colors.border }]}>
                <Text variant="caption" color="textMuted" style={{ fontWeight: '600' }}>
                  ↵
                </Text>
              </View>
              <Text variant="caption" color="textMuted">
                select
              </Text>
            </View>
            <View style={{ flex: 1 }} />
            <Text variant="caption" color="textFaint">
              ⌘K to toggle
            </Text>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 120,
    paddingHorizontal: 20,
  },
  panel: {
    width: '100%',
    maxWidth: 580,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  input: {
    flex: 1,
    fontSize: 16,
    outlineStyle: 'none' as unknown as undefined,
    borderWidth: 0,
  },
  kbd: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
    minWidth: 22,
    alignItems: 'center',
  },
  results: {
    maxHeight: 360,
    paddingVertical: 6,
  },
  groupLabel: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  emptyRow: {
    paddingHorizontal: 16,
    paddingVertical: 24,
    alignItems: 'center',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 5 },
});
