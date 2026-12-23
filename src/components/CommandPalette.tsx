import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import { Pressable } from '@/components/Pressable';
import { INPUT_FONT_SIZE, radius, spacing } from '@/constants/theme';
import { useFocusReturn } from '@/hooks/useFocusReturn';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useResponsive } from '@/hooks/useResponsive';
import { useTheme } from '@/hooks/useTheme';
import { useOpenSheetsStore } from '@/store/openSheetsStore';
import { shortcutLabel } from '@/utils/keyboard';

import { ringedProps } from './ringed';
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
  /** Offered only once something is typed: finding any task by name would
   *  otherwise bury the short list the empty palette opens on. */
  searchOnly?: boolean;
  onRun: () => void;
}

interface CommandPaletteProps {
  commands: Command[];
  /** When set, a non-empty query offers a top "Create task …" row that captures
   *  whatever was typed (parsed for date/time/#tag/!priority downstream). */
  onCreateTask?: (text: string) => void;
  /** How the capture row reads what was typed: "email Sam · Tomorrow ·
   *  9:00 AM · Work", so a mis-reading is seen before Enter, not after. */
  captureLabel?: (text: string) => string;
}

/**
 * Desktop command palette (⌘K / Ctrl+K). Quick navigation, capture, and ritual
 * triggers without touching the mouse. Hidden on mobile.
 */
export function CommandPalette({ commands, onCreateTask, captureLabel }: CommandPaletteProps) {
  const theme = useTheme();
  const { isWide } = useResponsive();
  const reduced = useReducedMotion();
  const { height: viewportHeight } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);

  // Given back only when it's dismissed: a command moves focus somewhere of its own.
  const focusReturn = useFocusReturn(open);
  const dismiss = useCallback(() => {
    setOpen(false);
    focusReturn.restore();
  }, [focusReturn]);

  // Bind global ⌘K / Ctrl+K to open
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    function handler(e: KeyboardEvent) {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        // It would open behind a pop-up, and take the keys from it.
        if (useOpenSheetsStore.getState().open.length > 0) return;
        if (open) dismiss();
        else setOpen(true);
      } else if (e.key === 'Escape' && open) {
        dismiss();
      }
    }
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, dismiss]);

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
      ? commands.filter((c) => !c.searchOnly)
      : commands.filter((c) => {
          const haystack = [c.label, c.hint, c.group, ...(c.keywords ?? [])]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return haystack.includes(q);
        });
    // A non-empty query offers task capture as the first, pre-selected row:
    // type the task and press Enter, the classic quick-add gesture.
    if (trimmed && onCreateTask) {
      const capture: Command = {
        id: '__capture__',
        label: captureLabel ? `Create ${captureLabel(trimmed)}` : `Create task “${trimmed}”`,
        hint: '↵',
        icon: 'add-circle-outline',
        group: 'Capture',
        onRun: () => onCreateTask(trimmed),
      };
      return [capture, ...matches];
    }
    return matches;
  }, [commands, query, onCreateTask, captureLabel]);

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

  // The panel is pinned near the top of the viewport, so the results list has to
  // fit in whatever is left over, otherwise the last rows spill past the panel
  // and sit on top of the footer hints. Reserve the chrome (search row, footer,
  // bottom breathing room) and give the remainder to the scroll area.
  const topOffset = Math.min(120, Math.round(viewportHeight * 0.12));
  const resultsMaxHeight = Math.max(160, viewportHeight - topOffset - CHROME_HEIGHT);

  // Handles both the RN synthetic key event (native) and the DOM KeyboardEvent
  // (web): their shapes differ, so this is a legitimate cross-platform escape.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function handleKey(e: any) {
    const k = e.nativeEvent?.key ?? e.key;
    if (k === 'Escape') {
      // The field keeps its keys from the listener above, and the pop-up only
      // hears Escape itself once it has finished fading in.
      dismiss();
    } else if (k === 'ArrowDown') {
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
    <Modal
      visible={open}
      transparent
      animationType={reduced ? 'none' : 'fade'}
      onRequestClose={dismiss}
      aria-label="Quick find"
    >
      {/* Beside the panel, not round it, and out of the tab order: Escape is the
          keyboard's way out. */}
      <Pressable
        tabIndex={-1}
        importantForAccessibility="no"
        accessibilityElementsHidden
        style={styles.backdrop}
        onPress={dismiss}
      />
      <View style={[styles.wrap, { paddingTop: topOffset }]} pointerEvents="box-none">
        <View
          style={[
            styles.panel,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              ...(theme.shadow.lg as object),
            },
          ]}
        >
          {/* The one field here, focused for as long as this is open: the accent
              line under the row is its focus mark, in place of a ring. */}
          <View
            {...ringedProps}
            style={[styles.searchRow, { borderBottomColor: theme.colors.accentDeep }]}
          >
            <Ionicons name="search" size={18} color={theme.colors.textMuted} />
            <TextInput
              autoFocus
              accessibilityLabel={onCreateTask ? 'Search, or add a task' : 'Search commands'}
              value={query}
              onChangeText={setQuery}
              onKeyPress={handleKey}
              placeholder={
                onCreateTask ? 'Search, or type a new task…' : 'Type a command or search…'
              }
              placeholderTextColor={theme.colors.textMuted}
              style={[styles.input, { color: theme.colors.text }]}
            />
            <View style={[styles.kbd, { borderColor: theme.colors.border }]}>
              <Text variant="caption" color="textMuted" style={{ fontWeight: '600' }}>
                esc
              </Text>
            </View>
          </View>

          <ScrollView
            style={{ maxHeight: resultsMaxHeight }}
            contentContainerStyle={styles.results}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {filtered.length === 0 ? (
              <View style={styles.emptyRow}>
                <Text variant="body" color="textMuted">
                  No matches.
                </Text>
              </View>
            ) : (
              grouped.map((g) => (
                <View key={g.group}>
                  <Text variant="label" color="textMuted" style={styles.groupLabel}>
                    {g.group}
                  </Text>
                  {g.items.map((cmd) => {
                    const flatIdx = filtered.indexOf(cmd);
                    const active = flatIdx === activeIdx;
                    return (
                      <Pressable
                        key={cmd.id}
                        accessibilityRole="button"
                        accessibilityLabel={cmd.label}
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
          </ScrollView>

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
            <Text variant="caption" color="textMuted">
              {shortcutLabel('K')} to toggle
            </Text>
          </View>
        </View>
      </View>
    </Modal>
  );
}

/** Search row (52) + footer (42) + bottom breathing room (40). Kept in sync with
 *  the `searchRow` / `footer` styles below. */
const CHROME_HEIGHT = 134;

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.35)' },
  wrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingHorizontal: spacing.xl,
  },
  panel: {
    width: '100%',
    maxWidth: 580,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['sm+'],
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing['md+'],
    borderBottomWidth: 2,
  },
  input: {
    flex: 1,
    fontSize: INPUT_FONT_SIZE,
    borderWidth: 0,
  },
  kbd: {
    paddingHorizontal: spacing['xs+'],
    paddingVertical: spacing['2xs'],
    borderRadius: radius.xs,
    borderWidth: StyleSheet.hairlineWidth,
    minWidth: 22,
    alignItems: 'center',
  },
  results: {
    paddingVertical: spacing['xs+'],
  },
  groupLabel: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing['sm+'],
    paddingBottom: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing['sm+'],
  },
  emptyRow: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing['2xl'],
    alignItems: 'center',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['md+'],
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing['sm+'],
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  hint: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
});
