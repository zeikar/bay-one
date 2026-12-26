import type { Blueprint, Placed } from './sim/blueprint';
import { keyPairs, parseBlueprint } from './sim/blueprint';
import type { Gear, Kind } from './sim/parts';

// A machine in letters a chat app leaves alone: five for each part, three for each cable, its code if it has any, and
// the way it is written, which comes last so that a link cut short can't be read as a smaller machine.

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const VERSION = '3';
/** Links are out there, so these only ever grow at the end. An eye has one place for each distance it can go by, for there is no room for that among its choices. */
const KINDS: Kind[] = ['block', 'beam', 'plate', 'axle', 'wheel', 'motor', 'battery', 'lever', 'piston', 'eye', 'eye', 'eye'];
const GEARS: Gear[] = ['fast', 'middle', 'strong', 'holding'];
/** The middle of the bay, so that no cell is below 0. */
const MIDDLE = 32;

const write = (n: number, letters: number): string => Array.from({ length: letters }, (_, i) => LETTERS[(n >> (6 * i)) & 63]).join('');

/** Every number written in so many letters, or null when some letter isn't ours. */
function read(words: string, letters: number): number[] | null {
  if (words.length % letters !== 0) return null;
  const digits = [...words].map((c) => LETTERS.indexOf(c));
  if (digits.includes(-1)) return null;
  return Array.from({ length: words.length / letters }, (_, i) => digits.slice(i * letters, (i + 1) * letters).reduce((sum, d, k) => sum + (d << (6 * k)), 0));
}

function choices(p: Placed): number {
  if (p.kind === 'motor') return GEARS.indexOf(p.gear ?? 'middle') * 2 + Number(p.reversed ?? false);
  if (p.kind === 'piston') return Number(p.reversed ?? false);
  if (p.kind === 'lever') return (p.keys ?? 0) * 2 + Number(p.stays ?? false);
  if (p.kind === 'eye') return (p.number ?? 0) * 2 + Number(p.clear ?? false);
  return 0;
}

const pack = (p: Placed): number =>
  (p.at[0] + MIDDLE) | ((p.at[2] + MIDDLE) << 6) | (p.at[1] << 12) | (p.turn << 17) | (choices(p) << 22) | ((KINDS.indexOf(p.kind) + (p.near ?? 0)) << 25);

function unpack(n: number): object {
  const bits = (from: number, count: number): number => (n >> from) & ((1 << count) - 1);
  const [kind, choice, second] = [KINDS[bits(25, 5)], bits(23, 2), bits(22, 1) === 1];
  const own = kind === 'motor' ? { gear: GEARS[choice], reversed: second } : kind === 'piston' ? { reversed: second } : kind === 'lever' ? { keys: choice % keyPairs.length, stays: second } : kind === 'eye' ? { number: choice, near: bits(25, 5) - KINDS.indexOf('eye'), clear: second } : {};
  return { kind, at: [bits(0, 6) - MIDDLE, bits(12, 5), bits(6, 6) - MIDDLE], turn: bits(17, 5), ...own };
}

/** Goes before the code, so that its own first letter can't be taken for the version in a link cut short. */
const CODE = 'L';

/** Three bytes in four letters. */
function writeCode(code: string): string {
  const bytes = [...new TextEncoder().encode(code)];
  return Array.from({ length: Math.ceil(bytes.length / 3) }, (_, i) => {
    const some = bytes.slice(i * 3, i * 3 + 3);
    return write(some.reduce((sum, b, k) => sum | (b << (8 * k)), 0), some.length + 1);
  }).join('');
}

function readCode(words: string): string | null {
  const bytes: number[] = [];
  for (let i = 0; i < words.length; i += 4) {
    const some = words.slice(i, i + 4);
    const n = read(some, some.length)?.[0];
    if (n === undefined) return null;
    for (let k = 0; k < some.length - 1; k++) bytes.push((n >> (8 * k)) & 255);
  }
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(new Uint8Array(bytes));
  } catch {
    return null;
  }
}

/** What comes after the # in a link to this machine. */
export const toLink = (b: Blueprint): string =>
  [b.parts.map((p) => write(pack(p), 5)).join(''), b.cables.map(([from, to]) => write(from | (to << 9), 3)).join(''), ...(b.code ? [CODE + writeCode(b.code)] : []), VERSION].join('.');

/** The machine in a link, also in one from when they held the whole blueprint. */
export function fromLink(hash: string): Blueprint | null {
  const [parts, cables, ...rest] = hash.split('.');
  const written = rest.length === 2 && rest[0]!.startsWith(CODE) ? readCode(rest[0]!.slice(CODE.length)) : '';
  if (rest.at(-1) === VERSION && (rest.length === 1 || written)) {
    const [all, joined] = [read(parts!, 5), read(cables!, 3)];
    return all && joined && parseBlueprint(JSON.stringify({ v: 3, parts: all.map(unpack), cables: joined.map((n) => [n & 511, n >> 9]), ...(written ? { code: written } : {}) }));
  }
  try {
    return parseBlueprint(decodeURIComponent(hash));
  } catch {
    return null; // Not percent-encoding we wrote.
  }
}
