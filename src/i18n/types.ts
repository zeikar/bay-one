import type { Gear, Kind } from '../sim/parts';
import type { Fault } from '../script/lua';
import type { Place } from '../sim/yard';

type Names<K extends string> = Record<K, string>;

/** Every word a player reads. A language missing one of them doesn't typecheck. */
export interface Strings {
  /** The browser tab's title. */
  title: string;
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
  examples: Names<'car' | 'grabber' | 'walker' | 'sweeper' | 'frog' | 'rover'>;
  /** The button that opens the player's own machines, their window, its save button, and that button when the one in the bay is there already. */
  machines: string;
  machinesTitle: string;
  saveThis: string;
  savedAlready: string;
  /** Where they are kept. */
  machinesAbout: string;
  noneSaved: string;
  /** What one is called until the player names it. */
  machineName: (n: number) => string;
  name: string;
  bringOut: (name: string) => string;
  /** Puts the machine in the bay in place of a saved one. */
  replace: string;
  replaceAbout: string;
  remove: string;
  saved: string;
  replaced: string;
  removed: string;
  /** The browser keeps nothing, or no more. */
  notSaved: string;
  broughtOut: string;
  /** When another machine took the place of the one being built. */
  putAside: string;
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
  /** What there is to pick for an eye: which it is, how near things have to be, and that it is on when there are none. */
  number: string;
  near: string;
  whenClear: string;
  /** About an eye that is on when there are none. */
  aboutClear: string;
  battery: string;
  hottest: string;
  degrees: (t: number) => string;
  /** A motor's numbers while it works. */
  reading: (turnsPerMinute: number, amps: number, temp: number) => string;
  /** A piston's: how far out it is, in metres. */
  pushing: (m: number, amps: number, temp: number) => string;
  /** How far off what an eye sees is, or null when there is nothing in its range. */
  seeing: (eye: number, m: number | null, range: number) => string;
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
  code: string;
  codeAbout: string;
  hasCode: string;
  /** How code asks the eyes, given as it is written. */
  codeEyes: (looks: string, range: number) => string;
  codeKeys: (keys: string) => string;
  /** Of a machine without levers. */
  noKeys: string;
  /** Writes the code that drives it as it was just driven, and what to do to get that. */
  writeDown: string;
  writeHint: string;
  /** When it was too long to write all of it down. */
  cutShort: string;
  /** Back from the first run by hand. */
  canWrite: string;
  close: string;
  /** While the code drives it. */
  running: string;
  /** While the machine waits for what runs its code. */
  fetching: string;
  stopCode: string;
  /** Of code that ends without having pressed a key. */
  idle: string;
  /** For code that looks once and is over, so that nothing it could see later matters. */
  once: string;
  noLua: string;
  line: (n: number) => string;
  /** Each is given the key or name that isn't there, or what Lua says. */
  faults: Record<Fault['why'], (what: string) => string>;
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
