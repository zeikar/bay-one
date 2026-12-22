import { describe, expect, it } from 'vitest';
import type { Blueprint, Placed } from './blueprint';
import { firstCar } from './blueprint';
import { AIR_TEMP, buildCar, climbForces, drive, heat, torqueOf } from './car';
import type { Car } from './car';

const slope = (30 * Math.PI) / 180;
const still = { rear: 0, front: 0 };
const battery = (x: number, size: 'small' | 'medium' | 'large' = 'small'): Placed => ({ part: 'battery', size, x, y: 0.045 });
const motor = (x: number, size: 'small' | 'medium' | 'large' = 'small'): Placed => ({ part: 'motor', size, x, y: 0.045 });
const build = (change: Partial<Blueprint>): Car => buildCar({ ...firstCar, ...change });
const push = (car: Car, speed = 0): number =>
  drive(car, { rear: speed, front: speed }).reduce((sum, amps, i) => sum + torqueOf(car, car.motors[i]!, amps), 0);

describe('what a change does to the car', () => {
  it('a stronger gear pushes harder from a standstill and runs out of speed sooner', () => {
    expect(push(build({ gear: 12 }))).toBeGreaterThan(push(build({ gear: 4 })));
    expect(push(build({ gear: 12 }), 40)).toBeLessThan(push(build({ gear: 4 }), 40));
  });

  it('never charges the battery when the hill turns the motor faster than the battery can', () => {
    expect(drive(build({}), { rear: 1000, front: 0 })).toEqual([0]);
  });

  it('a battery at the back presses the driven tyres down harder', () => {
    const grip = (x: number): number => climbForces(build({ parts: [battery(x, 'large'), motor(-0.4)] }), slope).grip;
    expect(grip(0)).toBeGreaterThan(grip(0.4));
  });

  it('a heavier part makes the same slope harder', () => {
    expect(climbForces(build({ parts: [battery(0, 'large'), motor(-0.4)] }), slope).needed).toBeGreaterThan(climbForces(build({}), slope).needed);
  });

  it('a part up high raises the centre of gravity', () => {
    const on = (y: number): number => build({ parts: [motor(-0.4), { ...battery(0), y }] }).bodyCentre.y;
    expect(on(0.96)).toBeGreaterThan(on(0.045));
  });
});

describe('several motors', () => {
  it('make their own axle heavier to turn, more so in a stronger gear', () => {
    const { rotorInertia } = build({ parts: [battery(0), motor(0.4)] });
    expect(rotorInertia.rear).toBe(0);
    expect(rotorInertia.front).toBeGreaterThan(0);
    expect(build({ gear: 9, parts: [battery(0), motor(0.4)] }).rotorInertia.front).toBeCloseTo(rotorInertia.front * 4, 9);
  });

  const both = build({ parts: [battery(0), motor(-0.4), motor(0.4)] });

  it('each turn the wheels they are nearer to', () => {
    expect(both.motors.map((m) => m.axle)).toEqual(['rear', 'front']);
  });

  it('driving both axles grips with all the weight', () => {
    expect(climbForces(both, slope).grip).toBeCloseTo(both.grip * both.totalMass * 9.81 * Math.cos(slope), 5);
  });

  it('share the battery, so two push less than twice as hard as one', () => {
    const one = push(build({}));
    expect(push(both)).toBeGreaterThan(one);
    expect(push(both)).toBeLessThan(one * 2);
  });

  it('leave more for each other when one burns out', () => {
    const [rear, front] = drive(both, still);
    expect(drive(both, still, [false, true])).toEqual([expect.any(Number), 0]);
    expect(drive(both, still, [false, true])[0]).toBeGreaterThan(rear!);
    expect(rear).toBeCloseTo(front!, 9);
  });

  it('switch off one that already turns too fast, and keep the other going', () => {
    const [rear, front] = drive(both, { rear: 0, front: 1000 });
    expect(rear).toBeGreaterThan(0);
    expect(front).toBe(0);
  });
});

describe('several batteries', () => {
  const pair = [battery(0), battery(0.3), motor(-0.4)];

  it('in series add their volts, side by side they sag less', () => {
    const series = build({ wiring: 'series', parts: pair }).supply!;
    const parallel = build({ wiring: 'parallel', parts: pair }).supply!;
    const one = build({}).supply!;
    expect(series.volts).toBe(one.volts * 2);
    expect(parallel.volts).toBeCloseTo(one.volts, 9);
    expect(parallel.ohms).toBeCloseTo(one.ohms / 2, 9);
    expect(series.ohms).toBeCloseTo(one.ohms * 2, 9);
    expect(series.joules).toBe(parallel.joules);
  });

  it('of different voltages settle where the current out of one is the current into the other', () => {
    const only = (size: 'small' | 'large'): { volts: number; ohms: number } => build({ parts: [battery(0, size), motor(-0.4)] }).supply!;
    const [low, high] = [only('small'), only('large')];
    const { volts } = build({ parts: [battery(0), battery(0.5, 'large'), motor(-0.4)] }).supply!;
    expect((high.volts - volts) / high.ohms).toBeCloseTo((volts - low.volts) / low.ohms, 6);
  });
});

describe('heat', () => {
  const sink = (x: number, y: number): Placed => ({ part: 'heatsink', size: 'tower', x, y });

  it('rises with current, and a heatsink slows it down', () => {
    const bare = build({}).motors[0]!;
    const cooled = build({ parts: [motor(-0.4), sink(-0.4, 0.265)] }).motors[0]!;
    expect(heat(bare, 80, 300, 0.1)).toBeGreaterThan(heat(bare, 80, 200, 0.1));
    expect(heat(cooled, 80, 300, 0.1)).toBeLessThan(heat(bare, 80, 300, 0.1));
  });

  it('is only carried away by a heatsink that touches the motor', () => {
    const far = build({ parts: [motor(-0.4), sink(0.4, 0.045)] }).motors[0]!;
    expect(far.coolingRate).toBe(build({}).motors[0]!.coolingRate);
  });

  it('is shared out when a heatsink touches two motors', () => {
    const bare = build({}).motors[0]!.coolingRate;
    const gain = (...at: number[]): number[] =>
      build({ parts: [...at.map((x) => motor(x)), sink(-0.5, 0.265)] }).motors.map((m) => m.coolingRate - bare);
    const [alone] = gain(-0.4);
    expect(gain(-0.4, -0.62)).toEqual([expect.closeTo(alone! / 2, 9), expect.closeTo(alone! / 2, 9)]);
  });

  it('falls back to the air around it, and no further', () => {
    const [m] = build({}).motors;
    let temp = 120;
    for (let i = 0; i < 100_000; i++) temp = heat(m!, temp, 0, 0.1);
    expect(temp).toBeCloseTo(AIR_TEMP, 1);
  });
});
