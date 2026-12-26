import type { Blueprint } from '../sim/blueprint';
import { keyPairs } from '../sim/blueprint';
import { AIR_TEMP, driven, eye, gears, motor, piston } from '../sim/parts';
import type { Position } from '../sim/power';
import { unfed } from '../sim/power';
import { DT } from '../sim/world';
import type { World } from '../sim/world';
import { eyesOf, Keys } from '../script/keys';
import type { Script } from '../script/lua';
import { text } from '../i18n';
import { el, svg } from './dom';
import { wordsFor } from './editor';

function gauge(label: string): { root: HTMLElement; set: (share: number, words: string, danger: boolean) => void } {
  const bar = el('span', { className: 'bar' });
  const words = el('b');
  const root = el('div', { className: 'gauge' }, el('span', {}, label), words, el('span', { className: 'rail' }, bar));
  return {
    root,
    set(share, said, danger) {
      bar.style.width = `${Math.min(1, Math.max(0, share)) * 100}%`;
      words.textContent = said;
      root.classList.toggle('danger', danger);
    },
  };
}

/** The levers, the gauges and what went wrong, while a machine is out. */
export class Drive {
  readonly root = el('section', { className: 'drive' });
  readonly stop = el('button', { className: 'plain', type: 'button' }, text.stop);
  /** Leaves the machine to the hands. */
  private readonly quit = el('button', { className: 'plain', type: 'button' }, text.stopCode);
  readonly corner = el('div', { className: 'corner' }, this.stop, this.quit);
  private readonly pads = el('div', { className: 'pads' });
  private readonly gauges = el('div', { className: 'gauges' });
  private readonly news = el('div', { className: 'news' });
  private readonly charge = gauge(text.battery);
  private readonly heat = gauge(text.hottest);
  private readonly reading = el('p', { className: 'reading' });
  keys: Keys | null = null;
  private script: Script | null = null;
  private look: (eye: number) => number = () => 0;
  private readonly buttons = new Map<string, HTMLButtonElement>();
  private readonly told = new Set<string>();
  private blueprint: Blueprint | null = null;
  private watched: number | null = null;
  private eyes: number[] = [];
  private flight: HTMLElement | null = null;

  constructor() {
    this.news.setAttribute('role', 'status');
    this.root.append(this.gauges, this.news, this.pads, this.corner);
    addEventListener('keydown', (e) => {
      const key = this.keyOf(e.code);
      if (!key || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!e.repeat) this.keys!.press(key);
    });
    addEventListener('keyup', (e) => {
      const key = this.keyOf(e.code);
      if (key) this.keys!.release(key);
    });
    addEventListener('blur', () => this.keys?.letGo());
    this.quit.addEventListener('mousedown', (e) => e.preventDefault());
    this.quit.addEventListener('click', () => this.end());
  }

  readonly position = (part: number): Position => this.keys?.position(part) ?? 0;

  /** `high` is for a run with something high up to look at, or something that will fly, `now` tells how long it has gone on, and `look` how far an eye sees. */
  prepare(b: Blueprint, high: boolean, now: () => number, look: (eye: number) => number): void {
    this.blueprint = b;
    this.root.classList.toggle('high', high);
    this.watched = null;
    this.eyes = eyesOf(b);
    this.end();
    this.keys = new Keys(b, now);
    this.look = look;
    this.told.clear();
    this.buttons.clear();
    this.news.replaceChildren();
    const has = (kind: string): boolean => b.parts.some((p) => p.kind === kind);
    const works = b.parts.some((p) => driven(p.kind));
    this.reading.textContent = works ? text.watch : '';
    this.gauges.replaceChildren(...(has('battery') ? [this.charge.root] : []), ...(works ? [this.heat.root] : []), this.reading);
    const wired = b.cables.some((ends) => ends.some((i) => b.parts[i]!.kind === 'eye'));
    this.gauges.hidden = !has('battery') && !works && !has('eye');
    const pairs = [...new Set(b.parts.flatMap((p) => (p.kind === 'lever' ? [p.keys ?? 0] : [])))].sort();
    this.pads.replaceChildren(...pairs.map((pair) => this.pad(pair)));
    if (works && !has('battery')) this.tell('noBattery', text.noBattery);
    else if (unfed(b).length > 0) this.tell('unfed', text.unfed);
    else if (works && !has('lever') && !wired) this.tell('noLever', text.noLever);
  }

  /** Lets the machine's code work the keys. */
  begin(script: Script): void {
    this.script = script;
    this.unsay(text.fetching);
    this.step(0);
    if (this.coded) this.tell('code', text.running);
  }

  /** Comes before each step of the machine, which is `seconds` into its run. */
  step(seconds: number): void {
    if (!this.script) return;
    // Half a step over, so that a wait ends on the step nearest to it.
    this.script.run(seconds + DT / 2, (keys) => this.keys!.hold(keys), this.look);
    const { done, fault } = this.script;
    if (fault) {
      this.keys!.hold([]);
      this.unsay(text.running);
      this.tell('fault', wordsFor(fault));
    }
    if (done) this.close();
  }

  /** Takes the code off the keys. */
  end(): void {
    this.close();
    this.keys?.hold([]);
  }

  /** Whether the code still has a say. What it held last, it goes on holding. */
  private get coded(): boolean {
    return this.script !== null || this.keys!.coded;
  }

  private close(): void {
    this.script?.close();
    this.script = null;
  }

  /** The part whose numbers are shown. */
  watch(part: number | null): void {
    const p = part === null ? undefined : this.blueprint?.parts[part];
    this.watched = p && driven(p.kind) ? part : null;
    this.reading.textContent = this.watched === null && this.blueprint?.parts.some((o) => driven(o.kind)) ? text.watch : '';
  }

  show(world: World): void {
    this.quit.hidden = !this.coded;
    if (!this.coded) this.unsay(text.running);
    for (const [key, b] of this.buttons) b.classList.toggle('down', this.keys!.on(key));
    const parts = this.blueprint!.parts;
    const charges = world.charge.filter((_, i) => parts[i]!.kind === 'battery');
    const charge = charges.reduce((sum, c) => sum + c, 0) / Math.max(1, charges.length);
    this.charge.set(charge, `${Math.ceil(charge * 100)}%`, charge < 0.15);
    const hottest = Math.max(AIR_TEMP, ...world.temps);
    const share = (hottest - AIR_TEMP) / (motor.maxTemp - AIR_TEMP);
    this.heat.set(share, text.degrees(hottest), share > 0.75);
    if (this.watched !== null) {
      const i = this.watched;
      const [amps, temp] = [Math.abs(world.amps[i]!), world.temps[i]!];
      this.reading.textContent = parts[i]!.kind === 'piston' ? text.pushing(Math.min(piston.stroke, Math.max(0, world.reach[i]!)), amps, temp) : text.reading((Math.abs(world.speeds[i]!) * 60) / (2 * Math.PI), amps, temp);
    }
    // Whoever writes code needs to know what the eyes tell it.
    else if (this.eyes.length > 0) this.reading.textContent = this.eyes.map((n) => text.seeing(n, this.look(n) < eye.range ? this.look(n) : null, eye.range)).join('\n');
    for (const i of world.burnt) {
      const why = parts[i]!.kind === 'piston' ? (world.locked.has(i) ? 'pistonLocked' : 'piston') : world.locked.has(i) ? 'locked' : Math.abs(world.speeds[i]!) >= 0.5 ? 'worked' : gears[parts[i]!.gear ?? 'middle'] >= gears.strong ? 'tooHeavy' : 'stuck';
      if (!this.told.has(`burnt ${i}`)) this.tell(`burnt ${i}`, text.burnt[why]);
    }
    if (world.unplugged.size > 0) this.tell('unplugged', text.unplugged);
    if (world.slipped && !world.crossed) this.tell('slipped', text.slipped);
    if (world.lost) this.tell('lost', text.lost);
    if (world.shorted) this.tell('shorted', text.shorted);
    if (charges.length > 0 && charge === 0) this.tell('flat', text.flat);
  }

  knows(about: string): boolean {
    return this.told.has(about);
  }

  /** Says each thing once, and keeps the newest two in view, but only one that is good: together they cover the machine. */
  tell(about: string, words: string, good = false): void {
    if (this.told.has(about)) return;
    this.told.add(about);
    if (about === 'noLua') this.unsay(text.fetching);
    if ([...this.news.children].some((n) => n.textContent === words)) return;
    // It made it after all.
    if (about === 'gap') this.unsay(text.slipped);
    this.post(words, good);
  }

  private unsay(words: string): void {
    [...this.news.children].find((n) => n.textContent === words)?.remove();
  }

  /** How far the ball flew, which can change, so the last one goes. */
  tellFlight(words: string, good = false): void {
    this.flight?.remove();
    this.flight = this.post(words, good);
  }

  private post(words: string, good: boolean): HTMLElement {
    if (good) this.news.querySelector('.good')?.remove();
    const p = el('p', { className: good ? 'good' : '' }, words);
    this.news.append(p);
    while (this.news.children.length > 2) this.news.firstChild!.remove();
    return p;
  }

  private keyOf(code: string): string | null {
    if (!this.blueprint || !this.root.isConnected) return null;
    const key = code.slice(3);
    return code.startsWith('Key') && keyPairs.some((p) => p.includes(key)) ? key : null;
  }

  private pad(pair: number): HTMLElement {
    const [on, back] = ([1, -1] as const).map((way) => {
      const letter = keyPairs[pair]![way === 1 ? 0 : 1]!;
      const b = el('button', { type: 'button' }, svg(20, 12, way === 1 ? '<path d="M10 1l9 10H1z"/>' : '<path d="M10 11L1 1h18z"/>'), letter);
      b.setAttribute('aria-label', `${letter}, ${way === 1 ? text.forwards : text.backwards}`);
      b.addEventListener('pointerdown', (e) => {
        b.setPointerCapture(e.pointerId);
        this.keys!.press(letter);
      });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) b.addEventListener(type, () => this.keys!.release(letter));
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      // A click leaves the focus where it was, so Enter still brings the machine back.
      b.addEventListener('mousedown', (e) => e.preventDefault());
      // Enter, or a screen reader, has nothing to hold: once to push, once more to let go.
      b.addEventListener('keydown', (e) => e.key === 'Enter' && e.repeat && e.preventDefault());
      b.addEventListener('click', (e) => {
        if (e.detail !== 0) return;
        const held = this.keys!.held(letter);
        if (!held) this.keys!.press(letter);
        // A lever that stays needs no holding.
        if (held || !this.blueprint?.parts.some((p) => p.kind === 'lever' && p.keys === pair && !p.stays)) this.keys!.release(letter);
      });
      this.buttons.set(letter, b);
      return b;
    });
    return el('div', { className: 'pad' }, on!, back!);
  }
}
