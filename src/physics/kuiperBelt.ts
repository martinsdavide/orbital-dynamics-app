import { EARTH, PLANET_CONFIGS, SUN } from './constants.ts';

export const NEPTUNE_ORBIT_AU = PLANET_CONFIGS.find(planet => planet.key === 'neptune')!.semiMajorAxis / EARTH.semiMajorAxis;
export const KUIPER_VISUAL_UNITS_PER_AU = 39;
export const KUIPER_EXTENT_AU = 56;

export function generateKuiperBelt(count: number) {
  let seed = 19300218;
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const fullTurn = 2 * Math.PI;

  return Array.from({ length: count }, () => {
    // Illustrative populations. Resonant groups sample the characteristic distances,
    // without modeling libration or gravitational interactions with Neptune.
    const draw = random();
    const population = draw < 0.53 ? 'cold classical' : draw < 0.82 ? 'hot classical' : draw < 0.96 ? '3:2' : '2:1';
    const cold = population === 'cold classical';
    const classical = cold || population === 'hot classical';
    const resonance = population === '3:2' ? 1.5 : 2;
    const semiMajorAxisAu = classical
      ? (cold ? 42 : 40) + (cold ? 5.5 : 7.5) * random()
      : NEPTUNE_ORBIT_AU * resonance ** (2 / 3) + (random() - 0.5) * 0.42;
    const eccentricity = cold ? 0.01 + 0.07 * random() : 0.04 + (classical ? 0.13 : 0.11) * random();
    const inclination = (cold ? 0.4 + 4.6 * random() ** 2 : 3 + 25 * random() ** 1.6) * Math.PI / 180;
    return {
      population, semiMajorAxisAu, eccentricity, inclination,
      ascendingNode: fullTurn * random(),
      perihelionAngle: fullTurn * random(),
      meanAnomaly: fullTurn * random(),
      meanMotionPerDay: Math.sqrt(SUN.mu / (semiMajorAxisAu * EARTH.semiMajorAxis) ** 3) * 86_400,
      prominence: random() ** 2,
    };
  });
}
