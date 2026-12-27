# Bay One

A garage where you build machines out of a few simple parts that really affect each other, and switch them on.

Blocks, beams, plates, axles, wheels, motors, pistons, batteries, levers and eyes snap together on one grid. Join them with cables, turn on the power, and whatever you built does what physics says it does. Nothing in the simulation knows what a car is, yet you can build one. In English and Korean.

**Play it at [zeikar.dev/bay-one](https://zeikar.dev/bay-one/).** It is an early prototype, out to answer one question: can you build a machine nobody planned for?

[`VISION.md`](VISION.md) says what this is for and where it is going.

## Run it

Needs Node 22.12 or later.

```bash
npm install
npm run dev        # http://localhost:5173/bay-one/
npm test
npm run build
```

## Controls

**Building.** Pick a part, then click the face it goes on, or drag it there from the shelf. R turns it and T slides it along, so a beam can be held by its end. Click a part to change it, move it (M) or take it off (Delete). With the cable, click the two ends. Drag to look around, and Ctrl+Z (Cmd+Z on a Mac) undoes, and with Shift it redoes. With the keyboard, Tab to the 3D view: the arrow keys go from place to place and Enter puts the part there.

**Running.** Each lever has two keys, one above the other: the upper one is forwards. The car's left wheels are Q and A, its right wheels E and D. Click a motor or a piston to see its numbers. An eye on a cable lets power through only while it sees something near, or only while it doesn't. Enter turns the power on, and Enter or Esc brings the machine back.

**Code.** The Code button beside Power on opens a few lines of [Lua](https://www.lua.org) that press the keys for you:

```lua
while true do
  hold("Q", "E")   -- just these keys are down
  wait(0.2)        -- for so many seconds
  hold("A", "D")
  wait(0.6)
end
```

That is all of the frog's. A machine with eyes can also ask how many metres off things are, as the rover does: `look(1) < 1` is something in its way, and `look(2) > 0.4`, from an eye that looks down, is an edge. Drive a machine by hand, come back, and the game writes your run down as code. While the code drives, a key you press yourself goes first.

The machine is kept in the page's address, and Copy link at the bottom shares it. Saved, below the examples, keeps as many machines as you like in this browser, with a picture and a name. The browser also remembers the last one you built, and puts it there too when you go on with another machine.

## How it works

- `src/sim/` is the simulation: the grid, the parts, what holds what, where the power goes, and a world that runs it all with [Rapier](https://rapier.rs). It knows nothing about the screen, and the same machine with the same levers always does the same thing.
- `src/script/` presses the levers' keys, for a hand or for the machine's code. Lua runs in WebAssembly with [wasmoon](https://github.com/ceifa/wasmoon), fetched only once a machine has code, and kept from everything but the keys and the eyes.
- `src/view/` draws it with Three.js and never changes it.
- `src/ui/` is the bench where you build and the levers you drive with.
- `src/examples.ts` holds the machines to take apart.
- `src/link.ts` turns a machine into the letters in its link, and back.
- `src/i18n/` holds every word a player reads, one file per language. To add one, copy `en.ts`, translate it and list it in `index.ts`.

## License

[MIT](LICENSE)
