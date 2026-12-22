// The hill, seen from the side. x = 0 is the garage door.

/** [horizontal metres, slope in degrees at the end of that stretch]. The slope blends between stretches. */
const stretches: [number, number][] = [
  [10, 0],
  [8, 14],
  [14, 14],
  [6, 24],
  [14, 24],
  [5, 4],
  [6, 4],
  [6, 31],
  [16, 31],
  [4, 47],
  [4, 47],
  [4, 0],
  [30, 0],
];

const STEP = 0.25;
const BACK = -7;

/** A ditch across the flat part, and the wooden bridge over it. */
export const bridge = { from: 4.5, to: 7.5, depth: 1.7, maxMass: 195 };
const BANK = 0.5;

export interface HillPoint {
  x: number;
  /** The road, which crosses the ditch on the bridge. */
  y: number;
  /** The ground itself, which doesn't. */
  ground: number;
  /** Radians, uphill positive. */
  slope: number;
  /** Metres of road from the garage door. */
  road: number;
}

function build(): HillPoint[] {
  const points: HillPoint[] = [
    { x: BACK, y: 0, ground: 0, slope: 0, road: BACK },
    { x: 0, y: 0, ground: 0, slope: 0, road: 0 },
  ];
  let x = 0;
  let y = 0;
  let road = 0;
  let from = 0;
  for (const [length, degrees] of stretches) {
    const to = (degrees * Math.PI) / 180;
    const steps = Math.round(length / STEP);
    for (let i = 1; i <= steps; i++) {
      const slope = from + (to - from) * (i / steps);
      const rise = Math.tan(slope) * STEP;
      x += STEP;
      y += rise;
      road += Math.hypot(STEP, rise);
      const intoDitch = Math.min(x - bridge.from, bridge.to - x) / BANK;
      points.push({ x, y, ground: y - bridge.depth * Math.min(1, Math.max(0, intoDitch)), slope, road });
    }
    from = to;
  }
  return points;
}

export const hill = build();

/** Past this the car has made it. */
export const SUMMIT_X = stretches.slice(0, -1).reduce((sum, [length]) => sum + length, 0) + 3;

/** The back wall of the garage. */
export const BACK_X = BACK;

export function hillAt(x: number): Omit<HillPoint, 'ground'> {
  const last = hill[hill.length - 1]!;
  if (x <= 0) return { x, y: 0, slope: 0, road: x };
  if (x >= last.x) return last;
  // hill[1] is x = 0 and every point after it is one STEP further.
  const at = x / STEP;
  const a = hill[1 + Math.floor(at)]!;
  const b = hill[2 + Math.floor(at)] ?? a;
  const t = at - Math.floor(at);
  return { x, y: a.y + (b.y - a.y) * t, slope: b.slope, road: a.road + (b.road - a.road) * t };
}

export const SUMMIT_ROAD = hillAt(SUMMIT_X).road;
