/**
 * Bans raw numeric literals for the style properties that have a design token.
 *
 * The tokens in `constants/theme.ts` were well made and then almost entirely
 * ignored: before this rule, spacing tokens were referenced by 8% of UI files
 * and radius by 5%, while 24 distinct raw corner radii and ~1300 raw spacing
 * literals were spread across the app. A sweep fixes that once; this rule is
 * what stops it drifting back, which is the part that actually matters.
 *
 * Deliberately narrow, so it stays quiet and trustworthy:
 *
 *   - Only flags plain number literals. `size / 2`, a variable, or anything
 *     computed is left alone — those are geometric, not stylistic.
 *   - `0` is always fine; there is no token for nothing.
 *   - `borderRadius` below `radius.xs` (4) is fine. At that size rounding is a
 *     property of the shape, not of the design language: a dot, a grab handle
 *     or a 6pt chart bar sets its radius from its own height.
 *   - Durations are checked only inside animation calls, where a bare number is
 *     always a duration; elsewhere the same number means something else.
 */

const SPACING = new Set([2, 4, 6, 8, 10, 12, 14, 16, 20, 24, 28, 32, 40, 48, 56, 72]);
const RADIUS = new Set([4, 8, 12, 16, 20, 24, 28, 999]);
/**
 * Durations are checked differently from spacing and radius: *any* bare number
 * is reported, even one that happens to equal a token today. A literal `140`
 * silently stops tracking `motion.duration.fast` the moment that value is
 * tuned, which is the whole reason the token exists.
 */

const SPACING_PROP =
  /^(padding|margin|gap|rowGap|columnGap)(Top|Bottom|Left|Right|Horizontal|Vertical|Start|End)?$/;
const RADIUS_PROP = /^borderRadius$|^border(Top|Bottom)(Left|Right)Radius$/;

/** Smallest radius that belongs to the design language rather than the shape. */
const MIN_TOKEN_RADIUS = 4;

function nearest(set, value) {
  return [...set].sort((a, b) => Math.abs(a - value) - Math.abs(b - value))[0];
}

export const designTokens = {
  meta: {
    type: 'suggestion',
    docs: { description: 'Use design tokens instead of raw style numbers' },
    schema: [],
    messages: {
      spacing:
        'Raw spacing `{{value}}`. Use the `spacing` token from @/constants/theme (nearest: {{nearest}}).',
      radius:
        'Raw corner radius `{{value}}`. Use the `radius` token from @/constants/theme (nearest: {{nearest}}).',
      duration:
        'Raw animation duration `{{value}}`. Use a `motion.duration` token from @/constants/theme.',
    },
  },

  create(context) {
    const filename = context.filename ?? context.getFilename();
    // The tokens have to be defined somewhere.
    if (filename.includes('constants/theme')) return {};

    function check(node, prop, value) {
      if (value === 0) return;
      if (RADIUS_PROP.test(prop)) {
        if (value < MIN_TOKEN_RADIUS || RADIUS.has(value)) return;
        context.report({
          node,
          messageId: 'radius',
          data: { value, nearest: nearest(RADIUS, value) },
        });
        return;
      }
      if (SPACING_PROP.test(prop)) {
        if (SPACING.has(value)) return;
        context.report({
          node,
          messageId: 'spacing',
          data: { value, nearest: nearest(SPACING, value) },
        });
      }
    }

    return {
      Property(node) {
        const key = node.key;
        const prop = key?.name ?? key?.value;
        if (typeof prop !== 'string') return;

        const val = node.value;
        // Only bare positive literals. Anything computed is intentional.
        if (val?.type !== 'Literal' || typeof val.value !== 'number') return;

        if (prop === 'duration') {
          // Scope to animation call sites — `duration` means other things elsewhere.
          let p = node.parent;
          let inAnimation = false;
          for (let i = 0; p && i < 6; i++, p = p.parent) {
            if (
              p.type === 'CallExpression' &&
              /Animated|timing|spring|withTiming|LayoutAnimation/.test(
                context.sourceCode.getText(p.callee),
              )
            ) {
              inAnimation = true;
              break;
            }
          }
          if (inAnimation && val.value !== 0) {
            context.report({ node: val, messageId: 'duration', data: { value: val.value } });
          }
          return;
        }

        check(val, prop, val.value);
      },
    };
  },
};

export default { rules: { 'design-tokens': designTokens } };
