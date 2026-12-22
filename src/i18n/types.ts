import type { Blueprint } from '../sim/blueprint';
import type { Forces } from '../sim/car';
import type { Report } from '../sim/run';

type Names<K extends keyof Blueprint> = Record<Blueprint[K] & string, string>;

/** Every word a player reads. A language missing one of them doesn't typecheck. */
export interface Strings {
  parts: Record<'chassis' | 'battery' | 'motor' | 'gear' | 'wheels' | 'heatsink', string>;
  options: {
    chassis: Names<'chassis'>;
    battery: Names<'battery'>;
    motor: Names<'motor'>;
    wheels: Names<'wheels'>;
    heatsink: Names<'heatsink'>;
  };
  /** The numbers behind the chosen part. */
  spec: Record<'chassis' | 'battery' | 'motor' | 'gear' | 'wheels' | 'heatsink', (b: Blueprint) => string>;
  mount: Names<'mount'> & { label: string };
  gearEnds: { fast: string; strong: string };
  weight: (kg: number) => string;
  start: string;
  pedal: string;
  pedalHint: string;
  tow: string;
  back: string;
  temp: string;
  charge: string;
  degrees: (t: number) => string;
  limit: (t: number) => string;
  fromGarage: string;
  forces: Record<keyof Forces, string>;
  verdict: (r: Report) => { title: string; why: string };
  noWebgl: string;
  badBlueprint: string;
}

export const metres = (m: number): string => `${Math.max(0, Math.floor(m))}m`;
export const percent = (p: number): string => `${Math.ceil(p * 100)}%`;
export const newtons = (n: number): string => `${Math.round(n / 10) * 10}N`;
