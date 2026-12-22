import type { Forces } from '../sim/car';
import type { Report } from '../sim/run';
import { AIR_TEMP } from '../sim/car';
import { el, svg } from './dom';
import { metres, newtons, text } from '../i18n';

function tempChart(r: Report, maxTemp: number): SVGSVGElement {
  const w = 260;
  const h = 78;
  const top = 18;
  // Only up to where it burnt: after that the car is rolling back.
  const until = r.trace.findIndex((s) => s.temps[r.lastBurnt]! >= maxTemp);
  const trace = until < 0 ? r.trace : r.trace.slice(0, until + 1);
  const x0 = Math.min(0, ...trace.map((s) => s.road));
  const x1 = Math.max(1, ...trace.map((s) => s.road));
  const y = (t: number): number => h - ((Math.min(t, maxTemp) - AIR_TEMP) / (maxTemp - AIR_TEMP)) * (h - top);
  const line = trace.map((s) => `${(((s.road - x0) / (x1 - x0)) * w).toFixed(1)},${y(s.temps[r.lastBurnt]!).toFixed(1)}`).join(' ');
  return svg(w, h + 18, `<path class="limit" d="M0 ${top}H${w}"/><text class="hot" x="0" y="12">${text.limit(maxTemp)}</text><polyline class="trace" points="${line}"/><text x="0" y="${h + 16}">${text.fromGarage}</text><text x="${w}" y="${h + 16}" text-anchor="end">${metres(x1)}</text>`);
}

function forceBars(f: Forces): HTMLElement {
  const most = Math.max(f.needed, f.motor, f.grip);
  const row = (key: keyof Forces): Node[] => {
    const bar = el('span', { className: `bar ${key}${f[key] < f.needed ? ' short' : ''}` });
    bar.style.width = `${(f[key] / most) * 100}%`;
    return [el('dt', {}, text.forces[key]), el('dd', {}, el('span', { className: 'rail' }, bar), newtons(f[key]))];
  };
  return el('dl', { className: 'forces' }, ...row('needed'), ...row('motor'), ...row('grip'));
}

/** The repair tag tied to the car: what gave, where, and the evidence. */
export function repairTag(r: Report, maxTemps: number[]): HTMLElement {
  const { title, why } = text.verdict(r);
  const tag = el('section', { className: 'tag' }, el('h1', {}, title), el('p', {}, why));
  tag.setAttribute('role', 'status');
  const before = r.outcome === 'burnt' ? r.burnt - 1 : r.burnt;
  if (before > 0) tag.append(el('p', {}, text.alsoBurnt(before)));
  const lostGrip = r.outcome === 'burnt' && r.wheels === 'spinning';
  if (lostGrip || r.outcome === 'slipped' || r.outcome === 'stalled') tag.append(forceBars(r.forces));
  else if (r.outcome === 'burnt') tag.append(tempChart(r, maxTemps[r.lastBurnt]!));
  return tag;
}
