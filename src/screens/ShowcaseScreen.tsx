import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Checkbox } from '@/components/Checkbox';
import { Chip } from '@/components/Chip';
import { EmptyState } from '@/components/EmptyState';
import { IconButton } from '@/components/IconButton';
import { Input } from '@/components/Input';
import { ProgressBar } from '@/components/ProgressBar';
import { ProgressRing } from '@/components/ProgressRing';
import { Screen } from '@/components/Screen';
import { SectionHeader } from '@/components/SectionHeader';
import { SegmentedControl } from '@/components/SegmentedControl';
import { Skeleton } from '@/components/Skeleton';
import { Text } from '@/components/Text';
import { motion, radius, spacing, type Theme } from '@/constants/theme';
import { IntentionPill, WeekStrip } from '@/features';
import { useTheme } from '@/hooks/useTheme';

/**
 * Component gallery — a live catalog of every primitive, feature composite,
 * and token used across the app. Rendered in-app rather than as a separate
 * Storybook build so it always mirrors production styles; gated behind
 * __DEV__ + a Profile screen entry so it doesn't ship to end users.
 *
 * Sections progress from small (tokens, primitives) to large (feature
 * composites) so a hiring manager reading top-to-bottom sees the design
 * system's building blocks first, then how they compose.
 */
export function ShowcaseScreen() {
  const theme = useTheme();
  const [checked, setChecked] = useState(false);
  const [seg, setSeg] = useState('a');
  const [input, setInput] = useState('');

  return (
    <Screen scroll>
      <View style={styles.header}>
        <Text variant="caption" color="textMuted">
          Design system · dev only
        </Text>
        <Text variant="title">Showcase</Text>
        <Text variant="body" color="textMuted">
          Every primitive, in one place. Toggle system dark/light to see both.
        </Text>
      </View>

      <ShowcaseSection title="Spacing" caption="4pt scale">
        <SpacingSwatches theme={theme} />
      </ShowcaseSection>

      <ShowcaseSection title="Radius">
        <RadiusSwatches theme={theme} />
      </ShowcaseSection>

      <ShowcaseSection title="Color · semantic" caption="Reads from the current theme">
        <ColorSwatches theme={theme} />
      </ShowcaseSection>

      <ShowcaseSection title="Typography">
        <View style={{ gap: spacing.sm }}>
          <Text variant="display">Display 32</Text>
          <Text variant="title">Title 24</Text>
          <Text variant="heading">Heading 19</Text>
          <Text variant="subheading">Subheading 16</Text>
          <Text variant="body">Body 15 — the workhorse; used for most UI copy.</Text>
          <Text variant="bodyStrong">BodyStrong 15 — semibold emphasis inline.</Text>
          <Text variant="caption" color="textMuted">
            Caption 13 — for meta, timestamps, status.
          </Text>
          <Text variant="label" color="textFaint">
            LABEL 11 — uppercase eyebrows
          </Text>
          <Text variant="serif">Serif — reserved for reflective moments and intentions.</Text>
        </View>
      </ShowcaseSection>

      <ShowcaseSection title="Motion" caption="Duration tokens (ms)">
        <View style={styles.tokenGrid}>
          <TokenTile label="fast" value={String(motion.duration.fast)} />
          <TokenTile label="base" value={String(motion.duration.base)} />
          <TokenTile label="slow" value={String(motion.duration.slow)} />
          <TokenTile label="screen" value={String(motion.duration.screen)} />
        </View>
      </ShowcaseSection>

      <ShowcaseSection title="Buttons">
        <View style={{ gap: spacing.sm }}>
          <Button label="Primary" onPress={() => {}} />
          <Button label="Secondary" variant="secondary" onPress={() => {}} />
          <Button label="Ghost" variant="ghost" onPress={() => {}} />
          <Button label="Danger" variant="danger" onPress={() => {}} />
          <Button label="With icon" icon="sparkles-outline" onPress={() => {}} />
          <Button label="Loading" loading onPress={() => {}} />
          <Button label="Disabled" disabled onPress={() => {}} />
        </View>
      </ShowcaseSection>

      <ShowcaseSection title="Icon buttons">
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <IconButton icon="add" tone="soft" onPress={() => {}} accessibilityLabel="Add" />
          <IconButton
            icon="options-outline"
            tone="soft"
            size={18}
            onPress={() => {}}
            accessibilityLabel="Options"
          />
          <IconButton icon="close" tone="soft" onPress={() => {}} accessibilityLabel="Close" />
        </View>
      </ShowcaseSection>

      <ShowcaseSection title="Inputs">
        <View style={{ gap: spacing.sm }}>
          <Input
            label="Email"
            placeholder="you@calm.dev"
            value={input}
            onChangeText={setInput}
            keyboardType="email-address"
          />
          <Input label="With error" value="" onChangeText={() => {}} error="Required" />
        </View>
      </ShowcaseSection>

      <ShowcaseSection title="Selection">
        <View style={{ gap: spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing['sm+'] }}>
            <Checkbox
              checked={checked}
              onToggle={() => setChecked((v) => !v)}
              accessibilityLabel="Demo checkbox"
            />
            <Text variant="body">Checkbox — tap to toggle</Text>
          </View>
          <SegmentedControl
            value={seg}
            onChange={setSeg}
            segments={[
              { value: 'a', label: 'Day' },
              { value: 'b', label: 'Week' },
              { value: 'c', label: 'Month' },
            ]}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing['xs+'] }}>
            <Chip label="Personal" tone={theme.colors.accent} />
            <Chip label="High" tone={theme.colors.danger} />
            <Chip label="Deep work" tone={theme.colors.info} />
            <Chip label="Habit" tone={theme.colors.warning} />
          </View>
        </View>
      </ShowcaseSection>

      <ShowcaseSection title="Feedback">
        <View style={{ gap: spacing.md }}>
          <ProgressRing progress={0.72} size={72} strokeWidth={6} label="72%" caption="today" />
          <ProgressBar progress={0.4} color={theme.colors.accent} />
          <Skeleton width="80%" height={14} />
          <Skeleton width="60%" height={14} />
        </View>
      </ShowcaseSection>

      <ShowcaseSection title="Cards & surfaces">
        <View style={{ gap: spacing.md }}>
          <Card padding={16}>
            <Text variant="bodyStrong">A card</Text>
            <Text variant="caption" color="textMuted">
              Soft warm surface, hairline border, subtle shadow.
            </Text>
          </Card>
          <SectionHeader
            title="Section header"
            caption="With optional caption"
            actionLabel="Action"
            onAction={() => {}}
          />
        </View>
      </ShowcaseSection>

      <ShowcaseSection title="Empty & informational">
        <EmptyState
          icon="sunny-outline"
          title="Nothing due"
          message="A clear, open day. Add something small to nudge the week forward."
          actionLabel="Add a task"
          onAction={() => {}}
        />
      </ShowcaseSection>

      <ShowcaseSection title="Avatars">
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Avatar name="Carolien Conradie" />
          <Avatar name="Alex Kim" />
          <Avatar name="Sam Wu" />
        </View>
      </ShowcaseSection>

      <ShowcaseSection title="Today · composites">
        <View style={{ gap: spacing.md }}>
          <IntentionPill onPress={() => {}} />
          <WeekStrip />
        </View>
        <Text variant="caption" color="textFaint" style={{ marginTop: spacing.sm }}>
          IntentionPill renders empty when no morning entry is set — that's expected in dev.
        </Text>
      </ShowcaseSection>
    </Screen>
  );
}

function ShowcaseSection({
  title,
  caption,
  children,
}: {
  title: string;
  caption?: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <Text variant="label" color="textFaint">
          {title.toUpperCase()}
        </Text>
        {caption ? (
          <Text variant="caption" color="textFaint">
            {caption}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

function SpacingSwatches({ theme }: { theme: Theme }) {
  const entries = Object.entries(theme.spacing) as [string, number][];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <View style={{ flexDirection: 'row', gap: spacing.sm, paddingRight: spacing.md }}>
        {entries.map(([name, size]) => (
          <View key={name} style={styles.swatch}>
            <View
              style={{
                width: Math.max(size, 4),
                height: Math.max(size, 4),
                backgroundColor: theme.colors.accent,
                borderRadius: 2,
              }}
            />
            <Text variant="caption" color="textMuted">
              {name}
            </Text>
            <Text variant="caption" color="textFaint">
              {size}
            </Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function RadiusSwatches({ theme }: { theme: Theme }) {
  const entries = Object.entries(theme.radius) as [string, number][];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
      {entries.map(([name, r]) => (
        <View key={name} style={styles.swatch}>
          <View
            style={{
              width: 44,
              height: 44,
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              borderWidth: StyleSheet.hairlineWidth,
              borderRadius: r === 999 ? 22 : Math.min(r, 22),
            }}
          />
          <Text variant="caption" color="textMuted">
            {name}
          </Text>
          <Text variant="caption" color="textFaint">
            {r}
          </Text>
        </View>
      ))}
    </View>
  );
}

function ColorSwatches({ theme }: { theme: Theme }) {
  const named = [
    ['background', theme.colors.background],
    ['surface', theme.colors.surface],
    ['border', theme.colors.border],
    ['text', theme.colors.text],
    ['textMuted', theme.colors.textMuted],
    ['textFaint', theme.colors.textFaint],
    ['accent', theme.colors.accent],
    ['accentDeep', theme.colors.accentDeep],
    ['accentSoft', theme.colors.accentSoft],
    ['info', theme.colors.info],
    ['success', theme.colors.success],
    ['warning', theme.colors.warning],
    ['danger', theme.colors.danger],
  ] as const;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
      {named.map(([name, hex]) => (
        <View key={name} style={styles.colorTile}>
          <View
            style={{
              width: 52,
              height: 40,
              backgroundColor: hex,
              borderRadius: radius.sm,
              borderColor: theme.colors.border,
              borderWidth: StyleSheet.hairlineWidth,
            }}
          />
          <Text variant="caption" color="textMuted">
            {name}
          </Text>
          <Text variant="caption" color="textFaint" numberOfLines={1}>
            {hex}
          </Text>
        </View>
      ))}
    </View>
  );
}

function TokenTile({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.tokenTile,
        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
      ]}
    >
      <Text variant="label" color="textFaint">
        {label.toUpperCase()}
      </Text>
      <Text variant="bodyStrong">{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingTop: spacing.md, gap: spacing['xs+'], marginBottom: spacing.xl },
  section: { marginBottom: spacing['2xl'], gap: spacing.md },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  swatch: { alignItems: 'center', gap: spacing.xs, minWidth: 60 },
  colorTile: { alignItems: 'center', gap: spacing.xs, width: 84 },
  tokenGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tokenTile: {
    flexBasis: '47%',
    flexGrow: 1,
    paddingVertical: spacing['sm+'],
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    gap: spacing['2xs'],
  },
});
