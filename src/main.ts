import '@fontsource/do-hyeon';
import '@fontsource/ibm-plex-sans-kr/400.css';
import '@fontsource/ibm-plex-sans-kr/600.css';
import './ui/style.css';
import { language, text } from './i18n';
import { firstCar, parseBlueprint } from './sim/blueprint';
import type { Blueprint } from './sim/blueprint';
import { DT, loadPhysics, Run } from './sim/run';
import { Board } from './ui/board';
import { Dash } from './ui/dash';
import { el } from './ui/dom';
import { repairTag } from './ui/tag';
import { Stage } from './view/stage';

const DOOR_SECONDS = 0.7;
/** The way back appears where the pedal was, so a tap meant for the pedal must not press it. */
const BACK_AFTER_MS = 700;
const ui = document.querySelector<HTMLElement>('#ui')!;

/** The blueprint in the page's address, so a reload keeps the car and a link shares it. */
function fromAddress(): Blueprint | null {
  try {
    return parseBlueprint(decodeURIComponent(location.hash.slice(1)));
  } catch {
    return null; // Not percent-encoding we wrote.
  }
}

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
  // The road signs are drawn once, so their font has to be here first.
  const signs = document.fonts.load('92px "Do Hyeon"', '0123456789mkg').catch((error: unknown) => console.error(error));
  await Promise.all([loadPhysics(), signs]);
  const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
  const stage = openStage(canvas);
  if (!stage) {
    ui.append(el('p', { className: 'notice' }, text.noWebgl));
    return;
  }

  let blueprint = fromAddress() ?? firstCar;
  let run: Run | null = null;
  let door = 0;
  let pedal = false;
  let furthest = 0;
  let owed = 0;
  let lastFocus: Element | null = null;

  const dash = new Dash();
  stage.showCar(blueprint);
  const board = new Board(blueprint, stage, canvas, (b) => {
    blueprint = b;
    history.replaceState(null, '', `#${encodeURIComponent(JSON.stringify(b))}`);
    stage.showCar(b);
  });
  const back = el('button', { className: 'go', type: 'button' }, text.back);
  const slip = el('div', { className: 'slip' });
  if (location.hash.length > 1 && !fromAddress()) slip.append(el('p', { className: 'tag' }, text.badBlueprint));
  ui.append(slip, board.root);

  const cover = new ResizeObserver(() => stage.setCovered(board.root.inert ? 0 : board.root.offsetHeight));
  cover.observe(board.root);
  stage.setCovered(board.root.offsetHeight);

  function goOut(): void {
    if (run) return;
    board.cancel();
    run = new Run(blueprint);
    pedal = false;
    owed = 0;
    slip.replaceChildren();
    lastFocus = document.activeElement;
    canvas.blur();
    // Hidden rather than removed, which would scroll the board back to its start.
    board.root.inert = true;
    ui.append(dash.root);
    dash.prepare(run);
    stage!.setCovered(0);
  }

  function goBack(): void {
    if (!run) return;
    run.free();
    run = null;
    door = 0;
    pedal = false;
    dash.root.remove();
    back.remove();
    board.root.inert = false;
    if (lastFocus instanceof HTMLElement) lastFocus.focus();
    stage!.setCovered(board.root.offsetHeight);
    stage!.garage.openDoor(0);
    stage!.showCar(blueprint);
    stage!.render(null, 0, true);
  }

  function finish(done: Run): void {
    furthest = Math.max(furthest, done.best);
    stage!.outside.plantFlag(furthest);
    slip.replaceChildren(repairTag(done.report!, done.car.motors.map((m) => m.maxTemp)));
    dash.root.remove();
    back.disabled = true;
    setTimeout(() => (back.disabled = false), BACK_AFTER_MS);
    ui.append(back);
  }

  board.start.addEventListener('click', goOut);
  dash.tow.addEventListener('click', goBack);
  back.addEventListener('click', goBack);

  dash.pedal.addEventListener('pointerdown', (e) => {
    dash.pedal.setPointerCapture(e.pointerId);
    pedal = true;
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) dash.pedal.addEventListener(type, () => (pedal = false));
  dash.pedal.addEventListener('contextmenu', (e) => e.preventDefault());

  addEventListener('keydown', (e) => {
    if (e.code === 'Space' && run && !run.report) {
      // Also keeps a held pedal from pressing whichever button has focus.
      e.preventDefault();
      pedal = true;
    } else if (e.code === 'Enter' && e.repeat) {
      e.preventDefault();
    } else if (e.code === 'Enter' && !(e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement)) {
      // Or the same press goes on to click whatever gets focus here.
      e.preventDefault();
      if (!run) goOut();
      else if (run.report) goBack();
    }
  });
  addEventListener('keyup', (e) => {
    if (e.code !== 'Space') return;
    if (run && !run.report) e.preventDefault();
    pedal = false;
  });
  // Someone else's link, opened in this tab. Our own changes to the address don't come through here.
  addEventListener('hashchange', () => location.reload());
  addEventListener('blur', () => (pedal = false));

  let last = performance.now();
  let first = true;
  function frame(now: number): void {
    // A tab left in the background must not come back to minutes of driving.
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (run) {
      if (door < 1) {
        door = Math.min(1, door + dt / DOOR_SECONDS);
        stage!.garage.openDoor(door);
      } else if (!run.report) {
        for (owed += dt; owed >= DT; owed -= DT) run.step(pedal);
        dash.show(run);
        if (run.report) finish(run);
      }
      dash.pedal.classList.toggle('down', pedal);
    }
    stage!.render(run, dt, first);
    first = false;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

void open();
