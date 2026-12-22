import { beforeAll, describe, expect, it } from 'vitest';
import type { Blueprint, Placed } from './blueprint';
import { firstCar } from './blueprint';
import { bridge, hillAt } from './hill';
import { anyPlace, settle } from './layout';
import { chassis, gear, loose, wheels } from './parts';
import type { Outcome, Report } from './run';
import { DT, loadPhysics, Run } from './run';

beforeAll(loadPhysics);

/** Drives with the pedal held down until something gives. */
function floorIt(change: Partial<Blueprint> = {}): Report {
  const run = new Run({ ...firstCar, ...change });
  for (let t = 0; t < 60 && !run.report; t += DT) run.step(true);
  const { report } = run;
  run.free();
  if (!report) throw new Error('Still going after a minute');
  return report;
}

type Size = 'small' | 'medium' | 'large';
const battery = (size: Size, x = 0): Placed => ({ part: 'battery', size, x, y: 0.045 });
const motor = (size: Size, x = -0.4): Placed => ({ part: 'motor', size, x, y: 0.045 });
const everything = Object.entries(loose).flatMap(([part, sizes]) => Object.keys(sizes).map((size) => ({ part, size }) as Placed));

describe('the hill', () => {
  it('beats the first car, well up the road', () => {
    const report = floorIt();
    expect(report.outcome).toBe('burnt');
    expect(report.road).toBeGreaterThan(30);
  });

  const changes: Partial<Blueprint>[] = [...Object.keys(chassis).map((id) => ({ chassis: id }) as Partial<Blueprint>), ...Object.keys(wheels).map((id) => ({ wheels: id }) as Partial<Blueprint>)];
  for (let ratio = gear.min; ratio <= gear.max; ratio += gear.step) changes.push({ gear: ratio });
  for (const kind of everything) {
    changes.push({ parts: [...firstCar.parts, anyPlace('light', firstCar.parts, kind)!] });
    // The same part in the place of the one that came with the car.
    const swapped = firstCar.parts.map((p) => (p.part === kind.part ? ({ ...p, size: kind.size, x: p.part === 'battery' ? 0.1 : p.x } as Placed) : p));
    changes.push({ parts: settle('light', swapped) });
  }

  // So the player has to work out two things.
  it.each(changes)('beats the first car with only %j changed', (change) => {
    expect(floorIt(change).outcome).not.toBe('summit');
  });

  it.each<[string, Partial<Blueprint>]>([
    ['a bigger battery and a strong gear', { gear: 12, parts: [battery('medium', 0.1), motor('small')] }],
    ['two small batteries in series and a strong gear', { gear: 12, wiring: 'series', parts: [battery('small'), battery('small', 0.3), motor('small')] }],
    ['a small motor on each axle', { gear: 8, parts: [battery('small', -0.1), battery('small', 0.17), motor('small'), motor('small', 0.45)] }],
  ])('can be climbed with %s', (_, change) => {
    expect(floorIt(change).outcome).toBe('summit');
  });
});

it.each<[Outcome, Partial<Blueprint>]>([
  ['slipped', { gear: 16 }],
  ['empty', { parts: [battery('small'), motor('large')] }],
  ['flipped', { gear: 14, parts: [battery('large', -0.55), motor('medium', -0.1)] }],
])('can end with the car %s', (outcome, change) => {
  expect(floorIt(change).outcome).toBe(outcome);
});

it.each<[Report['missing'], Placed[]]>([
  ['motor', [battery('small')]],
  ['battery', [motor('small')]],
  ['motor', []],
])('says so when there is no %s', (missing, parts) => {
  expect(floorIt({ parts })).toMatchObject({ outcome: 'dead', missing });
});

it('drops every overweight car into the ditch and keeps it there, so the most of everything is not an answer', () => {
  const big = [battery('large', 0.45), motor('large', -0.4)];
  const heavy: Partial<Blueprint>[] = [4, 8, 12, 16].map((ratio) => ({ chassis: 'long', wheels: 'mud', gear: ratio, parts: big }));
  // Fast enough to have cleared the ditch once.
  heavy.push({ gear: 11.5, parts: big });
  for (const change of heavy) {
    const run = new Run({ ...firstCar, ...change });
    expect(run.car.totalMass).toBeGreaterThan(bridge.maxMass);
    for (let t = 0; t < 30 && !run.report; t += DT) run.step(true);
    expect(run.report?.outcome).toBe('bridge');
    expect(run.bodyPose.x).toBeLessThan(bridge.to);
    expect(run.bodyPose.y).toBeLessThan(0.2);
    run.free();
  }
});

it('says what the wheels were doing when the motor burnt', () => {
  expect(floorIt()).toMatchObject({ outcome: 'burnt', wheels: 'gripping' });
  expect(floorIt({ parts: [...firstCar.parts, { part: 'heatsink', size: 'tower', x: -0.4, y: 0.265 }] })).toMatchObject({ outcome: 'burnt', wheels: 'stopped' });
  // Its wheels slip a little because it is pulling hard, not because the tyres have lost.
  expect(floorIt({ gear: 6.5, parts: [battery('medium', 0.1), motor('small')] })).toMatchObject({ outcome: 'burnt', wheels: 'gripping' });
  const spinning = floorIt({ gear: 9 });
  expect(spinning).toMatchObject({ outcome: 'burnt', wheels: 'spinning' });
  expect(spinning.forces.grip).toBeLessThan(spinning.forces.needed);
});

it('keeps every overweight car out of the far bank, whichever wheels it drives', () => {
  const strong: Partial<Blueprint>[] = [
    // Thrown out of the ditch by its spinning front wheels, once.
    { chassis: 'long', gear: 11.5, wiring: 'series', parts: [battery('large', 0.3), battery('large', -0.2), { ...motor('large', 0.25), y: 0.405 }, motor('large', -0.65)] },
    // Burns out before the bridge and rolls on.
    { chassis: 'long', wheels: 'mud', gear: 7.5, parts: [{ ...battery('large', -0.1), y: 0.96 }, { ...battery('small', -0.1), y: 1.32 }, motor('small', -0.4)] },
  ];
  for (const change of strong) {
    const run = new Run({ ...firstCar, ...change });
    expect(run.car.totalMass).toBeGreaterThan(bridge.maxMass);
    let furthest = 0;
    for (let t = 0; t < 30 && !run.report; t += DT) {
      run.step(true);
      furthest = Math.max(furthest, run.bodyPose.x);
    }
    expect(furthest).toBeLessThan(bridge.to);
    run.free();
  }
});

it('turns the wheels a motor is nearer to', () => {
  for (const [x, driven, idle] of [[0.4, 'frontPose', 'rearPose'], [-0.4, 'rearPose', 'frontPose']] as const) {
    const run = new Run({ ...firstCar, gear: 16, parts: [battery('large'), motor('small', x)] });
    // Under half a turn, where an angle would start over.
    for (let t = 0; t < 0.1; t += DT) run.step(true);
    expect(run[driven].angle).toBeLessThan(run[idle].angle - 0.1);
    run.free();
  }
});

it('drains the battery by the power drawn from it', () => {
  const run = new Run({ ...firstCar, parts: [battery('large'), motor('small')] });
  const { supply, motors } = run.car;
  run.step(true);
  const amps = supply!.volts / (supply!.ohms + motors[0]!.ohms);
  expect(1 - run.charge).toBeCloseTo((amps * supply!.volts * DT) / supply!.joules, 9);
  run.free();
});

it('leaves motors that burnt earlier out of the evidence', () => {
  const report = floorIt({ gear: 7, wiring: 'series', parts: [motor('medium', 0.35), motor('small', -0.45), { ...battery('large', -0.55), y: 0.265 }] });
  expect(report).toMatchObject({ outcome: 'slipped', burnt: 1, motors: 2 });
  expect(report.forces.grip).toBeLessThan(report.forces.needed);
  // When the last one goes, it is what the tag is about.
  const all = floorIt({ gear: 4.5, parts: [battery('small', -0.1), battery('small', 0.17), motor('small'), motor('small', 0.45)] });
  expect(all).toMatchObject({ outcome: 'burnt', burnt: 2, motors: 2 });
  expect(all.forces.motor).toBeGreaterThan(0);
});

it('keeps parts that stick out from passing through the road', () => {
  const run = new Run({ ...firstCar, gear: 14, parts: [battery('large', -0.55), motor('medium', -0.1), { ...battery('small', -0.1), y: 0.96 }, { ...battery('small', -0.1), y: 1.2 }, { ...battery('small', -0.1), y: 1.44 }] });
  for (let t = 0; t < 60 && !run.report; t += DT) run.step(true);
  expect(run.report?.outcome).toBe('flipped');
  const { x, y, angle } = run.bodyPose;
  for (const side of [-0.23, 0.03]) {
    const corner = { x: x + side * Math.cos(angle) - 1.68 * Math.sin(angle), y: y + side * Math.sin(angle) + 1.68 * Math.cos(angle) };
    expect(corner.y).toBeGreaterThan(hillAt(corner.x).y - 0.05);
  }
  run.free();
});

it('keeps going on the motors that are left when one burns out', () => {
  const run = new Run({ ...firstCar, gear: 6, parts: [battery('medium'), motor('small'), motor('small', 0.4)] });
  for (let t = 0; t < 60 && !run.burnt.includes(true); t += DT) run.step(true);
  const { best } = run;
  expect(run.burnt.filter(Boolean)).toHaveLength(1);
  for (let t = 0; t < 60 && !run.report; t += DT) run.step(true);
  expect(run.best).toBeGreaterThan(best + 3);
  run.free();
});

it('lets a car that rolled back take another run at the hill', () => {
  const run = new Run({ ...firstCar, gear: 12, parts: [battery('medium', 0.1), motor('small')] });
  for (let t = 0; t < 20 && run.best < 35; t += DT) run.step(true);
  for (let t = 0; t < 30 && run.bodyPose.x > 9; t += DT) run.step(false);
  const before = run.best;
  for (let t = 0; t < 60 && !run.report; t += DT) run.step(true);
  expect(run.best).toBeGreaterThan(before + 20);
  run.free();
});

it('does not count what a burnt car rolls on', () => {
  const run = new Run({ ...firstCar, gear: 8 });
  for (let t = 0; t < 60 && !run.burnt[0]; t += DT) run.step(true);
  const { best } = run;
  for (let t = 0; t < 10 && !run.report; t += DT) run.step(true);
  expect(run.best).toBe(best);
  run.free();
});

it('blames the tyres when they are what gave', () => {
  const { forces } = floorIt({ gear: 16 });
  expect(forces.grip).toBeLessThan(forces.needed);
  expect(forces.motor).toBeGreaterThan(forces.needed);
});

it('gives the same car the same run every time', () => {
  expect(floorIt()).toEqual(floorIt());
});

it('stands still in the garage until the pedal goes down', () => {
  const run = new Run(firstCar);
  for (let t = 0; t < 10; t += DT) run.step(false);
  expect(run.bodyPose.x).toBeCloseTo(-3, 1);
  expect(run.report).toBeNull();
  run.free();
});
