import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Chip } from '@/components/Chip';
import { firstEmoji, HabitIcon, isIconName } from '@/components/HabitIcon';
import { Input } from '@/components/Input';
import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/Text';
import { colorName, HABIT_COLORS, HABIT_ICONS } from '@/constants/prompts';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';

/** Every outline icon in the bundled set: the style the quick picks use. */
const ALL_ICONS = Object.keys(Ionicons.glyphMap)
  .filter((n) => n.endsWith('-outline'))
  .sort();

/** How many search results to draw at once. Typing narrows it. */
const SHOWN = 60;

/**
 * Choosing a habit's icon: twenty-four quick picks, a search over the rest of
 * the icon set, or any emoji.
 *
 * Twelve icons used to be the whole choice. The icon font already ships about
 * four hundred outline icons, so searching them costs nothing to download, and
 * an emoji costs less still: every phone and desktop has an emoji keyboard,
 * so the picker takes whatever is typed or pasted rather than shipping a list.
 */
export function HabitIconPicker({
  icon,
  color,
  onChange,
}: {
  icon: string;
  color: string;
  onChange: (icon: string) => void;
}) {
  const theme = useTheme();
  const [mode, setMode] = useState<'quick' | 'search' | 'emoji'>('quick');
  const [query, setQuery] = useState('');
  const [emojiText, setEmojiText] = useState('');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/\s+/g, '-');
    return (q ? ALL_ICONS.filter((n) => n.includes(q)) : ALL_ICONS).slice(0, SHOWN);
  }, [query]);

  // The chosen icon stays visible in the grid even when it is not a quick pick.
  const quick = HABIT_ICONS.includes(icon) ? HABIT_ICONS : [icon, ...HABIT_ICONS];

  const tile = (name: string) => {
    const active = icon === name;
    return (
      <Pressable
        key={name}
        onPress={() => onChange(name)}
        accessibilityRole="button"
        accessibilityLabel={
          isIconName(name)
            ? `Icon ${name.replace(/-outline$/, '').replace(/-/g, ' ')}`
            : `Emoji ${name}`
        }
        accessibilityState={{ selected: active }}
        aria-pressed={active}
        style={[
          styles.tile,
          {
            backgroundColor: active ? color + '22' : theme.colors.backgroundDim,
            borderColor: active ? color : 'transparent',
          },
        ]}
      >
        <HabitIcon
          icon={name}
          size={20}
          color={active ? theme.colors.text : theme.colors.textMuted}
        />
      </Pressable>
    );
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.grid}>{quick.map(tile)}</View>

      <View style={styles.modes}>
        <Chip
          label="More icons"
          icon="search-outline"
          selected={mode === 'search'}
          onPress={() => setMode(mode === 'search' ? 'quick' : 'search')}
        />
        <Chip
          label="Emoji"
          icon="happy-outline"
          selected={mode === 'emoji'}
          onPress={() => setMode(mode === 'emoji' ? 'quick' : 'emoji')}
        />
      </View>

      {mode === 'search' && (
        <View style={styles.panel}>
          <Input
            value={query}
            onChangeText={setQuery}
            placeholder={`Search ${ALL_ICONS.length} icons: water, book, run…`}
            accessibilityLabel="Search icons"
            autoCapitalize="none"
          />
          {results.length === 0 ? (
            <Text variant="caption" color="textMuted">
              No icon matches “{query}”. An emoji might.
            </Text>
          ) : (
            <View style={styles.grid}>{results.map(tile)}</View>
          )}
        </View>
      )}

      {mode === 'emoji' && (
        <View style={styles.panel}>
          <Input
            value={emojiText}
            onChangeText={(text) => {
              const emoji = firstEmoji(text);
              setEmojiText(emoji ?? text);
              if (emoji) onChange(emoji);
            }}
            placeholder="Type or paste an emoji"
            accessibilityLabel="Emoji for this habit"
          />
          <Text variant="caption" color="textMuted">
            Your keyboard’s emoji key, or Ctrl+Cmd+Space on a Mac, Windows+. on a PC.
          </Text>
        </View>
      )}
    </View>
  );
}

/**
 * Choosing a habit's colour: sixteen that read on both themes, or any hex.
 *
 * A typed colour is the user's to choose and is not checked against the
 * themes: the palette is the safe set, and says so by being the default.
 */
export function HabitColorPicker({
  color,
  onChange,
}: {
  color: string;
  onChange: (color: string) => void;
}) {
  const theme = useTheme();
  const [hex, setHex] = useState('');
  const custom = !(HABIT_COLORS as readonly string[]).includes(color);
  const swatches: string[] = custom ? [...HABIT_COLORS, color] : [...HABIT_COLORS];

  return (
    <View style={styles.wrap}>
      <View style={styles.swatches}>
        {swatches.map((c) => (
          <Pressable
            key={c}
            onPress={() => onChange(c)}
            accessibilityRole="button"
            accessibilityLabel={`Colour: ${colorName(c)}`}
            accessibilityState={{ selected: color === c }}
            aria-pressed={color === c}
            style={[
              styles.swatch,
              { backgroundColor: c, borderColor: color === c ? theme.colors.text : 'transparent' },
            ]}
          />
        ))}
      </View>
      <Input
        value={hex}
        onChangeText={(text) => {
          setHex(text);
          const m = /^#?([0-9a-f]{6})$/i.exec(text.trim());
          if (m) onChange(`#${m[1]!.toUpperCase()}`);
        }}
        placeholder="Your own, as a hex code, like #4F8FA3"
        accessibilityLabel="Custom colour as a hex code"
        autoCapitalize="none"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  modes: { flexDirection: 'row', gap: spacing.sm },
  panel: { gap: spacing.sm },
  tile: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  swatch: { width: 32, height: 32, borderRadius: radius.full, borderWidth: 2 },
});
