import type { Blueprint, Placed } from '../sim/blueprint';
import type { Forces } from '../sim/car';
import type { Report } from '../sim/run';

type Loose = Placed['part'];
type Names<K> = Record<K & string, string>;

/** Every word a player reads. A language missing one of them doesn't typecheck. */
export interface Strings {
  parts: Names<Loose | 'chassis' | 'wheels' | 'gear' | 'wiring'>;
  options: {
    chassis: Names<Blueprint['chassis']>;
    wheels: Names<Blueprint['wheels']>;
    wiring: Names<Blueprint['wiring']>;
  } & { [P in Loose]: Names<Extract<Placed, { part: P }>['size']> };
  /** A loose part by its full name. */
  partName: (p: Pick<Placed, 'part' | 'size'>) => string;
  /** The numbers behind a part, and what it does where it stands. */
  partSpec: (p: Pick<Placed, 'part' | 'size'>) => string;
  partHere: (p: Placed, all: Placed[]) => string;
  chassisSpec: (b: Blueprint) => string;
  wheelsSpec: (b: Blueprint) => string;
  gearSpec: (b: Blueprint) => string;
  howTo: string;
  noPlace: string;
  full: string;
  letGo: string;
  /** Parts the car had no room left for. */
  cameOff: (n: number) => string;
  /** What a screen reader says of the car. */
  carKeys: string;
  remove: string;
  undo: string;
  gearEnds: { fast: string; strong: string };
  weight: (kg: number) => string;
  start: string;
  pedal: string;
  pedalHint: string;
  tow: string;
  back: string;
  temp: (motor: number, motors: number) => string;
  charge: string;
  degrees: (t: number) => string;
  limit: (t: number) => string;
  fromGarage: string;
  forces: Record<keyof Forces, string>;
  /** Added when some motors gave before the end. */
  alsoBurnt: (n: number) => string;
  verdict: (r: Report) => { title: string; why: string };
  noWebgl: string;
  badBlueprint: string;
}

export const metres = (m: number): string => `${Math.max(0, Math.floor(m))}m`;
export const percent = (p: number): string => `${Math.ceil(p * 100)}%`;
export const newtons = (n: number): string => `${Math.round(n / 10) * 10}N`;
