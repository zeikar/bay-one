/** What a bell is made of: [times the pitch, loudness, seconds until it is gone]. The third makes it sound like a bell and no string. */
const partials = [[0.5, 0.35, 3], [1, 1, 2.2], [1.19, 0.7, 1.6], [1.5, 0.3, 1.1], [2, 0.8, 0.9], [2.66, 0.35, 0.5], [4.1, 0.2, 0.25]] as const;
const PITCH = 587;
/** Seconds before it can ring again, or something scraping along it would rattle. */
const AGAIN = 0.12;

export class Chime {
  private audio: AudioContext | null = null;
  private last = -1;

  /** Browsers only let a page make sound after a click or a key, so call this from one. */
  wake(): void {
    try {
      this.audio ??= new AudioContext();
      void this.audio.resume();
    } catch {
      // No sound here, then.
    }
  }

  /** `blow` is how much the bell's speed changed, in metres a second. */
  ring(blow: number): void {
    const { audio } = this;
    if (!audio || audio.state !== 'running' || (this.last >= 0 && audio.currentTime - this.last < AGAIN)) return;
    const now = (this.last = audio.currentTime);
    const loud = 0.12 * Math.min(1, 0.35 + blow / 4);
    for (const [times, share, seconds] of partials) {
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      tone.frequency.value = PITCH * times;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(loud * share, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(1e-4, now + seconds);
      tone.connect(gain).connect(audio.destination);
      tone.start(now);
      tone.stop(now + seconds);
    }
  }
}
