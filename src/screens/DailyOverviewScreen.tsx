import { Ionicons } from '@expo/vector-icons';
import type { RouteProp } from '@react-navigation/native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Card } from '@/components/Card';
import { Divider } from '@/components/Divider';
import { IconButton } from '@/components/IconButton';
import { Text } from '@/components/Text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import type { RetiredScreenParamList } from '@/navigation/types';
import { useEventsStore } from '@/store/eventsStore';
import { useHabitsStore } from '@/store/habitsStore';
import { useMoodCheckInStore } from '@/store/moodCheckInStore';
import { useMorningStore } from '@/store/morningStore';
import { useReflectionStore } from '@/store/reflectionStore';
import { routineProgress, useRoutinesStore } from '@/store/routinesStore';
import { useTasksStore } from '@/store/tasksStore';
import { useWellnessStore } from '@/store/wellnessStore';
import type { MoodCheckIn, MorningEntry, Reflection, WellnessCheckIn } from '@/types';
import { formatLongDate, isPeriodComplete, shortWeekday } from '@/utils';

type Nav = NativeStackNavigationProp<RetiredScreenParamList>;
type OverviewRoute = RouteProp<RetiredScreenParamList, 'DailyOverview'>;

const MOOD_FACES: Record<number, string> = {
  1: '😞',
  2: '🙁',
  3: '😐',
  4: '🙂',
  5: '😄',
};

function moodGlyph(val: number): string {
  const rounded = Math.round(val);
  return MOOD_FACES[rounded] ?? MOOD_FACES[3] ?? '😐';
}

export function DailyOverviewScreen() {
  const theme = useTheme();
  const navigation = useNavigation<Nav>();
  const route = useRoute<OverviewRoute>();
  const { date } = route.params;

  const allTasks = useTasksStore((s) => s.tasks);
  const habits = useHabitsStore((s) => s.habits);
  const routines = useRoutinesStore((s) => s.routines);
  const allMoods = useMoodCheckInStore((s) => s.checkIns);
  const allWellness = useWellnessStore((s) => s.checkIns);
  const allReflections = useReflectionStore((s) => s.reflections);
  const allMorning = useMorningStore((s) => s.entries);
  const allEvents = useEventsStore((s) => s.events);
  const addEvent = useEventsStore((s) => s.add);
  const removeEvent = useEventsStore((s) => s.remove);
  const [newEventTitle, setNewEventTitle] = useState('');

  const dayData = useMemo(() => {
    const todayTasks = allTasks.filter((t) => {
      if (t.completed && t.completedAt) {
        return t.completedAt.startsWith(date);
      }
      return t.dueDate === date || (t.completedAt && t.completedAt.startsWith(date));
    });
    const completedToday = todayTasks.filter((t) => t.completed);
    const openToday = todayTasks.filter((t) => !t.completed);

    const moodCheckIns: MoodCheckIn[] = allMoods.filter((m) => m.timestamp.startsWith(date));
    const morning: MorningEntry | undefined = allMorning.find((e) => e.date === date);
    const reflection: Reflection | undefined = allReflections.find((r) => r.date === date);
    const wellness: WellnessCheckIn | undefined = allWellness.find((w) => w.date === date);

    const activeHabits = habits.filter((h) => !h.archived);
    const habitsDone = activeHabits.filter((h) => isPeriodComplete(h, date));
    const habitsNotDone = activeHabits.filter((h) => !isPeriodComplete(h, date));

    const activeRoutines = routines.filter((r) => r.active);
    const routinesDone = activeRoutines.filter(
      (r) => r.steps.length > 0 && routineProgress(r) >= 1,
    );
    const routinesPartial = activeRoutines.filter(
      (r) => r.steps.length > 0 && routineProgress(r) > 0 && routineProgress(r) < 1,
    );

    const dayEvents = allEvents.filter((e) => e.date === date);

    return {
      completedToday,
      openToday,
      moodCheckIns,
      morning,
      reflection,
      wellness,
      habitsDone,
      habitsNotDone,
      routinesDone,
      routinesPartial,
      dayEvents,
    };
  }, [
    date,
    allTasks,
    allMoods,
    allMorning,
    allReflections,
    allWellness,
    habits,
    routines,
    allEvents,
  ]);

  const isToday = date === new Date().toISOString().slice(0, 10);

  return (
    <View style={[styles.safe, { backgroundColor: theme.colors.background }]}>
      <View style={[styles.topBar, { borderBottomColor: theme.colors.borderSoft }]}>
        <IconButton icon="close" onPress={() => navigation.goBack()} accessibilityLabel="Close" />
        <View style={{ alignItems: 'center' }}>
          <Text variant="caption" color="textMuted">
            {shortWeekday(date)}
          </Text>
          <Text variant="bodyStrong">{formatLongDate(new Date(date + 'T00:00:00'))}</Text>
        </View>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {isToday && dayData.morning?.dailyIntention && (
          <Card padding={14} elevated={false} tone="muted">
            <View style={styles.intentionRow}>
              <Ionicons name="compass-outline" size={16} color={theme.colors.accentDeep} />
              <Text variant="bodyStrong" color="accentDeep" style={{ flex: 1 }}>
                {dayData.morning.dailyIntention}
              </Text>
            </View>
          </Card>
        )}

        {/* Mood Timeline */}
        {dayData.moodCheckIns.length > 0 && (
          <View style={styles.section}>
            <Text variant="label" color="textMuted" style={styles.sectionLabel}>
              Mood timeline
            </Text>
            <Card padding={16}>
              <View style={styles.moodTimeline}>
                {dayData.moodCheckIns.map((m) => (
                  <View key={m.id} style={styles.moodEntry}>
                    <View style={[styles.moodDot, { backgroundColor: theme.colors.accent }]} />
                    <Text style={styles.moodFace}>{moodGlyph(m.mood)}</Text>
                    <View style={styles.moodInfo}>
                      <Text variant="bodyStrong">
                        {new Date(m.timestamp).toLocaleTimeString(undefined, {
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </Text>
                      {m.emotions.length > 0 && (
                        <Text variant="caption" color="textMuted">
                          {m.emotions.join(' · ')}
                        </Text>
                      )}
                      {m.note && (
                        <Text variant="caption" color="textSecondary">
                          {m.note}
                        </Text>
                      )}
                    </View>
                  </View>
                ))}
              </View>
            </Card>
          </View>
        )}

        {/* Wellness summary */}
        {dayData.wellness && (
          <View style={styles.section}>
            <Text variant="label" color="textMuted" style={styles.sectionLabel}>
              Wellness
            </Text>
            <Card padding={16}>
              <View style={styles.wellnessGrid}>
                <WellStat
                  label="Mood"
                  value={`${dayData.wellness.mood}/10`}
                  icon="happy-outline"
                  color={theme.colors.accent}
                />
                <WellStat
                  label="Energy"
                  value={`${dayData.wellness.energy}/10`}
                  icon="flash-outline"
                  color={theme.colors.warning}
                />
                <WellStat
                  label="Focus"
                  value={`${dayData.wellness.focus}/10`}
                  icon="eye-outline"
                  color={theme.colors.info}
                />
                <WellStat
                  label="Stress"
                  value={`${dayData.wellness.stress}/10`}
                  icon="pulse-outline"
                  color={theme.colors.danger}
                />
                <WellStat
                  label="Sleep"
                  value={`${dayData.wellness.sleepQuality}/10`}
                  icon="moon-outline"
                  color={theme.colors.info}
                />
              </View>
              {dayData.wellness.note && (
                <Text variant="body" color="textSecondary" style={styles.wellnessNote}>
                  {dayData.wellness.note}
                </Text>
              )}
            </Card>
          </View>
        )}

        {/* Morning mindset */}
        {dayData.morning && (
          <View style={styles.section}>
            <Text variant="label" color="textMuted" style={styles.sectionLabel}>
              Morning mindset
            </Text>
            <Card padding={16}>
              {dayData.morning.dailyIntention && (
                <View style={styles.artifactRow}>
                  <Ionicons name="compass-outline" size={16} color={theme.colors.accentDeep} />
                  <Text variant="body">{dayData.morning.dailyIntention}</Text>
                </View>
              )}
              {dayData.morning.gratitudeList.filter(Boolean).length > 0 && (
                <View style={styles.artifactBlock}>
                  <Text
                    variant="caption"
                    color="textMuted"
                    style={{ fontWeight: '600', marginBottom: spacing['xs+'] }}
                  >
                    Gratitude
                  </Text>
                  {dayData.morning.gratitudeList.filter(Boolean).map((g, i) => (
                    <View key={i} style={styles.artifactRow}>
                      <Ionicons name="leaf-outline" size={14} color={theme.colors.accent} />
                      <Text variant="body" color="textSecondary">
                        {g}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
              {dayData.morning.excitement && (
                <View style={[styles.artifactRow, { marginTop: spacing.sm }]}>
                  <Ionicons name="flash-outline" size={16} color={theme.colors.warning} />
                  <Text variant="body" color="textSecondary">
                    Excitement: {dayData.morning.excitement}/10
                  </Text>
                </View>
              )}
              {dayData.morning.todayFocus && (
                <View style={styles.artifactRow}>
                  <Ionicons name="eye-outline" size={16} color={theme.colors.info} />
                  <Text variant="body" color="textSecondary" style={{ flex: 1 }}>
                    {dayData.morning.todayFocus}
                  </Text>
                </View>
              )}
              {dayData.morning.morningNote && (
                <Text variant="body" color="textSecondary" style={styles.noteBlock}>
                  {dayData.morning.morningNote}
                </Text>
              )}
            </Card>
          </View>
        )}

        {/* Reflection */}
        {dayData.reflection && (
          <View style={styles.section}>
            <Text variant="label" color="textMuted" style={styles.sectionLabel}>
              Evening reflection
            </Text>
            <Card padding={16}>
              {dayData.reflection.wentWell && (
                <View style={styles.artifactRow}>
                  <Ionicons name="sunny-outline" size={16} color={theme.colors.success} />
                  <View style={{ flex: 1 }}>
                    <Text variant="caption" color="textMuted" style={{ fontWeight: '600' }}>
                      Went well
                    </Text>
                    <Text variant="body" color="textSecondary">
                      {dayData.reflection.wentWell}
                    </Text>
                  </View>
                </View>
              )}
              {dayData.reflection.challenged && (
                <View style={[styles.artifactRow, { marginTop: spacing['sm+'] }]}>
                  <Ionicons name="thunderstorm-outline" size={16} color={theme.colors.warning} />
                  <View style={{ flex: 1 }}>
                    <Text variant="caption" color="textMuted" style={{ fontWeight: '600' }}>
                      Challenged
                    </Text>
                    <Text variant="body" color="textSecondary">
                      {dayData.reflection.challenged}
                    </Text>
                  </View>
                </View>
              )}
              {dayData.reflection.learned && (
                <View style={[styles.artifactRow, { marginTop: spacing['sm+'] }]}>
                  <Ionicons name="bulb-outline" size={16} color={theme.colors.info} />
                  <View style={{ flex: 1 }}>
                    <Text variant="caption" color="textMuted" style={{ fontWeight: '600' }}>
                      Learned
                    </Text>
                    <Text variant="body" color="textSecondary">
                      {dayData.reflection.learned}
                    </Text>
                  </View>
                </View>
              )}
              {dayData.reflection.gratitude && dayData.reflection.gratitude.length > 0 && (
                <View style={[styles.artifactBlock, { marginTop: spacing['sm+'] }]}>
                  <Text
                    variant="caption"
                    color="textMuted"
                    style={{ fontWeight: '600', marginBottom: spacing['xs+'] }}
                  >
                    Grateful for
                  </Text>
                  {dayData.reflection.gratitude.map((g, i) => (
                    <View key={i} style={styles.artifactRow}>
                      <Ionicons name="heart-outline" size={14} color={theme.colors.danger} />
                      <Text variant="body" color="textSecondary">
                        {g}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </Card>
          </View>
        )}

        {/* Events */}
        <View style={styles.section}>
          <Text variant="label" color="textMuted" style={styles.sectionLabel}>
            Events
          </Text>
          {dayData.dayEvents.length > 0 && (
            <Card padding={8}>
              {dayData.dayEvents.map((e, i) => (
                <View key={e.id}>
                  {i > 0 && <Divider />}
                  <View style={styles.taskRow}>
                    <Ionicons name="calendar-outline" size={18} color={theme.colors.accent} />
                    <Text variant="body" style={{ flex: 1 }}>
                      {e.title}
                    </Text>
                    <Pressable
                      onPress={() => removeEvent(e.id)}
                      hitSlop={8}
                      accessibilityLabel={`Remove ${e.title}`}
                    >
                      <Ionicons
                        name="close-circle-outline"
                        size={18}
                        color={theme.colors.textFaint}
                      />
                    </Pressable>
                  </View>
                </View>
              ))}
            </Card>
          )}
          <View style={styles.addEventRow}>
            <TextInput
              value={newEventTitle}
              onChangeText={setNewEventTitle}
              placeholder="Add an event…"
              placeholderTextColor={theme.colors.textFaint}
              onSubmitEditing={() => {
                if (newEventTitle.trim()) {
                  addEvent(date, newEventTitle.trim());
                  setNewEventTitle('');
                }
              }}
              style={[
                styles.eventInput,
                {
                  color: theme.colors.text,
                  backgroundColor: theme.colors.backgroundDim,
                  borderColor: theme.colors.border,
                },
              ]}
            />
            {newEventTitle.trim().length > 0 && (
              <IconButton
                icon="add-circle"
                size={22}
                tone="soft"
                onPress={() => {
                  addEvent(date, newEventTitle.trim());
                  setNewEventTitle('');
                }}
                accessibilityLabel="Add event"
              />
            )}
          </View>
        </View>

        {/* Tasks */}
        <View style={styles.section}>
          <Text variant="label" color="textMuted" style={styles.sectionLabel}>
            Tasks · {dayData.completedToday.length} done
          </Text>
          {dayData.completedToday.length === 0 && dayData.openToday.length === 0 ? (
            <Card padding={16} elevated={false} tone="muted">
              <Text variant="body" color="textMuted" center>
                No tasks for this day
              </Text>
            </Card>
          ) : (
            <Card padding={8}>
              {dayData.completedToday.map((t, i) => (
                <View key={t.id}>
                  {i > 0 && <Divider />}
                  <View style={styles.taskRow}>
                    <Ionicons name="checkmark-circle" size={20} color={theme.colors.success} />
                    <Text variant="body" color="textMuted" style={styles.taskDone}>
                      {t.title}
                    </Text>
                  </View>
                </View>
              ))}
              {dayData.openToday.map((t, i) => (
                <View key={t.id}>
                  {(i > 0 || dayData.completedToday.length > 0) && <Divider />}
                  <View style={styles.taskRow}>
                    <Ionicons
                      name="radio-button-off-outline"
                      size={20}
                      color={theme.colors.textFaint}
                    />
                    <Text variant="body" color="textSecondary">
                      {t.title}
                    </Text>
                  </View>
                </View>
              ))}
            </Card>
          )}
        </View>

        {/* Habits */}
        <View style={styles.section}>
          <Text variant="label" color="textMuted" style={styles.sectionLabel}>
            Habits · {dayData.habitsDone.length} done
          </Text>
          {dayData.habitsDone.length === 0 && dayData.habitsNotDone.length === 0 ? (
            <Card padding={16} elevated={false} tone="muted">
              <Text variant="body" color="textMuted" center>
                No habits tracked
              </Text>
            </Card>
          ) : (
            <Card padding={8}>
              {dayData.habitsDone.map((h, i) => (
                <View key={h.id}>
                  {i > 0 && <Divider />}
                  <View style={styles.taskRow}>
                    <Ionicons name="checkmark-circle" size={20} color={theme.colors.success} />
                    <Text variant="body" color="textMuted" style={styles.taskDone}>
                      {h.name}
                    </Text>
                  </View>
                </View>
              ))}
              {dayData.habitsNotDone.map((h, i) => (
                <View key={h.id}>
                  {(i > 0 || dayData.habitsDone.length > 0) && <Divider />}
                  <View style={styles.taskRow}>
                    <Ionicons
                      name="radio-button-off-outline"
                      size={20}
                      color={theme.colors.textFaint}
                    />
                    <Text variant="body" color="textSecondary">
                      {h.name}
                    </Text>
                  </View>
                </View>
              ))}
            </Card>
          )}
        </View>

        {/* Routines */}
        <View style={styles.section}>
          <Text variant="label" color="textMuted" style={styles.sectionLabel}>
            Routines
          </Text>
          {dayData.routinesDone.length === 0 && dayData.routinesPartial.length === 0 ? (
            <Card padding={16} elevated={false} tone="muted">
              <Text variant="body" color="textMuted" center>
                No routines completed
              </Text>
            </Card>
          ) : (
            <Card padding={8}>
              {dayData.routinesDone.map((r, i) => (
                <View key={r.id}>
                  {i > 0 && <Divider />}
                  <View style={styles.taskRow}>
                    <Ionicons name="checkmark-circle" size={20} color={theme.colors.success} />
                    <Text variant="body" color="textMuted" style={styles.taskDone}>
                      {r.name}
                    </Text>
                  </View>
                </View>
              ))}
              {dayData.routinesPartial.map((r, i) => (
                <View key={r.id}>
                  {(i > 0 || dayData.routinesDone.length > 0) && <Divider />}
                  <View style={styles.taskRow}>
                    <Ionicons name="time-outline" size={20} color={theme.colors.warning} />
                    <Text variant="body" color="textSecondary">
                      {r.name}
                    </Text>
                    <Text variant="caption" color="textMuted">
                      Partial
                    </Text>
                  </View>
                </View>
              ))}
            </Card>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

function WellStat({
  label,
  value,
  icon,
  color,
}: {
  label: string;
  value: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
}) {
  return (
    <View style={styles.wellStat}>
      <Ionicons name={icon} size={14} color={color} />
      <Text variant="caption" color="textMuted" style={{ fontSize: 10 }}>
        {label}
      </Text>
      <Text variant="bodyStrong" style={{ fontSize: 13 }}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  addEventRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  eventInput: {
    flex: 1,
    paddingVertical: spacing['sm+'],
    paddingHorizontal: spacing['md+'],
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    fontSize: 15,
  },
  content: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing['4xl'],
    gap: spacing.xl,
  },
  section: { gap: spacing.sm },
  sectionLabel: { marginLeft: spacing['2xs'] },
  intentionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing['sm+'] },
  noteBlock: { marginTop: spacing['sm+'], lineHeight: 22 },

  // Mood timeline
  moodTimeline: { gap: spacing.md },
  moodEntry: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing['sm+'] },
  moodDot: { width: 8, height: 8, borderRadius: radius.full, marginTop: spacing['xs+'] },
  moodFace: { fontSize: 22, lineHeight: 26 },
  moodInfo: { flex: 1, gap: spacing['2xs'] },

  // Wellness
  wellnessGrid: { flexDirection: 'row', justifyContent: 'space-between' },
  wellStat: { alignItems: 'center', gap: spacing['2xs'], minWidth: 40 },
  wellnessNote: { marginTop: spacing['sm+'], lineHeight: 20 },

  // Artifacts
  artifactRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  artifactBlock: { marginTop: spacing['sm+'] },

  // Tasks
  taskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['sm+'],
    paddingVertical: spacing['sm+'],
    paddingHorizontal: spacing.sm,
  },
  taskDone: { textDecorationLine: 'line-through' },
});
