import React from 'react';
import {
  type Insets,
  Platform,
  Pressable as BasePressable,
  type PressableProps,
  type PressableStateCallbackType,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';

interface Props extends PressableProps {
  /**
   * For a row or card you tap to open that has buttons in it. A button cannot
   * hold a button: a screen reader reads the outer one and never reaches the
   * tick inside. On the web the row becomes a plain box that still takes the
   * tap, with its own button laid behind what it holds. Give it a label, since
   * that button has no text.
   */
  holdsControls?: boolean;
}

/** Marks the box for the hover and focus styles in `utils/webStyles`. */
const ROW = { dataSet: { row: '' } } as object;

/** The smallest a tap area gets, whatever size the control is drawn. */
const MIN_TAP = 44;

/**
 * React Native's `Pressable`, plus what react-native-web leaves out: `hitSlop`,
 * and `accessibilityState` (see `ariaState`). Every control uses this one;
 * ESLint refuses the import from 'react-native'.
 *
 * On the web each control gets an invisible layer, at least 44px each way, so a
 * small icon can be drawn small and still be easy to hit. It takes no space,
 * and it covers whatever was drawn before the control. For controls packed
 * closer than that, pass `hitSlop` as sides (`{ top: 8, bottom: 8 }`), which is
 * used as given, or `0` for no layer at all.
 */
export const Pressable = React.forwardRef<View, Props>(function Pressable(
  { hitSlop, holdsControls = false, children, ...rest },
  ref,
) {
  if (Platform.OS !== 'web') {
    return (
      <BasePressable ref={ref} hitSlop={hitSlop} {...rest}>
        {children}
      </BasePressable>
    );
  }
  const inner = (state: PressableStateCallbackType) =>
    typeof children === 'function' ? children(state) : children;

  if (holdsControls) {
    const { accessibilityRole, accessibilityLabel, accessibilityState, ...box } = rest;
    return (
      <BasePressable ref={ref} {...box} {...ROW} tabIndex={-1}>
        {(state) => (
          <>
            <BasePressable
              onPress={rest.onPress}
              disabled={rest.disabled}
              accessibilityRole={accessibilityRole ?? 'button'}
              accessibilityLabel={accessibilityLabel}
              {...ariaState({ accessibilityRole: 'button', accessibilityState })}
              style={styles.rowButton}
            />
            {inner(state)}
          </>
        )}
      </BasePressable>
    );
  }

  const reach = layerStyle(hitSlop);
  return (
    <BasePressable ref={ref} hitSlop={hitSlop} {...ariaState(rest)} {...rest}>
      {reach
        ? (state) => (
            <>
              <View style={[styles.layer, reach]} />
              {inner(state)}
            </>
          )
        : children}
    </BasePressable>
  );
});

/**
 * The state as the web says it. "Selected" depends on what the control is: a
 * tab is selected, a radio checked, a button pressed. An `aria-` prop given at
 * the call wins.
 */
export function ariaState({ accessibilityState: state, accessibilityRole: role }: PressableProps) {
  if (Platform.OS !== 'web' || !state) return null;
  const aria: Record<string, unknown> = {};
  if (state.selected !== undefined) {
    if (role === 'tab') aria['aria-selected'] = state.selected;
    else if (role === 'radio') aria['aria-checked'] = state.selected;
    else if (role === 'button') aria['aria-pressed'] = state.selected;
  }
  if (state.checked !== undefined) aria['aria-checked'] = state.checked;
  if (state.expanded !== undefined) aria['aria-expanded'] = state.expanded;
  if (state.disabled !== undefined) aria['aria-disabled'] = state.disabled;
  if (state.busy !== undefined) aria['aria-busy'] = state.busy;
  return aria;
}

function layerStyle(slop: Insets | number | null | undefined): ViewStyle | null {
  if (slop === 0) return null;
  if (slop != null && typeof slop !== 'number') {
    const side = (n: number | undefined) => -(n ?? 0);
    return {
      top: side(slop.top),
      right: side(slop.right),
      bottom: side(slop.bottom),
      left: side(slop.left),
    };
  }
  const size = `calc(100% + ${2 * (slop ?? 0)}px)`;
  return {
    top: '50%',
    left: '50%',
    width: size,
    height: size,
    minWidth: MIN_TAP,
    minHeight: MIN_TAP,
    transform: 'translate(-50%, -50%)',
  } as ViewStyle;
}

const styles = StyleSheet.create({
  layer: { position: 'absolute' },
  // Taps go through it to the row, so the row's own pressed look still shows.
  rowButton: { ...StyleSheet.absoluteFillObject, pointerEvents: 'none' },
});
