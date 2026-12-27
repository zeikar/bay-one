import type { Blueprint, Placed } from '../sim/blueprint';
import { plug, recode, takeOff } from '../sim/edit';
import { keyPairs, MOST_CABLES, MOST_PARTS, nothing, weightOf } from '../sim/blueprint';
import type { Spot, Way } from '../sim/build';
import { gripsAt, movedTo, openFaces, waysFor, waysToPlace } from '../sim/build';
import type { Gear, Kind } from '../sim/parts';
import { driven, eye, gears, HOLDING, kinds, parts } from '../sim/parts';
import { unfed } from '../sim/power';
import type { Place } from '../sim/yard';
import { places } from '../sim/yard';
import * as examples from '../examples';
import { others as otherLanguages, switchTo, text } from '../i18n';
import { Line } from '../own';
import type { Records } from '../records';
import type { Stage } from '../view/stage';
import { byFinger, el, isTap, svg } from './dom';

type Hand = Kind | 'cable';

/** Whether it can be held by more than one of its cells on the same side. */
const slides = (kind: Kind): boolean => kind !== 'wheel' && parts[kind].cells.length > 1;

/** A finger hides what it holds, so the part is held above it. */
const FINGER_PIXELS = 56;

/** A button with a picture for its name. */
function arrow(name: string, path: string): HTMLButtonElement {
  const b = el('button', { className: 'plain', type: 'button', title: name }, svg(22, 22, `<path d="${path}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`));
  b.setAttribute('aria-label', name);
  return b;
}

/** Where a machine gets built: the shelf of parts, and the machine on its stand. */
export class Bench {
  readonly root = el('section', { className: 'bench' });
  readonly start = el('button', { className: 'go', type: 'button' }, text.start);
  /** What is about going out: the power, and what the machine does by itself. */
  readonly out = el('div', { className: 'out' }, this.start);
  /** Copies a link to the machine. */
  readonly link = el('button', { type: 'button' }, text.copyLink);
  readonly foot = el('footer', {}, el('p', { lang: 'en' }, 'Made by ', el('a', { href: 'https://zeikar.dev/' }, 'Singular Gadget Lab')), this.link);
  /** Whole machines to put in the bay. */
  readonly samples = el('div', { className: 'samples' }, el('h2', {}, text.examplesTitle));
  private readonly note = el('p', { className: 'note' });
  private readonly options = el('div', { className: 'details' });
  private readonly undoButton = arrow(text.undo, 'M8 4L3 9l5 5M3 9h10a5 5 0 0 1 0 10H9');
  private readonly redoButton = arrow(text.redo, 'M14 4l5 5-5 5M19 9H9a5 5 0 0 0 0 10h4');
  private readonly shelf = new Map<Hand, HTMLButtonElement>();
  private readonly past: [Blueprint, Line][] = [];
  /** What was undone, newest last. */
  private readonly future: [Blueprint, Line][] = [];
  private readonly road = el('div', { className: 'road' });
  private readonly cards = {} as Record<Place, { root: HTMLElement; tab: HTMLButtonElement; less: HTMLButtonElement; more: HTMLButtonElement; words: HTMLElement }>;
  /** Which of its sizes is picked for each place. */
  readonly size: Record<Place, number> = { gap: 0, bell: 0, ball: 0 };
  /** The place outside that is being tried. */
  place: Place = 'gap';
  private hand: Hand | null = null;
  /** The part in hand when it comes from the machine, not the shelf. */
  private moving: number | null = null;
  /** The part being moved as it would have been put on where it was. */
  private was: Placed | null = null;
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
    private line: Line,
    private readonly stage: Stage,
    private readonly canvas: HTMLCanvasElement,
    private readonly onChange: (b: Blueprint, line: Line) => void,
    /** Before the page reloads. */
    private readonly onLeave: () => void,
    private readonly records: Record<Place, Records>,
    private readonly onSize: (place: Place, size: number) => void,
  ) {
    this.note.setAttribute('role', 'status');
    const clear = el('button', { className: 'plain', type: 'button' }, text.clear);
    clear.addEventListener('click', () => this.set(nothing, new Line(nothing)));
    this.undoButton.addEventListener('click', () => this.undo());
    this.redoButton.addEventListener('click', () => this.redo());
    // A click leaves the focus where it was: these come and go, and Enter is for the power.
    for (const b of [clear, this.undoButton, this.redoButton]) b.addEventListener('mousedown', (e) => e.preventDefault());

    this.samples.append(...(['car', 'grabber', 'walker', 'sweeper', 'frog', 'rover'] as const).map((id) => {
      const b = el('button', { type: 'button' }, text.examples[id]);
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', () => this.bring(examples[id]));
      return b;
    }));
    const languages = otherLanguages.map(({ id, name }) => {
      const b = el('button', { type: 'button', lang: id }, name);
      b.addEventListener('click', () => {
        this.onLeave();
        switchTo(id);
      });
      return b;
    });
    this.foot.append(...languages);
    this.root.append(
      this.samples,
      el('div', { className: 'corner' }, el('div', { className: 'edits' }, this.undoButton, this.redoButton, clear), this.road),
      el('div', { className: 'board' },
        el('div', { className: 'above' }, el('div', { className: 'hint' }, this.options, this.note), this.out),
        el('div', { className: 'shelf' }, ...kinds.map((k) => this.item(k)), this.item('cable')),
        this.foot,
      ),
    );
    this.buildRoad();
    this.listen();
    this.refresh();
    this.select(null);
  }

  /** One place at a time, for want of room. The bell and the ball are only there when they are picked, or they would be in the way of what goes over the gap. */
  private buildRoad(): void {
    const all = Object.keys(places) as Place[];
    const tabs = el('div', { className: 'choice' });
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', text.placesTitle);
    for (const place of all) {
      const { name, less, more } = text.places[place];
      const tab = this.button(name, () => this.face(place));
      const c = { tab, less: arrow(less, 'M15 5l-7 7 7 7'), more: arrow(more, 'M9 5l7 7-7 7'), words: el('b') };
      c.words.setAttribute('role', 'status');
      for (const b of [c.less, c.more]) b.addEventListener('mousedown', (e) => e.preventDefault());
      c.less.addEventListener('click', () => this.pick(place, this.size[place] - 1));
      c.more.addEventListener('click', () => this.pick(place, this.size[place] + 1));
      const root = el('div', { className: 'card' }, el('div', { className: 'steps' }, c.less, c.words, c.more), el('p'));
      this.cards[place] = { root, ...c };
      tabs.append(tab);
    }
    this.road.append(tabs, ...all.map((o) => this.cards[o].root));
    for (const place of [...all].reverse()) this.pick(place, this.records[place].next);
  }

  /** Turns the panel, and the yard, to one of the places. */
  face(place: Place): void {
    this.place = place;
    for (const [o, { root, tab }] of Object.entries(this.cards)) {
      root.hidden = o !== place;
      tab.setAttribute('aria-pressed', String(o === place));
    }
    this.onSize(place, this.size[place]);
  }

  /** Sets a place to one of its sizes, and shows what did it. */
  pick(place: Place, size: number): void {
    const { root, less, more, words } = this.cards[place];
    this.size[place] = size;
    const best = this.records[place].at(size);
    words.textContent = text.metres(places[place][size]!);
    const focused = document.activeElement;
    less.disabled = size === 0;
    more.disabled = size >= this.records[place].next;
    // Or the next Enter would turn the power on.
    if (focused === less && less.disabled) more.focus();
    if (focused === more && more.disabled) less.focus();
    const done = best && this.button(text.takeOut(weightOf(best)), () => this.bring(best));
    if (done && best.code !== undefined) {
      done.classList.add('code', 'on');
      done.title = text.hasCode;
    }
    root.lastElementChild!.replaceWith(done ?? el('p', {}, text.places[place].notYet));
    this.face(place);
  }

  /** Puts another machine in the bay, or tells that it is there already. */
  bring(b: Blueprint, name?: string): boolean {
    const other = this.set(b, new Line(b, name));
    this.stage.goHome();
    return other;
  }

  /** Gives the machine other code. With `more`, undoing it undoes the change before as well. */
  setCode(code: string, more: boolean): void {
    if (more) this.show(recode(this.blueprint, code));
    else this.set(recode(this.blueprint, code));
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
    b.addEventListener('click', () => this.take(this.hand === hand && this.moving === null ? null : hand));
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
      this.point(this.overBoard(m) ? null : this.spotAt(m.clientX, lifted(m)));
    };
    const end = (u: PointerEvent): void => {
      if (u.pointerId !== e.pointerId) return;
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      if (!dragging) return;
      // Something else may have emptied the hand meanwhile, like raising the power.
      if (u.type === 'pointerup' && this.hand === kind && !this.root.inert) this.putOn();
      // What was picked or refused stays in the note.
      this.take(null, this.selected !== null || this.spot !== null);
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
    let tap: string | null = null;
    canvas.addEventListener('pointerup', (e) => {
      tap = press?.id === e.pointerId && isTap(press, e) ? e.pointerType : null;
      press = null;
    });
    // Only now, or the click of the same tap goes on to whichever button came up under the finger.
    canvas.addEventListener('click', (e) => {
      if (!tap || this.root.inert) return;
      this.click(this.spotAt(e.clientX, e.clientY));
      // A finger points at nothing once it is lifted.
      if (tap === 'touch') this.spot = null;
      tap = null;
    });
    canvas.addEventListener('pointermove', (e) => {
      if (this.root.inert || e.pointerType === 'touch' || e.buttons !== 0) return;
      const spot = this.spotAt(e.clientX, e.clientY);
      if (this.hand && this.hand !== 'cable') this.point(spot);
      canvas.style.cursor = spot?.part != null || (this.hand && spot) ? 'pointer' : 'grab';
    });
    canvas.addEventListener('pointerleave', () => !this.root.inert && this.hand !== 'cable' && this.point(null));

    addEventListener('keydown', (e) => {
      if (this.root.inert) return;
      // The letter on the key, or its place where the keyboard writes no Latin letters.
      const letter = /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() : e.code.slice(3).toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (letter === 'z' || letter === 'y')) {
        e.preventDefault();
        if (letter === 'y' || e.shiftKey) this.redo();
        else this.undo();
      } else if (e.ctrlKey || e.metaKey || e.altKey) return;
      else if (e.key === 'Escape') this.take(null);
      else if (e.code === 'KeyR') e.repeat || this.adjust('way');
      else if (e.code === 'KeyT') e.repeat || this.adjust('slide');
      else if (e.code === 'KeyM') e.repeat || this.move();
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
        const faces = openFaces(this.rest);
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

  /** The parts that stay where they are. */
  private get rest(): readonly Placed[] {
    return this.blueprint.parts.filter((_, i) => i !== this.moving);
  }

  private spotAt(x: number, y: number): Spot | null {
    return this.stage.spotAt(this.rest, x, y);
  }

  /** Takes the picked part in hand, with its cables and settings. */
  private move(): void {
    const i = this.selected;
    if (i === null) return;
    this.take(this.blueprint.parts[i]!.kind);
    this.moving = i;
    const p = this.blueprint.parts[i]!;
    const [how] = waysFor(this.rest, p);
    this.was = how ? this.fit(how.spot, p.kind, how.way, how.slide) : null;
    this.shelf.get(this.hand!)!.setAttribute('aria-pressed', 'false');
    this.stage.lift(i, this.rest);
    this.options.replaceChildren(this.button(text.leaveIt, () => this.take(null)));
    this.point(null);
  }

  private take(hand: Hand | null, keepSelected = false): void {
    this.hand = hand;
    this.way = 0;
    this.slide = 0;
    this.spot = null;
    this.cableFrom = null;
    this.putBack();
    this.stage.hold(null);
    for (const [k, b] of this.shelf) b.setAttribute('aria-pressed', String(k === hand));
    if (!keepSelected || hand) this.select(null);
    else if (this.selected !== null) this.describe(this.selected);
    else this.stage.mark([], this.lacking);
    if (hand === 'cable') this.say(text.cableFrom);
    else if (hand) this.say(this.introduce(hand));
  }

  private putBack(): void {
    if (this.moving === null) return;
    this.moving = null;
    this.stage.lift(null, this.rest);
  }

  /** How to empty the hand. One that is moving a part has a button for it. */
  private get putAway(): string[] {
    return this.hand === null || this.moving !== null ? [] : [byFinger() ? text.putAwayTap : text.putAwayKey];
  }

  private introduce(kind: Kind): string {
    // A finger has no keys. It gets buttons once the part is on.
    const keys = byFinger() ? [] : [text.turnKey, ...(slides(kind) ? [text.slideKey] : [])];
    const what = this.moving === null ? [text.about[kind], ...(driven(kind) ? [text.needsCable] : []), text.putOn] : [text.putAgain];
    return [`${text.part[kind]}.`, ...what, ...keys, ...this.putAway].join(' ');
  }

  /** The part as R and T have it, or null when nothing at that spot would hold it. */
  private fit(spot: Spot, kind: Kind, way: number, slide: number, all = this.rest): Placed | null {
    const ways = waysToPlace(all, kind, spot.cell, spot.out);
    const places = ways[way % ways.length];
    return places?.[slide % places.length] ?? null;
  }

  /** Shows the part in hand where it would go. */
  private point(spot: Spot | null): void {
    if (!this.hand || this.hand === 'cable') return;
    this.spot = spot;
    if (spot) this.lastSpot = spot;
    const fits = spot && this.fit(spot, this.hand, this.way, this.slide);
    const p = fits && (this.moving === null ? fits : movedTo(this.blueprint.parts[this.moving]!, this.was, fits));
    // A part being moved is still where it was until there is somewhere to put it.
    this.stage.hold(p ?? (this.moving === null ? null : this.blueprint.parts[this.moving]!));
    this.say(spot && !p ? this.refusal(spot) : this.introduce(this.hand));
  }

  private refusal(spot: Spot): string {
    return gripsAt(this.rest, spot) ? text.noRoom : text.cantHold;
  }

  private putOn(): void {
    const { hand, spot, way, slide, moving } = this;
    if (!hand || hand === 'cable' || !spot) return;
    if (moving === null && this.blueprint.parts.length >= MOST_PARTS) return this.say(text.full);
    const p = this.fit(spot, hand, way, slide);
    if (!p) return this.say(this.refusal(spot));
    if (moving !== null) {
      this.take(null);
      this.shift(moving, movedTo(this.blueprint.parts[moving]!, this.was, p), { spot, way, slide });
      return;
    }
    if (p.kind === 'eye') {
      const used = new Set(this.blueprint.parts.map((o) => o.number));
      p.number = Math.max(0, Array.from({ length: eye.numbers }, (_, i) => i).findIndex((i) => !used.has(i)));
    }
    // The next lever answers to keys no other lever has, while there are any.
    if (p.kind === 'lever') {
      const used = new Set(this.blueprint.parts.map((o) => o.keys));
      p.keys = Math.max(0, keyPairs.findIndex((_, i) => !used.has(i)));
    }
    const { parts: all } = this.blueprint;
    this.set({ ...this.blueprint, parts: [...all, p] });
    this.select(all.length);
    this.latest = { spot, way, slide };
    // Until the pointer moves on, R and T move the part just put on.
    this.spot = null;
  }

  /** Puts a part somewhere else, or another way round, with its cables. */
  private shift(i: number, to: Placed, how: Way): void {
    this.set({ ...this.blueprint, parts: this.blueprint.parts.map((o, j) => (j === i ? to : o)) });
    this.select(i);
    this.latest = how;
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
    const all = this.blueprint.parts;
    const p = all[i]!;
    const rest = all.filter((_, j) => j !== i);
    // By the face it was put on, or else whichever face that holds it leaves it a choice.
    for (const from of [...(this.latest ? [this.latest] : []), ...waysFor(rest, p)]) {
      const now = { ...from, [by]: from[by] + 1 };
      const next = this.fit(now.spot, p.kind, now.way, now.slide, rest);
      if (!next || (next.turn === p.turn && next.at.join() === p.at.join())) continue;
      return this.shift(i, movedTo(p, this.fit(from.spot, p.kind, from.way, from.slide, rest), next), now);
    }
    this.say(text.onlyWay);
  }

  private takeOff(): void {
    if (this.selected !== null) this.set(takeOff(this.blueprint, this.selected));
  }

  private plug(part: number | null): void {
    const p = part === null ? null : this.blueprint.parts[part]!;
    if (part === null || !p || !parts[p.kind].wired) return this.say(text.notWired);
    const from = this.cableFrom;
    if (from === null || from === part) {
      this.cableFrom = from === null ? part : null;
      this.lastPart = part;
      this.stage.mark(from === null ? [p] : [], this.lacking);
      return this.say(from === null ? `${text.part[p.kind]}. ${text.cableTo}` : text.cableFrom);
    }
    const next = plug(this.blueprint, from, part);
    if (next.cables.length > MOST_CABLES) return this.say(text.full);
    const unplugs = next.cables.length < this.blueprint.cables.length;
    this.set(next);
    this.lastPart = part;
    this.say(unplugs ? text.cableOut : text.cableIn);
  }

  // The machine as a whole

  private set(b: Blueprint, line = this.line): boolean {
    if (JSON.stringify(b) === JSON.stringify(this.blueprint)) return false;
    this.past.push([this.blueprint, this.line]);
    this.future.length = 0;
    this.show(b, line);
    return true;
  }

  private undo(): void {
    const before = this.past.pop();
    if (!before) return;
    this.future.push([this.blueprint, this.line]);
    this.show(...before);
  }

  private redo(): void {
    const after = this.future.pop();
    if (!after) return;
    this.past.push([this.blueprint, this.line]);
    this.show(...after);
  }

  private show(b: Blueprint, line = this.line): void {
    if (this.moving !== null) this.take(null);
    this.blueprint = b;
    this.line = line;
    this.cableFrom = null;
    this.spot = null;
    this.stage.hold(null);
    this.onChange(b, line);
    this.select(null);
    this.refresh();
  }

  private refresh(): void {
    this.undoButton.disabled = this.past.length === 0;
    this.redoButton.disabled = this.future.length === 0;
  }

  private select(i: number | null): void {
    this.selected = i;
    if (i !== null) this.lastPart = i;
    this.latest = null;
    const p = i === null ? null : this.blueprint.parts[i]!;
    // While nothing else is going on, or a cable is in hand to put it right.
    const lacking = this.hand === 'cable' || (this.hand === null && !p) ? this.lacking : [];
    this.stage.mark(p ? [p] : [], lacking);
    this.options.replaceChildren(...(p ? this.optionsFor(p) : []));
    if (this.hand === 'cable') {
      const next = this.cableFrom === null ? text.cableFrom : text.cableTo;
      return this.say(p ? `${text.part[p.kind]}. ${next}` : next);
    }
    if (!p) return this.say(lacking.length > 0 ? text.unfed : text.howTo);
    this.describe(i!);
  }

  private describe(i: number): void {
    const p = this.blueprint.parts[i]!;
    const about = unfed(this.blueprint).includes(i) ? text.needsCable : p.gear === HOLDING ? text.holds : p.clear ? text.aboutClear : text.about[p.kind];
    this.say([`${text.part[p.kind]}.`, about, ...this.putAway].join(' '));
  }

  /** The motors and pistons no battery reaches, once there is a battery. */
  private get lacking(): Placed[] {
    const all = this.blueprint.parts;
    return all.some((p) => p.kind === 'battery') ? unfed(this.blueprint).map((i) => all[i]!) : [];
  }

  private button(words: string, act: () => void): HTMLButtonElement {
    const b = el('button', { type: 'button', className: 'plain' }, words);
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', () => {
      const focused = document.activeElement === b;
      act();
      // The options are made anew, and without focus the next Enter would turn the power on.
      if (focused && !b.isConnected) ([...this.options.querySelectorAll('button')].find((o) => o.textContent === words) ?? this.canvas).focus();
    });
    return b;
  }

  private optionsFor(p: Placed): Node[] {
    const change = (by: Partial<Placed>): void => {
      const i = this.selected!;
      this.set({ ...this.blueprint, parts: this.blueprint.parts.map((o, j) => (j === i ? { ...o, ...by } : o)) });
      this.select(i);
    };
    const choice = (label: string, names: [string, boolean, Partial<Placed>][]): HTMLElement => {
      const g = el('div', { className: 'choice' }, ...names.map(([words, on, by]) => {
        const b = this.button(words, () => change(by));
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
    }
    if (driven(p.kind)) {
      nodes.push(choice(text.reversed, [[text.reversed, p.reversed === true, { reversed: !p.reversed }]]));
    }
    if (p.kind === 'lever') {
      nodes.push(choice(text.keys, keyPairs.map((pair, i) => [pair.split('').join(' '), p.keys === i, { keys: i }])));
      nodes.push(choice(text.stays, [[text.stays, p.stays === true, { stays: !p.stays }]]));
    }
    if (p.kind === 'eye') {
      nodes.push(choice(text.number, Array.from({ length: eye.numbers }, (_, i) => [String(i + 1), p.number === i, { number: i }])));
      // What it does with power, once it gets any.
      if (this.blueprint.cables.some((ends) => ends.includes(this.selected!))) {
        nodes.push(choice(text.near, eye.near.map((m, i) => [`${m} m`, p.near === i, { near: i }])));
        nodes.push(choice(text.whenClear, [[text.whenClear, p.clear === true, { clear: !p.clear }]]));
      }
    }
    nodes.push(this.button(text.turn, () => this.adjust('way')));
    if (slides(p.kind)) nodes.push(this.button(text.slide, () => this.adjust('slide')));
    nodes.push(this.button(text.move, () => this.move()));
    nodes.push(this.button(text.takeOff, () => this.takeOff()));
    return nodes;
  }
}
