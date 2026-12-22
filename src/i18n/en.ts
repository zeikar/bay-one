import { bridge } from '../sim/hill';
import { axleOf, GEAR_MASS } from '../sim/car';
import { touching } from '../sim/layout';
import { batteries, chassis, heatsinks, motors, wheels } from '../sim/parts';
import type { Placed } from '../sim/blueprint';
import type { Strings } from './types';
import { metres } from './types';

const degrees = (t: number): string => `${Math.round(t)}°C`;

export const en: Strings = {
  parts: { chassis: 'Chassis', wheels: 'Wheels', gear: 'Gear', battery: 'Batteries', motor: 'Motors', heatsink: 'Heatsinks', wiring: 'Battery wiring' },
  options: {
    chassis: { light: 'Light', long: 'Long' },
    wheels: { road: 'Road', trail: 'Trail', mud: 'Mud' },
    battery: { small: 'Small', medium: 'Medium', large: 'Large' },
    motor: { small: 'Small', medium: 'Medium', large: 'Large' },
    heatsink: { fins: 'Small', tower: 'Large' },
    wiring: { parallel: 'Side by side', series: 'In series' },
  },
  partName: (p) => `${{ small: 'Small', medium: 'Medium', large: 'Large', fins: 'Small', tower: 'Large' }[p.size]} ${p.part}`,
  partSpec(p) {
    const part = p as Placed;
    if (part.part === 'battery') return `${batteries[part.size].volts}V, ${batteries[part.size].mass}kg`;
    if (part.part === 'motor') return `${motors[part.size].mass + GEAR_MASS}kg, burns out at ${degrees(motors[part.size].maxTemp)}`;
    return `${heatsinks[part.size].mass}kg`;
  },
  partHere(p, all) {
    if (p.part === 'motor') return axleOf(p) === 'rear' ? 'Turns the back wheels here.' : 'Turns the front wheels here.';
    if (p.part === 'heatsink') return all.some((o) => o.part === 'motor' && touching(p, o)) ? 'Cools the motor it touches.' : 'Has to touch a motor to cool it.';
    return '';
  },
  chassisSpec: (b) => `${chassis[b.chassis].mass}kg, axles ${chassis[b.chassis].wheelbase}m apart`,
  wheelsSpec: (b) => `Grip ${wheels[b.wheels].grip}, ${wheels[b.wheels].mass}kg each`,
  gearSpec: (b) => `${b.gear}:1 ratio`,
  howTo: 'Drag parts onto the car. Stack them, or use as many as you like.',
  noPlace: 'It needs something to stand on.',
  full: 'There’s no room left for that.',
  letGo: 'Let go to take it off.',
  cameOff: (n) => (n === 1 ? 'One part had no room left and came off. Undo puts it back.' : `${n} parts had no room left and came off. Undo puts them back.`),
  carKeys: 'The car. Left and right pick a part, with Shift they move it, and Delete takes it off.',
  remove: 'Take it off',
  undo: 'Undo',
  gearEnds: { fast: 'Faster', strong: 'Stronger' },
  weight: (kg) => `Weighs ${kg}kg, bridge holds ${bridge.maxMass}kg`,
  start: 'Raise the shutter',
  pedal: 'Go',
  pedalHint: 'or hold Space',
  tow: 'Tow it back',
  back: 'Back to the garage',
  temp: (motor, count) => (count > 1 ? `Motor ${motor}` : 'Motor temperature'),
  charge: 'Battery',
  degrees,
  limit: (t) => `Burns out at ${degrees(t)}`,
  fromGarage: 'Garage',
  forces: { needed: 'Force the slope needs', motor: 'Force the motor has', grip: 'Force the tyres can hold' },
  alsoBurnt: (n) => (n === 1 ? 'One motor had burnt out before that.' : `${n} motors had burnt out before that.`),
  verdict(r) {
    const at = metres(r.road);
    switch (r.outcome) {
      case 'summit':
        return { title: 'Over the top', why: `It took ${r.seconds.toFixed(1)} seconds, and the motor got to ${degrees(r.peakTemp)}.` };
      case 'burnt':
        return {
          title: r.motors > 1 ? `The last motor burnt out at ${at}` : `The motor burnt out at ${at}`,
          why: {
            stopped: 'The motor was stuck with the current still flowing. A motor that can’t turn makes nothing but heat.',
            spinning: 'The tyres lost their grip first. The wheels spun, the car stayed put, and the motor kept heating up.',
            gripping: 'The harder a motor works, the more current it draws, and the faster it heats up.',
          }[r.wheels],
        };
      case 'slipped':
        return { title: `The wheels spun at ${at}`, why: 'The motor had force to spare, but the tyres couldn’t hold the ground. They hold only as well as the weight on the driven wheels lets them.' };
      case 'stalled':
        return { title: `Not enough force at ${at}`, why: 'The motor gave everything it had, and the slope needed more.' };
      case 'flipped':
        return { title: `It tipped over backwards at ${at}`, why: 'With the weight far back or high up, a hard push from the back wheels lifts the front.' };
      case 'bridge':
        return { title: 'The bridge gave way', why: `The car weighs ${r.mass}kg, and the bridge holds ${bridge.maxMass}kg.` };
      case 'dead':
        return r.missing === 'motor'
          ? { title: 'Nothing happened', why: 'There’s no motor on the car.' }
          : { title: 'Nothing happened', why: 'There’s no battery on the car.' };
      case 'empty':
        return { title: `The battery ran dry at ${at}`, why: 'The more current a car draws, the sooner its battery is empty.' };
    }
  },
  noWebgl: 'This browser can’t show the 3D view. Please try another one.',
  badBlueprint: 'The blueprint in this link couldn’t be read, so here is the first car instead.',
};
