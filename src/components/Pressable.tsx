import React from 'react';
import {
  type Insets,
  Platform,
  Pressable as BasePressable,
  type PressableProps,
  StyleSheet,
  View,
} from 'react-native';

/**
 * React Native's `Pressable`, with a `hitSlop` that also works on the web.
 *
 * react-native-web ignores the prop, so on the installed web app a 26px
 * checkbox was a 26px target. Here the web gets an invisible layer reaching
 * past the control's edges by the same amount. It takes no space, and it lies
 * under whatever is drawn after the control, so a neighbour keeps its own taps.
 *
 * Not for icons packed side by side: each one's layer would cover the edge of
 * the one before it. Give those a box of their own size instead.
 */
export const Pressable = React.forwardRef<View, PressableProps>(function Pressable(
  { hitSlop, children, ...rest },
  ref,
) {
  const reach = Platform.OS === 'web' ? layerStyle(hitSlop) : null;
  return (
    <BasePressable ref={ref} hitSlop={hitSlop} {...rest}>
      {reach
        ? (state) => (
            <>
              <View style={[styles.layer, reach]} />
              {typeof children === 'function' ? children(state) : children}
            </>
          )
        : children}
    </BasePressable>
  );
});

function layerStyle(slop: Insets | number | null | undefined) {
  if (slop == null) return null;
  const side = (n: number | undefined) => -(n ?? 0);
  if (typeof slop === 'number') {
    return { top: side(slop), right: side(slop), bottom: side(slop), left: side(slop) };
  }
  return {
    top: side(slop.top),
    right: side(slop.right),
    bottom: side(slop.bottom),
    left: side(slop.left),
  };
}

const styles = StyleSheet.create({
  layer: { position: 'absolute' },
});
