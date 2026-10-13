import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { useSettingsStore } from '@/store/settingsStore';

/**
 * Tracks the OS "Reduce Motion" accessibility setting so animations can be
 * softened or skipped — a small but meaningful production-quality detail.
 *
 * The e-ink preview reports reduced motion too: the panel redraws in steps, so
 * a fade or a slide shows as a smear of ghosted frames rather than movement.
 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  const eink = useSettingsStore((s) => s.einkPreview);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => {
      if (mounted) setReduced(v);
    });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);

  return reduced || eink;
}
