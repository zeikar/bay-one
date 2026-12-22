import { describe, expect, it } from 'vitest';
import type { Blueprint } from './blueprint';
import type { Kind } from './parts';
import { battery, motor } from './parts';
import type { Position } from './power';
import { share, trace } from './power';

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

  it('beside another feeds the same motor, and shorts when they disagree', () => {
    const pair = (a: Position, b: Position): ReturnType<typeof trace> => wire(['battery', 'lever', 'lever', 'motor'], [[0, 1], [0, 2], [1, 3], [2, 3]], { 1: a, 2: b });
    for (const [a, b] of [[1, 0], [0, 1], [1, 1]] as const) expect(pair(a, b).feeds[0]).toMatchObject({ motors: [{ part: 3, sign: 1 }], shorted: false });
    expect(pair(1, -1).feeds[0]!.shorted).toBe(true);
    expect([...pair(0, 0).braked]).toEqual([3]);
  });
});

describe('sharing', () => {
  const still = { sign: 1, backVolts: 0 } as const;

  it('gives a stalled motor what the resistances allow', () => {
    expect(share(1, [still]).amps[0]).toBeCloseTo(battery.volts / (battery.ohms + motor.ohms), 9);
  });

  it('leaves less for each motor, and more with another battery', () => {
    const [alone] = share(1, [still]).amps;
    const { amps, total } = share(1, [still, still]);
    expect(amps[0]).toBeLessThan(alone!);
    expect(total).toBeCloseTo(amps[0]! + amps[1]!, 9);
    expect(share(2, [still, still]).amps[0]).toBeGreaterThan(amps[0]!);
  });

  it('draws the same whichever way it turns', () => {
    const { amps, total } = share(1, [{ sign: -1, backVolts: 0 }]);
    expect(amps[0]).toBeCloseTo(-share(1, [still]).amps[0]!, 9);
    expect(total).toBeGreaterThan(0);
  });

  it('gives nothing without a battery', () => {
    expect(share(0, [still])).toEqual({ amps: [0], total: 0 });
  });
});
