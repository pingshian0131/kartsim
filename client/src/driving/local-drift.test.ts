import assert from "node:assert/strict";
import test from "node:test";
import { DrivingAction, DrivingInputAccumulator } from "../input/driving-input";
import { canDriftBoost } from "./vehicle-commands";
import { createSpeedDriver } from "./item-test-fixtures";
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
  return { car, r, key, advance, turn, counter, enter, angle, count, driver };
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
      assert.equal(r.localDrift.phase, "cut");
      advance(60);
      assert.equal(count(), 1);
      key(Drift, false);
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
