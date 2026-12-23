import type { Blueprint, Placed } from '../sim/blueprint';
import { keyPairs, MOST_CABLES, MOST_PARTS, nothing } from '../sim/blueprint';
import type { Spot, Way } from '../sim/build';
import { openFaces, waysFor, waysToPlace } from '../sim/build';
import type { Gear, Kind } from '../sim/parts';
import { gears, kinds, parts } from '../sim/parts';
import * as examples from '../examples';
import { others as otherLanguages, switchTo, text } from '../i18n';
import type { Stage } from '../view/stage';
import { el, isTap, svg } from './dom';

type Hand = Kind | 'cable';

/** Whether it can be held by more than one of its cells on the same side. */
const slides = (kind: Kind): boolean => kind !== 'wheel' && parts[kind].cells.length > 1;

/** A finger hides what it holds, so the part is held above it. */
const FINGER_PIXELS = 56;

/** Where a machine gets built: the shelf of parts, and the machine on its stand. */
export class Bench {
  readonly root = el('section', { className: 'bench' });
  readonly start = el('button', { className: 'go', type: 'button' }, text.start);
  private readonly note = el('p', { className: 'note' });
  private readonly options = el('div', { className: 'details' });
  private readonly undoButton = el('button', { className: 'plain', type: 'button' }, text.undo);
  private readonly shelf = new Map<Hand, HTMLButtonElement>();
  private readonly past: Blueprint[] = [];
  private hand: Hand | null = null;
  /** Which of the ways round to try, and how far along to slide it, counted by pressing R and T. */
  private way = 0;
  private slide = 0;
  private spot: Spot | null = null;
  private selected: number | null = null;
  /** The part put on last can still be turned where it is. */
  private latest: Way | null = null;
  /** Where the arrow keys were last. */
  private lastSpot: Spot | null = null;
  private lastPart: number | null = null;
  private cableFrom: number | null = null;

  constructor(
    private blueprint: Blueprint,
    private readonly stage: Stage,
    private readonly canvas: HTMLCanvasElement,
    private readonly onChange: (b: Blueprint) => void,
    /** Before the page reloads. */
    private readonly onLeave: () => void,
  ) {
    this.note.setAttribute('role', 'status');
    const clear = el('button', { className: 'plain', type: 'button' }, text.clear);
    clear.addEventListener('click', () => this.set(nothing));
    this.undoButton.addEventListener('click', () => this.undo());
    // A click leaves the focus where it was: these come and go, and Enter is for the power.
    for (const b of [clear, this.undoButton]) b.addEventListener('mousedown', (e) => e.preventDefault());

    const samples = (['car', 'walker', 'sweeper'] as const).map((id) => {
      const b = el('button', { type: 'button' }, text.examples[id]);
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', () => {
        this.set(examples[id]);
        this.stage.goHome();
      });
      return b;
    });
    const languages = otherLanguages.map(({ id, name }) => {
      const b = el('button', { type: 'button', lang: id }, name);
      b.addEventListener('click', () => {
        this.onLeave();
        switchTo(id);
      });
      return b;
    });
    this.root.append(
      el('div', { className: 'samples' }, el('h2', {}, text.examplesTitle), ...samples),
      el('div', { className: 'edits' }, this.undoButton, clear),
      el('div', { className: 'board' },
        el('div', { className: 'above' }, el('div', { className: 'hint' }, this.options, this.note), this.start),
        el('div', { className: 'shelf' }, ...kinds.map((k) => this.item(k)), this.item('cable')),
        el('footer', {}, el('p', { lang: 'en' }, 'Made by ', el('a', { href: 'https://zeikar.dev/' }, 'Singular Gadget Lab')), ...languages),
      ),
    );
    this.listen();
    this.refresh();
    this.select(null);
  }

  /** Puts everything down before the machine leaves. */
  leave(): void {
    this.take(null);
  }

  get board(): HTMLElement {
    return this.root.querySelector<HTMLElement>('.board')!;
  }

  say(words: string): void {
    if (this.note.textContent !== words) this.note.textContent = words;
  }

  private item(hand: Hand): HTMLButtonElement {
    const picture = hand === 'cable'
      ? svg(88, 88, '<path d="M16 60C10 26 74 20 70 44S26 74 74 62" fill="none" stroke="#1b1c1b" stroke-width="7" stroke-linecap="round"/><path d="M16 60v9M74 62l9 3" stroke="#6d7672" stroke-width="10" stroke-linecap="round"/>')
      : el('img', { src: this.stage.pictures[hand], alt: '', width: 88, height: 88, draggable: false });
    const name = hand === 'cable' ? text.cable : text.part[hand];
    const b = el('button', { type: 'button', className: `item ${hand}`, title: hand === 'cable' ? text.cableFrom : text.about[hand] }, picture, el('span', {}, name));
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', () => this.take(this.hand === hand ? null : hand));
    if (hand !== 'cable') b.addEventListener('pointerdown', (e) => this.dragOff(e, hand));
    this.shelf.set(hand, b);
    return b;
  }

  /** Dragging a part from the shelf puts it on where it is let go. */
  private dragOff(e: PointerEvent, kind: Kind): void {
    if (e.button !== 0) return;
    const start = { x: e.clientX, y: e.clientY };
    let dragging = false;
    const lifted = (m: PointerEvent): number => m.clientY - (m.pointerType === 'touch' ? FINGER_PIXELS : 0);
    const move = (m: PointerEvent): void => {
      if (m.pointerId !== e.pointerId) return;
      if (!dragging && isTap(start, m)) return;
      // A finger going sideways scrolls the shelf, and must not empty the hand.
      if (!dragging && m.pointerType === 'touch' && start.y - m.clientY <= Math.abs(m.clientX - start.x)) return;
      if (!dragging) this.take(kind);
      dragging = true;
      this.point(this.overBoard(m) ? null : this.stage.spotAt(this.blueprint.parts, m.clientX, lifted(m)));
    };
    const end = (u: PointerEvent): void => {
      if (u.pointerId !== e.pointerId) return;
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      if (!dragging) return;
      // Something else may have emptied the hand meanwhile, like raising the power.
      if (u.type === 'pointerup' && this.hand === kind && !this.root.inert) this.putOn();
      this.take(null, true);
      // The click that may follow a drag isn't one.
      const swallow = (c: Event): void => c.stopPropagation();
      addEventListener('click', swallow, true);
      setTimeout(() => removeEventListener('click', swallow, true));
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
  }

  private overBoard(e: PointerEvent): boolean {
    return e.clientY > this.board.getBoundingClientRect().top + 60;
  }

  private listen(): void {
    const { canvas } = this;
    canvas.tabIndex = 0;
    canvas.removeAttribute('aria-hidden');
    canvas.setAttribute('role', 'application');
    canvas.setAttribute('aria-label', text.stage);
    // Focus is for the keyboard: a click would leave the ring around the window once a key is pressed.
    canvas.addEventListener('mousedown', (e) => e.preventDefault());

    let press: { id: number; x: number; y: number } | null = null;
    canvas.addEventListener('pointerdown', (e) => {
      // A second finger is a pinch, not a tap.
      press = press || e.button !== 0 ? null : { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    canvas.addEventListener('pointercancel', () => (press = null));
    canvas.addEventListener('pointerup', (e) => {
      const tapped = press?.id === e.pointerId && isTap(press, e);
      press = null;
      if (tapped && !this.root.inert) this.click(this.stage.spotAt(this.blueprint.parts, e.clientX, e.clientY));
    });
    canvas.addEventListener('pointermove', (e) => {
      if (this.root.inert || e.pointerType === 'touch' || e.buttons !== 0) return;
      const spot = this.stage.spotAt(this.blueprint.parts, e.clientX, e.clientY);
      if (this.hand && this.hand !== 'cable') this.point(spot);
      canvas.style.cursor = spot?.part != null || (this.hand && spot) ? 'pointer' : 'grab';
    });
    canvas.addEventListener('pointerleave', () => !this.root.inert && this.hand !== 'cable' && this.point(null));

    addEventListener('keydown', (e) => {
      if (this.root.inert) return;
      if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey) && !e.shiftKey) {
        e.preventDefault();
        this.undo();
      } else if (e.ctrlKey || e.metaKey || e.altKey) return;
      else if (e.key === 'Escape') this.take(null);
      else if (e.code === 'KeyR') e.repeat || this.adjust('way');
      else if (e.code === 'KeyT') e.repeat || this.adjust('slide');
      else if (e.key === 'Delete' || e.key === 'Backspace') e.repeat || this.takeOff();
      else if (document.activeElement === canvas) this.walk(e);
    });
  }

  /** The bay without a pointer. */
  private walk(e: KeyboardEvent): void {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const all = this.blueprint.parts;
    if (step) {
      e.preventDefault();
      if (this.hand && this.hand !== 'cable') {
        const faces = openFaces(all);
        const last = this.spot ?? this.lastSpot;
        const now = last ? faces.findIndex((f) => f.cell.join() === last.cell.join() && f.out.join() === last.out.join()) : -1;
        if (now < 0 && last) {
          // That face is covered now, so go on from the nearest one left.
          const far = (f: Spot): number => Math.hypot(...f.cell.map((n, i) => n - last.cell[i]!));
          this.point(faces.reduce((a, b) => (far(b) < far(a) ? b : a)));
        } else this.point(faces[(now + step + faces.length) % faces.length] ?? null);
      } else if (all.length > 0) {
        const now = this.selected ?? this.lastPart ?? (step > 0 ? -1 : 0);
        this.select((now + step + all.length) % all.length);
      }
    } else if (e.key === 'Enter' && this.hand) {
      // Kept from raising the power as well.
      e.preventDefault();
      e.stopImmediatePropagation();
      if (this.hand === 'cable') this.plug(this.selected ?? this.lastPart);
      else this.putOn();
    }
  }

  private click(spot: Spot | null): void {
    if (this.hand === 'cable') this.plug(spot?.part ?? null);
    else if (this.hand) {
      this.point(spot);
      this.putOn();
    } else this.select(spot?.part ?? null);
  }

  // Parts

  private take(hand: Hand | null, keepSelected = false): void {
    this.hand = hand;
    this.way = 0;
    this.slide = 0;
    this.spot = null;
    this.cableFrom = null;
    this.stage.hold(null);
    for (const [k, b] of this.shelf) b.setAttribute('aria-pressed', String(k === hand));
    if (!keepSelected || hand) this.select(null);
    if (hand === 'cable') this.say(text.cableFrom);
    else if (hand) this.say(this.introduce(hand));
  }

  private introduce(kind: Kind): string {
    // A finger has no keys. It gets buttons once the part is on.
    const keys = matchMedia('(hover: none)').matches ? [] : [text.turnKey, ...(slides(kind) ? [text.slideKey] : [])];
    return [`${text.part[kind]}.`, text.about[kind], text.putOn, ...keys].join(' ');
  }

  /** The part as R and T have it, or null when nothing at that spot would hold it. */
  private fit(spot: Spot, kind: Kind, way: number, slide: number, all = this.blueprint.parts): Placed | null {
    const ways = waysToPlace(all, kind, spot.cell, spot.out);
    const places = ways[way % ways.length];
    return places?.[slide % places.length] ?? null;
  }

  /** Shows the part in hand where it would go. */
  private point(spot: Spot | null): void {
    if (!this.hand || this.hand === 'cable') return;
    this.spot = spot;
    if (spot) this.lastSpot = spot;
    const p = spot && this.fit(spot, this.hand, this.way, this.slide);
    this.stage.hold(p);
    this.say(spot && !p ? text.cantHold : this.introduce(this.hand));
  }

  private putOn(): void {
    const { hand, spot, way, slide } = this;
    if (!hand || hand === 'cable' || !spot) return;
    if (this.blueprint.parts.length >= MOST_PARTS) return this.say(text.full);
    const p = this.fit(spot, hand, way, slide);
    if (!p) return this.say(text.cantHold);
    // The next lever answers to keys no other lever has, while there are any.
    if (p.kind === 'lever') {
      const used = new Set(this.blueprint.parts.map((o) => o.keys));
      p.keys = Math.max(0, keyPairs.findIndex((_, i) => !used.has(i)));
    }
    const { parts: all, cables } = this.blueprint;
    this.set({ v: 3, parts: [...all, p], cables });
    this.select(all.length);
    this.latest = { spot, way, slide };
    // Until the pointer moves on, R and T move the part just put on.
    this.spot = null;
  }

  /** Turns the part in hand or slides it along, or else the one put on last or picked. */
  private adjust(by: 'way' | 'slide'): void {
    if (this.hand && this.hand !== 'cable' && this.spot) {
      this[by]++;
      this.point(this.spot);
      return;
    }
    const i = this.selected;
    if (i === null || this.hand === 'cable') return;
    const { parts: all, cables } = this.blueprint;
    const p = all[i]!;
    const rest = all.filter((_, j) => j !== i);
    // By the face it was put on, or else whichever face that holds it leaves it a choice.
    for (const from of [...(this.latest ? [this.latest] : []), ...waysFor(rest, p)]) {
      const now = { ...from, [by]: from[by] + 1 };
      const next = this.fit(now.spot, p.kind, now.way, now.slide, rest);
      if (!next || (next.turn === p.turn && next.at.join() === p.at.join())) continue;
      this.set({ v: 3, parts: all.map((o, j) => (j === i ? { ...o, at: next.at, turn: next.turn } : o)), cables });
      this.select(i);
      this.latest = now;
      return;
    }
    this.say(text.onlyWay);
  }

  private takeOff(): void {
    const i = this.selected;
    if (i === null) return;
    const move = (n: number): number => (n > i ? n - 1 : n);
    this.set({
      v: 3,
      parts: this.blueprint.parts.filter((_, j) => j !== i),
      cables: this.blueprint.cables.filter((c) => !c.includes(i)).map(([a, b]) => [move(a), move(b)]),
    });
  }

  private plug(part: number | null): void {
    const p = part === null ? null : this.blueprint.parts[part]!;
    if (part === null || !p || !parts[p.kind].wired) return this.say(text.notWired);
    const from = this.cableFrom;
    if (from === null || from === part) {
      this.cableFrom = from === null ? part : null;
      this.lastPart = part;
      this.stage.mark(from === null ? [p] : []);
      return this.say(from === null ? `${text.part[p.kind]}. ${text.cableTo}` : text.cableFrom);
    }
    const pair: [number, number] = [Math.min(from, part), Math.max(from, part)];
    const { cables } = this.blueprint;
    const rest = cables.filter((c) => c.join() !== pair.join());
    if (rest.length === cables.length && cables.length >= MOST_CABLES) return this.say(text.full);
    const unplugs = rest.length < cables.length;
    this.set({ ...this.blueprint, cables: unplugs ? rest : [...cables, pair] });
    this.lastPart = part;
    this.say(unplugs ? text.cableOut : text.cableIn);
  }

  // The machine as a whole

  private set(b: Blueprint): void {
    if (b === this.blueprint) return;
    this.past.push(this.blueprint);
    this.show(b);
  }

  private undo(): void {
    const before = this.past.pop();
    if (before) this.show(before);
  }

  private show(b: Blueprint): void {
    this.blueprint = b;
    this.cableFrom = null;
    this.stage.hold(null);
    this.onChange(b);
    this.select(null);
    this.refresh();
  }

  private refresh(): void {
    this.undoButton.disabled = this.past.length === 0;
  }

  private select(i: number | null): void {
    this.selected = i;
    if (i !== null) this.lastPart = i;
    this.latest = null;
    const p = i === null ? null : this.blueprint.parts[i]!;
    this.stage.mark(p ? [p] : []);
    this.options.replaceChildren(...(p ? this.optionsFor(p) : []));
    if (this.hand === 'cable') {
      const next = this.cableFrom === null ? text.cableFrom : text.cableTo;
      return this.say(p ? `${text.part[p.kind]}. ${next}` : next);
    }
    this.say(p ? `${text.part[p.kind]}. ${text.about[p.kind]}` : text.howTo);
  }

  private optionsFor(p: Placed): Node[] {
    const button = (words: string, act: () => void): HTMLButtonElement => {
      const b = el('button', { type: 'button', className: 'plain' }, words);
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', act);
      return b;
    };
    const change = (by: Partial<Placed>): void => {
      const i = this.selected!;
      this.set({ ...this.blueprint, parts: this.blueprint.parts.map((o, j) => (j === i ? { ...o, ...by } : o)) });
      this.select(i);
    };
    const choice = (label: string, names: [string, boolean, Partial<Placed>][]): HTMLElement => {
      const g = el('div', { className: 'choice' }, ...names.map(([words, on, by]) => {
        const b = button(words, () => change(by));
        b.setAttribute('aria-pressed', String(on));
        return b;
      }));
      g.setAttribute('role', 'group');
      g.setAttribute('aria-label', label);
      return g;
    };
    const nodes: Node[] = [];
    if (p.kind === 'motor') {
      nodes.push(choice(text.gear, (Object.keys(gears) as Gear[]).map((g) => [text.gears[g], p.gear === g, { gear: g }])));
      nodes.push(choice(text.reversed, [[text.reversed, p.reversed === true, { reversed: !p.reversed }]]));
    }
    if (p.kind === 'lever') {
      nodes.push(choice(text.keys, keyPairs.map((pair, i) => [pair.split('').join(' '), p.keys === i, { keys: i }])));
      nodes.push(choice(text.stays, [[text.stays, p.stays === true, { stays: !p.stays }]]));
    }
    nodes.push(button(text.turn, () => this.adjust('way')));
    if (slides(p.kind)) nodes.push(button(text.slide, () => this.adjust('slide')));
    nodes.push(button(text.takeOff, () => this.takeOff()));
    return nodes;
  }
}
