import React from 'react';
import { StyleSheet, View } from 'react-native';

import { spacing } from '@/constants/theme';

/**
 * The dashboard's responsive layout engine.
 *
 * The screen defines every card once, keyed by a stable id, and hands this
 * component three ordered lists of ids: one per desktop column. Given a target
 * `columns` count (1, 2, or 3) it decides how those logical columns collapse:
 *
 *   3 → three columns: side rails fixed, centre flexes
 *   2 → two balanced columns: left rail folds into the centre
 *   1 → a single stack in reading order (`mobileOrder`)
 *
 * The count is driven by the *measured* content width (see the screen), not the
 * window width: the dashboard renders beside a 240px sidebar on web, so window
 * width overstates the room available and would force a cramped two-column
 * layout into a sliver.
 *
 * This replaces the previous hand-rolled pairing logic, where each section
 * asked whether its neighbour had already rendered it. Placement is now data, so
 * a card can never render twice or silently vanish depending on user ordering:
 * the failure mode called out in the audit (H3). Unknown or `null` blocks (a
 * card that opted out for the current state) are skipped.
 */
export interface DashboardColumnsProps {
  columns: 1 | 2 | 3;
  /** Card node for each id. A missing/`null` entry is skipped. */
  blocks: Partial<Record<string, React.ReactNode>>;
  /** Desktop left rail: reflective artifacts (gratitude, affirmation, intention). */
  left: string[];
  /** Desktop centre: the day's working surface. */
  center: string[];
  /** Desktop right rail: quick actions, mood, statistics. */
  right: string[];
  /**
   * Single-stack order for the 1-column layout. Defaults to
   * `left → center → right`; the screen passes an explicit order so, e.g., mood
   * sits near the top on a phone.
   */
  mobileOrder?: string[];
}

export function DashboardColumns({
  columns,
  blocks,
  left,
  center,
  right,
  mobileOrder,
}: DashboardColumnsProps) {
  const present = (ids: string[]) => ids.filter((id) => blocks[id] != null);

  const renderStack = (ids: string[], key: string, style?: object) => (
    <View style={[styles.column, style]} key={key}>
      {/* No wrapper: a card with nothing to show renders nothing, and an empty
          wrapper would still take a gap above the next one. */}
      {present(ids).map((id) => (
        <React.Fragment key={id}>{blocks[id]}</React.Fragment>
      ))}
    </View>
  );

  if (columns === 3) {
    return (
      <View style={styles.rowThree}>
        {renderStack(left, 'left', styles.rail)}
        {renderStack(center, 'center', styles.centerCol)}
        {renderStack(right, 'right', styles.rail)}
      </View>
    );
  }

  if (columns === 2) {
    // A wide "do" column (left + centre) beside a narrow "glance" rail (right).
    const main = [...left, ...center];
    return (
      <View style={styles.rowTwo}>
        {renderStack(main, 'main', styles.mainCol)}
        {renderStack(right, 'rail', styles.flexRail)}
      </View>
    );
  }

  // Single column: one stack, explicit reading order.
  const order = mobileOrder ?? [...left, ...center, ...right];
  return renderStack(order, 'single');
}

/** Rail width: the Up Next rail is generously wider than a sidebar strip so
 *  the agenda (with its time gutter and action buttons) has room to breathe. */
const RAIL_WIDTH = 460;
/** Narrowest either column gets in the two-column layout: about a phone's
 *  content width, which every card already has to fit. Narrower than this the
 *  cards squeeze instead of wrapping: a title breaks onto three lines and a
 *  trailing badge spills over the card's edge. */
const MIN_COLUMN_WIDTH = 360;
/** Gap between the two columns (`rowTwo`). */
const TWO_COLUMN_GAP = spacing.xl;
/** Content width at which two columns first fit at their minimums. Below it
 *  the screen should ask for one column. */
export const TWO_COLUMN_MIN_WIDTH = MIN_COLUMN_WIDTH * 2 + TWO_COLUMN_GAP;
/** The centre column grows to fill, but no wider than this: beyond it the
 *  working column reads too airy on ultrawide monitors. The whole three-column
 *  group is centred (see `rowThree`) so the leftover space splits evenly rather
 *  than pooling on the right. */
const MAX_CENTER_WIDTH = 1500;

const styles = StyleSheet.create({
  rowThree: {
    flexDirection: 'row',
    gap: spacing['2xl'],
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  rowTwo: { flexDirection: 'row', gap: TWO_COLUMN_GAP, alignItems: 'flex-start' },
  column: { gap: spacing.xl },
  rail: { width: RAIL_WIDTH },
  /** The two-column rail: full width while the main column has room, then it
   *  shrinks to MIN_COLUMN_WIDTH rather than squeezing the main column. */
  flexRail: { flexBasis: RAIL_WIDTH, flexGrow: 0, flexShrink: 1, minWidth: MIN_COLUMN_WIDTH },
  centerCol: { flex: 1, minWidth: 0, maxWidth: MAX_CENTER_WIDTH },
  mainCol: { flex: 1, minWidth: MIN_COLUMN_WIDTH, maxWidth: MAX_CENTER_WIDTH },
});
