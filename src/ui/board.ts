import type { Blueprint } from '../sim/blueprint';
import { buildCar } from '../sim/car';
import { bridge } from '../sim/hill';
import { gear } from '../sim/parts';
import { art, draw } from './art';
import { el } from './dom';
import { others, switchTo, text } from '../i18n';

type Choice = keyof typeof art;

/** The tool board: every part has a place painted on it, and the ones in use are in colour. */
export class Board {
  readonly root = el('section', { className: 'board' });
  readonly start = el('button', { className: 'go', type: 'button' }, text.start);
  private readonly weight = el('p', { className: 'weight' });
  private readonly specs: [HTMLElement, (b: Blueprint) => string][] = [];

  constructor(
    private blueprint: Blueprint,
    private readonly onChange: (b: Blueprint) => void,
  ) {
    const groups = el(
      'div',
      { className: 'groups' },
      this.partGroup('chassis'),
      this.partGroup('battery', this.mountSwitch()),
      this.partGroup('motor'),
      this.gearGroup(),
      this.partGroup('wheels'),
      this.partGroup('heatsink'),
    );
    const languages = others.map(({ id, name }) => {
      const button = el('button', { type: 'button', lang: id }, name);
      button.addEventListener('click', () => switchTo(id));
      return button;
    });
    const credit = el('p', {}, 'Made by ', el('a', { href: 'https://zeikar.dev/' }, 'Singular Gadget Lab'));
    credit.lang = 'en';
    this.root.append(el('div', { className: 'above' }, this.weight, this.start), groups, el('footer', {}, credit, ...languages));
    this.refresh();
  }

  private set(change: Partial<Blueprint>): void {
    this.blueprint = { ...this.blueprint, ...change };
    this.refresh();
    this.onChange(this.blueprint);
  }

  private refresh(): void {
    for (const [line, write] of this.specs) line.textContent = write(this.blueprint);
    const { totalMass } = buildCar(this.blueprint);
    this.weight.textContent = text.weight(totalMass);
    this.weight.classList.toggle('over', totalMass > bridge.maxMass);
  }

  private specLine(part: keyof typeof text.spec): HTMLElement {
    const line = el('p', { className: 'spec' });
    this.specs.push([line, text.spec[part]]);
    return line;
  }

  private partGroup<P extends Choice>(part: P, ...extra: Node[]): HTMLElement {
    const names = text.options[part] as Record<string, string>;
    const options = Object.entries(art[part]).map(([id, markup]) => {
      const input = el('input', { type: 'radio', name: part, checked: this.blueprint[part] === id });
      input.addEventListener('change', () => this.set({ [part]: id }));
      return el('label', { className: 'part', title: names[id]! }, input, draw(part, markup), el('span', {}, names[id]!));
    });
    return el('fieldset', { className: `group ${part}` }, el('legend', {}, text.parts[part]), this.specLine(part), el('div', { className: 'options' }, ...options), ...extra);
  }

  private mountSwitch(): HTMLElement {
    const options = (['rear', 'middle', 'front'] as const).map((id) => {
      const input = el('input', { type: 'radio', name: 'mount', checked: this.blueprint.mount === id });
      input.addEventListener('change', () => this.set({ mount: id }));
      return el('label', {}, input, el('span', {}, text.mount[id]));
    });
    const group = el('div', { className: 'mount' }, ...options);
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', text.mount.label);
    return group;
  }

  private gearGroup(): HTMLElement {
    const slider = el('input', { type: 'range', min: `${gear.min}`, max: `${gear.max}`, step: `${gear.step}` });
    slider.value = `${this.blueprint.gear}`;
    slider.setAttribute('aria-label', text.parts.gear);
    const describe = (): void => slider.setAttribute('aria-valuetext', text.spec.gear(this.blueprint));
    slider.addEventListener('input', () => {
      this.set({ gear: slider.valueAsNumber });
      describe();
    });
    describe();
    const ends = el('div', { className: 'ends' }, el('span', {}, text.gearEnds.fast), el('span', {}, text.gearEnds.strong));
    return el('fieldset', { className: 'group gear' }, el('legend', {}, text.parts.gear), this.specLine('gear'), slider, ends);
  }
}
