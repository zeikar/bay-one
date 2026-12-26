import { describe, expect, it } from 'vitest';
import { car, frog, grabber, rover, sweeper, walker } from '../examples';
import type { Placed } from './blueprint';
import { canStand, contacts, movedTo, openFaces, pick, STAND, waysFor, waysToPlace } from './build';
import type { Vec } from './grid';
import { turns } from './grid';

const UP: Vec = [0, 1, 0];
const block = (at: Vec): Placed => ({ kind: 'block', at, turn: 0 });
const axisOf = (p: Placed | undefined): Vec => turns[p!.turn]!.y;

describe('what holds what', () => {
  it('two blocks hold each other fast', () => {
    expect(contacts([block([0, 0, 0]), block([1, 0, 0])])).toMatchObject([{ a: 0, b: 1, turners: [] }]);
  });

  it('a motor turns what is on its end, and holds on by its other sides', () => {
    const motor: Placed = { kind: 'motor', at: [0, 1, 0], turn: 0 };
    const found = contacts([motor, block([0, 0, 0]), block([0, 2, 0])]);
    expect(found.find((c) => c.b === 1)?.turners).toEqual([]);
    expect(found.find((c) => c.b === 2)?.turners).toEqual([0]);
  });

  it('a piston pushes what is on its head, and holds on by the rest of its two cells', () => {
    const piston: Placed = { kind: 'piston', at: [0, 1, 0], turn: 0 };
    const found = contacts([piston, block([0, 0, 0]), block([1, 2, 0]), block([0, 3, 0])]);
    expect(found.map((c) => [c.b, c.pushers])).toEqual(expect.arrayContaining([[1, []], [2, []], [3, [0]]]));
  });

  it('a wheel holds by its hub and not by its tread', () => {
    const wheel: Placed = { kind: 'wheel', at: [0, 1, 0], turn: 0 };
    expect(contacts([wheel, block([0, 2, 0])])).toHaveLength(1);
    expect(contacts([wheel, block([1, 2, 0])])).toHaveLength(0);
    expect(contacts([wheel, block([2, 1, 0])])).toHaveLength(0);
  });
});

describe('putting a part on', () => {
  it('starts on the stand', () => {
    expect(waysToPlace([], 'plate', STAND, UP)[0]![0]).toMatchObject({ kind: 'plate', at: STAND });
  });

  it('points a motor away from the face it goes on, and lays a wheel flat against it', () => {
    const side: Vec = [0, 0, 1];
    const all = [block([0, 3, 0])];
    expect(axisOf(waysToPlace(all, 'motor', [0, 3, 1], side)[0]![0])).toEqual(side);
    const wheel = waysToPlace(all, 'wheel', [0, 3, 1], side)[0]![0];
    expect(Math.abs(axisOf(wheel)[2])).toBe(1);
    expect(wheel!.at).toEqual([0, 3, 1]);
  });

  it('offers each way round once', () => {
    const all = [block([0, 5, 0])];
    expect(waysToPlace(all, 'block', [0, 6, 0], UP)).toHaveLength(1);
    expect(waysToPlace(all, 'beam', [0, 6, 0], UP)).toHaveLength(3);
    expect(waysToPlace(all, 'motor', [0, 6, 0], UP)).toHaveLength(6);
    expect(waysToPlace(all, 'piston', [0, 6, 0], UP)).toHaveLength(6);
  });

  it('slides a long part along, so it can be held by its end', () => {
    const [flat] = waysToPlace([block([0, 5, 0])], 'beam', [0, 6, 0], UP);
    expect(flat!.map((p) => p.at[0])).toEqual([0, 1, -1, 2, -2].map((n) => expect.closeTo(n)));
  });

  it('has an eye look away from what holds it, or else down, and holds nothing in front of it', () => {
    const [first, second] = waysToPlace([block([0, 5, 0])], 'eye', [1, 5, 0], [1, 0, 0]);
    expect(turns[first![0]!.turn]!.y).toEqual([1, 0, 0]);
    expect(turns[second![0]!.turn]!.y.map((n) => n + 0)).toEqual([0, -1, 0]);
    expect(contacts([{ kind: 'eye', at: [0, 1, 0], turn: 0 }, block([0, 2, 0]), block([1, 1, 0])]).map((c) => c.b)).toEqual([2]);
  });

  it('puts nothing on a stand that is folded away', () => {
    const below: Placed = { kind: 'wheel', at: [0, 1, 0], turn: 0 };
    expect(canStand([], block(STAND))).toBe(true);
    expect(canStand([below], block(STAND))).toBe(false);
  });

  it('never puts a part inside another, outside the bay, or on nothing', () => {
    const all = [block([0, 3, 0])];
    expect(canStand(all, block([0, 3, 0]))).toBe(false);
    expect(canStand(all, block([0, 5, 0]))).toBe(false);
    expect(canStand(all, block([40, 0, 0]))).toBe(false);
    expect(canStand(all, block([0, 4, 0]))).toBe(true);
    expect(canStand(all, block([5, 0, 5]))).toBe(true);
    const wheel: Placed = { kind: 'wheel', at: [0, 3, 0], turn: 0 };
    expect(waysToPlace([wheel], 'block', [2, 3, 0], [1, 0, 0])).toHaveLength(0);
  });

  it.each([['car', car], ['grabber', grabber], ['walker', walker], ['sweeper', sweeper], ['frog', frog], ['rover', rover]])('could have built the %s part by part', (_, b) => {
    // Whatever order it takes, every part finds something already there to hold it.
    let left = [...b.parts];
    const built: Placed[] = [];
    while (left.length > 0) {
      const next = left.find((p) => waysFor(built, p).length > 0);
      expect(next).toBeDefined();
      built.push(next!);
      left = left.filter((p) => p !== next);
    }
  });
});

describe('pointing', () => {
  const all = [block([0, 5, 0]), block([0, 5, 3])];

  it('finds the nearest face looked at', () => {
    expect(pick(all, [0, 5, 20], [0, 0, -1])).toEqual({ cell: [0, 5, 4], out: [0, 0, 1], part: 1 });
    expect(pick(all, [0, 20, 0], [0, -1, 0])).toEqual({ cell: [0, 6, 0], out: UP, part: 0 });
  });

  it('finds the stand, the floor, and nothing in the sky', () => {
    expect(pick([], [0, 20, 0], [0, -1, 0])).toEqual({ cell: STAND, out: UP, part: null });
    expect(pick([], [4.2, 20, 0], [0, -1, 0])).toEqual({ cell: [4, 0, 0], out: UP, part: null });
    expect(pick(all, [0, 8, 20], [0, 1, 0])).toBeNull();
  });

  it('lists no face that is covered or blank', () => {
    expect(openFaces([block([0, 5, 0])])).toHaveLength(6);
    expect(openFaces([block([0, 5, 0]), block([1, 5, 0])])).toHaveLength(10);
    expect(openFaces([{ kind: 'wheel', at: [0, 5, 0], turn: 0 }])).toHaveLength(2);
  });

  it('goes past the corners of a wheel to what can be seen behind them', () => {
    const wheel: Placed = { kind: 'wheel', at: [0, 5, 1], turn: turns.findIndex(({ y }) => y[2] === 1) };
    const at = (x: number, y: number): number | null | undefined => pick([wheel, block([1, 6, 0])], [x, y, 9], [0, 0, -1])?.part;
    expect(at(0, 5)).toBe(0);
    expect(at(1.3, 5)).toBe(0);
    expect(at(1, 5.9)).toBe(0);
    expect(at(1.3, 6.3)).toBe(1);
  });
});

describe('which way a new motor turns', () => {
  const on = (side: Vec): Placed => waysToPlace([block([0, 5, 0])], 'motor', side.map((n, i) => n + [0, 5, 0][i]!) as unknown as Vec, side)[0]![0]!;

  it('gives wheels on both sides of a machine the same way to go, as the examples have it', () => {
    expect(on([0, 0, 1]).reversed).toBe(true);
    expect(on([0, 0, -1]).reversed).toBe(false);
    for (const { parts } of [car, walker]) for (const p of parts) if (p.kind === 'motor') expect(p.reversed).toBe(axisOf(p)[2] > 0);
    for (const side of [[1, 0, 0], [0, 1, 0]] as Vec[]) expect(on(side).reversed).not.toBe(on(side.map((n) => -n) as unknown as Vec).reversed);
  });

  it('stays the same when it is moved to the other side, with what the player set', () => {
    const [near, far] = [on([0, 0, 1]), on([0, 0, -1])];
    expect(movedTo({ ...near, gear: 'fast' }, near, far)).toEqual({ ...far, gear: 'fast' });
    expect(movedTo({ ...near, reversed: false }, near, far).reversed).toBe(true);
    expect(movedTo(movedTo(near, near, far), far, near)).toEqual(near);
    expect(movedTo(block([0, 0, 0]), null, block([1, 0, 0]))).toEqual(block([1, 0, 0]));
  });

  it('turns the same way whichever of its ends holds it', () => {
    const ways = waysToPlace([block([0, 5, 0])], 'motor', [0, 5, 1], [0, 0, 1]).map(([p]) => p!);
    const byItsSteelEnd = ways.find((p) => axisOf(p)[2] < 0)!;
    // Its casing turns against its steel end, so the same setting drives what it carries the same way.
    expect(byItsSteelEnd.reversed).toBe(ways[0]!.reversed);
  });
});
