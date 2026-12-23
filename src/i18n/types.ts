import type { Gear, Kind } from '../sim/parts';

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
  turnKey: string;
  slideKey: string;
  cantHold: string;
  noRoom: string;
  onlyWay: string;
  full: string;
  examplesTitle: string;
  examples: Names<'car' | 'grabber' | 'walker' | 'sweeper'>;
  undo: string;
  redo: string;
  clear: string;
  start: string;
  stop: string;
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
  /** Before a motor is picked. */
  watch: string;
  burnt: Names<'locked' | 'stuck' | 'tooHeavy' | 'worked'>;
  unplugged: string;
  shorted: string;
  lost: string;
  flat: string;
  noBattery: string;
  noLever: string;
  unfed: string;
  /** What a screen reader says of the 3D view. */
  stage: string;
  forwards: string;
  backwards: string;
  noWebgl: string;
  badBlueprint: string;
}
