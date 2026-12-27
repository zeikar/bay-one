import '@fontsource/do-hyeon';
import '@fontsource/ibm-plex-sans-kr/400.css';
import '@fontsource/ibm-plex-sans-kr/600.css';
import './ui/style.css';
import * as examples from './examples';
import { language, text } from './i18n';
import { fromLink, toLink } from './link';
import { Records } from './records';
import { eyesOf, keysOf, writeDown } from './script/keys';
import type { Lua } from './script/lua';
import { MOST_CODE, parseBlueprint, weightOf } from './sim/blueprint';
import type { Blueprint } from './sim/blueprint';
import { DT, loadPhysics, World } from './sim/world';
import { Bench } from './ui/bench';
import { el, isTap } from './ui/dom';
import { Drive } from './ui/drive';
import { Editor } from './ui/editor';
import { Sound } from './ui/sound';
import type { Place } from './sim/yard';
import { places } from './sim/yard';
import { SHORT } from './view/outside';
import { Stage } from './view/stage';

/** The door goes up while the machine is let down from its stand. */
const DOOR_SECONDS = 0.7;
const ui = document.querySelector<HTMLElement>('#ui')!;

const KEY = 'bay-one:machine';

/** The machine built last in this browser, for whoever comes back by the plain address. */
function fromLastTime(): Blueprint | null {
  try {
    return parseBlueprint(localStorage.getItem(KEY) ?? '');
  } catch {
    return null; // Storage is blocked.
  }
}

/** The blueprint in the page's address, so a reload keeps the machine and a link shares it. */
const fromAddress = (): Blueprint | null => fromLink(location.hash.slice(1));

/** How long a machine waits for Lua, in milliseconds. */
const PATIENCE = 8000;
let lua: Promise<Lua> | null = null;
/** Lua is fetched once there is code. After a failure the next try starts over. */
const fetchLua = (): Promise<Lua> =>
  (lua ??= Promise.all([import('./script/lua'), import('wasmoon/dist/glue.wasm?url')]).then(([{ loadLua }, wasm]) => loadLua(wasm.default)).catch((error: unknown) => {
    lua = null;
    throw error;
  }));

function openStage(canvas: HTMLCanvasElement): Stage | null {
  try {
    return new Stage(canvas);
  } catch (error) {
    console.error(error);
    return null;
  }
}

async function open(): Promise<void> {
  document.documentElement.lang = language;
  document.title = text.title;
  await loadPhysics();
  const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
  const stage = openStage(canvas);
  if (!stage) {
    ui.append(el('p', { className: 'notice' }, text.noWebgl));
    return;
  }

  const linked = location.hash.length > 1;
  let blueprint = fromAddress() ?? fromLastTime() ?? examples.car;
  let world: World | null = null;
  const sound = new Sound();
  let main = 0;
  let door = 0;
  let owed = 0;
  /** The machine stands still until its code is there. */
  let waiting = false;
  let told = false;
  let lastFocus: Element | null = null;
  let saving = 0;
  /** Where to go on the next time out, at each place that was done this time. */
  let next: [Place, number][] = [];
  /** The furthest of the distances that the ball flew this time. */
  let reached = -1;
  const records = { gap: new Records('bay-one:gaps', places.gap.length), bell: new Records('bay-one:bells', places.bell.length), ball: new Records('bay-one:balls', places.ball.length) };
  const save = (): void => {
    clearTimeout(saving);
    saving = 0;
    history.replaceState(null, '', `#${toLink(blueprint)}`);
    // Neither an emptied bay nor a look at an example or at what did a place is worth losing the player's own machine for.
    if (blueprint.parts.length === 0 || Object.values(examples).includes(blueprint) || Object.values(records).some((r) => r.holds(blueprint))) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(blueprint));
    } catch {
      // Storage is blocked, so the address is all there is.
    }
  };
  // Or copying the address would share the car.
  if (!linked && blueprint !== examples.car) save();

  stage.showBuild(blueprint);
  const drive = new Drive();
  const bench = new Bench(blueprint, stage, canvas, (b) => {
    sound.voices?.build(blueprint, b);
    blueprint = b;
    // Not on every change: Safari refuses more than ten a second.
    clearTimeout(saving);
    saving = setTimeout(save, 200);
    stage.showBuild(b);
    editor.show(b);
    bench.start.disabled = bench.link.disabled = b.parts.length === 0;
  }, () => saving && save(), records, (place, size) => {
    stage.outside.setSize(place, places[place][size]!, records[place].at(size) !== null);
    stage.outside.hangBell(place === 'bell' ? places.bell[size]! : null);
    stage.outside.teeUp(place === 'ball');
  });
  bench.start.disabled = bench.link.disabled = blueprint.parts.length === 0;
  bench.foot.append(sound.button);
  const editor = new Editor((code, more) => bench.setCode(code, more), fetchLua);
  editor.show(blueprint);
  bench.out.prepend(editor.button);
  // Or going out with it would have to wait. What goes wrong is told then.
  if (blueprint.code) fetchLua().catch(() => {});
  ui.append(bench.root, editor.root);
  if (linked && !fromAddress()) bench.say(text.badBlueprint);

  const cover = new ResizeObserver(() => stage.setCovered(bench.root.inert ? 0 : bench.board.offsetHeight));
  cover.observe(bench.board);

  function goOut(): void {
    if (world || blueprint.parts.length === 0) return;
    bench.leave();
    stage!.showBuild(blueprint);
    const rim = bench.place === 'bell' ? places.bell[bench.size.bell]! : null;
    const far = bench.place === 'ball' ? places.ball[bench.size.ball]! : null;
    const going = (world = new World(blueprint, places.gap[bench.size.gap], rim, far));
    sound.voices?.play('power');
    sound.voices?.play('door');
    next = [];
    reached = -1;
    // Whatever is steered is what to look at.
    main = Math.max(0, blueprint.parts.findIndex((p) => p.kind === 'lever' || p.kind === 'battery'));
    owed = 0;
    lastFocus = document.activeElement;
    canvas.blur();
    // Hidden rather than removed, which would scroll the shelf back to its start.
    bench.root.inert = true;
    drive.prepare(blueprint, bench.place !== 'gap', () => going.seconds, (n) => going.look(n - 1));
    const { code } = blueprint;
    waiting = code !== undefined;
    if (code !== undefined) {
      const [keys, eyes] = [keysOf(blueprint), eyesOf(blueprint)];
      // The connection may just hang. Lua that comes later is there for the next run.
      const late = new Promise<never>((_, no) => setTimeout(no, PATIENCE));
      setTimeout(() => world === going && waiting && drive.tell('fetching', text.fetching), 500);
      Promise.race([fetchLua(), late]).then((l) => world === going && drive.begin(l.start(code, keys, eyes)), () => world === going && drive.tell('noLua', text.noLua)).finally(() => {
        if (world === going) waiting = false;
      });
    }
    drive.corner.append(sound.button);
    ui.append(drive.root);
    stage!.setCovered(0);
  }

  /** `size` is what the machine did, and `done` how that is told. */
  function celebrate(place: Place, size = bench.size[place], done = places[place][size]!): void {
    const [sizes, kept] = [places[place], records[place]];
    const before = kept.at(size);
    kept.keep(size, blueprint);
    // Only the first time: whoever went back for a lighter machine stays at that size.
    const then = before ? bench.size[place] : kept.next;
    next.push([place, then]);
    // The bell has rung already.
    if (place !== 'bell') sound.voices?.play('over');
    const words = text.places[place].done(done, weightOf(blueprint), before && weightOf(before), then <= size ? null : sizes[then]!);
    if (place === 'ball') drive.tellFlight(words, true);
    else drive.tell(place, words, true);
    stage!.outside.setSize(place, sizes[bench.size[place]]!, true);
  }

  /** The ball came down further off than before. */
  function measure(flown: number): void {
    // Or it would say that the ball flew as far as the line when it was short of it.
    const metres = Math.floor(flown * 10) / 10;
    const size = places.ball.filter((d) => d <= flown).length - 1;
    if (size >= bench.size.ball && size > reached) {
      reached = size;
      // It flew over all the nearer ones too.
      for (let i = 0; i < size; i++) records.ball.keep(i, blueprint);
      celebrate('ball', size, metres);
    } else if (reached < 0 && flown > SHORT) drive.tellFlight(text.flown(metres, places.ball[bench.size.ball]!));
  }

  function goBack(): void {
    if (!world) return;
    // The panel stays with the place it was at, or getting over the gap would take away a bell that was missed.
    const { place: picked } = bench;
    for (const [place, size] of next) bench.pick(place, size);
    bench.face(picked);
    world.free();
    world = null;
    drive.end();
    sound.voices?.still();
    sound.voices?.play('noPower');
    door = 0;
    bench.foot.append(sound.button);
    drive.root.remove();
    bench.root.inert = false;
    if (lastFocus instanceof HTMLElement) lastFocus.focus();
    stage!.setCovered(bench.board.offsetHeight);
    stage!.garage.openDoor(0);
    stage!.showBuild(blueprint);
    stage!.comeBack();
    const { touched, tape } = drive.keys!;
    const written = touched ? writeDown(tape, MOST_CODE) : null;
    if (written === null) return;
    editor.offer(written);
    if (told || blueprint.code) return;
    bench.say(text.canWrite);
    told = true;
  }

  bench.link.addEventListener('click', () => {
    save();
    // Not there without https, and it can be refused.
    const copied = navigator.clipboard?.writeText(location.href) ?? Promise.reject(new Error('no clipboard'));
    copied.then(() => bench.say(text.copied), () => bench.say(text.notCopied));
  });
  bench.start.addEventListener('click', goOut);
  drive.stop.addEventListener('click', goBack);
  // Looking around ends in a click too, and picks nothing.
  let press = { x: 0, y: 0 };
  canvas.addEventListener('pointerdown', (e) => (press = { x: e.clientX, y: e.clientY }));
  canvas.addEventListener('click', (e) => world && isTap(press, e) && drive.watch(stage.partAt(e.clientX, e.clientY)));

  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && world) goBack();
    else if (e.code === 'Enter' && !(e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement)) {
      // Or the same press goes on to click whatever gets focus here.
      e.preventDefault();
      if (e.repeat) return;
      if (world) goBack();
      else goOut();
    }
  });
  // Someone else's link, opened in this tab. Our own changes to the address don't come through here.
  addEventListener('hashchange', () => {
    clearTimeout(saving);
    location.reload();
  });

  let last = performance.now();
  function frame(now: number): void {
    // A tab left in the background must not come back to minutes of running.
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (world) {
      if (door < 1) {
        door = Math.min(1, door + dt / DOOR_SECONDS);
        stage!.garage.openDoor(door);
      } else if (!waiting) {
        for (owed += dt; owed >= DT; owed -= DT) {
          const { flown } = world;
          drive.step(world.seconds);
          world.step(drive.position);
          sound.voices?.listen(world);
          if (world.flown > flown) measure(world.flown);
        }
      }
      stage!.showRun(blueprint, world, drive.position, main, (1 - door) ** 2, dt);
      sound.voices?.hum(blueprint, world);
      drive.show(world);
      if (world.crossed && !drive.knows('gap')) celebrate('gap');
      if (world.rung && !drive.knows('bell')) celebrate('bell');
    }
    stage!.render(dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

void open();
