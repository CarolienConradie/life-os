import React, { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { useRoute, type RouteProp } from '@react-navigation/native';
import { useForm, Controller } from 'react-hook-form';

import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { Card } from '@/components/Card';
import { useTheme } from '@/hooks/useTheme';
import { useResponsive } from '@/hooks/useResponsive';
import { useAuthStore } from '@/store/authStore';
import { isSupabaseConfigured } from '@/services/supabase';
import { zodResolver, signInSchema, signUpSchema } from '@/utils';
import type { AuthStackParamList } from '@/navigation/types';

type Mode = 'signIn' | 'signUp';
type AuthRoute = RouteProp<AuthStackParamList, 'Auth'>;

interface FormValues {
  displayName: string;
  email: string;
  password: string;
}

export function AuthScreen() {
  const theme = useTheme();
  const { isWide } = useResponsive();
  const route = useRoute<AuthRoute>();
  const [mode, setMode] = useState<Mode>(route.params?.mode ?? 'signIn');

  const signIn = useAuthStore((s) => s.signIn);
  const signUp = useAuthStore((s) => s.signUp);
  const busy = useAuthStore((s) => s.busy);
  const serverError = useAuthStore((s) => s.error);
  const clearError = useAuthStore((s) => s.clearError);

  const isSignUp = mode === 'signUp';

  const { control, handleSubmit, formState } = useForm<FormValues>({
    resolver: zodResolver(isSignUp ? signUpSchema : signInSchema),
    defaultValues: { displayName: '', email: '', password: '' },
    mode: 'onTouched',
  });
  const { errors } = formState;

  async function onSubmit(values: FormValues) {
    try {
      if (isSignUp) {
        await signUp(values.email, values.password, values.displayName);
      } else {
        await signIn(values.email, values.password);
      }
    } catch {
      // Surfaced via serverError below; nothing else to do here.
    }
  }

  function toggleMode() {
    clearError();
    setMode((m) => (m === 'signIn' ? 'signUp' : 'signIn'));
  }

  return (
    <Screen scroll narrow>
      <View style={styles.header}>
        <Text variant="title">{isSignUp ? 'Create your space' : 'Welcome back'}</Text>
        <Text variant="body" color="textSecondary">
          {isSignUp
            ? 'A few details and your operating system is ready.'
            : 'Sign in to pick up where you left off.'}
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
        {isSignUp && (
          <Controller
            control={control}
            name="displayName"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                label="Your name"
                icon="person-outline"
                placeholder="What should we call you?"
                autoCapitalize="words"
                value={value}
                onBlur={onBlur}
                onChangeText={onChange}
                error={errors.displayName?.message}
              />
            )}
          />
        )}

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
              placeholder={isSignUp ? 'At least 8 characters' : 'Your password'}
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
          label={isSignUp ? 'Create account' : 'Sign in'}
          onPress={handleSubmit(onSubmit)}
          loading={busy}
          style={styles.submit}
        />

        <Button
          label={isSignUp ? 'I already have an account' : 'New here? Create an account'}
          variant="ghost"
          size="md"
          onPress={toggleMode}
        />

        {!isSupabaseConfigured && (
          <Button
            label="Explore in demo mode"
            variant="secondary"
            size="md"
            onPress={() =>
              Alert.alert(
                'Demo mode',
                'Connect Supabase to create a real account. Until then, you can explore the interface — data stays on this device.'
              )
            }
            style={{ marginTop: 4 }}
          />
        )}
      </View>

      <Text variant="caption" color="textFaint" center style={styles.legal}>
        By continuing you agree to keep your life a little more intentional.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingTop: 24, gap: 8, marginBottom: 24 },
  notice: { marginBottom: 16 },
  form: { gap: 16 },
  serverError: { marginTop: -4 },
  submit: { marginTop: 4 },
  legal: { marginTop: 32 },
});
