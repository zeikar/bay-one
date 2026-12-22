import { svg } from './dom';

// Parts as they hang on the shadow board. `a` is the silhouette, which stays painted on the board
// when the part is in use elsewhere; the rest is detail only the chosen part shows.

const W = 96;
const H = 64;
/** Everything but a chassis fits in the middle of its drawing. */
const NARROW = 76;

function frame(half: number): string {
  const c = W / 2;
  const line = `M${c - half} 46H${c + half}V36L${c + 14} 30L${c + 4} 12H${c - 12}L${c - half} 32Z M${c - 12} 12L${c - 14} 46 M${c + 14} 30V46`;
  return `<path class="a line" d="${line}"/>`;
}

function battery(w: number, h: number): string {
  const x = (W - w) / 2;
  const y = 54 - h;
  const bolt = `M${W / 2 + 3} ${y + h * 0.22}l-7 ${h * 0.32}h5l-3 ${h * 0.28}l8 -${h * 0.36}h-5z`;
  return `<path class="a" d="M${x} ${y}h${w * 0.14}v-5h${w * 0.18}v5h${w * 0.36}v-5h${w * 0.18}v5h${w * 0.14}v${h}h-${w}z"/><path class="light" d="${bolt}"/>`;
}

function motor(w: number, h: number): string {
  const x = (W - w - 8) / 2;
  const y = 32 - h / 2;
  const coil = Array.from({ length: 5 }, (_, i) => `<rect class="dark" x="${x + w * (0.24 + i * 0.115)}" y="${y + 3}" width="2" height="${h - 6}"/>`).join('');
  return `<path class="a copper" d="M${x} ${y}h${w}v${h * 0.4}h9v${h * 0.2}h-9v${h * 0.4}h-${w}z"/><rect class="steel" x="${x}" y="${y}" width="${w * 0.18}" height="${h}"/><rect class="steel" x="${x + w * 0.82}" y="${y}" width="${w * 0.18}" height="${h}"/>${coil}`;
}

function wheel(r: number, lugs: number, lug: number): string {
  const c = `${W / 2} 32`;
  const teeth = Array.from({ length: lugs }, (_, i) => `<rect class="a rubber" x="${W / 2 - 2.5}" y="${32 - r - lug}" width="5" height="${lug + 3}" transform="rotate(${(i * 360) / lugs} ${c})"/>`).join('');
  const holes = Array.from({ length: 5 }, (_, i) => `<circle class="rubber" cx="${W / 2}" cy="${32 - r * 0.36}" r="${r * 0.11}" transform="rotate(${i * 72} ${c})"/>`).join('');
  return `${teeth}<circle class="a rubber" cx="${W / 2}" cy="32" r="${r}"/><circle class="yellow" cx="${W / 2}" cy="32" r="${r * 0.58}"/>${holes}`;
}

function fins(count: number, h: number): string {
  const w = count * 7 - 3;
  const x = (W - w) / 2;
  const d = Array.from({ length: count }, (_, i) => `M${x + i * 7} ${50 - h}h4v${h}h-4z`).join('');
  return `<path class="a steel" d="${d}M${x - 5} 49h${w + 10}v6h-${w + 10}z"/>`;
}

const hook = `<path class="a line thin" d="M48 14v18a7 7 0 1 0 14 0"/>`;

export const art = {
  chassis: { light: frame(30), long: frame(42) },
  battery: { small: battery(30, 20), medium: battery(42, 27), large: battery(58, 36) },
  motor: { small: motor(34, 22), medium: motor(46, 30), large: motor(60, 40) },
  wheels: { road: wheel(19, 0, 0), trail: wheel(21, 16, 2.5), mud: wheel(24, 14, 5) },
  heatsink: { none: hook, fins: fins(6, 14), tower: fins(8, 34) },
};

export function draw(part: keyof typeof art, markup: string): SVGSVGElement {
  const drawing = svg(W, H, markup);
  if (part !== 'chassis') drawing.setAttribute('viewBox', `${(W - NARROW) / 2} 0 ${NARROW} ${H}`);
  return drawing;
}
