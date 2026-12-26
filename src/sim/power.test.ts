import { describe, expect, it } from 'vitest';
import type { Blueprint } from './blueprint';
import type { Kind } from './parts';
import { battery, motor } from './parts';
import type { Position } from './power';
import { supply, trace, unfed } from './power';

/** Only what is wired to what matters here, not where anything is. */
function wire(kinds: Kind[], cables: [number, number][], levers: Record<number, Position> = {}): ReturnType<typeof trace> {
  const b: Blueprint = { v: 3, parts: kinds.map((kind, i) => ({ kind, at: [i * 3, 0, 0], turn: 0 })), cables };
  return trace(b, cables, (i) => levers[i] ?? 0);
}

describe('cables', () => {
  it('feed a motor straight from the battery, or through another motor', () => {
    expect(wire(['battery', 'motor', 'motor'], [[0, 1], [1, 2]]).feeds).toEqual([{ batteries: [0], motors: [{ part: 1, sign: 1 }, { part: 2, sign: 1 }], shorted: false }]);
  });

  it('reach nothing they are not plugged into', () => {
    expect(wire(['battery', 'motor'], []).feeds[0]!.motors).toEqual([]);
    expect(wire(['battery', 'motor'], []).braked.size).toBe(0);
  });

  it('join batteries side by side, also at a lever', () => {
    expect(wire(['battery', 'battery', 'motor'], [[0, 1], [1, 2]]).feeds).toHaveLength(1);
    const { feeds } = wire(['battery', 'battery', 'lever', 'motor'], [[0, 2], [1, 2], [2, 3]], { 2: 1 });
    expect(feeds).toHaveLength(1);
    expect(feeds[0]).toMatchObject({ batteries: [0, 1], motors: [{ part: 3 }] });
  });
});

describe('a lever', () => {
  const signs = (at: Position): number[] => wire(['battery', 'lever', 'motor', 'motor'], [[0, 1], [1, 2], [1, 3]], { 1: at }).feeds[0]!.motors.map((m) => m.sign);

  it('sends power one way or the other', () => {
    expect(signs(1)).toEqual([1, 1]);
    expect(signs(-1)).toEqual([-1, -1]);
  });

  it('brakes the motors behind it when it is off', () => {
    const off = wire(['battery', 'lever', 'motor'], [[0, 1], [1, 2]]);
    expect(off.feeds[0]!.motors).toEqual([]);
    expect([...off.braked]).toEqual([2]);
  });

  it('behind another turns the turned way back', () => {
    const both = (a: Position, b: Position): ReturnType<typeof trace> => wire(['battery', 'lever', 'lever', 'motor'], [[0, 1], [1, 2], [2, 3]], { 1: a, 2: b });
    expect(both(-1, -1).feeds[0]!.motors).toEqual([{ part: 3, sign: 1 }]);
    expect(both(1, -1).feeds[0]!.motors).toEqual([{ part: 3, sign: -1 }]);
    expect([...both(0, 1).braked]).toEqual([3]);
  });

  it('and an eye after it both have to let power through', () => {
    const both = (lever: Position, eye: Position): ReturnType<typeof trace> => wire(['battery', 'lever', 'eye', 'motor'], [[0, 1], [1, 2], [2, 3]], { 1: lever, 2: eye });
    expect(both(-1, 1).feeds[0]!.motors).toEqual([{ part: 3, sign: -1 }]);
    expect([...both(1, 0).braked]).toEqual([3]);
  });

  it('beside another feeds the same motor, and shorts when they disagree', () => {
    const pair = (a: Position, b: Position): ReturnType<typeof trace> => wire(['battery', 'lever', 'lever', 'motor'], [[0, 1], [0, 2], [1, 3], [2, 3]], { 1: a, 2: b });
    for (const [a, b] of [[1, 0], [0, 1], [1, 1]] as const) expect(pair(a, b).feeds[0]).toMatchObject({ motors: [{ part: 3, sign: 1 }], shorted: false });
    expect(pair(1, -1).feeds[0]!.shorted).toBe(true);
    expect([...pair(0, 0).braked]).toEqual([3]);
  });

  it('on a longer way round feeds or shorts just the same', () => {
    // Lever 1 goes straight to the motor, levers 2 and 3 go round.
    const round = (one: Position, two: Position): ReturnType<typeof trace> => wire(['battery', 'lever', 'lever', 'lever', 'motor'], [[0, 1], [1, 4], [0, 2], [2, 3], [3, 4]], { 1: one, 2: two, 3: 1 });
    expect(round(0, 1).feeds[0]).toMatchObject({ motors: [{ part: 4, sign: 1 }], shorted: false });
    expect(round(1, 1).feeds[0]!.shorted).toBe(false);
    expect(round(1, -1).feeds[0]!.shorted).toBe(true);
    expect([...round(0, 0).braked]).toEqual([4]);
  });

  it('for each of two batteries makes them one supply, unless they push against each other', () => {
    const both = (a: Position, b: Position): ReturnType<typeof trace> => wire(['battery', 'lever', 'motor', 'lever', 'battery'], [[0, 1], [1, 2], [2, 3], [3, 4]], { 1: a, 3: b });
    expect(both(1, 1).feeds).toEqual([{ batteries: [0, 4], motors: [{ part: 2, sign: 1 }], shorted: false }]);
    expect(both(-1, -1).feeds).toEqual([{ batteries: [0, 4], motors: [{ part: 2, sign: -1 }], shorted: false }]);
    expect(both(1, -1).feeds[0]!.shorted).toBe(true);
    expect(both(1, 0).feeds[0]).toMatchObject({ batteries: [0], motors: [{ part: 2 }] });
  });
});

describe('sharing', () => {
  const still = { sign: 1, backVolts: 0, ohms: motor.ohms } as const;

  it('loses to a stalled motor what the battery itself resists', () => {
    expect(supply(1, [still])).toBeCloseTo((battery.volts * motor.ohms) / (battery.ohms + motor.ohms), 9);
  });

  it('leaves less for each motor, and more with another battery', () => {
    expect(supply(1, [still, still])).toBeLessThan(supply(1, [still]));
    expect(supply(2, [still, still])).toBeGreaterThan(supply(1, [still, still]));
  });

  it('is held up by a motor already turning, whichever way that is', () => {
    expect(supply(1, [{ ...still, backVolts: 30 }])).toBeGreaterThan(supply(1, [still]));
    expect(supply(1, [{ ...still, sign: -1, backVolts: -30 }])).toBeCloseTo(supply(1, [{ ...still, backVolts: 30 }]), 9);
  });
});

it('finds the motors no battery reaches, however the levers stand', () => {
  const missing = (cables: [number, number][]): number[] =>
    unfed({ v: 3, parts: (['battery', 'lever', 'motor', 'motor'] as Kind[]).map((kind, i) => ({ kind, at: [i * 3, 0, 0], turn: 0 })), cables });
  expect(missing([[0, 1], [1, 2], [1, 3]])).toEqual([]);
  expect(missing([[0, 1], [1, 3]])).toEqual([2]);
  expect(missing([[1, 2], [1, 3]])).toEqual([2, 3]);
});
