import type { Blueprint } from './blueprint';

/** The machine without one part, and without the cables that were plugged into it. */
export function takeOff(b: Blueprint, part: number): Blueprint {
  const move = (n: number): number => (n > part ? n - 1 : n);
  return {
    ...b,
    parts: b.parts.filter((_, i) => i !== part),
    cables: b.cables.filter((c) => !c.includes(part)).map(([i, j]) => [move(i), move(j)]),
  };
}

/** The machine with other code, or with none. */
export function recode({ code: _, ...b }: Blueprint, code: string): Blueprint {
  return code === '' ? b : { ...b, code };
}

/** Joins two parts with a cable, or takes out the one that joins them already. */
export function plug(b: Blueprint, i: number, j: number): Blueprint {
  const pair: [number, number] = [Math.min(i, j), Math.max(i, j)];
  const rest = b.cables.filter((c) => c.join() !== pair.join());
  return { ...b, cables: rest.length < b.cables.length ? rest : [...b.cables, pair] };
}
