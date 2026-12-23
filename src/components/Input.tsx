import Ionicons from '@expo/vector-icons/Ionicons';
import React, { forwardRef, useState } from 'react';
import { StyleSheet, TextInput, TextInputProps, View, ViewStyle } from 'react-native';

import { INPUT_FONT_SIZE, spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';

import { focusRing, ringedProps } from './ringed';
import { Text } from './Text';

interface InputProps extends TextInputProps {
  label?: string;
  error?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  hint?: string;
  containerStyle?: ViewStyle;
}

/**
 * Themed text field with label, optional leading icon, and inline error. Plays
 * directly with React Hook Form's `Controller` (`onChangeText`/`value`).
 *
 * A screen reader gets the visible label — or the placeholder where a field has
 * no label, which is most of them — as the field's name, and the error or hint
 * as its description. Without that the field announces as an unnamed text box:
 * the placeholder is only a fallback name, and it stops being read the moment
 * there is any text in the field. A caller can still pass its own
 * `accessibilityLabel` and it wins.
 */
export const Input = forwardRef<TextInput, InputProps>(function Input(
  { label, error, icon, hint, containerStyle, multiline, style, onFocus, onBlur, ...rest },
  ref,
) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);

  const borderColor = error ? theme.colors.danger : theme.colors.border;

  return (
    <View style={[styles.wrap, containerStyle]}>
      {label && (
        <Text variant="label" color="textMuted" style={styles.label}>
          {label}
        </Text>
      )}
      <View
        {...ringedProps}
        style={[
          styles.field,
          {
            backgroundColor: theme.colors.surface,
            borderColor,
            borderRadius: theme.radius.lg,
            alignItems: multiline ? 'flex-start' : 'center',
            minHeight: multiline ? 96 : 52,
          },
          focused && focusRing(error ? theme.colors.danger : theme.colors.accentDeep),
        ]}
      >
        {icon && (
          <Ionicons
            name={icon}
            size={18}
            color={theme.colors.textMuted}
            style={{ marginTop: multiline ? 2 : 0 }}
          />
        )}
        <TextInput
          ref={ref}
          accessibilityLabel={label ?? rest.placeholder}
          accessibilityHint={error ?? hint}
          placeholderTextColor={theme.colors.textMuted}
          multiline={multiline}
          style={[
            styles.input,
            {
              color: theme.colors.text,
              textAlignVertical: multiline ? 'top' : 'center',
              height: multiline ? 80 : undefined,
            },
            style,
          ]}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          {...rest}
        />
      </View>
      {(error || hint) && (
        <Text variant="caption" color={error ? 'danger' : 'textMuted'} style={styles.hint}>
          {error ?? hint}
        </Text>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { gap: spacing['xs+'] },
  label: { marginLeft: spacing['2xs'] },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['sm+'],
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing['md+'],
    paddingVertical: spacing.md,
  },
  // `alignSelf: stretch` makes the field itself as tall as the box drawn around
  // it. Without it the input is only as tall as one line of text — 18px on the
  // web, under the 24px minimum target size, and a click on the padding around
  // it did nothing because the padding belongs to the parent view.
  input: { flex: 1, alignSelf: 'stretch', fontSize: INPUT_FONT_SIZE, padding: 0 },
  hint: { marginLeft: spacing['2xs'] },
});
