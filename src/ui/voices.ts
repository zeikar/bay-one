import type { Blueprint, Placed } from '../sim/blueprint';
import { battery, gears, motor } from '../sim/parts';
import type { Knock, World } from '../sim/world';

/**
 * What a sound is made of: a wave or noise, its Hz at the start and at the end, how loud, how many seconds until
 * it is gone, and how many before it starts. Noise is what is left of a hiss around those Hz.
 */
type Note = readonly [wave: 'sine' | 'triangle' | 'sawtooth' | 'noise', from: number, to: number, loud: number, seconds: number, after?: number];

/** How often the door rattles in the 0.7 s it takes to roll up. */
const DOOR_RATTLES = 9;

const sounds = {
  wheel: [['noise', 700, 350, 0.39, 0.2], ['sine', 160, 75, 0.24, 0.26], ['triangle', 360, 240, 0.17, 0.14]],
  part: [['noise', 1500, 700, 0.2, 0.11], ['triangle', 260, 170, 0.2, 0.24], ['sine', 905, 890, 0.08, 0.35], ['sine', 1490, 1475, 0.06, 0.22]],
  crate: [['noise', 900, 500, 0.2, 0.09], ['triangle', 330, 250, 0.21, 0.14], ['triangle', 610, 520, 0.13, 0.1]],
  on: [['noise', 2400, 1500, 0.11, 0.04], ['triangle', 310, 230, 0.14, 0.12], ['noise', 1700, 1100, 0.1, 0.06, 0.045]],
  off: [['noise', 1300, 2200, 0.11, 0.05], ['triangle', 260, 400, 0.11, 0.12]],
  plugged: [['noise', 3000, 2400, 0.1, 0.03], ['triangle', 640, 520, 0.1, 0.07, 0.05], ['noise', 1800, 1500, 0.1, 0.04, 0.05]],
  unplugged: [['noise', 1500, 3200, 0.11, 0.08], ['triangle', 560, 760, 0.08, 0.09]],
  power: [['noise', 1100, 600, 0.2, 0.12], ['triangle', 190, 130, 0.14, 0.2], ['triangle', 440, 400, 0.08, 0.1]],
  noPower: [['noise', 800, 400, 0.2, 0.14], ['triangle', 180, 90, 0.14, 0.3], ['triangle', 380, 220, 0.08, 0.16]],
  door: [
    ['noise', 300, 450, 0.07, 0.8],
    ...Array.from({ length: DOOR_RATTLES }, (_, i): Note => ['noise', 900 + 60 * i, 700, 0.1, 0.08, 0.07 * i]),
    ['triangle', 210, 140, 0.14, 0.2, 0.7],
  ],
  burnt: [['noise', 2600, 900, 0.13, 1.2], ['sawtooth', 150, 38, 0.08, 0.9], ['noise', 1200, 500, 0.17, 0.1]],
  // The first and the last are for the speaker of a phone, which leaves out what is low.
  ball: [['noise', 1000, 450, 0.3, 0.09], ['sine', 140, 95, 0.3, 0.2], ['triangle', 520, 380, 0.17, 0.12]],
  over: [['triangle', 392, 392, 0.14, 0.5], ['triangle', 523, 523, 0.14, 0.5, 0.12], ['triangle', 659, 659, 0.17, 1.1, 0.24]],
  // The third makes it sound like a bell and no string.
  bell: [
    ['sine', 294, 294, 0.042, 3], ['sine', 587, 587, 0.12, 2.2], ['sine', 699, 699, 0.084, 1.6], ['sine', 881, 881, 0.036, 1.1],
    ['sine', 1174, 1174, 0.096, 0.9], ['sine', 1561, 1561, 0.042, 0.5], ['sine', 2407, 2407, 0.024, 0.25],
  ],
} satisfies Record<string, readonly Note[]>;
export type Sound = keyof typeof sounds;

/** Seconds before the same sound comes again, unless louder, or something scraping along would rattle. */
const AGAIN = 0.1;
/** Seconds a sound takes to come up, and to make way for the next of its kind. At once, either would click. */
const RISE = 0.004;
const FADE = 0.01;
/** Metres a second that a blow has to change the bell's speed by to be heard, but for the first. */
const LOUD = 0.3;
/** And the ball's. It bounces more than it is worth hearing. */
const THUD = 1.5;
/** The knock that is as loud as it gets, in kilograms times metres a second, and the share of the way there where one begins to be heard. */
const HARDEST = 400;
const FAINTEST = 0.12;
/** The motors at their loudest, however many. */
const HUM = 0.1;
/** What the hum is made of: [wave, times the pitch, loudness]. The last is the teeth of the gears. */
const WAVES = [['sawtooth', 1, 0.5], ['triangle', 2, 0.45], ['triangle', 7, 0.25]] as const;

/** What to play for a change on the bench. A part that moved sounds as if it was put on. */
export function change(before: Blueprint, after: Blueprint): Sound | null {
  const placed = (b: Blueprint): string => b.parts.map((p: Placed) => [p.kind, p.at, p.turn]).join();
  if (after.parts.length < before.parts.length) return 'off';
  if (placed(after) !== placed(before)) return 'on';
  if (after.cables.length === before.cables.length) return null;
  return after.cables.length > before.cables.length ? 'plugged' : 'unplugged';
}

/** Every sound there is, made as it is needed. Each kind has one voice, and all motors share one, so no machine is too loud. */
export class Voices {
  readonly out: GainNode;
  /** Plays nothing, but still knows what happened. */
  quiet = false;
  private readonly hiss: AudioBuffer;
  private readonly last = new Map<Sound, { at: number; loud: number; gain: GainNode; sources: AudioScheduledSourceNode[] }>();
  private motors: { waves: OscillatorNode[]; filter: BiquadFilterNode; gain: GainNode } | null = null;
  private heard = -1;
  /** What has been told of this run. */
  private rung = false;
  private burnt = 0;
  private unplugged = 0;

  constructor(private readonly audio: BaseAudioContext) {
    this.out = audio.createGain();
    this.out.connect(audio.destination);
    this.hiss = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    const samples = this.hiss.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }

  play(sound: Sound, loud = 1, pitch = 1): void {
    if (this.quiet) return;
    const { audio } = this;
    const now = audio.currentTime;
    const before = this.last.get(sound);
    if (before && now - before.at < AGAIN && loud < before.loud * 1.5) return;
    before?.gain.gain.setTargetAtTime(0, now, FADE);
    for (const source of before?.sources ?? []) source.stop(now + 8 * FADE);
    const gain = audio.createGain();
    gain.gain.value = loud;
    gain.connect(this.out);
    this.last.set(sound, { at: now, loud, gain, sources: (sounds[sound] as readonly Note[]).map((note) => this.sing(note, now, pitch, gain)) });
  }

  private sing([wave, from, to, loud, seconds, after = 0]: Note, now: number, pitch: number, out: AudioNode): AudioScheduledSourceNode {
    const { audio } = this;
    const start = now + after;
    const end = start + seconds;
    const gain = audio.createGain();
    gain.connect(out);
    const glide = (hz: AudioParam): void => {
      hz.setValueAtTime(from * pitch, start);
      hz.exponentialRampToValueAtTime(to * pitch, end);
    };
    let source: AudioScheduledSourceNode;
    let most = loud;
    if (wave === 'noise') {
      const noise = (source = new AudioBufferSourceNode(audio, { buffer: this.hiss, loop: true }));
      const filter = audio.createBiquadFilter();
      filter.type = 'bandpass';
      glide(filter.frequency);
      noise.connect(filter).connect(gain);
      // The lower, the less of the hiss is left.
      most *= 75 / Math.sqrt(from * pitch);
      noise.start(start, Math.random());
    } else {
      const tone = (source = audio.createOscillator());
      tone.type = wave;
      glide(tone.frequency);
      tone.connect(gain);
      tone.start(start);
    }
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(most, start + RISE);
    gain.gain.exponentialRampToValueAtTime(1e-4, end);
    source.stop(end);
    source.addEventListener('ended', () => gain.disconnect());
    return source;
  }

  build(before: Blueprint, after: Blueprint): void {
    const sound = change(before, after);
    if (sound) this.play(sound);
  }

  /** After every step of a run. */
  listen(world: World): void {
    if (world.knock) this.hit(world.knock);
    if (world.far !== null) {
      if (world.blow > THUD) this.play('ball', Math.min(1, 0.2 + world.blow / 15));
    } else if (world.blow > LOUD || world.rung !== this.rung) this.play('bell', Math.min(1, 0.35 + world.blow / 4));
    if (world.burnt.size > this.burnt) this.play('burnt');
    if (world.unplugged.size > this.unplugged) this.play('unplugged');
    this.rung = world.rung;
    this.burnt = world.burnt.size;
    this.unplugged = world.unplugged.size;
  }

  private hit({ on, kg, blow }: Knock): void {
    const share = Math.min(1, Math.log(Math.max(1, kg * blow)) / Math.log(HARDEST));
    if (share > FAINTEST) this.play(on, share ** 2, (10 / kg) ** 0.2);
  }

  /** The motors as they turn now, once for every picture. */
  hum(b: Blueprint, world: World): void {
    const now = this.audio.currentTime;
    // It stands still while the browser holds the sound back.
    if (this.quiet || now === this.heard) return;
    this.heard = now;
    // How near its top speed each motor turns and how hard it strains. Harder ones count for more in the pitch.
    let [turning, straining, effort, power] = [0, 0, 0, 0];
    b.parts.forEach((p, i) => {
      if (p.kind !== 'motor' || world.burnt.has(i)) return;
      const turn = Math.min(1.3, (Math.abs(world.speeds[i]!) * gears[p.gear ?? 'middle'] * motor.strength) / battery.volts);
      const strain = Math.min(1, (Math.abs(world.amps[i]!) * motor.ohms) / battery.volts);
      const work = 0.15 * turn + strain;
      turning += turn * work;
      straining += strain * work;
      effort += work;
      power += work ** 2;
    });
    if (effort > 0) [turning, straining] = [turning / effort, straining / effort];
    const loud = Math.sqrt(power);
    const { waves, filter, gain } = (this.motors ??= this.start());
    const go = (to: AudioParam, value: number): void => void to.setTargetAtTime(value, now, 0.04);
    const hz = 60 + 100 * turning;
    waves.forEach((o, i) => go(o.frequency, hz * WAVES[i]![1]));
    go(filter.frequency, 250 + 700 * turning + 1100 * straining);
    go(gain.gain, (HUM * loud) / (0.6 + loud));
  }

  private start(): NonNullable<Voices['motors']> {
    const { audio } = this;
    const filter = audio.createBiquadFilter();
    const gain = audio.createGain();
    gain.gain.value = 0;
    filter.connect(gain).connect(this.out);
    const waves = WAVES.map(([wave, , share]) => {
      const tone = audio.createOscillator();
      const part = audio.createGain();
      tone.type = wave;
      part.gain.value = share;
      tone.connect(part).connect(filter);
      tone.start();
      return tone;
    });
    return { waves, filter, gain };
  }

  /** The run is over. */
  still(): void {
    const { audio, motors } = this;
    [this.rung, this.burnt, this.unplugged] = [false, 0, 0];
    this.motors = null;
    if (!motors) return;
    motors.gain.gain.setTargetAtTime(0, audio.currentTime, 0.05);
    for (const o of motors.waves) o.stop(audio.currentTime + 0.5);
    motors.waves[0]!.addEventListener('ended', () => motors.gain.disconnect());
  }
}
