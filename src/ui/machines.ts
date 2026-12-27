import { toLink } from '../link';
import type { Kept, Saved } from '../saved';
import { KEY, MOST_NAME } from '../saved';
import type { Blueprint } from '../sim/blueprint';
import { weightOf } from '../sim/blueprint';
import { text } from '../i18n';
import { byFinger, el, modal } from './dom';

/** Milliseconds that pictures may take at a time. */
const SLICE = 12;

/** The window with the machines the player saved. */
export class Machines {
  readonly button = el('button', { className: 'mine', type: 'button' });
  private readonly save = el('button', { className: 'plain', type: 'button' });
  private readonly news = el('p');
  private readonly undo = el('button', { className: 'plain', type: 'button' }, text.undo);
  private readonly cards = el('div', { className: 'cards' });
  readonly root = modal('machines', text.machinesTitle);
  private blueprint: Blueprint | null = null;
  /** Takes back the last one replaced or deleted, whose card is or was the so-manyeth. */
  private back: { act: () => boolean; card: number } | null = null;
  /** By link. Taking them again each time would show. */
  private readonly pictures = new Map<string, string>();
  private waiting: (() => void)[] = [];
  private timer = 0;

  constructor(private readonly saved: Saved, private readonly picture: (b: Blueprint) => string, private readonly bring: (b: Blueprint, name: string) => void) {
    const close = el('button', { className: 'plain', type: 'button' }, text.close);
    this.news.setAttribute('role', 'status');
    this.root.append(el('h2', {}, text.machinesTitle), el('div', { className: 'row' }, this.save, this.news, this.undo), this.cards, el('div', { className: 'row' }, el('p', {}, text.machinesAbout), close));
    this.button.addEventListener('mousedown', (e) => e.preventDefault());
    this.button.addEventListener('click', () => {
      this.saved.load();
      this.tell('');
      this.refresh();
      this.root.showModal();
      this.cards.scrollTop = 0;
    });
    close.addEventListener('click', () => this.root.close());
    this.save.addEventListener('click', () => {
      const done = this.saved.add(this.blueprint!, text.machineName);
      this.tell(done ? text.saved : text.notSaved);
      this.refresh();
      this.cards.scrollTop = 0;
      // Ready to be named, but without a keyboard coming up over it all.
      if (done && !byFinger()) this.cards.querySelector('input')!.select();
    });
    this.undo.addEventListener('click', () => {
      const { act, card } = this.back!;
      this.tell(act() ? '' : text.notSaved);
      this.refresh();
      this.cards.children[card]?.querySelector('button')?.focus();
    });
    addEventListener('storage', (e) => {
      if (e.key !== null && e.key !== KEY) return;
      // A name that is being typed is finished first.
      if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
      this.saved.load();
      this.refresh();
    });
    this.refresh();
  }

  /** The machine in the bay changed. */
  show(b: Blueprint): void {
    this.blueprint = b;
  }

  private tell(words: string, back: Machines['back'] = null): void {
    this.news.textContent = words;
    this.back = back;
    this.undo.hidden = back === null;
  }

  refresh(): void {
    const { all } = this.saved;
    this.button.textContent = all.length > 0 ? `${text.machines} (${all.length})` : text.machines;
    const now = this.blueprint && this.blueprint.parts.length > 0 ? toLink(this.blueprint) : null;
    const there = all.some((k) => k.link === now);
    this.save.disabled = now === null || there;
    this.save.textContent = there ? text.savedAlready : text.saveThis;
    this.waiting = [];
    this.cards.replaceChildren(...(all.length > 0 ? all.map((k) => this.card(k, now)) : [el('p', {}, text.noneSaved)]));
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.develop());
  }

  /** Takes the pictures that are missing, a few at a time. */
  private develop(): void {
    for (const start = performance.now(); this.waiting.length > 0 && performance.now() - start < SLICE; ) this.waiting.shift()!();
    if (this.waiting.length > 0) this.timer = window.setTimeout(() => this.develop());
  }

  private card(k: Kept, now: string | null): HTMLElement {
    const b = this.saved.machine(k)!;
    const image = el('img', { alt: '', width: 256, height: 192, draggable: false });
    const develop = (): void => {
      if (!this.pictures.has(k.link)) this.pictures.set(k.link, this.picture(b));
      image.src = this.pictures.get(k.link)!;
    };
    if (this.pictures.has(k.link)) develop();
    else this.waiting.push(develop);

    const kg = el('span', b.code === undefined ? {} : { className: 'code on', title: text.hasCode }, `${weightOf(b)} kg`);
    const take = el('button', { className: 'take', type: 'button' }, image, kg);
    take.addEventListener('click', () => {
      this.root.close();
      this.bring(b, k.name);
    });
    const name = el('input', { value: k.name, maxLength: MOST_NAME, autocomplete: 'off', spellcheck: false, enterKeyHint: 'done' });
    const replace = el('button', { className: 'plain', type: 'button', title: text.replaceAbout }, text.replace);
    replace.disabled = now === null || k.link === now;
    const remove = el('button', { className: 'plain', type: 'button' }, text.remove);
    const label = (): void => {
      name.setAttribute('aria-label', text.name);
      take.title = text.bringOut(k.name);
      take.setAttribute('aria-label', take.title);
      replace.setAttribute('aria-label', `${k.name}: ${text.replaceAbout}`);
      remove.setAttribute('aria-label', `${k.name}: ${text.remove}`);
    };
    label();
    // With every letter, as the window can go away in the middle of a name.
    name.addEventListener('input', () => {
      const typed = name.value.trim();
      if (typed === '') return;
      k.name = typed;
      if (!this.saved.change(k.id, { name: typed })) this.tell(text.notSaved);
      label();
    });
    let before = k.name;
    name.addEventListener('focus', () => (before = k.name));
    name.addEventListener('blur', () => {
      // Emptied letter by letter, it would be called by its first one.
      if (name.value.trim() === '' && k.name !== before) this.saved.change(k.id, { name: (k.name = before) });
      name.value = k.name;
      label();
    });
    name.addEventListener('keydown', (e) => e.key === 'Enter' && !e.isComposing && name.blur());
    const after = (done: boolean, words: string, act: () => boolean): void => {
      const back = { act, card: [...this.cards.children].indexOf(card) };
      this.tell(done ? words : text.notSaved, done ? back : null);
      this.refresh();
      if (done) this.undo.focus();
    };
    replace.addEventListener('click', () => after(this.saved.change(k.id, { link: now! }), text.replaced, () => this.saved.change(k.id, { link: k.link }) || this.saved.insert({ name: k.name, link: k.link }, 0)));
    remove.addEventListener('click', () => {
      const at = this.saved.remove(k.id);
      after(at !== null, text.removed, () => this.saved.insert({ name: k.name, link: k.link }, at!));
    });
    const card = el('div', { className: 'machine' }, take, name, el('div', {}, replace, remove));
    if (k.link === now) card.setAttribute('aria-current', 'true');
    return card;
  }
}
