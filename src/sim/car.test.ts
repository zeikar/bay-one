import { describe, expect, it } from 'vitest';
import { firstCar } from './blueprint';
import { AIR_TEMP, buildCar, climbForces, drive, heat } from './car';

const slope = (30 * Math.PI) / 180;

describe('what a change does to the car', () => {
  it('a stronger gear pushes harder from a standstill and runs out of speed sooner', () => {
    const fast = buildCar({ ...firstCar, gear: 4 });
    const strong = buildCar({ ...firstCar, gear: 12 });
    expect(drive(strong, 0).torque).toBeGreaterThan(drive(fast, 0).torque);
    expect(drive(strong, 40).torque).toBeLessThan(drive(fast, 40).torque);
  });

  it('a stronger gear needs less current for the same push', () => {
    const amps = (gear: number): number => {
      const car = buildCar({ ...firstCar, gear });
      const { amps, torque } = drive(car, 0);
      return amps / torque;
    };
    expect(amps(12)).toBeLessThan(amps(4));
  });

  it('never charges the battery when the hill turns the motor faster than the battery can', () => {
    expect(drive(buildCar(firstCar), 1000)).toEqual({ amps: 0, torque: 0 });
  });

  it('a battery at the back presses the driven tyres down harder', () => {
    const grip = (mount: 'front' | 'rear'): number => climbForces(buildCar({ ...firstCar, battery: 'large', mount }), slope).grip;
    expect(grip('rear')).toBeGreaterThan(grip('front'));
  });

  it('a heavier part makes the same slope harder', () => {
    const needed = (battery: 'small' | 'large'): number => climbForces(buildCar({ ...firstCar, battery }), slope).needed;
    expect(needed('large')).toBeGreaterThan(needed('small'));
  });
});

describe('heat', () => {
  it('rises with current, and a heatsink slows it down', () => {
    const bare = buildCar(firstCar);
    const cooled = buildCar({ ...firstCar, heatsink: 'tower' });
    expect(heat(bare, 80, 300, 0.1)).toBeGreaterThan(heat(bare, 80, 200, 0.1));
    expect(heat(cooled, 80, 300, 0.1)).toBeLessThan(heat(bare, 80, 300, 0.1));
  });

  it('falls back to the air around it, and no further', () => {
    const car = buildCar(firstCar);
    let temp = 120;
    for (let i = 0; i < 100_000; i++) temp = heat(car, temp, 0, 0.1);
    expect(temp).toBeCloseTo(AIR_TEMP, 1);
  });
});
