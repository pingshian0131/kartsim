/** Local practice rules. All times use physics seconds, angles use degrees. */
export const LIGHT_ANGLE = 2;
export const CUT_ANGLE = 7;
export const DEEP_ANGLE = 24;
const LINK_TIME = 0.36;
const JET_WINDOW = 0.75;
const TRIM_RELEASE_GRACE = 0.075;
const CUT_HOLD_LIMIT = 0.24;
export const AIR_GRACE = 0.12;

export interface LocalDrift {
  phase: "slide" | "exit" | "cut";
  direction: number;
  elapsed: number;
  peak: number;
  entry: number;
  air?: number;
  trim?: { start: number; held: number; neutral: number };
}

export interface LocalDriftRuntime {
  localDrift?: LocalDrift;
  localForwardSpeed: number;
  localRightSpeed?: number;
  driftLifecycleB50: number;
  earlierBoost?: number;
  jetScale?: number;
  earlierScale?: number;
  raceMotionLocked?: boolean;
}

export function slipDegrees(forward: number, lateral: number): number {
  return Math.atan2(-lateral, Math.max(0, forward)) * 180 / Math.PI;
}

function bankJet(r: LocalDriftRuntime, scale: number): void {
  // Spend the older burst first. Never renew it when another one is earned.
  r.earlierBoost = r.driftLifecycleB50;
  r.earlierScale = r.jetScale;
  r.jetScale = scale;
  r.driftLifecycleB50 = JET_WINDOW;
}

/** A quick opposite chord is a recovery input, not another entry impulse. */
export function beginLocalDrift(r: LocalDriftRuntime, direction: number): boolean {
  const prior = r.localDrift;
  const slip = slipDegrees(r.localForwardSpeed, r.localRightSpeed ?? 0);
  if (prior?.phase === "exit" && prior.elapsed <= LINK_TIME && direction !== prior.direction &&
      (prior.elapsed < 0.18 || slip * prior.direction > LIGHT_ANGLE)) {
    // A shallow first slide can be straightened but cannot earn a cut bonus.
    r.localDrift = prior.peak >= CUT_ANGLE && slip * prior.direction >= 4
      ? { ...prior, phase: "cut", elapsed: 0, entry: Math.abs(slip) }
      : prior;
    return false;
  }
  r.localDrift = { phase: "slide", direction, elapsed: 0, peak: 0,
    entry: Math.max(0, slip * direction) };
  return true;
}

/** Finger/key up is only one part of the test. Validate actual forward slip. */
export function finishLocalDrift(r: LocalDriftRuntime, valid: boolean): void {
  const d = r.localDrift;
  if (!d || d.phase === "exit") return;
  if (d.phase === "cut") {
    if (d.elapsed < 0.04) r.localDrift = undefined;
    return;
  }
  if (!valid || d.air || d.peak < LIGHT_ANGLE || d.elapsed < 0.072) {
    r.localDrift = undefined;
    return;
  }
  // A repeat in the same turn must add new slip, not reuse an old tail.
  const gained = d.peak - d.entry;
  if (gained >= 1 || (d.elapsed >= 0.12 && d.peak >= CUT_ANGLE)) {
    if (d.peak >= CUT_ANGLE || !(r.driftLifecycleB50 > 0))
      bankJet(r, d.peak < CUT_ANGLE ? 0.7 : d.peak < DEEP_ANGLE ? 1 : 1.1);
  }
  // Returning to the original direction keeps the slide. Releasing DRIFT
  // during a deliberate correction confirms the cut, even if steer lifted first.
  const trim = d.trim;
  d.trim = undefined;
  if (trim && trim.held >= 0.04 && trim.held <= CUT_HOLD_LIMIT &&
      trim.start >= 4 && d.peak >= CUT_ANGLE) {
    d.phase = "cut";
    d.entry = trim.start;
    d.elapsed = Math.min(0.1, trim.held);
    return;
  }
  d.phase = "exit";
  d.elapsed = 0;
}

/** Return a signed countersteer request for the tire solver. A short tap can
 * finish its recovery after release. No bonus until slip actually decreases. */
export function updateLocalDrift(r: LocalDriftRuntime, seconds: number, yaw: number,
  steer: number): number {
  const d = r.localDrift;
  if (!d) return 0;
  if (r.raceMotionLocked || r.localForwardSpeed <= 5) {
    r.localDrift = undefined;
    return 0;
  }
  d.elapsed += seconds;
  if (d.phase === "exit") {
    if (d.elapsed > LINK_TIME) r.localDrift = undefined;
    return 0;
  }
  const slip = slipDegrees(r.localForwardSpeed, r.localRightSpeed ?? 0) * d.direction;
  if (d.phase === "slide") {
    d.peak = Math.max(d.peak, slip);
    if (steer * d.direction < 0) {
      const trim = d.trim ??= { start: slip, held: 0, neutral: 0 };
      trim.held += seconds;
      trim.neutral = 0;
    } else if (d.trim && (steer !== 0 || (d.trim.neutral += seconds) > TRIM_RELEASE_GRACE)) {
      d.trim = undefined;
    }
    return 0;
  }
  if (d.elapsed > 0.26 || steer * d.direction > 0) {
    r.localDrift = undefined;
    return 0;
  }
  if (d.elapsed >= 0.05 && slip <= d.entry * 0.82 && yaw * d.direction <= 0) {
    bankJet(r, 1);
    r.localDrift = undefined;
    return 0;
  }
  // Brake the original yaw with opposing tire forces. Taper before overshoot.
  return -d.direction * Math.max(0, Math.min(1, yaw * d.direction * 0.65 + slip / 30));
}
