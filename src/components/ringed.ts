import type { ViewStyle } from 'react-native';

/**
 * A field drawn as a box round its input wears the focus ring itself. The
 * browser's own ring goes round the input alone, a square inside the rounded
 * box. The stylesheet (utils/webStyles) hides that one inside anything
 * marked with these props, so a marked box must show the focus itself: `focusRing`, or a line of its own.
 */
export const ringedProps: object = { dataSet: { ringed: 'true' } };

export function focusRing(color: string): ViewStyle {
  return { borderColor: color, outlineColor: color, outlineStyle: 'solid', outlineWidth: 1 };
}
