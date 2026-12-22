import React from 'react';
import { Controller, useForm } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Input } from '@/components/Input';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { INVITE_ONLY_MESSAGE } from '@/constants/demo';
import { spacing } from '@/constants/theme';
import { isSupabaseConfigured } from '@/services/supabase';
import { useAuthStore } from '@/store/authStore';
import { signInSchema, zodResolver } from '@/utils';
import { activateDemo } from '@/utils/activateDemo';

interface FormValues {
  email: string;
  password: string;
}

/**
 * Sign-in only. LifeOS is invite-only: accounts are created for the people who
 * use it, and sign-up is off in Supabase as well as gone from here, so a hand-
 * made request to the auth API is refused too.
 */
export function AuthScreen() {
  const signIn = useAuthStore((s) => s.signIn);
  const busy = useAuthStore((s) => s.busy);
  const serverError = useAuthStore((s) => s.error);

  const { control, handleSubmit, formState } = useForm<FormValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: '', password: '' },
    mode: 'onTouched',
  });
  const { errors } = formState;

  async function onSubmit(values: FormValues) {
    try {
      await signIn(values.email, values.password);
    } catch {
      // Surfaced via serverError below; nothing else to do here.
    }
  }

  return (
    <Screen scroll narrow>
      <View style={styles.header}>
        <Text variant="title">Welcome back</Text>
        <Text variant="body" color="textSecondary">
          Sign in to pick up where you left off.
        </Text>
      </View>

      {!isSupabaseConfigured && (
        <Card tone="muted" style={styles.notice} padding={14}>
          <Text variant="caption" color="textSecondary">
            Supabase isn’t connected yet. Add your project URL and anon key to a{' '}
            <Text variant="caption" color="accentDeep">
              .env
            </Text>{' '}
            file (see .env.example) to enable real accounts and sync.
          </Text>
        </Card>
      )}

      <View style={styles.form}>
        <Controller
          control={control}
          name="email"
          render={({ field: { onChange, onBlur, value } }) => (
            <Input
              label="Email"
              icon="mail-outline"
              placeholder="you@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.email?.message}
            />
          )}
        />

        <Controller
          control={control}
          name="password"
          render={({ field: { onChange, onBlur, value } }) => (
            <Input
              label="Password"
              icon="lock-closed-outline"
              placeholder="Your password"
              secureTextEntry
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.password?.message}
            />
          )}
        />

        {serverError && (
          <Text variant="caption" color="danger" style={styles.serverError}>
            {serverError}
          </Text>
        )}

        <Button
          label="Sign in"
          onPress={handleSubmit(onSubmit)}
          loading={busy}
          style={styles.submit}
        />

        <Text variant="caption" color="textMuted" center testID="auth-invite-only">
          {INVITE_ONLY_MESSAGE}
        </Text>

        <Button
          label="See it with sample data"
          variant="secondary"
          size="md"
          icon="eye-outline"
          onPress={activateDemo}
          style={{ marginTop: spacing.xs }}
          testID="auth-demo-button"
        />
      </View>

      <Text variant="caption" color="textMuted" center style={styles.legal}>
        By continuing you agree to keep your life a little more intentional.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingTop: spacing['2xl'], gap: spacing.sm, marginBottom: spacing['2xl'] },
  notice: { marginBottom: spacing.lg },
  form: { gap: spacing.lg },
  serverError: { marginTop: -4 },
  submit: { marginTop: spacing.xs },
  legal: { marginTop: spacing['4xl'] },
});
