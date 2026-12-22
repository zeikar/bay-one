import { beforeAll, describe, expect, it } from 'vitest';
import type { Blueprint } from './blueprint';
import { firstCar } from './blueprint';
import { bridge } from './hill';
import { batteries, chassis, heatsinks, motors, mounts, wheels } from './parts';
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

describe('the hill', () => {
  it('beats the first car, well up the road', () => {
    const report = floorIt();
    expect(report.outcome).toBe('burnt');
    expect(report.road).toBeGreaterThan(30);
  });

  it('beats the first car with any one part swapped, so the player has to work out two things', () => {
    const catalogues = { chassis, battery: batteries, mount: mounts, motor: motors, wheels, heatsink: heatsinks };
    const winners = Object.entries(catalogues).flatMap(([part, options]) =>
      Object.keys(options)
        .filter((id) => floorIt({ [part]: id }).outcome === 'summit')
        .map((id) => `${part}: ${id}`),
    );
    for (let gear = 3; gear <= 16; gear += 0.5) if (floorIt({ gear }).outcome === 'summit') winners.push(`gear: ${gear}`);
    expect(winners).toEqual([]);
  });

  it.each<[string, Partial<Blueprint>]>([
    ['a bigger battery and a strong gear', { battery: 'medium', gear: 12 }],
    ['a bigger battery and a bigger motor', { battery: 'medium', motor: 'large' }],
  ])('can be climbed with %s', (_, change) => {
    expect(floorIt(change).outcome).toBe('summit');
  });
});

it.each<[Outcome, Partial<Blueprint>]>([
  ['slipped', { gear: 16 }],
  ['empty', { motor: 'large' }],
])('can end with the car %s', (outcome, change) => {
  expect(floorIt(change).outcome).toBe(outcome);
});

it('drops a car that is too heavy into the ditch, so the biggest of everything is not an answer', () => {
  const report = floorIt({ chassis: 'long', battery: 'large', motor: 'large', wheels: 'mud', heatsink: 'tower', gear: 10 });
  expect(report.outcome).toBe('bridge');
  expect(report.mass).toBeGreaterThan(bridge.maxMass);
});

it('tips over backwards with the weight at the back and too strong a gear', () => {
  expect(floorIt({ battery: 'large', mount: 'rear', motor: 'medium', gear: 14 }).outcome).toBe('flipped');
});

it('keeps every overweight car on the near side of the ditch', () => {
  const big = { battery: 'large', motor: 'large' } as const;
  const heavy: Partial<Blueprint>[] = [4, 8, 12, 16].map((gear) => ({ ...big, chassis: 'long', wheels: 'mud', gear }));
  // Fast enough to have cleared the ditch once.
  heavy.push({ ...big, gear: 11.5 });
  for (const change of heavy) {
    const run = new Run({ ...firstCar, ...change });
    for (let t = 0; t < 30 && !run.report; t += DT) run.step(true);
    expect(run.report?.outcome).toBe('bridge');
    expect(run.bodyPose.x).toBeLessThan(bridge.to);
    expect(run.bodyPose.y).toBeLessThan(0.2);
    run.free();
  }
});

it('says what the wheels were doing when the motor burnt', () => {
  expect(floorIt()).toMatchObject({ outcome: 'burnt', wheels: 'gripping' });
  expect(floorIt({ heatsink: 'tower' })).toMatchObject({ outcome: 'burnt', wheels: 'stopped' });
  // Its wheels slip a little because it is pulling hard, not because the tyres have lost.
  expect(floorIt({ battery: 'medium', gear: 6.5 })).toMatchObject({ outcome: 'burnt', wheels: 'gripping' });
  const spinning = floorIt({ gear: 9 });
  expect(spinning).toMatchObject({ outcome: 'burnt', wheels: 'spinning' });
  expect(spinning.forces.grip).toBeLessThan(spinning.forces.needed);
});

it('lets a car that rolled back take another run at the hill', () => {
  const run = new Run({ ...firstCar, battery: 'medium', gear: 12 });
  for (let t = 0; t < 20 && run.best < 35; t += DT) run.step(true);
  for (let t = 0; t < 30 && run.bodyPose.x > 9; t += DT) run.step(false);
  const before = run.best;
  for (let t = 0; t < 60 && !run.report; t += DT) run.step(true);
  expect(run.best).toBeGreaterThan(before + 20);
  run.free();
});

it('does not count what a burnt car rolls on', () => {
  const run = new Run({ ...firstCar, gear: 8 });
  for (let t = 0; t < 60 && !run.burnt; t += DT) run.step(true);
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
