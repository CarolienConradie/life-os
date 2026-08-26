import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { IconButton } from '@/components/IconButton';
import { Text } from '@/components/Text';
import { spacing } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useTheme } from '@/hooks/useTheme';
import { USE_NATIVE_DRIVER } from '@/utils/animation';

interface UpNextPanelProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}

/**
 * Mobile side panel that slides in from the right with the "Up next" agenda.
 *
 * The agenda is a first-class queue, but on a phone it should not be the first
 * thing on screen — it opens on demand from the dashboard header. The panel is
 * kept mounted while animating so the exit can slide out before unmounting; a
 * finished-out animation unmounts it so it never blocks touches when closed.
 */
export function UpNextPanel({ visible, title, onClose, children }: UpNextPanelProps) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const { width } = useWindowDimensions();
  const panelWidth = Math.min(width * 0.9, 380);

  const translateX = useRef(new Animated.Value(panelWidth)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const [rendered, setRendered] = useState(visible);

  useEffect(() => {
    if (visible) setRendered(true);
  }, [visible]);

  useEffect(() => {
    if (!rendered) return;
    const toValue = visible ? 0 : panelWidth;
    const animation = Animated.parallel([
      Animated.timing(translateX, {
        toValue,
        duration: reduced ? 0 : 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(backdropOpacity, {
        toValue: visible ? 1 : 0,
        duration: reduced ? 0 : 200,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]);
    animation.start(({ finished }) => {
      if (finished && !visible) setRendered(false);
    });
    return () => animation.stop();
  }, [visible, rendered, panelWidth, reduced, translateX, backdropOpacity]);

  if (!rendered) return null;

  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.overlay}>
        <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close Up next"
          />
        </Animated.View>
        <Animated.View
          style={[
            styles.panel,
            {
              width: panelWidth,
              backgroundColor: theme.colors.surface,
              transform: [{ translateX }],
            },
          ]}
        >
          <SafeAreaView edges={['top', 'bottom']} style={styles.safe}>
            <View style={styles.header}>
              <Text variant="heading">{title}</Text>
              <IconButton
                icon="close"
                tone="soft"
                size={18}
                onPress={onClose}
                accessibilityLabel="Close"
              />
            </View>
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.scrollContent}
            >
              {children}
            </ScrollView>
          </SafeAreaView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    flexDirection: 'row',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  panel: {
    marginLeft: 'auto',
    height: '100%',
    borderTopLeftRadius: 24,
    borderBottomLeftRadius: 24,
    shadowColor: '#2C2A26',
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: { width: -4, height: 0 },
    elevation: 24,
  },
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing['md+'],
    paddingBottom: spacing.sm,
  },
  scrollContent: { paddingHorizontal: spacing.md, paddingBottom: spacing['2xl'] },
});
