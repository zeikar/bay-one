import type { Gear, Kind } from '../sim/parts';
import type { Place } from '../sim/yard';

type Names<K extends string> = Record<K, string>;

/** Every word a player reads. A language missing one of them doesn't typecheck. */
export interface Strings {
  part: Names<Kind>;
  /** What a part does, in a sentence. */
  about: Names<Kind>;
  cable: string;
  cableFrom: string;
  cableTo: string;
  cableIn: string;
  cableOut: string;
  notWired: string;
  howTo: string;
  /** With a part in hand. */
  putOn: string;
  needsCable: string;
  turnKey: string;
  /** How to empty the hand, by keyboard and by finger. */
  putAwayKey: string;
  putAwayTap: string;
  slideKey: string;
  cantHold: string;
  noRoom: string;
  onlyWay: string;
  full: string;
  examplesTitle: string;
  examples: Names<'car' | 'grabber' | 'walker' | 'sweeper' | 'frog'>;
  metres: (m: number) => string;
  /** Which of the places outside the panel is about. */
  placesTitle: string;
  places: Record<Place, {
    name: string;
    less: string;
    more: string;
    notYet: string;
    /** On doing it: the size, the weight, the lightest before it if any, and the next size when this one is new. */
    done: (m: number, kg: number, before: number | null, next: number | null) => string;
  }>;
  /** Puts the lightest machine that did it back in the bay. */
  takeOut: (kg: number) => string;
  undo: string;
  redo: string;
  clear: string;
  start: string;
  stop: string;
  /** The button that turns it on and off. */
  sound: string;
  turn: string;
  slide: string;
  move: string;
  /** With a part of the machine in hand. */
  putAgain: string;
  leaveIt: string;
  takeOff: string;
  gear: string;
  gears: Names<Gear>;
  /** What the holding gear is for. */
  holds: string;
  reversed: string;
  keys: string;
  stays: string;
  battery: string;
  hottest: string;
  degrees: (t: number) => string;
  /** A motor's numbers while it works. */
  reading: (turnsPerMinute: number, amps: number, temp: number) => string;
  /** A piston's: how far out it is, in metres. */
  pushing: (m: number, amps: number, temp: number) => string;
  /** Before a motor or a piston is picked. */
  watch: string;
  burnt: Names<'locked' | 'stuck' | 'tooHeavy' | 'worked' | 'pistonLocked' | 'piston'>;
  unplugged: string;
  shorted: string;
  lost: string;
  flat: string;
  noBattery: string;
  noLever: string;
  /** In the bay those motors and pistons are also outlined. */
  unfed: string;
  slipped: string;
  /** Short of the distance to beat. */
  flown: (m: number, goal: number) => string;
  /** What a screen reader says of the 3D view. */
  stage: string;
  forwards: string;
  backwards: string;
  noWebgl: string;
  copyLink: string;
  copied: string;
  notCopied: string;
  badBlueprint: string;
}
