import React from 'react';
import { Platform, Switch as BaseSwitch } from 'react-native';

import { interaction } from '@/constants/theme';
import { useTheme } from '@/hooks/useTheme';

interface SwitchProps {
  value: boolean;
  onValueChange: (value: boolean) => void;
  /** Required: a switch has no text of its own, so it is announced by this. */
  accessibilityLabel: string;
  disabled?: boolean;
}

/** The on/off control, in the app's colours. Off is a mid-grey that shows
 *  against the card in every theme; on is the accent. */
export function Switch({
  value,
  onValueChange,
  accessibilityLabel,
  disabled = false,
}: SwitchProps) {
  const theme = useTheme();
  // A light knob in every theme. The dark card's own colour made it look like a
  // bite out of the track; on dark, the lighter sage would swallow this one.
  const thumb = theme.isDark ? theme.colors.text : theme.colors.surface;
  const on = theme.isDark ? theme.colors.accent : theme.colors.accentDeep;
  return (
    <BaseSwitch
      value={value}
      onValueChange={onValueChange}
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      trackColor={{ true: on, false: theme.colors.controlBorder }}
      thumbColor={thumb}
      // The web's switch takes its "on" thumb from a prop of its own, and is
      // teal without it. It is also only 20px tall unless told otherwise.
      {...(Platform.OS === 'web' && { activeThumbColor: thumb })}
      style={[
        Platform.OS === 'web' && { height: 28 },
        disabled && { opacity: interaction.disabledOpacity },
      ]}
    />
  );
}
