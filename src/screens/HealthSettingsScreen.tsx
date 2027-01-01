import { useNavigation } from '@react-navigation/native';
import React, { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { IconButton } from '@/components/IconButton';
import { Screen } from '@/components/Screen';
import { Skeleton } from '@/components/Skeleton';
import { Text } from '@/components/Text';
import { config } from '@/constants/config';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';
import { type HealthLink, healthService } from '@/services/healthService';
import { captureException } from '@/services/sentry';
import { currentUserId } from '@/store/currentUser';
import { useHealthStore } from '@/store/healthStore';
import { dayHeading, localDayOf, midSentence } from '@/utils';
import { confirmDialog } from '@/utils/confirm';

const APP_STORE_URL = 'https://apps.apple.com/app/id1115567069';
const HEADER = 'x-health-key';

/** "today at 08:12" */
function arrived(at: string): string {
  const time = new Date(at);
  const clock = `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`;
  return `${midSentence(dayHeading(localDayOf(at)))} at ${clock}`;
}

/**
 * Connecting Apple Health.
 *
 * A web app cannot read it, so an app on the phone sends it (docs/health.md).
 * This page makes the key that app sends with, and says what last arrived.
 */
export function HealthSettingsScreen() {
  const navigation = useNavigation();
  const userId = currentUserId();
  const [link, setLink] = useState<HealthLink | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'unreachable'>('loading');
  /** Held only until the page closes: the server never had it in the clear. */
  const [key, setKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const daysHeld = useHealthStore((s) => Object.keys(s.days).length);

  const refresh = useCallback(async () => {
    if (!userId) return setState('ready');
    try {
      setLink(await healthService.link(userId));
      setState('ready');
    } catch {
      setState('unreachable');
    }
  }, [userId]);
  useEffect(() => void refresh(), [refresh]);

  /** Runs one change, says so if it did not work, and shows what is now true. */
  const change = async (act: () => Promise<void>) => {
    setBusy(true);
    setFailed(false);
    try {
      await act();
      await refresh();
    } catch (err) {
      setFailed(true);
      captureException(err, { where: 'health settings' });
    } finally {
      setBusy(false);
    }
  };

  const makeKey = async () => {
    if (link) {
      const ok = await confirmDialog({
        title: 'Make a new key?',
        message: 'The one on your iPhone stops working until you paste the new one in.',
        confirmLabel: 'Make a new key',
      });
      if (!ok) return;
    }
    await change(async () => setKey(await healthService.createKey()));
  };

  const disconnect = async () => {
    const ok = await confirmDialog({
      title: 'Disconnect Apple Health?',
      message: 'Nothing new can arrive. What already did stays.',
      confirmLabel: 'Disconnect',
      destructive: true,
    });
    if (!ok || !userId) return;
    await change(async () => {
      await healthService.removeKey(userId);
      setKey(null);
    });
  };

  const deleteData = async () => {
    const ok = await confirmDialog({
      title: 'Delete all health data?',
      message: `${daysHeld} ${daysHeld === 1 ? 'day' : 'days'} of it, from LifeOS only. Apple Health keeps its own. This can’t be undone.`,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok || !userId) return;
    await change(async () => {
      await healthService.clear(userId);
      await useHealthStore.getState().load();
    });
  };

  return (
    <Screen scroll>
      <View style={styles.header}>
        <IconButton
          icon="chevron-back"
          onPress={() => navigation.goBack()}
          accessibilityLabel="Go back"
        />
        <Text variant="title" heading={1} style={styles.title}>
          Apple Health
        </Text>
      </View>

      {!userId ? (
        <Text variant="body" color="textMuted">
          Sign in to an account to connect Apple Health.
        </Text>
      ) : state === 'loading' ? (
        <Skeleton height={160} radius={16} />
      ) : state === 'unreachable' ? (
        <Card padding={16} style={styles.card}>
          <Text variant="body">LifeOS could not check your connection to Apple Health.</Text>
          <Button
            label="Check again"
            size="md"
            variant="secondary"
            onPress={() => void refresh()}
          />
        </Card>
      ) : (
        <View style={styles.stack}>
          <Card padding={16} style={styles.card}>
            <Text variant="bodyStrong">
              {!link
                ? 'Not connected'
                : link.lastUsedAt
                  ? `Last data arrived ${arrived(link.lastUsedAt)}`
                  : 'Waiting for your iPhone'}
            </Text>
            <Text variant="caption" color="textMuted">
              {link?.lastUsedAt
                ? `${daysHeld} ${daysHeld === 1 ? 'day' : 'days'} of health data in LifeOS.`
                : 'Sleep, steps, workouts, heart rate and whatever else your watch saves to Apple Health, with nothing to type in.'}
            </Text>
            {!!link?.skipped.length && (
              <Text variant="caption" color="textMuted">
                Also sent, and not used: {link.skipped.join(', ').replaceAll('_', ' ')}.
              </Text>
            )}
          </Card>

          <View style={styles.steps}>
            <Text variant="label" color="textMuted" heading={2}>
              On your iPhone
            </Text>
            <Step n={1} title="Get Health Auto Export">
              <Text variant="caption" color="textMuted">
                Sending by itself is part of its paid Premium plan. The first 7 days are free.
              </Text>
              <Button
                label="Open the App Store"
                size="sm"
                variant="secondary"
                fullWidth={false}
                onPress={() => void Linking.openURL(APP_STORE_URL)}
              />
            </Step>
            <Step n={2} title="Let it read Apple Health">
              <Text variant="caption" color="textMuted">
                It asks once, with every type on one page. Turn on what you want LifeOS to have.
              </Text>
            </Step>
            <Step n={3} title="Add a REST API automation">
              <Text variant="caption" color="textMuted">
                In its Automations tab. Paste in the address, and the key as an HTTP header.
              </Text>
              <CopyRow label="URL" value={`${config.supabase.url}/functions/v1/health-in`} />
              <CopyRow label="Header name" value={HEADER} />
              {key ? (
                <>
                  <CopyRow label="Header value" value={key} />
                  <Text variant="caption" color="textMuted">
                    Copy it now. LifeOS can’t show it again, only make another.
                  </Text>
                </>
              ) : (
                <Button
                  label={link ? 'Make a new key' : 'Make the key'}
                  size="sm"
                  variant={link ? 'secondary' : 'primary'}
                  fullWidth={false}
                  loading={busy}
                  onPress={() => void makeKey()}
                />
              )}
            </Step>
            <Step n={4} title="Choose what it sends">
              <Setting name="Data type" value="Health Metrics" />
              <Setting name="Export format" value="JSON, version 2" />
              <Setting name="Date range" value="Default" />
              <Setting name="Summarize data" value="On" />
              <Setting name="Time grouping" value="Day" />
              <Setting name="Sync frequency" value="1 hour" />
            </Step>
            <Step n={5} title="Add a second one for workouts">
              <Text variant="caption" color="textMuted">
                The same address, header and settings, with Workouts as the data type.
              </Text>
            </Step>
            <Step n={6} title="Bring in the past">
              <Text variant="caption" color="textMuted">
                In each automation, use Manual Upload with a start date as far back as you like.
                Sending a day twice does no harm.
              </Text>
            </Step>
          </View>

          {failed && (
            <Text variant="caption" color="textSecondary">
              That didn’t work. Check your connection and try again.
            </Text>
          )}
          {link && (
            <Button
              label="Disconnect"
              variant="secondary"
              disabled={busy}
              onPress={() => void disconnect()}
            />
          )}
          {daysHeld > 0 && (
            <Button
              label="Delete health data"
              variant="danger"
              disabled={busy}
              onPress={() => void deleteData()}
            />
          )}
        </View>
      )}
    </Screen>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <Card padding={16} style={styles.card}>
      <Text variant="bodyStrong">
        {n}. {title}
      </Text>
      {children}
    </Card>
  );
}

function Setting({ name, value }: { name: string; value: string }) {
  return (
    <View style={styles.setting}>
      <Text variant="caption" color="textMuted">
        {name}
      </Text>
      <Text variant="caption">{value}</Text>
    </View>
  );
}

/** Something to paste elsewhere. Selectable too, for where copying is refused. */
function CopyRow({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  const [copied, setCopied] = useState(false);
  const canCopy =
    Platform.OS === 'web' && typeof navigator !== 'undefined' && !!navigator.clipboard;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <View style={[styles.copyRow, { backgroundColor: theme.colors.backgroundDim }]}>
      <View style={styles.copyText}>
        <Text variant="caption" color="textMuted">
          {label}
        </Text>
        <Text variant="caption" selectable style={styles.value}>
          {value}
        </Text>
      </View>
      {canCopy && (
        <Button
          label={copied ? 'Copied' : 'Copy'}
          accessibilityLabel={`${copied ? 'Copied' : 'Copy'}: ${label}`}
          size="sm"
          variant="ghost"
          fullWidth={false}
          onPress={() => void copy()}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: spacing.sm,
    marginBottom: spacing.lg,
  },
  title: { flex: 1 },
  stack: { gap: spacing.xl },
  steps: { gap: spacing['sm+'] },
  card: { gap: spacing['sm+'] },
  setting: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  copyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
  },
  copyText: { flex: 1, gap: spacing['2xs'] },
  value: { ...Platform.select({ web: { wordBreak: 'break-all' } as object, default: {} }) },
});
