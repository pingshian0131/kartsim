import assert from "node:assert/strict";
import test from "node:test";
import { DrivingAction, DrivingInputAccumulator } from "../input/driving-input";
import { canDriftBoost } from "./vehicle-commands";
import { createSpeedDriver, flatTrack } from "./item-test-fixtures";
import { slipDegrees } from "./local-drift";

const { SteerLeft, SteerRight, Drift, Forward, Jet } = DrivingAction;

function practice(sourceKind: "keyboard" | "touch", kart = 373, frame = 16, left = true) {
  const driver = createSpeedDriver(kart);
  const car = driver.vehicle, r = car.runtime;
  const input = new DrivingInputAccumulator(true);
  const snapshot = () => ({ ...input.snapshot(), forward: sourceKind === "touch" ? 1 : input.snapshot().forward });
  const key = (action: number, down: boolean) =>
    input.dispatch([{ sourceKind, action, down }], effect => car.handleDrivingCommand(
      effect.kind === "jet" ? { kind: "drift-boost" } : effect, snapshot()));
  const advance = (ms: number) => driver.run(ms, snapshot(), frame);
  const turn = left ? SteerLeft : SteerRight;
  const counter = left ? SteerRight : SteerLeft;
  if (sourceKind === "keyboard") key(Forward, true);
  advance(3500);
  r.speedSlots[0] = r.speedSlots[1] = 6;
  const enter = (ms: number) => {
    key(turn, true);
    key(Drift, true);
    advance(ms);
    key(turn, false);
    key(Drift, false);
  };
  const angle = () => Math.abs(slipDegrees(r.localForwardSpeed, r.localRightSpeed));
  const count = () => canDriftBoost(car) ? (r.earlierBoost > 0 ? 2 : 1) : 0;
  const air = (ms: number) => {
    const gap = { ...flatTrack, rayQuery: () => undefined };
    // Launch off a crest so the wheels meet the plane again after the gap.
    car.body.linearVelocity.y = ms * 0.028;
    for (let i = 0; i < ms; i += frame)
      car.update(driver.nowMs += Math.min(ms - i, frame), snapshot(), gap);
  };
  return { car, r, key, advance, turn, counter, enter, angle, count, driver, air };
}

test("entry must earn real slip, and deeper turns charge more with a speed cost", () => {
  for (const source of ["touch", "keyboard"] as const) {
    let charge = 0, speed = 0;
    for (const [ms, duration] of [[80, 0], [115, 0.35], [300, 0.5], [600, 0.55]] as const) {
      const { enter, driver, r, key } = practice(source);
      enter(ms);
      const gauge = r.committedGauge + r.pendingGauge;
      if (duration) assert.ok(gauge > charge);
      if (ms === 600) assert.ok(driver.speedKmh < speed);
      charge = gauge;
      speed = driver.speedKmh;
      key(Jet, true);
      assert.ok(Math.abs(r.driftLifecycleB44 - duration) < 0.001);
    }
  }
});

test("real countersteer earns a second jet only after slip contracts, on both input paths", () => {
  for (const source of ["touch", "keyboard"] as const) for (const left of [true, false])
    for (const kart of [1, 373]) for (const frame of [8, 16, 33]) {
      const { car, r, key, advance, turn, counter, angle, count } = practice(source, kart, frame, left);
      key(Drift, true);
      key(turn, true);
      advance(300);
      const entry = angle();
      assert.equal(count(), 0);
      if (source === "touch") key(turn, false);
      key(counter, true);
      if (source === "keyboard") key(turn, false); // overlapping key up
      assert.equal(r.localDrift.phase, "slide");
      advance(60);
      assert.equal(count(), 0);
      key(Drift, false);
      assert.equal(r.localDrift.phase, "cut");
      assert.equal(count(), 1);
      key(counter, false);
      advance(160);
      assert.ok(angle() < 0.82 * entry);
      assert.equal(count(), 2);
      for (const remaining of [1, 0]) {
        key(Jet, true);
        key(Jet, false);
        assert.equal(count(), remaining);
      }
      assert.ok(Math.abs(r.driftLifecycleB44 - 1) < 0.001);
      assert.deepEqual(car.timeAttackSpeedSlots().slice(0, 2), [6, 6]);
    }
});

test("held turns survive a full meter for ten seconds with no unearned jets", () => {
  for (const source of ["touch", "keyboard"] as const) for (const kart of [1, 373])
    for (const left of [true, false]) {
      const { car, r, key, turn, advance, angle, count } = practice(source, kart, 16, left);
      for (const axis of ["x", "z"]) car.body.linearVelocity[axis] = car.body.forward[axis] * (250 / 3.6);
      key(turn, true);
      key(Drift, true);
      const slide = r.localDrift;
      for (let i = 0; i < 100; i++) {
        advance(100);
        assert.equal(r.activeDrift, true);
        assert.equal(r.localDrift, slide);
        assert.equal(count(), 0);
        if (i >= 20) assert.ok(angle() > 32 && angle() < 50);
      }
      assert.ok(slide.peak > 42 && slide.peak < 60);
      key(Drift, false);
      assert.equal(r.activeDrift, false);
      assert.equal(count(), 1);
    }
});

test("repeated corrections keep the initial drift and allow a final cut in either release order", () => {
  for (const source of ["touch", "keyboard"] as const) for (const left of [true, false])
    for (const frame of [8, 16, 33]) {
      const { r, key, advance, turn, counter, angle, count } = practice(source, 373, frame, left);
      key(Drift, true);
      key(turn, true);
      advance(900);
      const slide = r.localDrift;
      for (let i = 0; i < 3; i++) {
        const before = angle();
        key(turn, false);
        advance(16);
        key(counter, true);
        advance(100);
        assert.ok(angle() < before - 2);
        assert.equal(count(), 0);
        assert.equal(r.localDrift, slide);
        assert.equal(r.activeDrift, true);
        assert.equal(r.triggerPhase, false);
        key(counter, false);
        key(turn, true);
        advance(650);
        assert.ok(angle() > 25);
      }
      key(turn, false);
      key(counter, true);
      advance(105);
      if (left) { key(counter, false); advance(32); }
      key(Drift, false);
      if (!left) key(counter, false);
      advance(160);
      assert.equal(count(), 2);
    }
});

test("brief loss of contact resumes without re-entry or airborne gauge, long jumps and releases cancel", () => {
  for (const source of ["touch", "keyboard"] as const)
    for (const mode of ["gap", "bump", "limit", "jump", "release", "cancel", "reset"]) {
      const { car, r, key, advance, turn, air, count } = practice(source);
      key(turn, true);
      key(Drift, true);
      advance(600);
      const slide = r.localDrift, pending = r.pendingGauge, elapsed = slide.elapsed;
      air(mode === "gap" ? 2 : mode === "limit" ? 120 : mode === "jump" ? 180 : 64);
      assert.equal(car.wheels.grounded, false);
      assert.equal(r.pendingGauge, pending);
      assert.equal(slide.elapsed, elapsed);
      if (mode === "release") key(Drift, false);
      if (mode === "cancel") car.cancelControls();
      if (mode === "reset") car.reset(0, 0.3, 0, 0);
      advance(200);
      assert.equal(count(), 0);
      if (mode !== "reset") assert.equal(car.wheels.grounded, true);
      if (mode === "gap" || mode === "bump" || mode === "limit") {
        assert.equal(r.localDrift, slide);
        assert.equal(r.activeDrift, true);
        assert.equal(r.triggerPhase, false);
        assert.ok(r.pendingGauge > pending);
        key(Drift, false);
        assert.equal(count(), 1);
      } else {
        assert.equal(car.runtime.activeDrift, false);
        assert.equal(car.runtime.localDrift, undefined);
      }
    }
});

test("a slight first drift, steering alone, a brush or cancelled recovery cannot give a cut bonus", () => {
  for (const variant of ["light", "steer", "brush", "cancel", "reset", "late"]) {
    const { car, key, advance, counter, enter, count } = practice("touch");
    enter(variant === "light" ? 120 : 300);
    assert.equal(count(), 1);
    if (variant === "late") advance(420);
    key(counter, true);
    if (variant !== "steer") key(Drift, true);
    advance(variant === "brush" ? 20 : 80);
    if (variant === "cancel") car.cancelControls();
    if (variant === "reset") car.reset(0, 0.3, 0, 0);
    key(counter, false);
    key(Drift, false);
    advance(180);
    assert.equal(count(), variant === "reset" ? 0 : 1, variant);
  }
});

test("lifting and pressing the Mac accelerator spends only the oldest jet", () => {
  const { r, key, advance, counter, enter, count } = practice("keyboard");
  enter(300);
  key(counter, true);
  key(Drift, true);
  advance(180);
  key(counter, false);
  key(Drift, false);
  assert.equal(count(), 2);
  for (const remaining of [1, 0]) {
    key(Forward, false);
    key(Forward, true);
    assert.equal(count(), remaining);
  }
  assert.equal(r.driftLifecycleB44, 1);
});
