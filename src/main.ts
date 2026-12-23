import '@fontsource/do-hyeon';
import '@fontsource/ibm-plex-sans-kr/400.css';
import '@fontsource/ibm-plex-sans-kr/600.css';
import './ui/style.css';
import * as examples from './examples';
import { language, text } from './i18n';
import { fromLink, toLink } from './link';
import { Records } from './records';
import { parseBlueprint, weightOf } from './sim/blueprint';
import type { Blueprint } from './sim/blueprint';
import { DT, loadPhysics, World } from './sim/world';
import { Bench } from './ui/bench';
import { Chime } from './ui/chime';
import { el, isTap } from './ui/dom';
import { Drive } from './ui/drive';
import type { Place } from './sim/yard';
import { places } from './sim/yard';
import { Stage } from './view/stage';

/** The door goes up while the machine is let down from its stand. */
const DOOR_SECONDS = 0.7;
/** Metres a second that a blow has to change the bell's speed by to be heard, but for the first. */
const LOUD = 0.3;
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
  const chime = new Chime();
  let main = 0;
  let door = 0;
  let owed = 0;
  let lastFocus: Element | null = null;
  let saving = 0;
  /** Where to go on the next time out, at each place that was done this time. */
  let next: [Place, number][] = [];
  const records = { gap: new Records('bay-one:gaps', places.gap.length), bell: new Records('bay-one:bells', places.bell.length) };
  const save = (): void => {
    clearTimeout(saving);
    saving = 0;
    history.replaceState(null, '', `#${toLink(blueprint)}`);
    // Neither an emptied bay nor a look at an example or at what did a place is worth losing the player's own machine for.
    if (blueprint.parts.length === 0 || Object.values(examples).includes(blueprint) || records.gap.holds(blueprint) || records.bell.holds(blueprint)) return;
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
    blueprint = b;
    // Not on every change: Safari refuses more than ten a second.
    clearTimeout(saving);
    saving = setTimeout(save, 200);
    stage.showBuild(b);
    bench.start.disabled = bench.link.disabled = b.parts.length === 0;
  }, () => saving && save(), records, (place, size) => {
    stage.outside.setSize(place, places[place][size]!, records[place].at(size) !== null);
    stage.outside.hangBell(place === 'bell' ? places.bell[size]! : null);
  });
  bench.start.disabled = bench.link.disabled = blueprint.parts.length === 0;
  ui.append(bench.root);
  if (linked && !fromAddress()) bench.say(text.badBlueprint);

  const cover = new ResizeObserver(() => stage.setCovered(bench.root.inert ? 0 : bench.board.offsetHeight));
  cover.observe(bench.board);

  function goOut(): void {
    if (world || blueprint.parts.length === 0) return;
    bench.leave();
    stage!.showBuild(blueprint);
    const rim = bench.place === 'bell' ? places.bell[bench.size.bell]! : null;
    world = new World(blueprint, places.gap[bench.size.gap], rim);
    if (rim !== null) chime.wake();
    next = [];
    // Whatever is steered is what to look at.
    main = Math.max(0, blueprint.parts.findIndex((p) => p.kind === 'lever' || p.kind === 'battery'));
    owed = 0;
    lastFocus = document.activeElement;
    canvas.blur();
    // Hidden rather than removed, which would scroll the shelf back to its start.
    bench.root.inert = true;
    drive.prepare(blueprint, rim !== null);
    ui.append(drive.root);
    stage!.setCovered(0);
  }

  function celebrate(place: Place): void {
    const [size, sizes, kept] = [bench.size[place], places[place], records[place]];
    const before = kept.at(size);
    kept.keep(size, blueprint);
    // Only the first time: whoever went back for a lighter machine stays at that size.
    const then = before ? size : kept.next;
    next.push([place, then]);
    drive.tell(place, text.places[place].done(sizes[size]!, weightOf(blueprint), before && weightOf(before), then === size ? null : sizes[then]!), true);
    stage!.outside.setSize(place, sizes[size]!, true);
  }

  function goBack(): void {
    if (!world) return;
    // The panel stays with the place it was at, or getting over the gap would take away a bell that was missed.
    const { place: picked } = bench;
    for (const [place, size] of next) bench.pick(place, size);
    bench.face(picked);
    world.free();
    world = null;
    door = 0;
    drive.root.remove();
    bench.root.inert = false;
    if (lastFocus instanceof HTMLElement) lastFocus.focus();
    stage!.setCovered(bench.board.offsetHeight);
    stage!.garage.openDoor(0);
    stage!.showBuild(blueprint);
    stage!.comeBack();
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
      } else {
        for (owed += dt; owed >= DT; owed -= DT) {
          const silent = !world.rung;
          world.step(drive.position);
          if (world.blow > LOUD || (silent && world.rung)) chime.ring(world.blow);
        }
      }
      stage!.showRun(blueprint, world, drive.position, main, (1 - door) ** 2, dt);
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
