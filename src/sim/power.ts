import type { Blueprint } from './blueprint';
import { battery, motor } from './parts';

// A cable has two cores, so one cable is a whole circuit. Power leaves the batteries and goes through
// anything on the way; a lever on the way lets it through, swaps the cores, or cuts it.

export type Position = -1 | 0 | 1;

export interface Feed {
  /** Batteries joined side by side. */
  batteries: number[];
  /** Motors with the pedal down, as it were: 1 forwards, -1 with the cores swapped. */
  motors: { part: number; sign: 1 | -1 }[];
  /** Two levers feed the same place opposite ways. */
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
  const isLever = (i: number): boolean => b.parts[i]!.kind === 'lever';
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

  const feedOf = new Map<number, number>();
  const signs = new Map<number, Position>();
  const depth = new Map<number, number>();
  const feeds: Feed[] = [];
  // Batteries on the same side of a lever are one supply.
  b.parts.forEach((p, i) => p.kind === 'battery' && depth.set(root(i), 0));
  for (const to of ports.values()) {
    const sources = [...to].map(root).filter((n) => depth.has(n));
    for (const n of sources.slice(1)) net[root(n)] = root(sources[0]!);
  }
  depth.clear();
  b.parts.forEach((p, i) => {
    if (p.kind !== 'battery') return;
    const n = root(i);
    if (!feedOf.has(n)) {
      feedOf.set(n, feeds.length);
      feeds.push({ batteries: [], motors: [], shorted: false });
      signs.set(n, 1);
      depth.set(n, 0);
    }
    feeds[feedOf.get(n)!]!.batteries.push(i);
  });

  let edge = [...depth.keys()];
  for (let far = 1; edge.length > 0; far++) {
    const next = new Set<number>();
    for (const [lever, to] of ports) {
      const nets = [...new Set([...to].map(root))];
      const from = nets.find((n) => edge.includes(n));
      if (from === undefined) continue;
      for (const n of nets) {
        if (depth.has(n) && depth.get(n)! < far) continue;
        const sign = ((signs.get(from) ?? 0) * position(lever)) as Position;
        const already = signs.get(n) ?? 0;
        if (sign !== 0 && already !== 0 && (already !== sign || feedOf.get(n) !== feedOf.get(from))) {
          feeds[feedOf.get(from)!]!.shorted = true;
          feeds[feedOf.get(n)!]!.shorted = true;
        } else if (already === 0) {
          signs.set(n, (sign + 0) as Position);
          feedOf.set(n, feedOf.get(from)!);
        }
        depth.set(n, far);
        next.add(n);
      }
    }
    edge = [...next];
  }

  const braked = new Set<number>();
  b.parts.forEach((p, i) => {
    if (p.kind !== 'motor') return;
    const n = root(i);
    const sign = signs.get(n);
    if (sign === undefined) return;
    if (sign === 0) braked.add(i);
    else feeds[feedOf.get(n)!]!.motors.push({ part: i, sign });
  });
  return { feeds, braked };
}

export interface Spinning {
  /** Volts the motor makes by turning, seen from its own terminals. */
  backVolts: number;
  sign: 1 | -1;
}

/** Amps through each motor and out of the batteries. The motors share the supply, so one drawing hard leaves less for the rest. */
export function share(batteries: number, motors: readonly Spinning[]): { amps: number[]; total: number } {
  if (batteries === 0) return { amps: motors.map(() => 0), total: 0 };
  let flow = (battery.volts * batteries) / battery.ohms;
  let ease = batteries / battery.ohms;
  for (const m of motors) {
    flow += (m.sign * m.backVolts) / motor.ohms;
    ease += 1 / motor.ohms;
  }
  const volts = flow / ease;
  const amps = motors.map((m) => (m.sign * volts - m.backVolts) / motor.ohms);
  return { amps, total: motors.reduce((sum, m, i) => sum + m.sign * amps[i]!, 0) };
}
