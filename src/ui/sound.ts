import { text } from '../i18n';
import { el, svg } from './dom';
import { Voices } from './voices';

const KEY = 'bay-one:sound';

/** Turns the sound on and off, and keeps it quiet while nobody looks at the page. */
export class Sound {
  readonly button = el('button', { className: 'plain sound', type: 'button', title: text.sound },
    svg(22, 22, '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5v5h3.5L11 18V4L6.5 8.5z" fill="currentColor"/><path class="on" d="M14.5 8a4.5 4.5 0 0 1 0 6M17 5a8.5 8.5 0 0 1 0 12"/><path class="off" d="M15 8.5l5 5M20 8.5l-5 5"/></g>'));
  /** What makes the sounds, from the first press on. */
  voices: Voices | null = null;
  private audio: AudioContext | null = null;
  private off = false;
  private ending = 0;

  constructor() {
    try {
      this.off = localStorage.getItem(KEY) === 'off';
    } catch {
      // Storage is blocked, so it starts with sound every time.
    }
    this.button.setAttribute('aria-label', text.sound);
    this.button.setAttribute('aria-pressed', String(!this.off));
    // A click leaves the focus where it was, for Enter.
    this.button.addEventListener('mousedown', (e) => e.preventDefault());
    this.button.addEventListener('click', () => {
      this.off = !this.off;
      this.button.setAttribute('aria-pressed', String(!this.off));
      try {
        localStorage.setItem(KEY, this.off ? 'off' : 'on');
      } catch {
        // Then it lasts until the page is closed.
      }
      this.settle();
    });
    // Browsers only let a page make sound after a press, and a finger's counts once it is lifted. Captured, so that what the press does is heard already.
    for (const type of ['mousedown', 'pointerup', 'keydown']) addEventListener(type, () => this.audio?.state === 'running' || this.settle(), true);
    document.addEventListener('visibilitychange', () => this.audio && this.settle());
  }

  private settle(): void {
    clearTimeout(this.ending);
    const quiet = this.off || document.hidden;
    if (!this.audio) {
      try {
        this.audio = new AudioContext();
      } catch {
        return; // No sound here, then.
      }
      this.voices = new Voices(this.audio);
    }
    const { audio } = this;
    this.voices!.quiet = quiet;
    // Cut off at once, it would click.
    this.voices!.out.gain.setTargetAtTime(quiet ? 0 : 1, audio.currentTime, 0.01);
    if (quiet) this.ending = setTimeout(() => void audio.suspend().catch(() => {}), 80);
    else void audio.resume().catch(() => {});
  }
}
