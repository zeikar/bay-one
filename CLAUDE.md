# CLAUDE.md

`VISION.md` is what the game is. Read it before any gameplay decision, and put game design there, not here.

## Commands

```bash
npm run dev        # http://localhost:5173/bay-one/
npm test           # vitest run
npm run typecheck
npm run build      # typecheck, then vite build
```

## How we work

**Play first.** Every change ends with something the user can play in a few minutes, and their reaction decides what comes next. Pushing `main` deploys to https://zeikar.dev/bay-one/ (`.github/workflows/deploy.yml`).

**General rules, few parts.** The simulation knows parts, faces and cables, and no machine: a new ability is a new part or a rule every part follows, never a special case for one machine. No plugin systems or ECS. Flag anything on `VISION.md`'s "Not yet" list before building it.

## Architecture

```text
view, ui → sim
ui → i18n → sim
ui → script → sim
```

- `src/sim/` imports nothing but itself and Rapier, uses no clock and no randomness, and names no machine (`src/architecture.test.ts` checks all three). It advances in fixed steps of `DT`.
- `parts.ts` is the catalogue: the cells a part fills and what each face does (`solid` holds fast, `turning` lets the other side spin, `pushing` carries it in and out, `blank` holds nothing). A part's own `+y` is its spindle, its axle or the way it pushes.
- `build.ts` decides what holds what and where a part may go. `world.ts` makes one rigid body of everything held fast, and a joint only where a face turns or pushes, so big machines stay steady.
- `power.ts` follows cables from the batteries outwards. A cable has two cores, so one is a whole circuit; a lever passes it on, swaps the cores, or joins the motor's own two, which brakes it.
- A motor is a velocity motor on Rapier's joint (`push` in `world.ts`), so the solver finds the speed it and its load agree on, and current and heat are read afterwards. Pushing with a torque worked out beforehand overshoots on light loads, and easing it to stop that burns them out.
- Of two motors that face opposite ways, one is put on reversed (`facesBack` in `build.ts`), so wheels on both sides drive the same way without the player setting anything. The arrows on a motor (`bricks.ts`) show the way it turns and its gear.
- An eye (`lookAhead` in `world.ts`) casts one ray from its lens after every step, so what it sees belongs to the state between two steps, for the code and for the power alike. Rapier only finds things for `castRay` on the world once it has stepped, so before the first step every shape is asked by itself. The ray starts inside the eye, or one from a lens on the ground would start below it and see nothing. It sees the machine's own parts too. `trace` takes it for a lever that is on or off.
- Without power, a motor in the `HOLDING` gear gets a fixed joint beside its own (`hold` in `world.ts`). Braking its speed instead, however hard, lets a loaded arm sink.
- A piston is a motor that goes straight (`driven` in `parts.ts`): the same volts, current and heat, with newtons and metres in place of newton metres and radians. Its head is a second body, so it pushes with nothing on it. It is held like a motor in the holding gear without power, and also once it gets to an end, where it takes no current either: at the end of its way it would burn out within seconds of a lever held down. One that others hold just short of its end counts as there too (`SHORT` in `world.ts`).
- Rapier keeps old contact points while a wheel rolls on, which pushes it along on level ground, so `step` sets every wheel's shape again to drop them. A little push is left, which `BEARING` and `ROLLING` hold back: with less of either, carts over 550 kg creep. Giving wheels flat sides instead makes machines over about 350 kg hop.
- The places outside are in `places` in `yard.ts`, each with its sizes. The bell stands in the yard only on a run it is picked for (`rim` in `world.ts`), because at its lowest it stops tall machines that get over the gap. It counts as rung when it moves, since untouched it hangs perfectly still. Contact events fired for parts that were still 16 mm away.
- The ball stands in the yard only on a run with a distance to beat (`far` in `world.ts`). What touches it is told by its path, which nothing else bends: Rapier says how strongly a part pushed it, but often forgets the push of the ground when the ball bounces. A flight that beats the picked distance counts for every nearer one and every one it covers (`measure` in `main.ts`), or a good machine would have to hit the same ball ten times over.
- After a hit the camera only moves over, without turning (`toSee` in `stage.ts`), just far enough to have the machine and the ball in the picture, and comes back once the ball is down.
- Code only presses keys: `Keys` in `src/script/keys.ts` puts what the hands hold over what the code holds, lever by lever, and `position` is all the world gets of it. The world never sees Lua, so `src/sim/` keeps `code` in a blueprint without reading it.
- `Drive.step` runs the code before every step of the world, with half a step added to the time, so that a `wait` ends on the step nearest to it. The tape is written in thousandths of a second, finer than `DT`, and played back it gives the very same run (`keys.test.ts`).
- Code comes from strangers' links. `src/script/lua.ts` builds the few names it may use from nothing, and stops it by counting instructions: a hook that yields, which `pcall` couldn't catch, and no error. An instruction can still take long when it goes through long words or many arguments, so functions are given little, memory is short, and time spent is a last limit. Anything new in there (a sensor, a library) mustn't bring in the clock, chance, addresses in `tostring`, the order of `pairs`, or a C function that runs long without counting, as `math.max` of long words or string patterns do.
- wasmoon fetches its wasm from unpkg.com unless it is given the address, so always give it. Lua and its wasm (about 150 KB) load once a machine has code or some is typed, and the machine stands still until then.
- Every sound is a list of waves and noise in `src/ui/voices.ts`. Each kind has one voice, which the next of its kind takes over, and all motors share one hum: that keeps big machines from getting louder and louder. `knock` in `world.ts` only reads speeds, so it changes no run.
- Every word a player reads is in `src/i18n/`, in English and Korean: change both together. The browser's language picks one until the player does.
- `own.ts` keeps the machine the player built last. One that came into the bay whole (an example, a record, a saved one, a link, or after Clear) begins a new `Line`, which every step to undo carries along, and takes that place only once it is changed. Then the old one goes to the saved ones first, and so does one that another tab wrote there meanwhile. Saved machines are kept as their links (`saved.ts`), and one that can't be read stays in the storage, for it may be from a newer version.
- `Studio` in `bricks.ts` takes its pictures on the page's own canvas, so never within a frame, or the picture would show in the window.
- A blueprint can arrive from someone else's link: read it only through `parseBlueprint`, and keep old ones readable (or raise `v`) when a part changes. Links are written short (`link.ts`): a new kind or gear goes at the end of its list there (an eye stands there once for each of its distances, because three bits don't hold all its choices), and links that hold JSON still open.

## Balance

Numbers in `parts.ts` have to feel right, and to keep machines apart at the gap in the road: which one crosses which width is in `world.test.ts`, and a player's saved crossings (`records.ts`) stop being true when weight, grip or gears change. The same goes for the bell's heights: the grabber rings the first, and an upright column as tall as the bay doesn't reach the second. And of the ball's distances: the example car beats the first just by driving at it, because the tee is low enough for its bumper to send the ball on ahead (10 cm higher and it lands on the car), and only two fast motors in line on a balanced arm beat the last. And of the piston's `ohms`: with a third less, a bare pole of stacked pistons that tips over and pushes off was the lightest thing at four of the bell's heights. `world.test.ts` holds what must stay true: the example machines drive, turn, climb, walk, swing, lift and hop, the rover goes about for over three minutes without falling off or getting stuck (`keys.test.ts`; its first tries hung on a tree and beside the ramp after nearly three, and backed off the edge in about one yard of ten, so try a change to it in many yards), a motor that can't turn burns out, and one with nothing to turn doesn't.

## Checking in a browser

- Wait for `.board`: `.bench` holds only fixed children, so it has no size and automation takes it for hidden.
- On the live site, set `localStorage.ga_internal = '1'` before the page loads, or the visit counts in Analytics.
- After a physics change, also run a machine of over 400 kg, one with free wheels, and one light part on a strong motor. Each of these has broken while the example car drove fine.
- `docs/images/car.webp` (README) and `public/share.jpg` (link previews, 1200x630) are captures of the running game. Retake them when what they show changes.

## Known problems

- Machines drive through the sheet in the corner of the garage. The bay overlaps it, so a machine built there would burst away from anything solid.
- When a lever that stays and one that doesn't share a pair of keys, Enter on their pad gets out of step.
