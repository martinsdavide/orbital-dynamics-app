import { BufferAttribute, BufferGeometry, Points, ShaderMaterial, Color } from 'three';
import { generateKuiperBelt, KUIPER_VISUAL_UNITS_PER_AU, NEPTUNE_ORBIT_AU } from '../../physics/kuiperBelt.ts';
import { PLANET_CONFIGS } from '../../physics/constants.ts';
import { generateMainBelt } from '../../physics/asteroidBelt.ts';

export function createAsteroidBelt(pixelRatio: number, ceresOrbitAu: number, ceresVisualDistance: number) {
  return createOrbitalBelt(generateMainBelt(2200), pixelRatio, ceresOrbitAu, ceresVisualDistance, 106,
    'Main asteroid belt', new Color(0.32, 0.26, 0.22), new Color(0.88, 0.69, 0.48));
}

export function createKuiperBelt(pixelRatio: number) {
  const neptune = PLANET_CONFIGS.find(planet => planet.key === 'neptune')!;
  return createOrbitalBelt(generateKuiperBelt(4200), pixelRatio, NEPTUNE_ORBIT_AU, neptune.visualDistance,
    KUIPER_VISUAL_UNITS_PER_AU, 'Kuiper Belt', new Color(0.13, 0.34, 0.51), new Color(0.37, 0.81, 0.97));
}

function createOrbitalBelt(
  population: ReturnType<typeof generateMainBelt>, pixelRatio: number,
  anchorAu: number, anchorDistance: number, visualUnitsPerAu: number,
  name: string, faintColor: Color, brightColor: Color,
) {
  const count = population.length;
  const geometry = new BufferGeometry();
  const elements = new Float32Array(count * 3);
  const angles = new Float32Array(count * 3);
  const motion = new Float32Array(count * 2);
  population.forEach((asteroid, index) => {
    elements.set([asteroid.semiMajorAxisAu, asteroid.eccentricity, asteroid.inclination], index * 3);
    angles.set([asteroid.ascendingNode, asteroid.perihelionAngle, asteroid.meanAnomaly], index * 3);
    motion.set([asteroid.meanMotionPerDay, asteroid.prominence], index * 2);
  });
  // Orbital positions are calculated in the vertex shader from the fixed elements.
  geometry.setAttribute('position', new BufferAttribute(elements, 3));
  geometry.setAttribute('orbitalAngles', new BufferAttribute(angles, 3));
  geometry.setAttribute('motion', new BufferAttribute(motion, 2));

  const material = new ShaderMaterial({
    uniforms: {
      elapsedDays: { value: 0 },
      sceneUnitsPerAu: { value: 320 },
      visualMode: { value: true },
      anchorAu: { value: anchorAu },
      anchorDistance: { value: anchorDistance },
      visualUnitsPerAu: { value: visualUnitsPerAu },
      faintColor: { value: faintColor },
      brightColor: { value: brightColor },
      pixelRatio: { value: pixelRatio },
    },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float elapsedDays;
      uniform float sceneUnitsPerAu;
      uniform bool visualMode;
      uniform float anchorAu;
      uniform float anchorDistance;
      uniform float visualUnitsPerAu;
      uniform float pixelRatio;
      attribute vec3 orbitalAngles;
      attribute vec2 motion;
      varying float prominence;
      void main() {
        float axis = position.x;
        float eccentricity = position.y;
        float inclination = position.z;
        float meanAnomaly = mod(orbitalAngles.z + motion.x * elapsedDays, 6.28318530718);
        float anomaly = meanAnomaly;
        for (int step = 0; step < 3; step++) {
          anomaly -= (anomaly - eccentricity * sin(anomaly) - meanAnomaly) / (1.0 - eccentricity * cos(anomaly));
        }
        vec2 point = vec2(cos(anomaly) - eccentricity, sqrt(1.0 - eccentricity * eccentricity) * sin(anomaly));
        float perihelion = orbitalAngles.y;
        vec2 oriented = vec2(
          cos(perihelion) * point.x - sin(perihelion) * point.y,
          sin(perihelion) * point.x + cos(perihelion) * point.y
        );
        float node = orbitalAngles.x;
        float across = oriented.y * cos(inclination);
        vec3 orbitPoint = vec3(
          oriented.x * cos(node) - across * sin(node),
          oriented.y * sin(inclination),
          -oriented.x * sin(node) - across * cos(node)
        );
        float sceneAxis = axis * sceneUnitsPerAu;
        if (visualMode) {
          sceneAxis = anchorDistance + visualUnitsPerAu * (axis - anchorAu);
        }
        gl_Position = projectionMatrix * modelViewMatrix * vec4(orbitPoint * sceneAxis, 1.0);
        prominence = motion.y;
        gl_PointSize = pixelRatio * mix(1.4, 3.6, prominence);
      }
    `,
    fragmentShader: `
      uniform vec3 faintColor;
      uniform vec3 brightColor;
      varying float prominence;
      void main() {
        float edge = length(gl_PointCoord - vec2(0.5));
        float alpha = (1.0 - smoothstep(0.16, 0.5, edge)) * mix(0.42, 0.9, prominence);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(mix(faintColor, brightColor, prominence), alpha);
        #include <colorspace_fragment>
      }
    `,
  });
  const belt = new Points(geometry, material);
  belt.name = name;
  belt.visible = false;
  belt.frustumCulled = false;
  return belt;
}
