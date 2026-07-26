import React from 'react';
import { StyleSheet, View } from 'react-native';

import { spacing } from '@/constants/theme';

/**
 * The dashboard's responsive layout engine.
 *
 * The screen defines every card once, keyed by a stable id, and hands this
 * component three ordered lists of ids — one per desktop column. Given a target
 * `columns` count (1, 2, or 3) it decides how those logical columns collapse:
 *
 *   3 → three columns: side rails fixed, centre flexes
 *   2 → two balanced columns — left rail folds into the centre
 *   1 → a single stack in reading order (`mobileOrder`)
 *
 * The count is driven by the *measured* content width (see the screen), not the
 * window width — the dashboard renders beside a 240px sidebar on web, so window
 * width overstates the room available and would force a cramped two-column
 * layout into a sliver.
 *
 * This replaces the previous hand-rolled pairing logic, where each section
 * asked whether its neighbour had already rendered it. Placement is now data, so
 * a card can never render twice or silently vanish depending on user ordering —
 * the failure mode called out in the audit (H3). Unknown or `null` blocks (a
 * card that opted out for the current state) are skipped.
 */
export interface DashboardColumnsProps {
  columns: 1 | 2 | 3;
  /** Card node for each id. A missing/`null` entry is skipped. */
  blocks: Partial<Record<string, React.ReactNode>>;
  /** Desktop left rail — reflective artifacts (gratitude, affirmation, intention). */
  left: string[];
  /** Desktop centre — the day's working surface (up next, tasks, habits, …). */
  center: string[];
  /** Desktop right rail — quick actions, mood, statistics. */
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
      {present(ids).map((id) => (
        <View key={id}>{blocks[id]}</View>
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
    // Two balanced columns. The reflective left rail leads the first column;
    // the working centre and right rail interleave across both to stay even.
    const colA = [...left, ...center.filter((_, i) => i % 2 === 0)];
    const colB = [...center.filter((_, i) => i % 2 === 1), ...right];
    return (
      <View style={styles.rowTwo}>
        {renderStack(colA, 'a', styles.flex1)}
        {renderStack(colB, 'b', styles.flex1)}
      </View>
    );
  }

  // Single column: one stack, explicit reading order.
  const order = mobileOrder ?? [...left, ...center, ...right];
  return renderStack(order, 'single');
}

const RAIL_WIDTH = 264;
/** The centre column grows to fill, but no wider than this — beyond it the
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
  rowTwo: { flexDirection: 'row', gap: spacing.xl, alignItems: 'flex-start' },
  column: { gap: spacing.xl },
  rail: { width: RAIL_WIDTH },
  centerCol: { flex: 1, minWidth: 0, maxWidth: MAX_CENTER_WIDTH },
  flex1: { flex: 1, minWidth: 0 },
});
