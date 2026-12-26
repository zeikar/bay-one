import { beforeAll, expect, it } from 'vitest';
import { car, frog, rover, sweeper } from '../examples';
import type { Blueprint } from '../sim/blueprint';
import { MOST_CODE } from '../sim/blueprint';
import { DT, loadPhysics, World } from '../sim/world';
import type { Tape } from './keys';
import { eyesOf, Keys, keysOf, writeDown } from './keys';
import type { Lua } from './lua';
import { loadLua } from './lua';

let lua: Lua;
beforeAll(async () => {
  await loadPhysics();
  lua = await loadLua();
});

/** Runs a machine with hands on it, given as [step, key, down], and its code if it has any. */
function run(b: Blueprint, seconds: number, hands: [number, string, boolean][] = []): { end: string; keys: Keys } {
  const w = new World(b, 0.8);
  const keys = new Keys(b, () => w.seconds);
  const script = b.code === undefined ? null : lua.start(b.code, keysOf(b));
  for (let i = 0; i < seconds / DT; i++) {
    for (const [at, key, down] of hands) if (at === i) down ? keys.press(key) : keys.release(key);
    script?.run(w.seconds + DT / 2, (held) => keys.hold(held));
    w.step(keys.position);
  }
  expect(script?.fault ?? null).toBeNull();
  const end = JSON.stringify([b.parts.map((_, i) => w.poseOf(i)), w.temps, w.charge]);
  w.free();
  script?.close();
  return { end, keys };
}

it('writes down a run by hand as code that does exactly the same', () => {
  const hands: [number, string, boolean][] = [[0, 'Q', true], [0, 'E', true], [97, 'E', false], [203, 'D', true], [331, 'Q', false], [331, 'D', false], [402, 'A', true], [415, 'Q', true], [530, 'A', false], [611, 'Q', false]];
  // The last lever of the sweeper stays, so a press shorter than a step counts for it too.
  for (const b of [car, sweeper]) {
    const own: typeof hands = b === sweeper ? [...hands, [50, 'R', true], [50, 'R', false], [400, 'F', true], [460, 'F', false], [500, 'F', true], [505, 'F', false]] : hands;
    const { end, keys } = run(b, 4, own);
    const { code, whole } = writeDown(keys.tape, MOST_CODE)!;
    expect(whole).toBe(true);
    expect(keys.touched).toBe(true);
    const again = run({ ...b, code }, 4);
    expect(again.keys.touched).toBe(false);
    expect(again.end).toBe(end);
    expect(run(b, 4).end).not.toBe(end);
  }
});

it('writes it so that it can be read', () => {
  const tape: Tape = [{ at: 0.5, keys: ['Q'] }, { at: 0.5, keys: ['Q', 'E'] }, { at: 0.7041666, keys: ['E'] }, { at: 0.7041666, keys: [] }];
  expect(writeDown(tape, 1000)?.code).toBe('wait(0.5)\nhold("Q", "E")\nwait(0.204)\nhold("E")\nhold()\n');
  expect(writeDown([], 1000)).toBeNull();
  const again: Tape = [{ at: 0, keys: ['R'] }, { at: 1, keys: [] }, { at: 1, keys: ['R'] }];
  expect(writeDown(again, 1000)?.code).toBe('hold("R")\nwait(1)\nhold()\nhold("R")\n');
  const turned: Tape = [{ at: 0, keys: ['R'] }, { at: 0, keys: ['F', 'R'] }];
  expect(writeDown(turned, 1000)?.code).toBe('hold("R")\nhold("F", "R")\n');
  const long: Tape = Array.from({ length: 900 }, (_, i) => ({ at: i / 3, keys: i % 2 ? [] : ['Q', 'E'] }));
  const { code: cut, whole } = writeDown(long, MOST_CODE)!;
  expect(whole).toBe(false);
  expect(cut.length).toBeLessThanOrEqual(MOST_CODE);
  expect(cut.length).toBeGreaterThan(MOST_CODE - 60);
  expect(cut.endsWith('hold()\n')).toBe(true);
  // All of that still fits in the memory code is given.
  const script = lua.start(cut, ['Q', 'E']);
  let last = -1;
  for (let i = 0; i < 40000 && !script.done; i++) script.run(i * DT, (held) => (last = held.length));
  expect(script).toMatchObject({ fault: null, done: true });
  expect(last).toBe(0);
  script.close();
});

it('lets a hand go before the code, on the lever it is on', () => {
  const keys = new Keys(car, () => 0);
  const levers = (): number[] => [2, 3].map(keys.position);
  keys.hold(['Q', 'E']);
  expect(levers()).toEqual([1, 1]);
  keys.press('A');
  expect(levers()).toEqual([-1, 1]);
  keys.hold(['Q', 'D']);
  expect(levers()).toEqual([-1, -1]);
  keys.press('Q');
  keys.release('Q');
  expect(levers()).toEqual([-1, -1]);
  keys.release('A');
  expect(levers()).toEqual([1, -1]);
  keys.letGo();
  keys.hold([]);
  expect(levers()).toEqual([0, 0]);
});

it('leaves a lever that stays where it was put, until the same key again', () => {
  const keys = new Keys(sweeper, () => 0);
  const tap = (key: string): number => (keys.press(key), keys.release(key), keys.position(15));
  expect([tap('R'), tap('F'), tap('F'), tap('R')]).toEqual([1, -1, 0, 1]);
  expect(keys.on('R')).toBe(true);
  expect(keys.on('F')).toBe(false);
});

it('lets a hand move a lever that stays, even while the code holds it', () => {
  const keys = new Keys(sweeper, () => 0);
  const tap = (key: string): number => (keys.press(key), keys.release(key), keys.position(15));
  keys.hold(['R']);
  expect(keys.position(15)).toBe(1);
  expect([tap('R'), tap('F'), tap('F'), tap('R')]).toEqual([0, -1, 0, 1]);
});

it('knows nothing of keys the machine has not', () => {
  const keys = new Keys(car, () => 0);
  keys.press('W');
  keys.release('W');
  expect(keys.touched).toBe(false);
  expect(keys.tape).toEqual([]);
});

it('hops along by itself with the frog’s own code', () => {
  expect(keysOf(frog).sort()).toEqual(['A', 'D', 'E', 'Q', 'S', 'W']);
  const w = new World(frog, 0.8);
  const start = w.middle(0)[0];
  const keys = new Keys(frog, () => w.seconds);
  const script = lua.start(frog.code!, keysOf(frog));
  while (w.seconds < 6) {
    script.run(w.seconds + DT / 2, (held) => keys.hold(held));
    w.step(keys.position);
  }
  expect(w.middle(0)[0] - start).toBeGreaterThan(1.5);
  w.free();
  script.close();
});

it.each([[4, null, 60, 'Q'], [0.8, 1.5, 200, 'D']] as const)('goes about the yard by itself and never falls off, with a gap of %f m', (gap, far, seconds, nudge) => {
  const w = new World(rover, gap, null, far);
  const keys = new Keys(rover, () => w.seconds);
  const script = lua.start(rover.code!, keysOf(rover), eyesOf(rover));
  const been = new Set<string>();
  while (w.seconds < seconds) {
    if (w.seconds > 1 && !keys.touched) keys.press(nudge);
    if (w.seconds > 1.5) keys.release(nudge);
    script.run(w.seconds + DT / 2, (held) => keys.hold(held), (n) => w.look(n - 1));
    w.step(keys.position);
    const [x, , z] = w.middle(0);
    been.add([x, z].map((n) => Math.round(n / 4)).join());
  }
  expect(script.fault).toBeNull();
  expect(w.lost).toBe(false);
  expect(w.burnt.size).toBe(0);
  expect(been.size).toBeGreaterThan(8);
  w.free();
  script.close();
}, 60_000);
