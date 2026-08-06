import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/Card';
import { Divider } from '@/components/Divider';
import { EmptyState } from '@/components/EmptyState';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { useTheme } from '@/hooks/useTheme';
import { useJournalStore } from '@/store/journalStore';
import { useMoodCheckInStore } from '@/store/moodCheckInStore';
import { useMorningStore } from '@/store/morningStore';
import type { ISODateString, JournalEntry, MoodCheckIn, MorningEntry } from '@/types';
import { formatClock, relativeDay, todayISO } from '@/utils';

/** Mood face map — kept in sync with the quick mood logger (1–5 emoji scale). */
const FACES: { mood: number; glyph: string; label: string }[] = [
  { mood: 1, glyph: '😞', label: 'Rough' },
  { mood: 2, glyph: '🙁', label: 'Low' },
  { mood: 3, glyph: '😐', label: 'Okay' },
  { mood: 4, glyph: '🙂', label: 'Good' },
  { mood: 5, glyph: '😄', label: 'Great' },
];

function faceFor(mood: number) {
  return FACES.find((f) => f.mood === Math.round(mood)) ?? FACES[2]!;
}

interface DaySection {
  date: ISODateString;
  journals: JournalEntry[];
  moods: MoodCheckIn[];
  morning: MorningEntry | null;
}

/** A day-by-day digest of everything the user wrote about themselves: journal
 *  entries, mood check-ins, and the morning's gratitude list. */
export function HistoryScreen() {
  const theme = useTheme();
  const journalEntries = useJournalStore((s) => s.entries);
  const checkIns = useMoodCheckInStore((s) => s.checkIns);
  const mornings = useMorningStore((s) => s.entries);

  const today = todayISO();

  const sections = useMemo(() => {
    const byDate = new Map<ISODateString, DaySection>();
    const upsert = (date: ISODateString): DaySection => {
      let s = byDate.get(date);
      if (!s) {
        s = { date, journals: [], moods: [], morning: null };
        byDate.set(date, s);
      }
      return s;
    };
    for (const j of journalEntries) upsert(j.date).journals.push(j);
    for (const c of checkIns) upsert(c.date).moods.push(c);
    for (const m of mornings) {
      const s = upsert(m.date);
      s.morning = s.morning ?? m;
    }
    // Newest day first.
    return [...byDate.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [journalEntries, checkIns, mornings]);

  const total = sections.reduce(
    (n, s) => n + s.journals.length + s.moods.length + (s.morning ? 1 : 0),
    0,
  );

  if (total === 0) {
    return (
      <Screen scroll>
        <View style={styles.header}>
          <Text variant="title">History</Text>
        </View>
        <EmptyState
          icon="time-outline"
          title="Nothing here yet"
          message="Journal entries, mood check-ins and your morning gratitude will appear here, day by day."
        />
      </Screen>
    );
  }

  return (
    <Screen scroll>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text variant="title">History</Text>
          <Text variant="caption" color="textMuted">
            Journal · mood · gratitude
          </Text>
        </View>
      </View>

      {sections.map((section) => {
        const hasContent =
          section.journals.length > 0 || section.moods.length > 0 || section.morning != null;
        if (!hasContent) return null;
        const label =
          section.date === today ? 'Today' : `${relativeDay(section.date)} · ${section.date}`;
        return (
          <View key={section.date} style={styles.section}>
            <Text variant="label" color="textMuted" style={styles.dateLabel}>
              {label}
            </Text>

            {section.morning && (
              <Card padding={16} style={styles.card}>
                <CardRow
                  icon="partly-sunny"
                  tone={theme.colors.accentDeep}
                  title="Morning mindset"
                  detail={
                    section.morning.gratitudeList.filter(Boolean).length > 0
                      ? `Grateful for ${section.morning.gratitudeList.filter(Boolean).join(', ')}`
                      : section.morning.dailyIntention || 'Morning ritual'
                  }
                />
                {section.morning.dailyIntention ? (
                  <Text variant="body" color="textSecondary" style={styles.intention}>
                    {section.morning.dailyIntention}
                  </Text>
                ) : null}
              </Card>
            )}

            {section.moods.length > 0 && (
              <Card padding={4}>
                {section.moods.map((m, i) => (
                  <View key={m.id}>
                    {i > 0 && <Divider />}
                    <View style={styles.moodRow}>
                      <Text style={styles.faceGlyph}>{faceFor(m.mood).glyph}</Text>
                      <View style={{ flex: 1 }}>
                        <Text variant="bodyStrong">
                          Feeling {faceFor(m.mood).label.toLowerCase()}
                        </Text>
                        {m.note ? (
                          <Text variant="caption" color="textMuted" numberOfLines={2}>
                            {m.note}
                          </Text>
                        ) : null}
                      </View>
                      <Text variant="caption" color="textFaint">
                        {formatClock(m.timestamp.slice(11, 16))}
                      </Text>
                    </View>
                  </View>
                ))}
              </Card>
            )}

            {section.journals.length > 0 && (
              <Card padding={16} style={styles.card}>
                {section.journals.map((j, i) => (
                  <View key={j.id}>
                    {i > 0 && <Divider />}
                    <View style={styles.journalRow}>
                      <View
                        style={[
                          styles.journalIcon,
                          { backgroundColor: theme.colors.warning + '22' },
                        ]}
                      >
                        <Ionicons name="book-outline" size={14} color={theme.colors.warning} />
                      </View>
                      <View style={{ flex: 1 }}>
                        {j.title ? <Text variant="bodyStrong">{j.title}</Text> : null}
                        <Text
                          variant={j.title ? 'caption' : 'body'}
                          color={j.title ? 'textMuted' : 'textSecondary'}
                        >
                          {j.body}
                        </Text>
                      </View>
                    </View>
                  </View>
                ))}
              </Card>
            )}
          </View>
        );
      })}
    </Screen>
  );
}

function CardRow({
  icon,
  tone,
  title,
  detail,
}: {
  icon: string;
  tone: string;
  title: string;
  detail: string;
}) {
  return (
    <View style={styles.cardRow}>
      <View style={[styles.cardIcon, { backgroundColor: tone + '22' }]}>
        <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={14} color={tone} />
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="caption" color="textMuted" numberOfLines={2}>
          {detail}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    marginBottom: 16,
  },
  section: { gap: 8, marginBottom: 20 },
  dateLabel: { marginLeft: 4 },
  card: { gap: 10 },
  cardRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  cardIcon: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  intention: { marginTop: 2 },
  moodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  faceGlyph: { fontSize: 18, lineHeight: 22 },
  journalRow: { flexDirection: 'row', gap: 10, paddingVertical: 6 },
  journalIcon: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
});
