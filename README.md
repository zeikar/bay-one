# Bay One

A garage where you build machines out of parts that really affect each other, break them on a hill, and work out why.

Choose the parts of a small electric buggy, raise the shutter and hold the pedal. The hill gets steeper until the car makes it or something gives, and a repair tag tells you what gave and where. In English and Korean.

**Play it at [zeikar.dev/bay-one](https://zeikar.dev/bay-one/).** It is an early prototype, out to answer one question: when the car slides back down the hill, do you want one more try?

[`VISION.md`](VISION.md) says what this is for and where it is going.

## Run it

Needs Node 22.12 or later.

```bash
npm install
npm run dev        # http://localhost:5173/bay-one/
npm test
npm run build
```

Hold Space (or the pedal button) to drive. Enter raises the shutter, and brings you back once a run is over.

The car you build is kept in the page's address, so copying the link shares it.

## How it works

- `src/sim/` is the simulation: a parts catalogue, the electric drive and its heat, the hill, and a run, with [Rapier](https://rapier.rs) for the moving bodies. It knows nothing about the screen, and the same car driven the same way always gives the same result.
- `src/view/` draws it with Three.js and never changes it.
- `src/ui/` is the tool board, the gauges and the repair tag.
- `src/i18n/` holds every word a player reads, one file per language. To add one, copy `en.ts`, translate it and list it in `index.ts`.

## License

[MIT](LICENSE)
