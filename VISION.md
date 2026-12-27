# Bay One

> A garage where you build machines out of a few simple parts that really affect each other, and switch them on.

A bay is the space in a garage where one machine stands. This game is that garage and the yard outside it. It began as the first room of a much larger virtual world, but that world is a project of its own now, and nothing here is built for its sake. Bay One only has to be a good place to build a machine and watch it go.

## The question this version answers

**Can you build a machine nobody planned for?**

The first version was a buggy on a hill, and its rules only knew buggies. A workshop has to make anything, so now the rules know parts and connections, and a car is just one thing they add up to. If people only ever rebuild the examples, the parts or the rules are wrong, and we change those before adding anything else.

## One loop

1. An example machine stands in the bay. You take it apart, change it, or start from nothing.
2. You snap parts together on a grid and join them with cables.
3. You turn on the power, and it does what you built, which is not always what you meant.
4. You see why, bring it back, and change it.

There is nothing to finish, but there is always a next thing to try. The road out of the garage has a gap in it, and each time a machine gets across, the gap is 40 cm wider the next time. Or a bell hangs over that road, and each time something strikes it, it hangs 80 cm higher the next time. Or a ball lies on a tee there, and each time it flies over a line, the next line is farther off. The garage keeps the lightest machine for each width, height and distance. It never says what to build, nothing is locked behind it, and it can be ignored. The hill, the crates and the shelf are there because machines need something to do.

**A place earns its spot only if two machines that look nothing alike can do it.** Speed, length and motors in line each get further over the gap in their own way. An arm that lifts reaches the bell, and so does a long tail that flies over when the wheels are thrown back. From its second height on, the bell hangs above anything that can be built in the bay, so something has to lift, swing or tip. The ball flies off a bumper, a nose swung round on the spot, or an arm that turns over, and the lightest that reaches a line is another kind of machine at another distance. Only the flight counts, from the machine's last touch to the ball's first touch of anything else, so nobody gets it there by pushing. No clock, no stars, no order, no score but the one number a player can see and change.

## Parts

Ten and a cable: block, beam, plate, axle, wheel, motor, piston, battery, lever, eye.

**Few parts, one way to join them.** Faces that touch hold each other. A motor's steel end turns what is on it, an axle's lets it turn, a piston's pushes it straight out and pulls it back, and a wheel holds only by its hub. That is the whole rulebook.

**A part doesn't know what it is for.** A motor on a wheel makes a car, on a beam an arm, on a post a turntable. A piston under a car makes it hop, at the end of a beam it punches, and beside an axle it lifts an arm. An eye only knows how far off the nearest thing in front of it is: looking down it finds an edge, looking ahead a wall, looking up a bell. A new part earns its place by what it does with all the others, not by the one machine it was thought up for.

**Every part is a few numbers on the outside, and an inside that can be opened later.** The world only ever sees the outside. When a motor can be opened, a winding dial will produce those same numbers, and no machine will need to change.

**What a player misses while building is the next part.** Waiting for someone to miss them: propeller, rope, spring. A motor that can be opened comes after those.

**A workshop, not a contraption game.** An earlier plan had parts tearing off a contraption on its way over a hill, and it started to feel like Bad Piggies. So there is no course to survive, and parts don't fall off for the fun of it.

## Code

**Code is a second pair of hands.** A machine can carry a few lines of Lua that press its keys: `hold` the keys that are down, `wait` so many seconds, `look` through one of its eyes, and whatever Lua makes of those three. It can do nothing a hand can't, so what moves is still only what was built. A hand on a key goes before the code.

**Nobody has to start from an empty page.** Drive a machine yourself, and the run can be written down as code that does exactly the same. Changing a number in it is the first step of learning to write it.

The code is part of the blueprint, travels with the link, and knows no clock and no chance, so a machine with code does the same thing every time too. The lightest machine that did something may have code, and says so. Code never becomes the only way to do something: an eye on a cable lets power through by what it sees, so a machine can stop at an edge or turn away from a wall without a line of it.

## How deep the physics goes

**Simulate only what a player can see and fix with a decision.** Everything below that is one number.

| | Simulated | Not simulated |
|---|---|---|
| Motion | weight, balance, collisions, tyre grip, the air that slows the ball | bending, air flow round a machine |
| Drive | force and speed through the gear, rubbing | teeth meshing |
| Electricity | voltage, current, resistance, charge left, short circuits | magnetic fields, battery chemistry |
| Heat | one temperature per motor or piston, heating and cooling | heat spreading inside a part |
| Failure | a motor or piston past its limit burns out, a cable pulled too far comes out | fatigue, cracks |

Cause and effect must hold even where the numbers are simplified: what the player changed is what changed the result, and the same machine run the same way always does the same thing.

## Two rules to keep

- **The simulation knows nothing about the screen.** It can be tested without one, and the same machine run the same way always does the same thing.
- **A machine is a blueprint, saved as JSON.** Blueprints are what people share and take apart.

And one for the garage: **looking at another machine never costs a player their own.** They save the ones they want to keep, and the one they were building is kept for them when they go on with another.

## How it grows

Each step waits until the one before it is fun.

1. **Nothing in the way.** A machine is never lost, it says why it doesn't work, and changing it is as easy as building it.
2. **Machines that hold.** Arms that stay where they are put, a crate to lift and a shelf to put it on.
3. **A reason to build the next one.** The gap that grows, and the bell and the ball that each ask for a different kind of machine.
4. **New parts,** as players miss them.
5. **Swapping machines.** Other people's machines to take apart.

Something large stands under a sheet in the corner of the garage. It is the last thing anyone will finish building here.

## Not yet

Broken machines to repair for someone else, VR, multiplayer, an economy, accounts, an editor for making new parts.
