# Bay One

> A garage where you build machines out of a few simple parts that really affect each other, and switch them on.

A bay is the space in a garage where one machine stands. This is the first one. The long-term dream is a world in the spirit of a certain movie's virtual universe: a place where people make a living by being good at something. It starts with one garage, because a garage is the only piece of that world that is fun alone.

## The question this version answers

**Can you build a machine nobody planned for?**

The first version was a buggy on a hill, and its rules only knew buggies. A workshop has to make anything, so now the rules know parts and connections, and a car is just one thing they add up to. If people only ever rebuild the examples, the parts or the rules are wrong, and we change those before adding anything else.

## One loop

1. An example machine stands in the bay. You take it apart, change it, or start from nothing.
2. You snap parts together on a grid and join them with cables.
3. You turn on the power, and it does what you built, which is not always what you meant.
4. You see why, bring it back, and change it.

There is nothing to win. The yard has a hill, a ramp and a stack of crates, because machines need something to do.

## Parts

Eight and a cable: block, beam, plate, axle, wheel, motor, battery, lever.

**Few parts, one way to join them.** Faces that touch hold each other. A motor's steel end turns what is on it, an axle's lets it turn, and a wheel holds only by its hub. That is the whole rulebook.

**A part doesn't know what it is for.** A motor on a wheel makes a car, on a beam an arm, on a post a turntable. A new part earns its place by what it does with all the others, not by the one machine it was thought up for.

**Every part is a few numbers on the outside, and an inside that can be opened later.** The world only ever sees the outside. When a motor can be opened, a winding dial will produce those same numbers, and no machine will need to change.

**What a player misses while building is the next part.** Waiting for someone to miss them: propeller, rope, spring. A motor that can be opened comes after those.

**A workshop, not a contraption game.** An earlier plan had parts tearing off a contraption on its way over a hill, and it started to feel like Bad Piggies. So there is no course to survive, and parts don't fall off for the fun of it.

## How deep the physics goes

**Simulate only what a player can see and fix with a decision.** Everything below that is one number.

| | Simulated | Not simulated |
|---|---|---|
| Motion | weight, balance, collisions, tyre grip | bending, air flow |
| Drive | force and speed through the gear, rubbing | teeth meshing |
| Electricity | voltage, current, resistance, charge left, short circuits | magnetic fields, battery chemistry |
| Heat | one temperature per motor, heating and cooling | heat spreading inside a part |
| Failure | a motor past its limit burns out, a cable pulled too far comes out | fatigue, cracks |

Cause and effect must hold even where the numbers are simplified: what the player changed is what changed the result, and the same machine run the same way always does the same thing.

## Three rules kept for later

- **The simulation knows nothing about the screen.** It can move to a server, where it becomes the one true record of the world, or be ported behind a Unity client for VR.
- **Deep in the bay, shallow in the world.** A street full of machines can't all be simulated in full. The bay works out what a machine can do, and the world will use that summary.
- **A machine is a blueprint, saved as JSON.** Blueprints are what people will share, take apart and one day trade, and what an AI can design.

## How it grows

Each step waits until the one before it is fun.

1. **The garage.** Build a machine, switch it on, fix it.
2. **Jobs.** A machine comes in with a complaint ("it stops on every hill") and you find the cause. Because parts really affect each other, a fault is just a bad value in a good blueprint, with no script behind it.
3. **Other garages.** Swap blueprints and take apart what someone else built.
4. **A street.** Garages buy and sell parts. The first server appears here.
5. **A town, then planets.** Somewhere around here you put on a headset and use your hands.

From step 4 on, scarcity is what makes people need each other. If anyone can have anything by asking for it, nobody needs a mechanic.

Something large stands under a sheet in the corner of the garage. It is the last thing anyone will finish building here.

## Not yet

VR, multiplayer, an economy, world models, accounts, an editor for making new parts. The browser is for finding out quickly whether building is fun; Unity comes when hands matter.
