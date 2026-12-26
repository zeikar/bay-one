import type { Blueprint } from './blueprint';
import { battery, driven, switches } from './parts';

// A cable has two cores, so one cable is a whole circuit. Power leaves the batteries and goes through
// anything on the way; a lever on the way lets it through, swaps the cores, or cuts it. So does an eye, but for the
// swapping, and all that is said of levers here goes for eyes too.

export type Position = -1 | 0 | 1;

export interface Feed {
  /** Batteries joined side by side. */
  batteries: number[];
  /** Pistons too. 1 forwards, -1 with the cores swapped. */
  motors: { part: number; sign: 1 | -1 }[];
  /** The levers join its two cores somewhere. */
  shorted: boolean;
}

export interface Network {
  feeds: Feed[];
  /** Motors behind a lever that is off. It joins their cores, so they hold themselves back. */
  braked: Set<number>;
}

/** Works out what feeds what, for the way the levers stand. `position` is by place in the list of parts. */
export function trace(b: Blueprint, cables: readonly (readonly [number, number])[], position: (part: number) => Position): Network {
  // Parts joined without a lever between them share a net. Every cable end at a lever is a net's edge.
  const net = b.parts.map((_, i) => i);
  const root = (i: number): number => (net[i] === i ? i : (net[i] = root(net[i]!)));
  const isLever = (i: number): boolean => switches(b.parts[i]!.kind);
  const ports = new Map<number, Set<number>>();
  // A cable straight from lever to lever is a net with no part of its own.
  let extra = net.length;
  const port = (lever: number, to: number): void => void (ports.get(lever) ?? ports.set(lever, new Set()).get(lever)!).add(to);
  for (const [i, j] of cables) if (!isLever(i) && !isLever(j)) net[root(i)] = root(j);
  for (const [i, j] of cables) {
    if (isLever(i) && isLever(j)) {
      net.push(extra);
      port(i, extra);
      port(j, extra++);
    } else if (isLever(i)) port(i, j);
    else if (isLever(j)) port(j, i);
  }

  // Batteries on the same side of a lever are one supply.
  const reached = new Map<number, number>();
  b.parts.forEach((p, i) => p.kind === 'battery' && reached.set(root(i), 0));
  for (const to of ports.values()) {
    const [first, ...others] = [...to].map(root).filter((n) => reached.has(n));
    for (const n of others) net[root(n)] = root(first!);
  }

  // How many levers each net is from a battery, however they stand. A lever's near side is its input.
  reached.clear();
  b.parts.forEach((p, i) => p.kind === 'battery' && reached.set(root(i), 0));
  const sides = [...ports].map(([lever, to]) => ({ lever, nets: [...new Set([...to].map(root))] }));
  for (let edge = [...reached.keys()], far = 1; edge.length > 0; far++) {
    const next = sides.filter((s) => s.nets.some((n) => edge.includes(n))).flatMap((s) => s.nets.filter((n) => !reached.has(n)));
    for (const n of next) reached.set(n, far);
    edge = next;
  }

  // Which nets are joined as the levers stand now, and whether with their cores swapped.
  const joins: [number, number, 1 | -1][] = [];
  for (const { lever, nets } of sides) {
    const near = Math.min(...nets.map((n) => reached.get(n) ?? Infinity));
    let inputs = nets.filter((n) => reached.get(n) === near);
    if (near === Infinity) continue;
    if (inputs.length === nets.length) inputs = inputs.slice(0, 1);
    const outputs = nets.filter((n) => !inputs.includes(n));
    for (const side of [inputs, outputs]) for (const n of side.slice(1)) joins.push([side[0]!, n, 1]);
    const at = position(lever);
    if (at !== 0 && outputs.length > 0) joins.push([inputs[0]!, outputs[0]!, at]);
  }

  // Power spreads from each battery. Meeting itself, or another battery, the wrong way round is a short.
  const feeds: Feed[] = [];
  const reach = new Map<number, { feed: Feed; sign: 1 | -1 }>();
  b.parts.forEach((p, i) => {
    if (p.kind !== 'battery') return;
    const already = reach.get(root(i));
    if (already) {
      already.feed.batteries.push(i);
      if (already.sign === -1) already.feed.shorted = true;
      return;
    }
    const feed: Feed = { batteries: [i], motors: [], shorted: false };
    feeds.push(feed);
    reach.set(root(i), { feed, sign: 1 });
    for (const edge = [root(i)]; edge.length > 0; ) {
      const n = edge.pop()!;
      const { sign } = reach.get(n)!;
      for (const [a, z, swap] of joins) {
        if (a !== n && z !== n) continue;
        const to = a === n ? z : a;
        const there = (sign * swap) as 1 | -1;
        const before = reach.get(to);
        if (before) feed.shorted ||= before.sign !== there;
        else {
          reach.set(to, { feed, sign: there });
          edge.push(to);
        }
      }
    }
  });

  const braked = new Set<number>();
  b.parts.forEach((p, i) => {
    if (!driven(p.kind) || !reached.has(root(i))) return;
    const to = reach.get(root(i));
    if (to) to.feed.motors.push({ part: i, sign: to.sign });
    else braked.add(i);
  });
  return { feeds, braked };
}

/** Motors and pistons that no battery reaches, however the levers stand. */
export function unfed(b: Blueprint): number[] {
  const { feeds, braked } = trace(b, b.cables, () => 0);
  const reached = new Set([...braked, ...feeds.flatMap((f) => f.motors.map((m) => m.part))]);
  return b.parts.flatMap((p, i) => (driven(p.kind) && !reached.has(i) ? [i] : []));
}

export interface Spinning {
  /** Volts the motor makes by moving, seen from its own terminals. */
  backVolts: number;
  sign: 1 | -1;
  ohms: number;
}

/** Volts between the cores. The motors share the supply, so one drawing hard leaves less for the rest. */
export function supply(batteries: number, motors: readonly Spinning[]): number {
  let flow = (battery.volts * batteries) / battery.ohms;
  let ease = batteries / battery.ohms;
  for (const m of motors) {
    flow += (m.sign * m.backVolts) / m.ohms;
    ease += 1 / m.ohms;
  }
  return flow / ease;
}
