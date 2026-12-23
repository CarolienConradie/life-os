import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { SheetOrModal } from '@/components/SheetOrModal';
import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import { answerConfirmsWith, type ConfirmOptions } from '@/utils/confirm';

interface Question {
  id: number;
  options: ConfirmOptions;
  answer: (yes: boolean) => void;
}

/**
 * Asks what `confirmDialog` asks, in the app's own tray or pop-up. The browser's
 * box looked like another website's and named the address instead of the app.
 * Mount once, at the top of the app.
 */
export function ConfirmSheet() {
  const [question, setQuestion] = useState<Question | null>(null);
  const [open, setOpen] = useState(false);
  const latest = useRef<Question | null>(null);

  useEffect(
    () =>
      answerConfirmsWith(
        (options) =>
          new Promise<boolean>((answer) => {
            // Asked again before it was answered: the first one is a no.
            latest.current?.answer(false);
            latest.current = { id: (latest.current?.id ?? 0) + 1, options, answer };
            setQuestion(latest.current);
            setOpen(true);
          }),
      ),
    [],
  );

  if (!question) return null;
  const { id, options, answer } = question;
  const reply = (yes: boolean) => {
    setOpen(false);
    answer(yes);
  };

  return (
    // A new one each time: a tray is drawn over those that were there before it.
    <SheetOrModal
      key={id}
      visible={open}
      onClose={() => reply(false)}
      title={options.title}
      narrow
      footer={
        <View>
          <Button
            label={options.confirmLabel ?? 'OK'}
            variant={options.destructive ? 'danger' : 'primary'}
            onPress={() => reply(true)}
          />
          <Button
            label={options.cancelLabel ?? 'Cancel'}
            variant="ghost"
            onPress={() => reply(false)}
          />
        </View>
      }
    >
      {options.message ? (
        <Text variant="body" color="textSecondary" style={styles.message}>
          {options.message}
        </Text>
      ) : null}
    </SheetOrModal>
  );
}

const styles = StyleSheet.create({
  message: { paddingHorizontal: spacing.xl, paddingBottom: spacing.sm },
});
