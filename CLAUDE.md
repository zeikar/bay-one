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

**Build the garage, not an engine.** No plugin systems, ECS or editors. Flag anything on `VISION.md`'s "Not yet" list before building it.

## Architecture

```text
view, ui → sim
ui → i18n → sim
```

- `src/sim/` imports nothing but itself and Rapier, and uses no clock and no randomness (`src/architecture.test.ts` checks both). It advances in fixed steps of `DT`.
- `parts.ts` holds numbers only. Every word a player reads is in `src/i18n/`, in English and Korean: change both together. The browser's language picks one until the player does.
- `car.ts` turns a blueprint into the numbers a run needs. The drawn parts in `src/view/carModel.ts` sit along the car where `car.ts` puts their weight, so move both together.
- A blueprint can arrive from someone else's link: read it only through `parseBlueprint`, and keep old ones readable (or raise `v`) when a part changes.

## Balance

Changing a number in `parts.ts`, `car.ts` or `hill.ts` changes who gets up the hill. `run.test.ts` holds what must stay true: the first car burns out well up the road, no single swap wins, and the biggest of everything breaks the bridge. At the first tuning about 9% of all builds reached the top with the pedal held down. Sweep with a throwaway test that loops over the catalogue, and don't commit it.
