import { beforeAll, describe, expect, it } from 'vitest';
import { car, frog, grabber, sweeper, walker } from '../examples';
import { fromLink } from '../link';
import type { Blueprint, Placed } from './blueprint';
import { parseBlueprint, weightOf } from './blueprint';
import { waysToPlace } from './build';
import type { Vec } from './grid';
import { spin, turns } from './grid';
import { battery as cell, CELL, eye as sight, gears, motor as spec, piston as stem } from './parts';
import type { Position } from './power';
import { DT, loadPhysics, World } from './world';
import { ball, crates, distances, gaps, groundAt, HALF_WIDTH, heights } from './yard';

beforeAll(loadPhysics);

const [LEFT, RIGHT] = [2, 3];

/** Runs a machine with its levers held, and hands it over at the end. */
function run<T>(b: Blueprint, seconds: number, levers: Record<number, Position>, look: (w: World) => T): T {
  const w = new World(b);
  while (w.seconds < seconds) w.step((i) => levers[i] ?? 0);
  const seen = look(w);
  w.free();
  return seen;
}
const machine = (list: Placed[], cables: [number, number][] = []): Blueprint => ({ v: 3, parts: list, cables });
const heading = (w: World): Vec => spin(w.poseOf(0).turn, [1, 0, 0]);
const at = (x: Vec, y: Vec): number => turns.findIndex((t) => t.x.join() === x.join() && t.y.join() === y.join());

it('stands still with its levers off', () => {
  run(car, 4, {}, (w) => {
    expect(Math.hypot(w.middle(0)[0] + 3.4, w.middle(0)[2])).toBeLessThan(0.03);
    expect(w.middle(0)[1]).toBeCloseTo(0.3, 1);
  });
});

it('drives where its wheels push it, though nothing here says what a wheel is for', () => {
  run(car, 5, { [LEFT]: 1, [RIGHT]: 1 }, (w) => {
    expect(w.middle(0)[0]).toBeGreaterThan(8);
    expect(Math.abs(w.middle(0)[2])).toBeLessThan(0.5);
  });
  run(car, 1, { [LEFT]: -1, [RIGHT]: -1 }, (w) => expect(w.middle(0)[0]).toBeLessThan(-4));
});

it('turns on the spot when its sides push against each other', () => {
  run(car, 0.6, { [LEFT]: 1, [RIGHT]: -1 }, (w) => {
    expect(heading(w)[0]).toBeLessThan(0.8);
    expect(Math.hypot(w.middle(0)[0] + 3.4, w.middle(0)[2])).toBeLessThan(0.4);
  });
});

it('climbs the hill', () => {
  run(car, 14, { [LEFT]: 1, [RIGHT]: 1 }, (w) => expect(w.middle(0)[1]).toBeGreaterThan(3));
});

it('walks on legs', () => {
  run(walker, 8, { [LEFT]: 1, [RIGHT]: 1 }, (w) => expect(w.middle(0)[0]).toBeGreaterThan(0));
});

it('swings an arm without going anywhere', () => {
  run(sweeper, 2, { 15: 1 }, (w) => {
    expect(Math.abs(w.speeds[13]!)).toBeGreaterThan(2);
    expect(Math.hypot(w.middle(0)[0] + 3.4, w.middle(0)[2])).toBeLessThan(0.5);
  });
});

it('lifts a crate onto the shelf, and holds it on the way with no key down', () => {
  // Outside already, and facing the crate that stands by itself.
  const w = new World({ ...grabber, parts: grabber.parts.map((p): Placed => ({ ...p, at: [p.at[0] + 24, p.at[1], p.at[2] - 14] })) });
  const [LEFT, RIGHT, ARM, JAWS] = [3, 4, 5, 6];
  const hold = (seconds: number, levers: Record<number, Position>): void => {
    for (const end = w.seconds + seconds; w.seconds < end; ) w.step((i) => levers[i] ?? 0);
  };
  const crate = (): Vec => w.crateAt(crates.length - 1).at;
  // In taps, as a player gets close, which shakes the crate.
  const drive = (there: () => boolean): void => {
    for (let i = 0; i < 60 && !there(); i++) {
      hold(0.12, { [LEFT]: 1, [RIGHT]: 1 });
      hold(0.2, {});
    }
  };
  hold(0.4, { [JAWS]: -1 });
  drive(() => crate()[0] > 4.6);
  hold(1.5, { [JAWS]: 1 });
  hold(0.6, { [ARM]: 1 });
  const lifted = crate()[1];
  expect(lifted).toBeGreaterThan(1.1);
  drive(() => crate()[0] > 8);
  expect(crate()[1]).toBeCloseTo(lifted, 1);
  hold(0.2, { [ARM]: -1 });
  hold(0.6, { [JAWS]: -1 });
  hold(1, {});
  expect(crate()[1]).toBeCloseTo(0.8 + 0.25, 1);
  expect(w.burnt.size).toBe(0);
  w.free();
});

it.each([['in the bay', 0], ['in the yard', 76]])('stands still with an arm jammed in the holding gear, %s', (_, x) => {
  const w = new World({ ...grabber, parts: grabber.parts.map((p): Placed => ({ ...p, at: [p.at[0] + x, p.at[1], p.at[2] + (x && 20)] })) });
  const ARM = 5;
  while (w.seconds < 1) w.step((i) => (i === ARM ? -1 : 0));
  while (w.seconds < 1.5) w.step(() => 0);
  const [before] = w.middle(0);
  while (w.seconds < 16) w.step(() => 0);
  expect(Math.abs(w.middle(0)[0] - before)).toBeLessThan(0.005);
  w.free();
});

it('says how hard something was hit, and nothing of standing, driving or an arm going round', () => {
  const hardest = (b: Blueprint, seconds: number, levers: Record<number, Position>): number => {
    const w = new World(b);
    let most = 0;
    while (w.seconds < seconds) {
      w.step((i) => levers[i] ?? 0);
      // Starting to turn is a small knock of its own.
      if (w.knock && w.seconds > 0.1) most = Math.max(most, w.knock.kg * w.knock.blow);
    }
    w.free();
    return most;
  };
  expect(hardest(car, 2, {})).toBe(0);
  expect(hardest(car, 1.5, { [LEFT]: 1, [RIGHT]: 1 })).toBe(0);
  expect(hardest(sweeper, 3, { 15: 1 })).toBe(0);
  // Backwards into the wall.
  expect(hardest(car, 1.5, { [LEFT]: -1, [RIGHT]: -1 })).toBeGreaterThan(100);
});

describe('the gap in the road', () => {
  const crosses = (b: Blueprint, gap: number, levers: Record<number, Position>): boolean => {
    const w = new World(b, gap);
    while (w.seconds < 9 && !w.crossed) w.step((i) => levers[i] ?? 0);
    const { crossed } = w;
    w.free();
    return crossed;
  };
  const ahead = Object.fromEntries(car.parts.flatMap((p, i) => (p.kind === 'lever' ? [[i, 1]] : []))) as Record<number, Position>;
  const fast: Blueprint = { ...car, parts: car.parts.map((p) => (p.kind === 'motor' ? { ...p, gear: 'fast' } : p)) };
  // Twice the body and a third pair of wheels in front, in the gear the car comes with.
  const front = car.parts.flatMap((p, i) => (p.at[0] === 2 && (p.kind === 'motor' || p.kind === 'wheel') ? [i] : []));
  const n = car.parts.length + 1;
  const long: Blueprint = {
    ...car,
    parts: [...car.parts, { kind: 'plate', at: [5, 3, 0], turn: 0 }, ...front.map((i): Placed => ({ ...car.parts[i]!, at: [6, 3, car.parts[i]!.at[2]] }))],
    cables: [...car.cables, ...car.cables.flatMap(([a, b]): [number, number][] => (front.includes(b) ? [[a, n + front.indexOf(b)]] : []))],
  };

  it('is crossed by the example car at its narrowest, and no wider', () => {
    expect(crosses(car, gaps[0]!, ahead)).toBe(true);
    expect(crosses(car, gaps[1]!, ahead)).toBe(false);
  });

  it('lets speed or length get further', () => {
    expect(crosses(fast, 1.6, ahead)).toBe(true);
    expect(crosses(long, 1.2, ahead)).toBe(true);
    expect(crosses(fast, 3.6, ahead)).toBe(false);
  });

  it('is crossed by a car whose motors were all left as they are put on', () => {
    const put = (all: Placed[], kind: 'motor' | 'wheel', cell: Vec, side: Vec): Placed => waysToPlace(all, kind, cell, side)[0]![0]!;
    const all = car.parts.filter((p) => p.kind !== 'motor' && p.kind !== 'wheel');
    const cables: [number, number][] = [[1, 2], [1, 3]];
    for (const z of [-1, 1]) for (const x of [-2, 2]) {
      cables.push([z < 0 ? 2 : 3, all.length]);
      all.push(put(all, 'motor', [x, 3, z * 2], [0, 0, z]));
      all.push(put(all, 'wheel', [x, 3, z * 3], [0, 0, z]));
    }
    expect(crosses({ v: 3, parts: all, cables }, gaps[0]!, { 2: 1, 3: 1 })).toBe(true);
  });

  it('counts only a machine that came over it', () => {
    // Put down on the far side already.
    const there = { ...car, parts: car.parts.map((p): Placed => ({ ...p, at: [p.at[0] + 80, p.at[1] + 4, p.at[2]] })) };
    expect(crosses(there, gaps[0]!, {})).toBe(false);
  });

  it("isn't crossed by going out on the ground astride the road, with the battery above it", () => {
    const plan: Placed[] = [
      { kind: 'battery', at: [0, 7, 0], turn: 0 },
      { kind: 'lever', at: [-1, 7, 0], turn: 0, keys: 0, stays: false },
      { kind: 'beam', at: [0, 6, 0], turn: 0 },
      ...[-3, 3].flatMap((x) => [-5, 0, 5].map((z): Placed => ({ kind: 'beam', at: [x, 6, z], turn: 1 }))),
    ];
    const cables: [number, number][] = [[0, 1]];
    const sideways = (z: number): number => car.parts.find((p) => p.kind === 'motor' && Math.sign(p.at[2]) === z)!.turn;
    for (const x of [-3, 3]) for (const z of [-1, 1]) {
      for (const y of [6, 5, 4, 3]) plan.push({ kind: 'block', at: [x, y, z * 8], turn: 0 });
      cables.push([1, plan.length]);
      plan.push({ kind: 'motor', at: [x, 2, z * 8], turn: sideways(z), gear: 'middle', reversed: z > 0 }, { kind: 'wheel', at: [x, 2, z * 9], turn: car.parts.find((p) => p.kind === 'wheel')!.turn });
    }
    const w = new World({ v: 3, parts: plan, cables }, gaps[0]!);
    while (w.seconds < 10) w.step((i) => (i === 1 ? 1 : 0));
    // It did get there, on the hill.
    expect(w.middle(0)[0]).toBeGreaterThan(14);
    expect(w.crossed).toBe(false);
    w.free();
  });
});

describe('the bell', () => {
  const rings = (b: Blueprint, rim: number, levers: (seconds: number) => Record<number, Position>, seconds = 9): boolean => {
    const w = new World(b, gaps[0], rim);
    while (w.seconds < seconds && !w.rung) {
      const now = levers(w.seconds);
      w.step((i) => now[i] ?? 0);
    }
    const { rung } = w;
    w.free();
    return rung;
  };
  const ahead = (b: Blueprint): Record<number, Position> => Object.fromEntries(b.parts.flatMap((p, i) => (p.kind === 'lever' ? [[i, 1]] : [])));

  it('hangs still until something strikes it', () => {
    expect(rings(car, heights[0]!, () => ({}), 4)).toBe(false);
    expect(rings(car, heights[0]!, () => ahead(car))).toBe(false);
  });

  it('is rung at its lowest by the example with an arm, once that is up', () => {
    expect(rings(grabber, heights[0]!, (t) => (t < 1.5 ? { 5: 1 } : { 3: 1, 4: 1 }))).toBe(true);
    expect(rings(grabber, heights[0]!, () => ({ 3: 1, 4: 1 }))).toBe(false);
  });

  // A car as low as it goes, and a column on it up to the top of the bay.
  const upright = turns.findIndex(({ x }) => x[1] === 1);
  const tall: Blueprint = {
    ...car,
    parts: [
      ...car.parts.map((p): Placed => ({ ...p, at: [p.at[0], p.at[1] - 2, p.at[2]], ...(p.kind === 'motor' && { gear: 'strong' }) })),
      ...[4, 9].map((y): Placed => ({ kind: 'beam', at: [0, y, -1], turn: upright })),
      ...[12, 13].map((y): Placed => ({ kind: 'block', at: [0, y, -1], turn: 0 })),
    ],
  };

  it('is out of reach of an upright column from the second height on', () => {
    expect(parseBlueprint(JSON.stringify(tall))).not.toBeNull();
    expect(rings(tall, heights[0]!, () => ahead(tall), 12)).toBe(true);
    expect(rings(tall, heights[1]!, () => ahead(tall), 12)).toBe(false);
  });

  it('is rung higher up by a long tail that flies over when the wheels are thrown back', () => {
    const tail: Blueprint = {
      v: 3,
      parts: [
        { kind: 'beam', at: [3, 3, 0], turn: upright },
        ...[1, -4, -9].map((x): Placed => ({ kind: 'beam', at: [x, 6, 0], turn: 0 })),
        { kind: 'battery', at: [3, 7, 0], turn: 0 },
        { kind: 'lever', at: [2, 7, 0], turn: 0, keys: 0, stays: false },
        ...[-1, 1].flatMap((z): Placed[] => [
          { kind: 'motor', at: [3, 1, z], turn: turns.findIndex(({ y }) => y[2] === z), gear: 'fast', reversed: z > 0 },
          { kind: 'wheel', at: [3, 1, 2 * z], turn: turns.findIndex(({ y }) => y[2] === 1) },
        ]),
      ],
      cables: [[4, 5], [5, 6], [5, 8]],
    };
    const w = new World(tail, gaps[0], heights[1]);
    let back = false;
    while (w.seconds < 9 && !w.rung) {
      back ||= w.middle(7)[0] > 3.6;
      w.step((i) => (i === 5 ? (back ? -1 : 1) : 0));
    }
    expect(w.rung).toBe(true);
    w.free();
  });

  it('leaves the yard as it was when it is not there', () => {
    const end = (rim: number | null): string => {
      const w = new World(car, gaps[0], rim);
      while (w.seconds < 3) w.step((i) => ahead(car)[i] ?? 0);
      const poses = JSON.stringify(car.parts.map((_, i) => w.poseOf(i)));
      w.free();
      return poses;
    };
    // The car passes well below it.
    expect(end(heights.at(-1)!)).toBe(end(null));
  });
});

describe('the ball on its tee', () => {
  /** Runs a machine and lists every flight as it comes down. */
  const play = (b: Blueprint, levers: (seconds: number) => Record<number, Position>, seconds = 8): { w: World; flights: number[]; from: Vec; to: Vec } => {
    const w = new World(b, gaps[0], null, distances[0]);
    const flights: number[] = [];
    let [from, to, last]: [Vec, Vec, Vec] = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    while (w.seconds < seconds) {
      const [now, flight, flown] = [levers(w.seconds), w.flight, w.flown];
      w.step((i) => now[i] ?? 0);
      const { at } = w.ballAt()!;
      if (flight !== null && w.flight === null) flights.push(Math.hypot(at[0] - last[0], at[2] - last[2]));
      if (w.flown > flown) [from, to] = [last, at];
      // Told by its path alone, and not by what is tested here.
      if (w.blow > 1e-3) last = at;
    }
    return { w, flights, from, to };
  };
  const ahead: Record<number, Position> = { [LEFT]: 1, [RIGHT]: 1 };
  const strong: Blueprint = { ...car, parts: car.parts.map((p) => (p.kind === 'motor' ? { ...p, gear: 'strong' } : p)) };
  const moved = (b: Blueprint, x: number, z: number): Blueprint => ({ ...b, parts: b.parts.map((p): Placed => ({ ...p, at: [p.at[0] + x, p.at[1], p.at[2] + z] })) });

  // A long arm beside the wheels that turns end over end. Its other half balances it, so it gets to full speed.
  const mill = moved(
    {
      ...car,
      parts: [
        ...car.parts,
        { kind: 'lever', at: [-2, 4, 1], turn: 0, keys: 3, stays: true },
        { kind: 'motor', at: [2, 11, 3], turn: turns.findIndex(({ y }) => y[2] === 1), gear: 'fast', reversed: false },
        { kind: 'beam', at: [2, 6, 2], turn: turns.findIndex(({ x }) => x[1] === 1) },
        ...[9, 10, 11].map((y): Placed => ({ kind: 'block', at: [2, y, 2], turn: 0 })),
        ...[-4, 1, 6].map((x): Placed => ({ kind: 'beam', at: [x, 11, 4], turn: 0 })),
        ...[9, 10].map((x): Placed => ({ kind: 'block', at: [x, 11, 4], turn: 0 })),
      ],
      cables: [...car.cables, [1, 12], [12, 13]],
    },
    0,
    -4,
  );

  it('stays where it is until the machine touches it', () => {
    const { w } = play(moved(car, 0, 6), () => ahead, 6);
    expect(w.middle(0)[0]).toBeGreaterThan(ball.x + 5);
    expect(Math.hypot(w.ballAt()!.at[0] - ball.x, w.ballAt()!.at[2] - ball.z)).toBeLessThan(0.001);
    expect([w.flight, w.flown, w.beaten]).toEqual([null, 0, false]);
    w.free();
  });

  it('flies the first distance off the example car, or off an arm that turns beside it, but not the third', () => {
    const rammed = play(car, () => ahead);
    const swung = play(moved(sweeper, 32, 4), () => ({ 15: -1 }), 3);
    // From the last touch, not the first.
    expect(rammed.w.flown).toBeCloseTo(Math.max(...rammed.flights), 5);
    for (const { w } of [rammed, swung]) {
      expect(w.beaten).toBe(true);
      expect(w.flown).toBeLessThan(distances[2]!);
      w.free();
    }
  });

  it('does not fly by being pushed or carried along', () => {
    const { w } = play(strong, () => ahead);
    expect(w.ballAt()!.at[0]).toBeGreaterThan(ball.x + 4);
    expect(w.flown).toBeLessThan(1);
    w.free();
  });

  // Found by trying: a ram, a cart that swings its nose round, a club that turns over once, and two fast motors in line on an arm.
  it.each<[string, number, number, string, [number, Record<number, Position>][]]>([
    ['a small ram', 54, 3, 'egCAMdgCAOcgBACdfBKKdeBIIdhBYKdiBIIfgBAA.AIABYABoA.3', [[1, { 1: 1 }], [3.6, { 1: -1 }]]],
    ['a cart turning on the spot', 72, 14, 'feCAMeeCAOheCAPYeBACdeBACieBACWeAAAgdBAAgcBKKgbBIIgfBAAggBYKghBII.AIAAQABABCYB.3', [[1, { 1: 1, 2: 1 }], [2, {}], [2.2, { 1: 1 }], [2.3, { 1: 1, 2: -1 }]]],
    ['a club, one stroke', 91, 14, 'ieCAMheCAOjeBACoeBACkdBKLkcBIIkfBYLkgBIIqeAAAgeCwPqekHCqfGoKqgoHCqgLAAqgFAAqgEAAqhEAA.AIABgABwAAIBJYB.3', [[1, { 1: 1 }], [4.1, {}], [4.3, { 9: 1 }]]],
    ['a balanced arm with two motors in line', 128, distances.at(-1)!, 'hdCAMgdCAOgdBACldBACodBAApdBAAqdBAAhcBKKhbBKKhaBIIheBYKhfBYKhgBIIqdAAAfdCwPqdkHCqeGIKqfGIKqgoHCqgLAAqgjHCpgLAArgBAA.AIAB4ABABBQBBYBAwBOACOIC.3', [[1, { 14: 1 }], [5.5, { 1: 1, 14: 1 }], [9.5, { 14: 1 }]]],
  ])('flies off %s of %i kg over the line at %f m', (_, kg, line, link, keys) => {
    const b = fromLink(link)!;
    expect(weightOf(b)).toBe(kg);
    const { w } = play(b, (t) => keys.filter(([from]) => t >= from).at(-1)?.[1] ?? {}, 14);
    expect(w.flown).toBeGreaterThan(line);
    w.free();
  });

  it('flies as far as the longest of its flights was, off an arm at full speed', () => {
    expect(parseBlueprint(JSON.stringify(mill))).not.toBeNull();
    const { w, flights, from, to } = play(mill, (t) => (t < 2.88 ? { 12: 1 } : { ...ahead, 12: 1 }));
    expect(w.flown).toBeGreaterThan(distances.at(-2)!);
    expect(w.flown).toBeCloseTo(Math.hypot(to[0] - from[0], to[2] - from[2]), 5);
    expect(w.flown).toBeCloseTo(Math.max(...flights), 5);
    expect(w.landed).toEqual(to);
    w.free();
  });

  it('flies on over the edge of the yard, down to where the ground would be', () => {
    const { w, to } = play(moved(mill, 0, -1), (t) => (t < 2.3 ? { 12: 1 } : { ...ahead, 12: 1 }), 6);
    expect(Math.abs(to[2])).toBeGreaterThan(HALF_WIDTH);
    expect(to[1] - ball.radius).toBeCloseTo(groundAt(to[0]), 1);
    expect(w.flown).toBeGreaterThan(HALF_WIDTH);
    expect(w.lost).toBe(false);
    w.free();
  });

  it('leaves the yard as it was when it is not there', () => {
    const end = (far: number | null): string => {
      const w = new World(moved(car, 0, 6), gaps[0], null, far);
      while (w.seconds < 3) w.step((i) => ahead[i] ?? 0);
      const poses = JSON.stringify(car.parts.map((_, i) => w.poseOf(i)));
      w.free();
      return poses;
    };
    // The car passes beside it.
    expect(end(distances[0]!)).toBe(end(null));
  });
});

it('gives the same result every time', () => {
  const end = (): string => run(sweeper, 3, { [LEFT]: 1, [RIGHT]: -1, 15: 1 }, (w) => JSON.stringify(sweeper.parts.map((_, i) => w.poseOf(i))));
  expect(end()).toBe(end());
});

const battery: Placed = { kind: 'battery', at: [2, 0, 0], turn: 0 };
const motor = (change: Partial<Placed> = {}): Placed => ({ kind: 'motor', at: [0, 1, 0], turn: 0, gear: 'middle', reversed: false, ...change });

it('turns the other way with its cores swapped, a lever pushed back, or the motor reversed', () => {
  const speed = (reversed: boolean, lever: Position): number =>
    run(machine([{ kind: 'plate', at: [0, 0, 0], turn: 0 }, motor({ reversed }), { kind: 'block', at: [0, 2, 0], turn: 0 }, { ...battery, at: [-2, 1, 1] }, { kind: 'lever', at: [2, 1, 0], turn: 0 }], [[3, 4], [4, 1]]), 1, { 4: lever }, (w) => w.speeds[1]!);
  expect(speed(false, 1)).toBeGreaterThan(5);
  expect(speed(false, -1)).toBeCloseTo(-speed(false, 1), 1);
  expect(speed(true, 1)).toBeCloseTo(-speed(false, 1), 1);
});

it('is slower and stronger in a stronger gear', () => {
  const spun = (gear: 'fast' | 'strong'): number =>
    run(machine([{ kind: 'plate', at: [0, 0, 0], turn: 0 }, motor({ gear }), { kind: 'block', at: [0, 2, 0], turn: 0 }, { ...battery, at: [-2, 1, 1] }], [[1, 3]]), 2, {}, (w) => w.speeds[1]!);
  expect(spun('fast')).toBeGreaterThan(spun('strong') * 3);
  // A plate at the end of a long arm is more than the fast one can lift.
  const lifted = (gear: 'fast' | 'strong'): number => {
    const side = at([1, 0, 0], [0, 0, 1]);
    const base = [0, 1, 2, 3, 4].map((y): Placed => ({ kind: 'plate', at: [0, y, 0], turn: 0 }));
    const arm: Placed[] = [{ kind: 'battery', at: [-2, 5, 0], turn: 0 }, motor({ at: [0, 5, 1], turn: side, gear }), { kind: 'beam', at: [2, 5, 2], turn: 0 }, { kind: 'plate', at: [7, 5, 2], turn: 0 }];
    return run(machine([...base, ...arm], [[5, 6]]), 0.5, {}, (w) => w.middle(8)[1]);
  };
  expect(lifted('strong')).toBeGreaterThan(lifted('fast') + 0.1);
});

it('keeps an arm where it is without power, in the holding gear and no other', () => {
  // A heavy arm, held out level.
  const side = at([1, 0, 0], [0, 0, 1]);
  const base = [0, 1, 2, 3, 4].map((y): Placed => ({ kind: 'plate', at: [0, y, 0], turn: 0 }));
  const drop = (gear: keyof typeof gears): number =>
    run(machine([...base, motor({ at: [0, 5, 1], turn: side, gear }), { kind: 'beam', at: [2, 5, 2], turn: 0 }, { kind: 'block', at: [5, 5, 2], turn: 0 }]), 5, {}, (w) => 1.1 - w.middle(7)[1]);
  expect(Math.abs(drop('holding'))).toBeLessThan(0.02);
  expect(drop('strong')).toBeGreaterThan(0.2);
});

it('lets two motors put end to end turn what they carry together', () => {
  const all: Placed[] = [
    { kind: 'plate', at: [0, 3, 0], turn: 0 },
    { kind: 'battery', at: [0, 4, 0], turn: 0 },
    { kind: 'lever', at: [-1, 4, 0], turn: 0, keys: 0, stays: false },
  ];
  for (const up of [1, -1]) {
    const cell: Vec = [0, 3, 2];
    const first = waysToPlace(all, 'motor', cell, [0, 0, 1])[0]![0]!;
    const next = waysToPlace([...all, first], 'motor', [0, 3, 3], [0, 0, 1]).map(([p]) => p!).find((p) => turns[p.turn]!.y[2] === -1)!;
    const w = new World(machine([...all, first, next, { kind: 'block', at: [0, 3, 4], turn: 0 }], [[1, 2], [2, 3], [2, 4]]));
    for (let i = 0; i < 20 * 240; i++) w.step((part) => (part === 2 ? up : 0) as Position);
    expect(w.burnt.size).toBe(0);
    expect(Math.abs(w.speeds[3]!) + Math.abs(w.speeds[4]!)).toBeGreaterThan(5);
  }
});

it('burns out a motor whose load is fixed to its own casing, and not one with nothing to turn', () => {
  // The block on the shaft is also held by the column beside it.
  const column: Placed[] = [{ kind: 'plate', at: [0, 0, 0], turn: 0 }, { kind: 'block', at: [1, 1, 0], turn: 0 }, { kind: 'block', at: [1, 2, 0], turn: 0 }, { kind: 'block', at: [0, 2, 0], turn: 0 }];
  run(machine([...column, motor(), { ...battery, at: [-2, 1, 1] }], [[4, 5]]), 40, {}, (w) => {
    expect(w.locked.has(4)).toBe(true);
    expect(w.burnt.has(4)).toBe(true);
    expect(w.amps[4]).toBe(0);
  });
  run(machine([{ kind: 'plate', at: [0, 0, 0], turn: 0 }, motor(), { ...battery, at: [-2, 1, 1] }], [[1, 2]]), 40, {}, (w) => {
    expect(w.idle.has(1)).toBe(true);
    expect(w.temps[1]).toBeLessThan(30);
  });
});

it('knows two shafts under one beam hold each other, unless they are in line', () => {
  const beam: Placed = { kind: 'beam', at: [0, 2, 0], turn: 0 };
  const pair = (other: Placed): Set<number> => run(machine([base, motor({ at: [-1, 1, 0] }), other, beam]), 0, {}, (w) => w.locked);
  expect(pair(motor({ at: [1, 1, 0] }))).toEqual(new Set([1, 2]));
  expect(pair({ kind: 'axle', at: [1, 1, 0], turn: 0 })).toEqual(new Set([1]));
  // A gate, held from below and from above.
  const down = at([1, 0, 0], [0, -1, 0]);
  const post = [1, 2, 3].map((y): Placed => ({ kind: 'block', at: [-2, y, 0], turn: 0 }));
  const gate = [base, ...post, { kind: 'block', at: [-1, 3, 0], turn: 0 } as Placed, motor(), { kind: 'block', at: [0, 2, 0], turn: 0 } as Placed, { kind: 'axle', at: [0, 3, 0], turn: down } as Placed];
  run(machine(gate), 0, {}, (w) => expect(w.locked.size).toBe(0));
});

it('runs the battery down by what the motors draw', () => {
  run(car, 6, { [LEFT]: 1, [RIGHT]: 1 }, (w) => {
    expect(w.charge[1]).toBeLessThan(1);
    expect(w.charge[1]).toBeGreaterThan(0.8);
  });
  run(car, 2, {}, (w) => expect(w.charge[1]).toBeCloseTo(1, 4));
});

it('pulls a cable out when its ends part, and cuts what it fed', () => {
  // The battery lies loose beside the car, which drives off without it.
  const loose = machine([car.parts[0]!, { kind: 'battery', at: [-6, 0, 0], turn: 0 }, ...car.parts.slice(2)], car.cables.map(([a, b]) => [a, b]));
  run(loose, 6, { [LEFT]: 1, [RIGHT]: 1 }, (w) => {
    expect(w.unplugged.size).toBeGreaterThan(0);
    expect(w.amps[4]).toBe(0);
  });
});

it('lets what nothing holds fall', () => {
  run(machine([{ kind: 'block', at: [0, 0, 0], turn: 0 }, { kind: 'block', at: [4, 5, 0], turn: 0 }]), 2, {}, (w) => expect(w.middle(1)[1]).toBeCloseTo(0.1, 1));
});

const base: Placed = { kind: 'plate', at: [0, 0, 0], turn: 0 };
/** The speed at which the push left over only just covers the rubbing. */
const topSpeed = (gear: keyof typeof gears): number => (cell.volts - (spec.drag * spec.ohms) / spec.strength) / (spec.strength * gears[gear]);

it.each(['fast', 'middle', 'strong', 'holding'] as const)('turns a light load at full speed and stays cool in %s gear', (gear) => {
  run(machine([base, motor({ gear }), { kind: 'block', at: [0, 2, 0], turn: 0 }, { ...battery, at: [-2, 1, 1] }], [[1, 3]]), 30, {}, (w) => {
    expect(w.speeds[1]).toBeCloseTo(topSpeed(gear), 0);
    expect(w.temps[1]).toBeLessThan(30);
  });
});

it('turns a bare shaft too', () => {
  run(machine([base, motor(), { ...battery, at: [-2, 1, 1] }], [[1, 2]]), 2, {}, (w) => expect(w.speeds[1]).toBeCloseTo(topSpeed('middle'), 0));
});

it('turns the same whichever of two ends was put on first', () => {
  const down = at([1, 0, 0], [0, -1, 0]);
  const facing: Placed[] = [motor(), { kind: 'axle', at: [0, 2, 0], turn: down }];
  const speed = (list: Placed[]): number => {
    const i = list.findIndex((p) => p.kind === 'motor');
    return run(machine([base, { ...battery, at: [-2, 1, 1] }, ...list], [[1, i + 2]]), 1, {}, (w) => w.speeds[i + 2]!);
  };
  expect(speed(facing)).toBeGreaterThan(5);
  expect(speed([...facing].reverse())).toBeCloseTo(speed(facing), 3);
});

it.each([1, 10])('leaves free wheels where they stand under %i layers of plates', (layers) => {
  const side = (z: number): Placed[] => [-2, 2].flatMap((x): Placed[] => {
    const turn = at([1, 0, 0], [0, 0, z]);
    return [{ kind: 'axle', at: [x, 1, z * 2], turn }, { kind: 'wheel', at: [x, 1, z * 3], turn }];
  });
  const load = Array.from({ length: layers }, (_, i): Placed[] => [{ ...base, at: [0, 1 + i, 0] }, ...(i > 0 ? [-5, 5].map((x): Placed => ({ ...base, at: [x, 1 + i, 0] })) : [])]).flat();
  run(machine([...load, ...side(1), ...side(-1)]), 20, {}, (w) => expect(Math.abs(w.middle(0)[0] + 3.4)).toBeLessThan(0.1));
});

it('leaves a wheel on a body that also has a shaft where it stands', () => {
  // A beam with a wheel fixed on each end, and an axle beyond one of them.
  const turn = at([1, 0, 0], [0, 0, 1]);
  const beam: Placed = { kind: 'beam', at: [0, 1, 0], turn: at([0, 0, 1], [0, 1, 0]) };
  const roller: Placed[] = [beam, ...[3, -3].map((z): Placed => ({ kind: 'wheel', at: [0, 1, z], turn })), { kind: 'axle', at: [0, 1, 4], turn }, { kind: 'block', at: [0, 1, 5], turn: 0 }];
  run(machine(roller), 30, {}, (w) => expect(Math.abs(w.middle(0)[0] + 3.4)).toBeLessThan(0.05));
});

it('swings an arm much the same whatever stands beside it', () => {
  const side = at([1, 0, 0], [0, 0, 1]);
  const swings = (layers: number): number => {
    const tower = Array.from({ length: 7 }, (_, y): Placed => ({ kind: 'plate', at: [0, y, 0], turn: 0 }));
    const load = Array.from({ length: layers }, (_, y) => [-5, 5].map((x): Placed => ({ kind: 'plate', at: [x, y, 0], turn: 0 }))).flat();
    const w = new World(machine([...tower, { kind: 'axle', at: [0, 5, 2], turn: side }, { kind: 'beam', at: [2, 5, 3], turn: 0 }, ...load]));
    let [passes, before] = [0, 1];
    while (w.seconds < 6) {
      w.step(() => 0);
      const now = Math.sign(w.middle(8)[0] - w.middle(7)[0]);
      if (now !== before) passes++;
      before = now;
    }
    w.free();
    return passes;
  };
  expect(swings(0)).toBeGreaterThan(5);
  expect(Math.abs(swings(7) - swings(0))).toBeLessThanOrEqual(1);
});

it('stops at the workbench', () => {
  // The car, facing the back wall in front of the cabinet.
  const left = (v: Vec): Vec => [v[2], v[1], -v[0]];
  const facing = car.parts.map((p): Placed => ({ ...p, at: [12 + p.at[2], p.at[1], -p.at[0]], turn: at(left(turns[p.turn]!.x), left(turns[p.turn]!.y)) }));
  run({ ...car, parts: facing }, 4, { [LEFT]: 1, [RIGHT]: 1 }, (w) => {
    expect(w.middle(0)[2]).toBeLessThan(-1);
    expect(w.middle(0)[2]).toBeGreaterThan(-1.8);
  });
});

it('falls in one piece', () => {
  // Off the side of the yard: straight out of the door, a quarter turn, and on.
  const w = new World(car);
  while (w.seconds < 40 && !w.lost) w.step((i) => (i === LEFT ? 1 : i === RIGHT ? (w.middle(0)[0] > 2 && Math.abs(heading(w)[2]) < 0.9 ? -1 : 1) : 0));
  for (const landed = w.seconds + 3; w.seconds < landed; ) w.step(() => 0);
  const apart = (a: number, b: number): number => Math.hypot(...w.middle(a).map((n, i) => n - w.middle(b)[i]!));
  for (const wheel of car.parts.flatMap((p, i) => (p.kind === 'wheel' ? [i] : []))) expect(apart(wheel, wheel - 1)).toBeCloseTo(0.2, 1);
  w.free();
});

it('says when something fell off the edge', () => {
  run(car, 1, {}, (w) => expect(w.lost).toBe(false));
  // Out of the door, then a quarter turn and off the side.
  const w = new World(car);
  while (w.seconds < 40 && !w.lost) w.step((i) => (i === LEFT ? 1 : i === RIGHT ? (w.middle(0)[0] > 2 && Math.abs(heading(w)[2]) < 0.9 ? -1 : 1) : 0));
  expect(w.lost).toBe(true);
  w.free();
});

it('leaves a wheel on no shaft where it stands', () => {
  run(machine([{ kind: 'wheel', at: [0, 1, 0], turn: at([1, 0, 0], [0, 0, 1]) }]), 20, {}, (w) => expect(Math.abs(w.middle(0)[0] + 3.4)).toBeLessThan(0.1));
});

it('keeps a heavy machine on the ground', () => {
  // Eight layers of plates with a wheel at each corner, over 400 kg.
  const layers = [3, 4, 5, 6, 7, 8, 9, 10].flatMap((y) => [-5, 0, 5].map((x): Placed => ({ kind: 'plate', at: [x, y, 0], turn: 0 })));
  const list: Placed[] = [...layers, { ...battery, at: [0, 11, 0] }];
  const feed = layers.length;
  const cables: [number, number][] = [];
  for (const x of [-6, 6]) for (const z of [-1, 1]) {
    const turn = at([1, 0, 0], [0, 0, z]);
    cables.push([feed, list.length]);
    list.push(motor({ at: [x, 3, z * 2], turn, gear: 'strong', reversed: z > 0 }), { kind: 'wheel', at: [x, 3, z * 3], turn });
  }
  const w = new World(machine(list, cables));
  const start = w.middle(0)[1];
  let highest = start;
  while (w.seconds < 6) {
    w.step(() => 0);
    highest = Math.max(highest, w.middle(0)[1]);
  }
  expect(w.middle(0)[0]).toBeGreaterThan(0);
  expect(highest - start).toBeLessThan(0.02);
  w.free();
});

describe('a piston', () => {
  const [up, down, along] = [[0, 1, 0], [0, -1, 0], [1, 0, 0]].map((way) => turns.findIndex(({ y }) => y.join() === way.join())) as [number, number, number];
  const piston = (at: Vec, turn: number, reversed = false): Placed => ({ kind: 'piston', at, turn, reversed });
  /** A plate on the floor with a battery and a lever, and a piston that stands on it with so many plates on top. */
  const jack = (plates: number, more: Placed[] = []): Blueprint =>
    machine(
      [
        { kind: 'plate', at: [0, 0, 0], turn: 0 },
        { kind: 'battery', at: [-2, 1, 0], turn: 0 },
        { kind: 'lever', at: [-1, 1, 1], turn: 0, keys: 0, stays: false },
        piston([1, 1, 0], up),
        ...Array.from({ length: plates }, (_, i): Placed => ({ kind: 'plate', at: [1, 3 + i, 0], turn: 0 })),
        ...more,
      ],
      [[1, 2], [2, 3]],
    );

  it('lifts what is on it, stays there without power, and comes back', () => {
    const w = new World(jack(5));
    const hold = (seconds: number, lever: Position): void => {
      for (const end = w.seconds + seconds; w.seconds < end; ) w.step((i) => (i === 2 ? lever : 0));
    };
    const low = w.middle(4)[1];
    hold(1, 1);
    expect(w.reach[3]).toBeCloseTo(stem.stroke, 1);
    hold(3, 0);
    expect(w.middle(4)[1] - low).toBeCloseTo(stem.stroke, 1);
    // Pulled down that fast it all jumps, so it gets a moment to settle.
    hold(1, -1);
    hold(2, 0);
    expect(w.middle(4)[1]).toBeCloseTo(low, 1);
    hold(0.05, 1);
    hold(1, 0);
    const halfway = w.reach[3]!;
    expect(halfway).toBeGreaterThan(0.01);
    expect(halfway).toBeLessThan(stem.stroke - 0.01);
    hold(3, 0);
    expect(w.reach[3]).toBeCloseTo(halfway, 2);
    w.free();
  });

  it('switches itself off at its end, so holding the lever costs nothing', () => {
    run(jack(1), 20, { 2: 1 }, (w) => {
      expect(w.amps[3]).toBe(0);
      expect(w.temps[3]).toBeLessThan(40);
      expect(w.charge[1]).toBeGreaterThan(0.99);
    });
  });

  it('goes the other way round when it is reversed', () => {
    const b = jack(1);
    run({ ...b, parts: b.parts.map((p) => (p.kind === 'piston' ? { ...p, reversed: true } : p)) }, 1, { 2: 1 }, (w) => expect(w.reach[3]).toBeLessThan(0.01));
    run({ ...b, parts: b.parts.map((p) => (p.kind === 'piston' ? { ...p, reversed: true } : p)) }, 1, { 2: -1 }, (w) => expect(w.reach[3]).toBeGreaterThan(0.39));
  });

  it('burns out when what it pushes is also held by its own casing', () => {
    // Blocks beside it join the plate on its head to the one it stands on.
    const jammed = jack(1, [1, 2].map((y): Placed => ({ kind: 'block', at: [2, y, 0], turn: 0 })));
    run(jammed, 15, { 2: 1 }, (w) => {
      expect([...w.locked]).toEqual([3]);
      expect(w.reach[3]).toBe(0);
      expect([...w.burnt]).toEqual([3]);
    });
  });

  it('switches off next to others that got to their ends a little before it', () => {
    // Two columns of two under one plate. Which of them is late, if any, depends on the step the lever is let go at.
    const lift = machine(
      [
        { kind: 'plate', at: [0, 0, 0], turn: 0 },
        { kind: 'battery', at: [0, 1, 0], turn: 0 },
        { kind: 'lever', at: [0, 1, 1], turn: 0, keys: 0, stays: false },
        ...[2, -2].flatMap((x) => [1, 3].map((y) => piston([x, y, 0], up))),
        { kind: 'plate', at: [0, 5, 0], turn: 0 },
        ...[6, 7, 8].map((y): Placed => ({ kind: 'plate', at: [2, y, 0], turn: 0 })),
      ],
      [[1, 2], [2, 3], [3, 4], [2, 5], [5, 6]],
    );
    for (let late = 4; late < 12; late++) {
      const w = new World(lift);
      const lever = (t: number): Position => (t < 0.5 ? 0 : t < 1.5 ? 1 : t < 2.5 ? 0 : t < 2.62 + late * DT ? -1 : t < 3 ? 0 : -1);
      while (w.seconds < 4) w.step((i) => (i === 2 ? lever(w.seconds) : 0));
      expect([3, 4, 5, 6].map((i) => w.amps[i]), String(late)).toEqual([0, 0, 0, 0]);
      w.free();
    }
  });

  it('is held fast by one that pushes against it, but not by one that pushes along', () => {
    const post = [1, 2, 3, 4, 5].map((y): Placed => ({ kind: 'block', at: [-1, y, -1], turn: 0 }));
    const facing = jack(0, [piston([1, 5, 0], down), { kind: 'block', at: [1, 3, 0], turn: 0 }, ...post, { kind: 'plate', at: [0, 6, 0], turn: 0 }]);
    const w = new World(facing);
    expect([...w.locked].sort()).toEqual([3, 4]);
    w.free();
    // The second stands on its head, with its casing on the load.
    const beside = jack(1, [piston([2, 2, -1], down)]);
    const v = new World({ ...beside, cables: [...beside.cables, [2, 5]] });
    expect(v.locked.size).toBe(0);
    while (v.seconds < 1) v.step((i) => (i === 2 ? 1 : 0));
    expect(v.reach[3]).toBeGreaterThan(stem.stroke - 0.05);
    expect(v.reach[5]).toBeGreaterThan(stem.stroke - 0.05);
    v.free();
  });

  it('gets a frog along in hops, and round', () => {
    const hop = (levers: number[]): [ahead: number, turned: number, top: number] => {
      const w = new World(frog);
      const start = w.middle(0)[0];
      let top = 0;
      while (w.seconds < 6) {
        const t = (w.seconds - 0.3) % 0.8;
        w.step((i) => (levers.includes(i) && w.seconds > 0.3 ? (t < 0.2 ? 1 : -1) : 0));
        top = Math.max(top, w.middle(0)[1]);
      }
      const nose = [0, 2, 2].map((n, i) => (i === 0 ? 0 : w.middle(3)[n]! - w.middle(2)[n]!));
      const side = w.middle(3)[0] - w.middle(2)[0];
      expect(w.burnt.size + w.unplugged.size).toBe(0);
      const out: [number, number, number] = [w.middle(0)[0] - start, Math.abs(Math.atan2(side, nose[1]!)), top];
      w.free();
      return out;
    };
    const [ahead, turned, top] = hop([2, 3]);
    expect(ahead).toBeGreaterThan(1.5);
    expect(turned).toBeLessThan(0.5);
    expect(top).toBeGreaterThan(0.7);
    expect(hop([2])[1]).toBeGreaterThan(0.5);
  });

  it('makes a car hop, off heads with nothing on them', () => {
    const legs = [-3, 3].flatMap((x) => [-1, 1].map((z) => piston([x, 4, z], down)));
    const n = car.parts.length;
    const hopper: Blueprint = {
      ...car,
      parts: [...car.parts, { kind: 'lever', at: [-2, 4, 1], turn: 0, keys: 3, stays: false }, ...legs],
      cables: [...car.cables, [1, n], ...legs.map((_, i): [number, number] => [n, n + 1 + i])],
    };
    expect(parseBlueprint(JSON.stringify(hopper))).toEqual(hopper);
    const w = new World(hopper);
    let top = 0;
    while (w.seconds < 3) {
      w.step((i) => (i !== n || w.seconds < 0.5 ? 0 : w.seconds < 0.9 ? 1 : -1));
      top = Math.max(top, w.middle(0)[1]);
    }
    // Its wheels are well off the ground, and in the end it stands on them again.
    expect(top).toBeGreaterThan(0.3 + stem.stroke - CELL + 0.1);
    expect(w.middle(0)[1]).toBeCloseTo(0.3, 1);
    w.free();
  });

  it('pushes straight, and what it pushes against pushes back', () => {
    // Two sleds on the floor, a cell apart, with a piston between them.
    const b = machine(
      [
        { kind: 'plate', at: [0, 0, 0], turn: 0 },
        { kind: 'battery', at: [-2, 1, 0], turn: 0 },
        { kind: 'lever', at: [-2, 1, 1], turn: 0, keys: 0, stays: false },
        piston([1, 1, 0], along),
        { kind: 'beam', at: [5, 1, 0], turn: 0 },
        { kind: 'plate', at: [6, 0, 0], turn: 0 },
      ],
      [[1, 2], [2, 3]],
    );
    const before = new World(b);
    const [a, z] = [before.middle(0), before.middle(5)];
    before.free();
    run(b, 0.6, { 2: 1 }, (w) => {
      expect(w.locked.size).toBe(0);
      expect(w.middle(0)[0]).toBeLessThan(a[0]);
      expect(w.middle(5)[0]).toBeGreaterThan(z[0]);
      expect(w.middle(5)[0] - w.middle(0)[0] - (z[0] - a[0])).toBeCloseTo(w.reach[3]!, 2);
    });
  });
});

describe('an eye', () => {
  const FRONT = at([0, -1, 0], [1, 0, 0]);
  const DOWN = at([1, 0, 0], [0, -1, 0]);
  const eye = (cell: Vec, turn: number, more: Partial<Placed> = {}): Placed => ({ kind: 'eye', at: cell, turn, number: 0, near: 0, clear: false, ...more });
  /** The car with an eye between its battery and its levers. */
  const seeing = (e: Placed): Blueprint => machine([...car.parts, e], [[1, 12], [12, LEFT], [12, RIGHT], ...car.cables.slice(2)]);

  it('sees how far things are from its lens, from the very start, and no farther than it can', () => {
    const w = new World(machine([{ kind: 'block', at: [0, 0, 0], turn: 0 }, eye([0, 1, 0], 0), eye([0, 0, -1], at([1, 0, 0], [0, 0, -1])), eye([1, 0, 0], FRONT, { number: 1 })]));
    const check = (): void => {
      expect(w.sees[1]).toBe(sight.range);
      expect(w.sees[2]).toBeCloseTo(3 - 0.1 - 0.3, 1);
      expect(w.look(0)).toBe(w.sees[2]);
      expect(w.look(1)).toBe(sight.range);
      expect(w.look(3)).toBe(sight.range);
    };
    check();
    while (w.seconds < 0.5) w.step(() => 0);
    check();
    w.free();
  });

  it('sees the ground it stands on', () => {
    const w = new World(machine([eye([0, 0, 0], DOWN), { kind: 'block', at: [0, 1, 0], turn: 0 }]));
    for (let i = 0; i < 240; i++) {
      expect(w.sees[0]).toBeLessThan(0.02);
      w.step(() => 0);
    }
    w.free();
  });

  it('sees the machine’s own parts too, but not itself', () => {
    const w = new World(machine([{ kind: 'beam', at: [0, 0, 0], turn: 0 }, eye([-2, 1, 0], FRONT), { kind: 'block', at: [2, 1, 0], turn: 0 }]));
    expect(w.sees[1]).toBeCloseTo(3 * CELL, 1);
    w.free();
  });

  it('stops a car at the gap with no code, if it looks far enough ahead for how fast that goes', () => {
    const ends = (x: number): Vec => {
      const b = seeing(eye([x, 3, 0], DOWN));
      const w = new World({ ...b, parts: [...b.parts, ...Array.from({ length: x - 3 }, (_, i): Placed => ({ kind: 'block', at: [3 + i, 3, 0], turn: 0 }))] }, 2);
      while (w.seconds < 8) w.step((i) => (i === LEFT || i === RIGHT ? 1 : 0));
      const end = w.middle(0);
      w.free();
      return end;
    };
    const [x, y] = ends(4);
    expect(x).toBeGreaterThan(8);
    expect(x).toBeLessThan(9.4);
    expect(y).toBeGreaterThan(0.6);
    expect(ends(3)[1]).toBeLessThan(0.4);
    run(seeing(eye([3, 3, 0], DOWN, { clear: true })), 1, { [LEFT]: 1, [RIGHT]: 1 }, (v) => expect(v.middle(0)[0]).toBeCloseTo(-3.4, 1));
  });

  it('stops it before the ball as well, when it lets power through only while the way is clear', () => {
    const w = new World(seeing(eye([3, 3, 0], FRONT, { near: 2, clear: true })), gaps[0], null, distances[0]);
    while (w.seconds < 5) w.step((i) => (i === LEFT || i === RIGHT ? 1 : 0));
    expect(w.middle(0)[0]).toBeGreaterThan(0);
    expect(w.struckAt).toBeNull();
    expect(w.flown).toBe(0);
    w.free();
  });
});
