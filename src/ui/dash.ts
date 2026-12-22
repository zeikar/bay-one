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
  private readonly gauges = el('div', { className: 'gauges' });
  private temps: ReturnType<typeof gauge>[] = [];
  private readonly charge = gauge(text.charge);

  constructor() {
    this.root.append(this.gauges, el('div', { className: 'controls' }, this.tow, this.pedal));
  }

  /** One temperature for each motor on this car. */
  prepare(run: Run): void {
    const count = run.temps.length;
    this.temps = run.temps.map((_, i) => gauge(text.temp(i + 1, count)));
    this.gauges.replaceChildren(this.road, ...this.temps.map((t) => t.root), this.charge.root);
    this.gauges.classList.toggle('many', count > 3);
    this.show(run);
  }

  show(run: Run): void {
    this.road.textContent = metres(run.best);
    this.temps.forEach((show, i) => {
      const { maxTemp } = run.car.motors[i]!;
      const heat = (run.temps[i]! - AIR_TEMP) / (maxTemp - AIR_TEMP);
      show.set(run.burnt[i] ? 1 : heat, text.degrees(run.temps[i]!), run.burnt[i]! || heat > 0.75);
    });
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
