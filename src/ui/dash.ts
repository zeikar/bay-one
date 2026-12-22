import type { Run } from '../sim/run';
import { AIR_TEMP } from '../sim/car';
import { el } from './dom';
import { metres, percent, text } from '../i18n';

/** The gauges and the pedal, while the car is out. */
export class Dash {
  readonly root = el('section', { className: 'dash' });
  readonly pedal = el('button', { className: 'pedal', type: 'button' }, text.pedal, el('small', {}, text.pedalHint));
  readonly tow = el('button', { className: 'plain', type: 'button' }, text.tow);
  private readonly road = el('output', { className: 'road' });
  private readonly temp = gauge(text.temp);
  private readonly charge = gauge(text.charge);

  constructor() {
    this.root.append(el('div', { className: 'gauges' }, this.road, this.temp.root, this.charge.root), el('div', { className: 'controls' }, this.tow, this.pedal));
  }

  show(run: Run): void {
    const { maxTemp } = run.car.motor;
    this.road.textContent = metres(run.best);
    const heat = (run.temp - AIR_TEMP) / (maxTemp - AIR_TEMP);
    this.temp.set(heat, text.degrees(run.temp), heat > 0.75);
    this.charge.set(run.charge, percent(run.charge), run.charge < 0.2);
  }
}

function gauge(name: string): { root: HTMLElement; set: (share: number, value: string, danger: boolean) => void } {
  const bar = el('span', { className: 'bar' });
  const value = el('b');
  const root = el('div', { className: 'gauge' }, el('span', {}, name), value, el('span', { className: 'rail' }, bar));
  return {
    root,
    set(share, words, danger) {
      bar.style.width = `${Math.min(1, Math.max(0, share)) * 100}%`;
      value.textContent = words;
      root.classList.toggle('danger', danger);
    },
  };
}
