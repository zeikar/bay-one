import type { Blueprint, Placed } from '../sim/blueprint';
import { buildCar } from '../sim/car';
import { bridge } from '../sim/hill';
import { anyPlace, findPlace, placeBeside, settle, sizeOf } from '../sim/layout';
import { gear } from '../sim/parts';
import type { Stage } from '../view/stage';
import { others as otherLanguages, switchTo, text } from '../i18n';
import { art, draw } from './art';
import { el } from './dom';

type Kind = Pick<Placed, 'part' | 'size'>;
type Setting = 'chassis' | 'wheels' | 'wiring';

/** A press becomes a drag once it has moved this far. */
const DRAG_PIXELS = 6;
/** A finger hides what it holds, so the part is held above it. */
const FINGER_PIXELS = 48;

interface Drag {
  kind: Kind;
  /** Everything on the car but the part in hand. */
  rest: Placed[];
  /** Where it was lifted from, when it was on the car. */
  from: Placed | null;
  place: Placed | null;
  /** From the pointer to the part's middle, so it doesn't jump when picked up by an edge. */
  grip: { x: number; y: number };
}

/** The tool board and the car above it: where a car gets built. */
export class Board {
  readonly root = el('section', { className: 'board' });
  readonly start = el('button', { className: 'go', type: 'button' }, text.start);
  private readonly weight = el('p', { className: 'weight' });
  private readonly note = el('p', { className: 'note' });
  private readonly remove = el('button', { className: 'plain', type: 'button' }, text.remove);
  private readonly undo = el('button', { className: 'plain', type: 'button' }, text.undo);
  private readonly refreshers: (() => void)[] = [];
  private readonly past: Blueprint[] = [];
  private drag: Drag | null = null;
  private selected: Placed | null = null;
  /** Forgets the pointer being followed, when there is one. */
  private letGo: (() => void) | null = null;
  private sliding = false;

  constructor(
    private blueprint: Blueprint,
    private readonly stage: Stage,
    private readonly canvas: HTMLCanvasElement,
    private readonly onChange: (b: Blueprint) => void,
  ) {
    this.note.setAttribute('role', 'status');
    const groups = el(
      'div',
      { className: 'groups' },
      this.settingGroup('chassis', text.chassisSpec),
      this.settingGroup('wheels', text.wheelsSpec),
      this.gearGroup(),
      this.shelf('battery', this.wiringSwitch()),
      this.shelf('motor'),
      this.shelf('heatsink'),
    );
    const languages = otherLanguages.map(({ id, name }) => {
      const button = el('button', { type: 'button', lang: id }, name);
      button.addEventListener('click', () => switchTo(id));
      return button;
    });
    const credit = el('p', { lang: 'en' }, 'Made by ', el('a', { href: 'https://zeikar.dev/' }, 'Singular Gadget Lab'));
    this.root.append(
      el('div', { className: 'above' }, el('div', { className: 'hand' }, this.note, this.remove, this.undo), el('div', { className: 'out' }, this.weight, this.start)),
      groups,
      el('footer', {}, credit, ...languages),
    );
    // They come and go, so a click leaves the focus where it was.
    for (const button of [this.remove, this.undo]) button.addEventListener('mousedown', (e) => e.preventDefault());
    this.remove.addEventListener('click', () => {
      const byKey = document.activeElement === this.remove;
      this.takeOff();
      if (byKey) this.undo.focus();
    });
    this.undo.addEventListener('click', () => {
      const byKey = document.activeElement === this.undo;
      this.goBack();
      if (byKey && this.undo.hidden) this.canvas.focus();
    });
    this.liftFromCar();
    this.pickByKey();
    addEventListener('keydown', (e) => {
      if (this.root.inert) return;
      if (e.key === 'Escape') this.cancel();
      else if ((e.key === 'Delete' || e.key === 'Backspace') && this.selected) this.takeOff();
      else if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey) && !e.shiftKey) {
        e.preventDefault();
        this.goBack();
      }
    });
    this.refresh();
    this.select(null);
  }

  /** Puts the hand down before the car leaves. */
  cancel(): void {
    this.putDown();
    this.select(null);
    this.stage.showCar(this.blueprint);
  }

  private putDown(): void {
    this.letGo?.();
    this.drag = null;
    this.stage.hold(null);
    this.root.classList.remove('holding');
  }

  /** `added` says the last part was just put on by hand, to be pointed out. */
  private set(change: Partial<Blueprint>, added = false): void {
    this.sliding = false;
    this.past.push(this.blueprint);
    const next = { ...this.blueprint, ...change };
    const parts = settle(next.chassis, next.parts);
    this.show({ ...next, parts });
    const lost = next.parts.length - parts.length;
    if (lost > 0) this.say(text.cameOff(lost));
    else if (added) {
      this.select(parts.at(-1)!);
      this.stage.land(parts.length - 1);
    }
  }

  private goBack(): void {
    if (this.drag) return;
    this.sliding = false;
    const before = this.past.pop();
    if (before) this.show(before);
  }

  private show(b: Blueprint): void {
    this.putDown();
    this.blueprint = b;
    this.onChange(b);
    this.select(null);
    this.refresh();
  }

  private refresh(): void {
    for (const refresh of this.refreshers) refresh();
    const { totalMass } = buildCar(this.blueprint);
    this.weight.textContent = text.weight(totalMass);
    this.weight.classList.toggle('over', totalMass > bridge.maxMass);
    this.undo.hidden = this.past.length === 0;
  }

  private select(p: Placed | null): void {
    this.selected = p;
    this.stage.mark(p);
    this.remove.hidden = p === null;
    this.say(p ? this.describe(p) : text.howTo);
  }

  private say(words: string): void {
    if (this.note.textContent !== words) this.note.textContent = words;
  }

  private describe(p: Placed): string {
    return `${text.partName(p)}: ${text.partSpec(p)}. ${text.partHere(p, this.blueprint.parts)}`.trim();
  }

  private takeOff(): void {
    if (this.selected) this.set({ parts: this.blueprint.parts.filter((p) => p !== this.selected) });
  }

  // Dragging

  private lift(kind: Kind, from: Placed | null, grip = { x: 0, y: 0 }): void {
    this.select(null);
    const rest = this.blueprint.parts.filter((p) => p !== from);
    this.drag = { kind, rest, from, place: null, grip };
    this.root.classList.add('holding');
    // What stood on it stays up until it is put down somewhere else.
    if (from) this.stage.showCar({ ...this.blueprint, parts: rest });
    this.stage.seeThroughWheels(true);
  }

  private carry(e: PointerEvent): void {
    const { drag } = this;
    const at = this.stage.toCar(e.clientX, e.clientY - (e.pointerType === 'touch' ? FINGER_PIXELS : 0));
    if (!drag || !at) return;
    const middle = at.x + drag.grip.x;
    const underside = at.y + drag.grip.y - sizeOf(drag.kind).h / 2;
    drag.place = findPlace(this.blueprint.chassis, drag.rest, drag.kind, middle, underside);
    const { x, y } = drag.place ?? { x: middle, y: underside };
    this.stage.hold(drag.kind, x, y, drag.place !== null);
    if (drag.place) this.say(`${text.partName(drag.kind)}: ${text.partSpec(drag.kind)}. ${text.partHere(drag.place, drag.rest)}`.trim());
    else this.say(drag.from ? text.letGo : text.noPlace);
  }

  private drop(): void {
    const { drag } = this;
    if (!drag) return;
    this.putDown();
    const same = drag.place && drag.from && drag.place.x === drag.from.x && drag.place.y === drag.from.y;
    if (same || (!drag.place && !drag.from)) {
      this.stage.showCar(this.blueprint);
      this.select(same ? drag.from : null);
      return;
    }
    this.set({ parts: drag.place ? [...drag.rest, drag.place] : drag.rest }, drag.place !== null);
  }

  /** Follows one pointer from its press until it lets go, wherever it goes: a quick one leaves the button at once. */
  private follow(e: PointerEvent, begin: () => void): void {
    this.letGo?.();
    const start = { x: e.clientX, y: e.clientY };
    let dragging = false;
    const move = (m: PointerEvent): void => {
      if (m.pointerId !== e.pointerId) return;
      if (!dragging) {
        if (Math.hypot(m.clientX - start.x, m.clientY - start.y) < DRAG_PIXELS) return;
        dragging = true;
        begin();
      }
      this.carry(m);
    };
    const end = (u: PointerEvent): void => {
      if (u.pointerId !== e.pointerId) return;
      this.letGo?.();
      if (!dragging) return;
      if (u.type === 'pointercancel') this.cancel();
      else {
        this.drop();
        // The click that may follow a drag isn't one.
        const swallow = (c: Event): void => c.stopPropagation();
        addEventListener('click', swallow, true);
        setTimeout(() => removeEventListener('click', swallow, true));
      }
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
    this.letGo = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      this.letGo = null;
    };
  }

  /** The car without a pointer: arrows pick a part, and with Shift they move it. */
  private pickByKey(): void {
    const { canvas } = this;
    canvas.tabIndex = 0;
    canvas.removeAttribute('aria-hidden');
    canvas.setAttribute('role', 'application');
    canvas.setAttribute('aria-label', text.carKeys);
    canvas.addEventListener('keydown', (e) => {
      const side = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
      if (side === 0 || this.root.inert || this.drag) return;
      e.preventDefault();
      const { chassis, parts } = this.blueprint;
      const { selected } = this;
      if (e.shiftKey && selected) {
        const rest = parts.filter((p) => p !== selected);
        const place = placeBeside(chassis, rest, selected, side);
        if (place) this.set({ parts: [...rest, place] }, true);
        return;
      }
      const row = [...parts].sort((a, b) => a.x - b.x || a.y - b.y);
      const from = selected ? row.indexOf(selected) : side > 0 ? -1 : row.length;
      const next = row[from + side];
      if (next) this.select(next);
    });
  }

  private liftFromCar(): void {
    const under = (e: PointerEvent): Placed | null => {
      const at = this.stage.toCar(e.clientX, e.clientY);
      if (!at) return null;
      // A fingertip is wider than a small motor.
      const slack = e.pointerType === 'touch' ? 0.08 : 0.02;
      const hit = this.blueprint.parts.filter((p) => {
        const { w, h } = sizeOf(p);
        return Math.abs(at.x - p.x) < w / 2 + slack && at.y > p.y - slack && at.y < p.y + h + slack;
      });
      return hit[0] ?? null;
    };
    // Focus is for the keyboard: a click would leave the ring around the window once a key is pressed.
    this.canvas.addEventListener('mousedown', (e) => e.preventDefault());
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.root.inert || this.drag || e.button !== 0) return;
      const p = under(e);
      this.select(p);
      const at = this.stage.toCar(e.clientX, e.clientY);
      if (p && at) this.follow(e, () => this.lift(p, p, { x: p.x - at.x, y: p.y + sizeOf(p).h / 2 - at.y }));
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.drag) this.canvas.style.cursor = !this.root.inert && under(e) ? 'grab' : '';
    });
  }

  // The board itself

  private shelf(part: Placed['part'], ...extra: Node[]): HTMLElement {
    const names = text.options[part] as Record<string, string>;
    const items = Object.entries(art[part]).map(([size, markup]) => {
      const kind = { part, size } as Kind;
      const button = el('button', { className: 'part loose', type: 'button', title: `${text.partName(kind)}, ${text.partSpec(kind)}` }, draw(part, markup), el('span', {}, names[size]!));
      // Keeps the focus where it was, so Enter still raises the shutter after a drag.
      button.addEventListener('mousedown', (e) => e.preventDefault());
      button.addEventListener('pointerdown', (e) => {
        if (!this.drag && e.button === 0) this.follow(e, () => this.lift(kind, null));
      });
      // Without dragging, it goes wherever there is room.
      button.addEventListener('click', () => {
        const place = anyPlace(this.blueprint.chassis, this.blueprint.parts, kind);
        if (!place) {
          this.say(text.full);
          return;
        }
        this.set({ parts: [...this.blueprint.parts, place] }, true);
      });
      return button;
    });
    const group = el('div', { className: `group ${part}` }, el('h2', {}, text.parts[part]), el('div', { className: 'options' }, ...items), ...extra);
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', text.parts[part]);
    return group;
  }

  private radio<S extends Setting>(setting: S, id: string): HTMLInputElement {
    const input = el('input', { type: 'radio', name: setting });
    this.refreshers.push(() => (input.checked = this.blueprint[setting] === id));
    input.addEventListener('change', () => this.set({ [setting]: id }));
    return input;
  }

  private specLine(write: (b: Blueprint) => string): HTMLElement {
    const line = el('p', { className: 'spec' });
    this.refreshers.push(() => (line.textContent = write(this.blueprint)));
    return line;
  }

  private settingGroup(part: 'chassis' | 'wheels', spec: (b: Blueprint) => string): HTMLElement {
    const names = text.options[part] as Record<string, string>;
    const options = Object.entries(art[part]).map(([id, markup]) =>
      el('label', { className: 'part', title: names[id]! }, this.radio(part, id), draw(part, markup), el('span', {}, names[id]!)),
    );
    return el('fieldset', { className: `group ${part}` }, el('legend', {}, text.parts[part]), el('div', { className: 'options' }, ...options), this.specLine(spec));
  }

  /** Only matters, and only shows, with more than one battery. */
  private wiringSwitch(): HTMLElement {
    const options = (['parallel', 'series'] as const).map((id) => el('label', {}, this.radio('wiring', id), el('span', {}, text.options.wiring[id])));
    const group = el('div', { className: 'switch' }, ...options);
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', text.parts.wiring);
    this.refreshers.push(() => (group.inert = this.blueprint.parts.filter((p) => p.part === 'battery').length < 2));
    return group;
  }

  private gearGroup(): HTMLElement {
    const slider = el('input', { type: 'range', min: `${gear.min}`, max: `${gear.max}`, step: `${gear.step}` });
    slider.setAttribute('aria-label', text.parts.gear);
    this.refreshers.push(() => {
      slider.value = `${this.blueprint.gear}`;
      slider.setAttribute('aria-valuetext', text.gearSpec(this.blueprint));
    });
    // One slide is one step to undo, however many notches it passes.
    slider.addEventListener('input', () => {
      if (!this.sliding) this.past.push(this.blueprint);
      this.sliding = true;
      this.show({ ...this.blueprint, gear: slider.valueAsNumber });
    });
    for (const type of ['change', 'pointerdown']) slider.addEventListener(type, () => (this.sliding = false));
    const ends = el('div', { className: 'ends' }, el('span', {}, text.gearEnds.fast), el('span', {}, text.gearEnds.strong));
    return el('fieldset', { className: 'group gear' }, el('legend', {}, text.parts.gear), slider, ends, this.specLine(text.gearSpec));
  }
}
