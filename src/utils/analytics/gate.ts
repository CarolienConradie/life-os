/**
 * The evidence gate.
 *
 * Every finding the app states declares the sample it needs, and cannot render
 * its claim until it has one. See `docs/ANALYTICS-PLAN.md` §2.
 *
 * ── Why this is a module and not a set of `if`s ─────────────────────────────
 *
 * Thresholds scattered through computation drift, get lowered one at a time to
 * make a card appear sooner, and end up undocumented. Collected here they are
 * still judgement calls — but *stated* ones, changed deliberately.
 *
 * `finding()` takes the claim as a thunk and only invokes it once the gate
 * passes, so a below-threshold statement is never even constructed. This is
 * deliberately stricter than checking `n` before rendering: it makes the
 * unsupported sentence unreachable rather than merely unshown.
 *
 * ── What is NOT here ────────────────────────────────────────────────────────
 *
 * No gate for a relationship between two variables, because the app does not
 * state one at any sample size. Multiple comparisons, autocorrelation between
 * consecutive days, and the same-day leakage in the evening items make those
 * unreadable on a phone. They belong in the notebook, where the caveats travel
 * with the number.
 */

/**
 * Minimum observations per finding shape.
 *
 * These are conservative on purpose. A number here is not a statistical
 * guarantee — it is the point below which a statement stops being worth making
 * about a single person's month.
 */
export const EVIDENCE_GATES = {
  /** A mean of one variable. */
  mean: 5,
  /** A spread (SD) — needs more than a centre does. */
  spread: 8,
  /** Quartiles / IQR. */
  quartiles: 12,
  /** One point on a time-of-day curve, counted within its own bucket. */
  timeOfDayBucket: 6,
  /** Naming when a measure peaks or troughs across the day. */
  timeOfDayClaim: 20,
  /** Drawing a day-of-week profile, counted per weekday. */
  weekdayProfile: 4,
  /** Naming a highest or lowest weekday, per weekday (≈ 6 weeks). */
  weekdayClaim: 6,
  /** Weekend vs weekday, counted per side. */
  weekendSplit: 10,
  /**
   * Comparing a day's two slots against each other, counted in days where
   * *both* ends were recorded.
   *
   * Higher than `mean` because the quantity is a proportion of days rather than
   * a centre, and a proportion out of six days can only land on six values —
   * it looks precise and is not.
   */
  pairedSlots: 12,
  /** A habit's adherence rate, counted in scheduled occurrences. */
  habitAdherence: 10,
  /** A routine's run rate, counted in scheduled days. Same shape and same
   *  threshold as a habit's — both are "did the thing come round, and did you
   *  do it". */
  routineAdherence: 10,
  /**
   * How close to its planned time a routine starts, counted in days where both
   * the plan and the actual start are known.
   *
   * Higher than `mean` because the claim is a median *and* a proportion, and
   * lower than `spread` because the quantity is a clock time rather than a
   * self-report: a start time is observed, not answered, so it carries none of
   * the recall error that makes the survey measures need more days.
   */
  routineStartTime: 8,
  /** Finishing rate, counted in the days a routine actually began. Lower than
   *  the run rate because its denominator is a subset of one — gating it at 10
   *  would mean a routine had to be *started* ten times before the app would
   *  say anything about finishing it. */
  routineFinish: 6,
  /** Naming the step a routine tends to stop at, counted in unfinished runs.
   *  A stopping point is a mode, and a mode out of fewer than six runs is
   *  usually just the most recent one. */
  routineStopPoint: 6,
  /** Typical days-past-due, counted in completed dated tasks. */
  taskLatency: 15,
  /**
   * Coverage against the window before it, counted in days on the *thinner*
   * side.
   *
   * Ten rather than `mean`'s five because the quantity is a share of days and
   * both sides have to carry one: a month of logging against four days of
   * history is not a comparison, it is the moment the app was installed. Ten is
   * also deliberately below the smallest window (14), so the finding is
   * reachable at every window length rather than only the long ones.
   */
  coverageCompare: 10,
  /**
   * The response-quality audit — typical pace per question, and how often every
   * question got the same answer — counted in check-ins that qualify.
   *
   * Twelve, the same as `quartiles`, because the pace claim is a median and a
   * tail and that is the quartile shape. The straight-lining rate shares it so
   * the two halves of one audit card start speaking together rather than one
   * appearing a week before the other.
   */
  responseQuality: 12,
  /**
   * When a habit usually gets done, counted in days with a timed completion.
   *
   * Eight, the same as `routineStartTime` and for the same reason: the claim is
   * a median clock time, and a clock time is observed rather than answered, so
   * it carries none of the recall error that makes the survey measures need
   * more days.
   */
  completionTime: 8,
} as const;

export type GateKey = keyof typeof EVIDENCE_GATES;

/**
 * A claim's number in a form that can be drawn: the value, the range the data
 * supports, and the axis to draw it on.
 *
 * The screen used to parse "29 of 30" back out of a sentence to draw a bar.
 * This is the number itself, gated exactly like the sentence it belongs to, so
 * a picture can never be drawn of a claim the app is not entitled to make.
 */
export interface FindingEstimate {
  value: number;
  low: number;
  high: number;
  /** The axis. A rate is drawn on 0–1; a 1–10 measure on 1–10. */
  min: number;
  max: number;
  /** `clock` is minutes past midnight, drawn and written as a time of day. */
  unit: 'percent' | 'score' | 'minutes' | 'days' | 'seconds' | 'clock';
}

export interface FindingSpec {
  id: string;
  /** What the finding is about, shown whether or not it is ready. */
  title: string;
  /** Observations actually used — not days elapsed, not rows scanned. */
  n: number;
  gate: GateKey | number;
  /**
   * The claim. Only invoked once the gate passes, so an unsupported statement
   * is never built.
   */
  statement: () => string;
  /** Optional supporting figures, same gating. */
  detail?: () => string;
  /**
   * How precisely the data pins the claim down — an interval, in words.
   *
   * Separate from `detail` because it answers a different question and deserves
   * its own line on every card: `statement` says what was observed, `detail`
   * says what it was made of, and this says how far the number could move if
   * the same month were lived again. Gated like the rest, so an unsupported
   * claim cannot acquire a confidence interval on its way to the screen.
   *
   * The gate and this are complements, not substitutes. The gate is a cliff on
   * purpose — a pre-declared minimum is a rule rather than a judgement made per
   * card — and the interval is the continuous thing underneath it.
   */
  precision?: () => string;
  /** The headline figure — "86%", "12:00–14:00", "15 of 24". Same gating. */
  figure?: () => string;
  /** The claim's number with its range, for drawing. Same gating. */
  estimate?: () => FindingEstimate;
  /**
   * A reason the claim cannot be made *even with enough observations*, or null.
   *
   * Sample size is not the only thing that can stop a sentence being true. The
   * claims that pick a winner out of a field — the lowest weekday out of seven,
   * the lowest two-hour window out of eight — are choosing the smallest of
   * several noisy numbers, which is the multiple-comparisons shape
   * `docs/ANALYTICS-PLAN.md` §2 bars between variables, arriving inside one. A
   * winner that is not separated from the runner-up is not a winner, however
   * many observations are behind it, and more days will not necessarily fix it.
   *
   * Checked only once the evidence gate passes: below that the wait is the
   * story, and two reasons for silence on one card is one too many.
   */
  blockedBy?: () => string | null;
  /**
   * The claim as a language model may see it, when the on-screen wording
   * includes something the user wrote (a routine's name, a step's title). The
   * figures stay; the user's own words are replaced. Same gating.
   */
  modelStatement?: () => string;
  modelDetail?: () => string;
  /** What `n` counts, for the waiting message: "days", "check-ins", … */
  unit?: string;
  /**
   * What the missing observations would have to be — the shape of the hole,
   * not what to do about it.
   *
   * The exact mirror of `statement`: that one is invoked only once the gate
   * passes, this one only while it has not. A finding can therefore never
   * describe a gap it does not have, and never carry advice about a claim it is
   * already making.
   *
   * Phrased as an observation about the dataset, because that is all it is
   * allowed to be. "The thinnest weekdays are Tuesday and Sunday, 2 each" is
   * coverage, which `docs/ANALYTICS-PLAN.md` §1 puts on the audit side. "Log a
   * check-in on Tuesday" is a nudge, which §3 rule 3 bans outright — and the
   * difference between those two sentences is the whole of this feature.
   */
  gap?: () => string;
}

export interface Finding {
  id: string;
  title: string;
  n: number;
  needed: number;
  ready: boolean;
  /** Null until the gate passes. */
  statement: string | null;
  detail: string | null;
  /** How many more observations before the claim can be made. 0 when ready. */
  shortfall: number;
  /** Where the missing observations would come from. Null once ready. */
  gap: string | null;
  /** The interval behind the claim, in words. Null until the gate passes. */
  precision: string | null;
  /** Null until the gate passes. */
  figure: string | null;
  /** Null until the gate passes, and for claims with nothing to draw. */
  estimate: FindingEstimate | null;
  /**
   * Why the claim is withheld despite having the observations for it. Null
   * when it is not — which is the usual case.
   */
  blocked: string | null;
  unit: string;
  /** Set only when the on-screen wording carries user-written text. */
  modelStatement?: string | null;
  modelDetail?: string | null;
}

export function gateFor(gate: GateKey | number): number {
  return typeof gate === 'number' ? gate : EVIDENCE_GATES[gate];
}

/**
 * Build a finding, gated.
 *
 * Below threshold the result carries the title, the `n` so far and the
 * shortfall, and no claim at all. The wait is meant to be visible: a finding
 * that is not ready yet is information about the dataset, so it is rendered as
 * "needs 9 more days" rather than hidden until it quietly appears.
 */
export function finding(spec: FindingSpec): Finding {
  const needed = gateFor(spec.gate);
  const enough = spec.n >= needed;
  // Only asked once there are observations to ask about, so a thin dataset
  // reports its wait rather than a second reason to stay quiet.
  const blocked = enough ? (spec.blockedBy?.() ?? null) : null;
  const ready = enough && !blocked;
  return {
    id: spec.id,
    title: spec.title,
    n: spec.n,
    needed,
    ready,
    statement: ready ? spec.statement() : null,
    detail: ready && spec.detail ? spec.detail() : null,
    precision: ready && spec.precision ? spec.precision() : null,
    figure: ready && spec.figure ? spec.figure() : null,
    estimate: ready && spec.estimate ? spec.estimate() : null,
    shortfall: enough ? 0 : needed - spec.n,
    gap: !enough && spec.gap ? spec.gap() : null,
    blocked,
    unit: spec.unit ?? 'observations',
    ...(spec.modelStatement && { modelStatement: ready ? spec.modelStatement() : null }),
    ...(spec.modelDetail && { modelDetail: ready ? spec.modelDetail() : null }),
  };
}

/** "needs 3 more days" — the copy shown in place of an ungated claim. */
export function waitingLabel(f: Finding): string {
  return `needs ${f.shortfall} more ${f.shortfall === 1 ? singular(f.unit) : f.unit}`;
}

function singular(unit: string): string {
  return unit.endsWith('s') ? unit.slice(0, -1) : unit;
}
