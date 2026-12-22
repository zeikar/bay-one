import type { Placed } from './blueprint';
import type { Size } from './parts';
import { chassis, loose } from './parts';

// Where parts can go. Positions are in metres from the middle of the axle line: `x` is a part's
// middle, `y` its underside.

const FLOOR = 0.045;
const ROOF = { from: -0.4, to: 0.16, under: 0.92, top: 0.96 };
/** As high as a stack may go, so it still fits through the door. */
const TALLEST = 2;
const SNAP = 0.05;
/** How far from the pointer a part will jump to find a place. */
const REACH = 0.4;
/** Height counts for less than sideways: a part let go above its place drops into it. */
const DROP = 0.5;
const HAIR = 0.001;
/** Every `x` a part can be put at, well past both ends of the longest car. */
const columns = Array.from({ length: 81 }, (_, i) => round((i - 40) * SNAP));

export const sizeOf = (p: Pick<Placed, 'part' | 'size'>): Size => (loose[p.part] as Record<string, Size>)[p.size]!;

/** Half the length of the floor, bumper to bumper. */
export const floorEnd = (frame: keyof typeof chassis): number => chassis[frame].wheelbase / 2 + 0.08;

interface Box {
  left: number;
  right: number;
  bottom: number;
  top: number;
}

function boxOf(p: Placed): Box {
  const { w, h } = sizeOf(p);
  return { left: p.x - w / 2, right: p.x + w / 2, bottom: p.y, top: p.y + h };
}

const overlap = (a: Box, b: Box, by = -HAIR): boolean => a.left < b.right + by && b.left < a.right + by && a.bottom < b.top + by && b.bottom < a.top + by;

const roof: Box = { left: ROOF.from, right: ROOF.to, bottom: ROOF.under, top: ROOF.top };

/** Close enough for heat to pass from one to the other. */
export const touching = (a: Placed, b: Placed): boolean => overlap(boxOf(a), boxOf(b), 0.03);

/** The heights at which something with its middle at `x` would be standing on something. */
function supports(frame: keyof typeof chassis, others: Placed[], x: number): number[] {
  const tops: number[] = [];
  if (Math.abs(x) <= floorEnd(frame) + HAIR) tops.push(FLOOR);
  if (x >= ROOF.from && x <= ROOF.to) tops.push(ROOF.top);
  for (const other of others) {
    const box = boxOf(other);
    if (x >= box.left && x <= box.right) tops.push(box.top);
  }
  return tops;
}

function free(others: Placed[], p: Placed): boolean {
  const box = boxOf(p);
  return box.top <= TALLEST && !overlap(box, roof) && others.every((other) => !overlap(box, boxOf(other)));
}

/** The place nearest to (x, y) where the part can stand, or null when there is none within `reach`. */
export function findPlace(frame: keyof typeof chassis, others: Placed[], part: Pick<Placed, 'part' | 'size'>, x: number, y: number, reach = REACH): Placed | null {
  let best: Placed | null = null;
  let nearest = reach;
  for (const at of columns) {
    if (Math.abs(at - x) >= nearest) continue;
    for (const support of supports(frame, others, at)) {
      const candidate = { part: part.part, size: part.size, x: at, y: round(support) } as Placed;
      const distance = Math.hypot(at - x, (candidate.y - y) * DROP);
      if (distance < nearest && free(others, candidate)) {
        best = candidate;
        nearest = distance;
      }
    }
  }
  return best;
}

/** The next place to one side of where a part stands, staying as near its height as it can. */
export function placeBeside(frame: keyof typeof chassis, others: Placed[], p: Placed, side: -1 | 1): Placed | null {
  const further = columns.filter((x) => (x - p.x) * side > HAIR).sort((a, b) => (a - b) * side);
  for (const x of further) {
    const heights = supports(frame, others, x).map(round).sort((a, b) => Math.abs(a - p.y) - Math.abs(b - p.y));
    const y = heights.find((height) => free(others, { ...p, x, y: height }));
    if (y !== undefined) return { ...p, x, y };
  }
  return null;
}

/** A place for a part nobody has pointed at: as low as possible, then as near the middle. */
export function anyPlace(frame: keyof typeof chassis, others: Placed[], part: Pick<Placed, 'part' | 'size'>): Placed | null {
  const spots: Placed[] = [];
  const steps = Math.floor(floorEnd(frame) / SNAP);
  // A heatsink is no use on its own, so look on top of the motors first.
  if (part.part === 'heatsink') {
    for (const motor of others.filter((o) => o.part === 'motor')) {
      const spot = { ...part, x: motor.x, y: round(boxOf(motor).top) } as Placed;
      if (free(others, spot) && !others.some((o) => o.part === 'heatsink' && touching(o, motor))) return spot;
    }
  }
  for (let i = -steps; i <= steps; i++) {
    const x = round(i * SNAP);
    for (const y of supports(frame, others, x)) {
      const spot = { ...part, x, y: round(y) } as Placed;
      if (free(others, spot)) spots.push(spot);
    }
  }
  return spots.sort((a, b) => a.y - b.y || Math.abs(a.x) - Math.abs(b.x))[0] ?? null;
}

/**
 * Lets everything that has lost its footing drop onto whatever is below it, or move to the nearest
 * place when it can't land there. What stands stays exactly where it is. A part is left off only when
 * the car has no room for it at all.
 */
export function settle(frame: keyof typeof chassis, parts: Placed[]): Placed[] {
  const standing: Placed[] = [];
  const landed = new Map<Placed, Placed>();
  const put = (p: Placed, now: Placed): void => {
    standing.push(now);
    landed.set(p, now);
  };
  const homeless: Placed[] = [];
  for (const p of [...parts].sort((a, b) => a.y - b.y)) {
    const heights = supports(frame, standing, p.x).map(round).filter((y) => y <= p.y + HAIR);
    const y = heights.sort((a, b) => b - a).find((height) => free(standing, { ...p, y: height }));
    if (y === undefined) homeless.push(p);
    else put(p, { ...p, y });
  }
  // Only once the others stand, so none of them loses its place to one of these.
  for (const p of homeless) {
    const place = findPlace(frame, standing, p, p.x, p.y, Infinity);
    if (place) put(p, place);
  }
  // In the order they were given, so the same car is the same blueprint.
  return parts.flatMap((p) => landed.get(p) ?? []);
}

/** Millimetres are enough, and keep the link short. */
function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}
