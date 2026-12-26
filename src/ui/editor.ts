import type { Written } from '../script/keys';
import { eyesOf, keysOf } from '../script/keys';
import type { Blueprint } from '../sim/blueprint';
import { MOST_CODE } from '../sim/blueprint';
import { eye } from '../sim/parts';
import { DT } from '../sim/world';
import { text } from '../i18n';
import type { Fault, Lua } from '../script/lua';
import { el } from './dom';

/** How long the typing has to stop before the code is looked at. */
const PAUSE = 400;
/** How much of it is tried: so many seconds of a run, unless that takes too many milliseconds. */
const TRIED = 30;
const LONGEST = 60;

export const wordsFor = ({ why, line, what }: Fault): string => [...(line === null ? [] : [text.line(line)]), text.faults[why](what)].join(' ');

/** What is wrong with a machine's code, or nothing. It is tried without the machine, once with nothing before its eyes and once with something right there. */
function tryOut(lua: Lua, code: string, b: Blueprint): string {
  const keys = keysOf(b);
  const eyes = eyesOf(b);
  const tries = (eyes.length > 0 ? [eye.range, 0] : [0]).map((seen) => {
    const script = lua.start(code, keys, eyes);
    const start = performance.now();
    let pressed = false;
    const looked = new Set<number>();
    for (let t = 0; t <= TRIED && !script.done && performance.now() - start < LONGEST; t += DT) script.run(t, (held) => (pressed ||= held.length > 0), () => {
      looked.add(t);
      return seen;
    });
    const { fault, done } = script;
    script.close();
    return { fault, once: done && looked.size === 1, idle: done && !pressed };
  });
  const fault = tries.find((t) => t.fault)?.fault;
  if (fault) return wordsFor(fault);
  if (tries.every((t) => t.once)) return text.once;
  return tries.every((t) => t.idle) ? text.idle : '';
}

/** Phones and word processors turn quotes and dashes into others that Lua doesn't know. */
const plain = (code: string): string => code.replace(/[“”„]/g, '"').replace(/[‘’]/g, "'").replace(/—/g, '--');

/** The window a machine's code is written in. */
export class Editor {
  readonly button = el('button', { className: 'plain code', type: 'button' }, text.code);
  private readonly area = el('textarea', { spellcheck: false, autocapitalize: 'off', rows: 12, maxLength: MOST_CODE, placeholder: 'while true do\n  hold("Q", "E")\n  wait(0.5)\n  hold()\n  wait(0.5)\nend' });
  private readonly keys = el('p');
  private readonly eyes = el('p');
  private readonly wrong = el('p', { className: 'wrong' });
  private readonly hint = el('p', {}, text.writeHint);
  private readonly write = el('button', { className: 'plain', type: 'button' }, text.writeDown);
  readonly root = el('dialog', { className: 'editor' });
  private blueprint: Blueprint | null = null;
  /** The last run by hand, as code. */
  private driven: Written | null = null;
  private pause = 0;
  /** Whether the code was changed since the window opened. All of that is one step to undo. */
  private changed = false;

  constructor(private readonly onCode: (code: string, more: boolean) => void, private readonly lua: () => Promise<Lua>) {
    const close = el('button', { className: 'plain', type: 'button' }, text.close);
    this.wrong.setAttribute('role', 'status');
    this.area.setAttribute('aria-label', text.code);
    this.area.setAttribute('autocorrect', 'off');
    this.root.setAttribute('aria-label', text.code);
    this.root.append(el('h2', {}, text.code), el('p', { className: 'about' }, text.codeAbout), this.keys, this.eyes, this.area, this.wrong, el('div', { className: 'row' }, this.write, this.hint, close));

    // Outside of here the same keys turn parts, take them off and raise the power.
    this.root.addEventListener('keydown', (e) => e.stopPropagation());
    this.button.addEventListener('mousedown', (e) => e.preventDefault());
    this.button.addEventListener('click', () => this.open());
    close.addEventListener('click', () => this.root.close());
    // Only a click that begins and ends beside it, or picking out some of the code with the mouse could close it.
    let beside = false;
    this.root.addEventListener('pointerdown', (e) => {
      const { left, right, top, bottom } = this.root.getBoundingClientRect();
      beside = e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom;
    });
    this.root.addEventListener('click', (e) => beside && e.target === this.root && this.root.close());
    this.root.addEventListener('close', () => this.keep());
    this.area.addEventListener('change', () => this.keep());
    this.area.addEventListener('input', () => {
      const typed = plain(this.area.value).slice(0, MOST_CODE);
      if (typed !== this.area.value) {
        const after = this.area.value.length - this.area.selectionEnd;
        this.area.value = typed;
        this.area.selectionEnd = this.area.selectionStart = typed.length - after;
      }
      clearTimeout(this.pause);
      this.pause = window.setTimeout(() => {
        this.keep();
        void this.look();
      }, PAUSE);
    });
    this.write.addEventListener('click', () => {
      this.keep();
      this.changed = false;
      this.area.value = this.driven!.code;
      this.keep();
      void this.look().then(() => {
        if (!this.driven!.whole && this.wrong.textContent === '') this.wrong.textContent = text.cutShort;
      });
    });
  }

  /** The machine in the bay changed. */
  show(b: Blueprint): void {
    this.blueprint = b;
    this.button.classList.toggle('on', b.code !== undefined);
    this.button.title = b.code === undefined ? text.codeAbout : text.hasCode;
    // The same text put back would move the cursor.
    if (this.root.open && this.typed !== (b.code ?? '')) this.area.value = b.code ?? '';
  }

  /** Offers to write down how the machine was just driven. */
  offer(written: Written): void {
    this.driven = written;
  }

  private open(): void {
    const keys = keysOf(this.blueprint!);
    this.area.value = this.blueprint!.code ?? '';
    this.keys.textContent = keys.length > 0 ? text.codeKeys(keys.join(' ')) : text.noKeys;
    const eyes = eyesOf(this.blueprint!);
    this.eyes.textContent = text.codeEyes(eyes.map((n) => `look(${n})`).join(', '), eye.range);
    this.eyes.hidden = eyes.length === 0;
    this.write.hidden = this.driven === null;
    this.hint.hidden = !this.write.hidden || keys.length === 0;
    this.wrong.textContent = '';
    this.changed = false;
    this.root.showModal();
    this.area.setSelectionRange(0, 0);
    this.area.scrollTop = 0;
    void this.look();
  }

  /** Nothing but blanks is no code. */
  private get typed(): string {
    return this.area.value.trim() === '' ? '' : this.area.value;
  }

  private keep(): void {
    clearTimeout(this.pause);
    if (this.typed !== (this.blueprint!.code ?? '')) {
      this.onCode(this.typed, this.changed);
      this.changed = true;
    }
  }

  private async look(): Promise<void> {
    const code = this.area.value;
    let words = '';
    if (code.trim() !== '') {
      try {
        words = tryOut(await this.lua(), code, this.blueprint!);
      } catch {
        words = text.noLua;
      }
    }
    // Or an answer that took long is about code that has changed since.
    if (code === this.area.value) this.wrong.textContent = words;
  }
}
