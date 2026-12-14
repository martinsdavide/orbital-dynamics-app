import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKuiperBelt, KUIPER_EXTENT_AU, NEPTUNE_ORBIT_AU } from '../kuiperBelt.ts';

test('The Kuiper Belt samples classical populations and shelves near Neptune resonances', () => {
  const bodies = generateKuiperBelt(4200);
  assert.deepEqual(bodies, generateKuiperBelt(4200));
  const cold = bodies.filter(body => body.population === 'cold classical');
  assert.ok(cold.length > bodies.length / 2);
  assert.ok(cold.every(body => body.semiMajorAxisAu >= 42 && body.semiMajorAxisAu <= 47.5 && body.inclination <= 5 * Math.PI / 180));
  assert.ok(bodies.some(body => body.population === 'hot classical' && body.inclination > 20 * Math.PI / 180));
  for (const [population, ratio] of [['3:2', 1.5], ['2:1', 2]] as const) {
    const group = bodies.filter(body => body.population === population);
    assert.ok(group.length > 100);
    assert.ok(group.every(body => Math.abs(body.semiMajorAxisAu - NEPTUNE_ORBIT_AU * ratio ** (2 / 3)) < 0.22));
  }
  assert.ok(bodies.every(body => body.semiMajorAxisAu * (1 - body.eccentricity) > NEPTUNE_ORBIT_AU));
  assert.ok(bodies.every(body => body.semiMajorAxisAu * (1 + body.eccentricity) < KUIPER_EXTENT_AU));
});
