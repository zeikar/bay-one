# Bay One

> A garage where you build machines out of parts that really affect each other, break them on a hill, and work out why.

A bay is the space in a garage where one car stands. This is the first one. The long-term dream is a world in the spirit of a certain movie's virtual universe: a place where people make a living by being good at something. It starts with one garage, because a garage is the only piece of that world that is fun alone.

## The question this version answers

**When the car slides back down the hill, do you want one more try?**

If not, nothing further down this page matters, and we change the garage before adding anything to it.

## One loop

1. A half-built electric buggy stands in the garage. You put parts on it by hand: anywhere they can stand, stacked, as many as you like.
2. The shutter goes up. The hill is right outside, and it gets steeper.
3. The car makes it, or something gives: the motor burns out, the battery runs dry, the wheels spin, it tips over backwards. A car that is too heavy never gets past the wooden bridge.
4. You see what gave and where, and go back to change one thing.

The first car fails, no single change is enough, and there is more than one way to fix it. Fixing one thing should uncover the next. The most of everything must not be an answer: that is what the bridge is for.

## Parts

Six kinds: chassis, wheels and gear, which every car has one of, and batteries, motors and heatsinks, which go on by hand. Where one goes matters: weight at the back presses the back tyres down and weight up high tips the car, a motor turns the axle it is nearer to, and a heatsink cools only what it touches. Joining them with wires by hand comes later.

**Every part is a few numbers on the outside, and an inside that can be opened later.** The car only ever sees the outside. A motor is its torque per amp, resistance, weight and the temperature it can stand. When the motor can be opened, a winding dial will produce those same numbers, and the car won't need to change.

The motor opens first, and only once the closed car is fun. Its one dial is the number of turns: few thick turns are strong, fast and thirsty; many thin ones are mild and draw less. If opening the motor isn't fun, no other part needs to open.

## How deep the physics goes

**Simulate only what a player can see and fix with a decision.** Everything below that is one number.

| | Simulated | Not simulated |
|---|---|---|
| Motion | weight, centre of gravity, collisions, tyre grip | body deformation, air flow |
| Drive | force and speed through the gear ratio, losses | teeth meshing |
| Electricity | voltage, current, resistance, charge left | magnetic fields, battery chemistry |
| Heat | one temperature per part, heating and cooling | heat spreading inside a part |
| Failure | a part past its limit burns out | fatigue, cracks |

Cause and effect must hold even where the numbers are simplified: what the player changed is what changed the result, and the same car driven the same way always does the same thing.

## Two rules kept for later

- **The simulation knows nothing about the screen.** It can move to a server, where it becomes the one true record of the world, or be ported behind a Unity client for VR.
- **A machine is a blueprint, saved as JSON.** Blueprints are what people will share, take apart and one day trade, and what an AI can design.

## How it grows

Each step waits until the one before it is fun.

1. **The garage.** Build a car, break it on the hill, fix it.
2. **Jobs.** A car comes in with a complaint ("it stops on every hill") and you find the cause. Because parts really affect each other, a fault is just a bad value in a good blueprint, with no script behind it.
3. **Other garages.** Swap blueprints and take apart what someone else built.
4. **A street.** Garages buy and sell parts. The first server appears here.
5. **A town, then planets.** Somewhere around here you put on a headset and use your hands.

From step 4 on, scarcity is what makes people need each other. If anyone can have anything by asking for it, nobody needs a mechanic.

Something large stands under a sheet in the corner of the garage. It is the last thing anyone will finish building here.

## Not yet

VR, multiplayer, an economy, world models, accounts, steering, an editor for making new parts. The browser is for finding out quickly whether fixing is fun; Unity comes when hands matter.
