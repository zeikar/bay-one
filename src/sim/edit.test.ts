import { expect, it } from 'vitest';
import { car } from '../examples';
import { parseBlueprint } from './blueprint';
import { plug, takeOff } from './edit';

const wires = (b: typeof car): string[] => b.cables.map((c) => c.map((i) => `${b.parts[i]!.kind} ${b.parts[i]!.at.join()}`).join(' to ')).sort();

it('takes off any part and leaves every other cable where it was', () => {
  car.parts.forEach((p, i) => {
    const less = takeOff(car, i);
    expect(less.parts).toHaveLength(car.parts.length - 1);
    expect(wires(less)).toEqual(wires(car).filter((w) => !w.split(' to ').includes(`${p.kind} ${p.at.join()}`)));
    expect(parseBlueprint(JSON.stringify(less))).toEqual(less);
  });
});

it('plugs a cable in, and out again whichever end comes first', () => {
  const more = plug(car, 4, 1);
  expect(more.cables).toContainEqual([1, 4]);
  expect(plug(more, 1, 4)).toEqual(car);
});
