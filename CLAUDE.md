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
```

- `src/sim/` imports nothing but itself and Rapier, uses no clock and no randomness, and names no machine (`src/architecture.test.ts` checks all three). It advances in fixed steps of `DT`.
- `parts.ts` is the catalogue: the cells a part fills and what each face does (`solid` holds fast, `turning` lets the other side spin, `blank` holds nothing). A part's own `+y` is its spindle or its axle.
- `build.ts` decides what holds what and where a part may go. `world.ts` makes one rigid body of everything held fast, and a joint only where a face turns, so big machines stay steady.
- `power.ts` follows cables from the batteries outwards. A cable has two cores, so one is a whole circuit; a lever passes it on, swaps the cores, or joins the motor's own two, which brakes it.
- A motor is a velocity motor on Rapier's joint (`push` in `world.ts`), so the solver finds the speed it and its load agree on, and current and heat are read afterwards. Pushing with a torque worked out beforehand overshoots on light loads, and easing it to stop that burns them out.
- Rapier's round cylinder creeps off by itself on level ground, so every shaft without a motor rubs a little (`BEARING`), and so does the ground under wheels on no shaft (`ROLLING`). Giving wheels flat sides instead makes machines over about 350 kg hop.
- Every word a player reads is in `src/i18n/`, in English and Korean: change both together. The browser's language picks one until the player does.
- A blueprint can arrive from someone else's link: read it only through `parseBlueprint`, and keep old ones readable (or raise `v`) when a part changes.

## Balance

There is no winning, so numbers in `parts.ts` only have to feel right. `world.test.ts` holds what must stay true: the example machines drive, turn, climb, walk and swing, a motor that can't turn burns out, and one with nothing to turn doesn't.

## Checking in a browser

- Wait for `.board`: `.bench` holds only fixed children, so it has no size and automation takes it for hidden.
- On the live site, set `localStorage.ga_internal = '1'` before the page loads, or the visit counts in Analytics.
- After a physics change, also run a machine of over 400 kg, one with free wheels, and one light part on a strong motor. Each of these has broken while the example car drove fine.

## Known problems

- The browser remembers one machine, so changing one from someone else's link replaces the player's own (`save` in `main.ts`).
- A big machine makes a link of 16,000 characters or so, which some chat apps cut.
- Parts that fall off the edge of the yard freeze one by one, so a machine ends up in pieces in the air.
- A wheel fixed to a body that also has a shaft creeps slowly on level ground (`loose` in `world.ts` leaves such bodies out).
- When a lever that stays and one that doesn't share a pair of keys, Enter on their pad gets out of step.
