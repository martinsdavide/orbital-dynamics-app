import { useEffect, useRef, forwardRef, useImperativeHandle } from 'react';
import * as THREE from 'three';
import earthSurfaceUrl from '../../assets/earth-surface.jpg';
import launchEarthSurfaceUrl from '../../assets/earth-launch-surface.webp';
import { earthSurfaceDetailVarying, earthSurfaceDetailFunctions, earthSurfaceDetailColor } from './EarthSurfaceDetail';
import ioSurfaceUrl from '../../assets/io-surface.webp';
import ganymedeSurfaceUrl from '../../assets/ganymede-surface.webp';
import { hasSuperHeavyCatchTower, type BoosterReturn } from '../../physics/boosterReturn';
import { LAUNCH_MODEL_SCALE, LaunchVehicle } from './LaunchVehicle';
import { LaunchPaths } from './LaunchPaths';
import { KUIPER_EXTENT_AU, KUIPER_VISUAL_UNITS_PER_AU, NEPTUNE_ORBIT_AU } from '../../physics/kuiperBelt';
import { createAsteroidBelt, createKuiperBelt } from './AsteroidBelt';
import { createHalleyComet } from './HalleyComet';
import { HALLEY_PERIHELION_SECONDS } from '../../physics/halley';
import { ViewportBillboard } from './ViewportBillboard';
import type { EphemerisState, ReferenceFrame, ScaleMode, PlanetKey, LagrangePoint } from '../../types/celestial';
import { calculatePlanetaryMoonPosition, PLANETARY_MOONS, type PlanetaryMoonKey } from '../../physics/planetaryMoons.ts';
import type { Spaceport } from '../../types/spaceport';
import type { RocketPreset, RocketTelemetry } from '../../types/rocket';
import type { EarthMoonTrajectory } from '../../types/trajectory';
import { SCALING, EARTH, MOON, SUN, PLANET_CONFIGS, DWARF_PLANET_CONFIGS, type PlanetConfig } from '../../physics/constants.ts';
import { calculateLunarOrbitPoint } from '../../physics/nBodyIntegrator.ts';
import { calculatePlanetOrbit, EARTH_ORBIT, LAGRANGE_POINT_NAMES } from '../../physics/orbitalMechanics.ts';
import { getMoonDisplayRadius, getMoonOrbitScale, getPlanetDisplayRadius, getSolarSystemOffset, projectPlanet, samplePlanetOrbit } from './PlanetaryScene';
import {
  createMoonTexture,
  createCallistoTexture,
  createEuropaTexture,
  createSunTexture,
  createParticleTexture,
  createMercuryTexture,
  createVenusTexture,
  createMarsTexture,
  createJupiterTexture,
  createSaturnTexture,
  createSaturnRingTexture,
  createUranusTexture,
  createNeptuneTexture,
  createPlutoTexture,
  createCeresTexture,
  createPlanetLabelTexture,
} from './TextureGenerator';

// Helper to create glowing numbered milestone badge sprites (1 to 8)
function createMilestoneBadgeTexture(num: number, color: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  // Glow ring
  const grad = ctx.createRadialGradient(64, 64, 20, 64, 64, 60);
  grad.addColorStop(0, color);
  grad.addColorStop(0.7, color);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(64, 64, 58, 0, Math.PI * 2);
  ctx.fill();

  // Solid badge circle
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(64, 64, 44, 0, Math.PI * 2);
  ctx.fill();

  // White border
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(64, 64, 42, 0, Math.PI * 2);
  ctx.stroke();

  // Number text
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 52px monospace, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(num.toString(), 64, 66);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

export type ActiveAppMode = 'system' | 'launch' | 'transfer';

export function getScalingConfig(scaleMode: ScaleMode) {
  if (scaleMode === 'true') {
    // True 1:1 Astronomical Scale Proportions
    // Earth-Moon distance is exactly 60.33 Earth radii
    // Moon radius is exactly 27.27% of Earth radius
    // Sun radius is exactly 109.3x Earth radius
    const earthR = 3.0;
    const moonR = earthR * (MOON.radius / EARTH.radius); // ~0.818
    const sunR = earthR * Math.min(45, (SUN.radius / EARTH.radius) * 0.4); // ~38
    const emDist = earthR * (MOON.semiMajorAxis / EARTH.radius); // ~181 units (60.3x Earth radius)
    const seDist = 1200; // 1 AU heliocentric orbit

    return {
      earthRadius: earthR,
      moonRadius: moonR,
      sunRadius: sunR,
      earthMoonDistance: emDist,
      sunEarthDistance: seDist,
      waveAmplitude: 14.2,
      earthCameraRadius: 20,
      moonCameraRadius: 6,
      sunCameraRadius: 1400,
    };
  } else {
    // Enhanced Visual Mode (Optimized for side-by-side multi-body viewing)
    return {
      earthRadius: SCALING.visual.earthRadius, // 10
      moonRadius: SCALING.visual.moonRadius, // 2.7
      sunRadius: SCALING.visual.sunRadius, // 35
      earthMoonDistance: SCALING.visual.earthMoonDistance, // 70
      sunEarthDistance: SCALING.visual.sunEarthDistance, // 320
      waveAmplitude: 12.5,
      earthCameraRadius: 35,
      moonCameraRadius: 16,
      sunCameraRadius: 380,
    };
  }
}

const PLANET_BADGE_HEIGHT = 28;

const LAUNCHPAD_CAMERA_DISTANCE = 0.22;
const LAUNCHPAD_MIN_CAMERA_DISTANCE = 0.055;

function getAsteroidBeltCameraRadius(mode: ScaleMode, aspect: number) {
  return (mode === 'true' ? getScalingConfig(mode).sunEarthDistance * 10.8 : 1800) / Math.min(1, aspect);
}

const INNER_SYSTEM_OPENING_DISTANCE = 2800;
const ORBIT_VIEW_ANGLES = { theta: Math.PI / 4, phi: Math.PI / 3 };

function getSystemOrbitRadius(scaleMode: ScaleMode) {
  return INNER_SYSTEM_OPENING_DISTANCE * getScalingConfig(scaleMode).sunEarthDistance / getScalingConfig('true').sunEarthDistance;
}
function getKuiperBeltCameraRadius(mode: ScaleMode, camera: THREE.PerspectiveCamera) {
  if (mode === 'true') return getTrueScaleCameraDistances(camera).fit;
  const neptune = PLANET_CONFIGS.find(planet => planet.key === 'neptune')!;
  const extent = neptune.visualDistance + (KUIPER_EXTENT_AU - NEPTUNE_ORBIT_AU) * KUIPER_VISUAL_UNITS_PER_AU;
  const vertical = THREE.MathUtils.degToRad(camera.fov / 2);
  return extent * 1.08 / Math.sin(Math.min(vertical, Math.atan(Math.tan(vertical) * camera.aspect)));
}

const DEFAULT_MAX_CAMERA_DISTANCE = 35_000;
const DEFAULT_CAMERA_FAR = 100_000;
const OUTERMOST_ORBIT_AU = Math.max(KUIPER_EXTENT_AU, ...[...PLANET_CONFIGS, ...DWARF_PLANET_CONFIGS].map(
  body => body.semiMajorAxis * (1 + body.eccentricity) / EARTH.semiMajorAxis,
));

function getTrueScaleCameraDistances(camera: THREE.PerspectiveCamera) {
  // Leave room for the outer orbit and the offset of an Earth-centered view.
  const extent = (OUTERMOST_ORBIT_AU + 1.1) * getScalingConfig('true').sunEarthDistance;
  const verticalHalfFov = THREE.MathUtils.degToRad(camera.fov / 2);
  const halfFov = Math.min(verticalHalfFov, Math.atan(Math.tan(verticalHalfFov) * camera.aspect));
  const fit = extent * 1.08 / Math.sin(halfFov);
  return { fit, maxDistance: fit * 1.85, far: fit * 1.85 + extent * 1.2 };
}

const MAX_TRAIL_POINTS = 4000;

export type CameraPreset =
  | PlanetaryMoonKey
  | PlanetKey
  | 'free'
  | 'asteroid_belt'
  | 'kuiper_belt'
  | 'halley'
  | 'moon'
  | 'sun'
  | 'rocket'
  | 'rocket_closeup'
  | 'booster'
  | 'launch_overview'
  | 'spaceport'
  | 'earthrise'
  | 'infographic';

export interface ThreeViewportHandle {
  zoomIn: (factor?: number) => void;
  zoomOut: (factor?: number) => void;
  resetZoom: () => void;
}

interface ThreeViewportProps {
  appMode: ActiveAppMode;
  ephemeris: EphemerisState;
  referenceFrame: ReferenceFrame;
  scaleMode: ScaleMode;
  showEarthMoonLagrange: boolean;
  showSunEarthLagrange: boolean;
  showEarthOrbit: boolean;
  showMoonOrbit: boolean;
  showComposedMoonSunOrbit: boolean;
  showLunarSOI: boolean;
  showAtmosphereGlow: boolean;
  showGeocentricSolarOrbit: boolean;
  showEarthUmbraShadow: boolean;
  showGeoLeoBelts: boolean;
  showLineOfNodes: boolean;
  showAsteroidBelt: boolean;
  showKuiperBelt: boolean;
  showPlanetaryOrbits?: boolean;
  showPlanetLabels?: boolean;
  selectedSpaceport: Spaceport;
  activeRocket: RocketPreset;
  rocketTelemetry: RocketTelemetry;
  boosterReturn?: BoosterReturn;
  showBoosterInset: boolean;
  boosterPhase?: string;
  activeTrajectory: EarthMoonTrajectory | null;
  cameraPreset: CameraPreset;
  trajectoryProgress: number;
  halleyLabActive: boolean;
  showHalleyLabArrows: boolean;
}

export const ThreeViewport = forwardRef<ThreeViewportHandle, ThreeViewportProps>((props, ref) => {
  const {
    appMode,
    ephemeris,
    referenceFrame,
    scaleMode,
    showEarthMoonLagrange,
    showSunEarthLagrange,
    showEarthOrbit,
    showMoonOrbit,
    showComposedMoonSunOrbit,
    showLunarSOI,
    showAtmosphereGlow,
    showGeocentricSolarOrbit,
    showEarthUmbraShadow,
    showGeoLeoBelts,
    showLineOfNodes,
    showAsteroidBelt,
    showKuiperBelt,
    showPlanetaryOrbits = true,
    showPlanetLabels = true,
    selectedSpaceport,
    activeRocket,
    rocketTelemetry,
    boosterReturn,
    showBoosterInset,
    boosterPhase,
    activeTrajectory,
    cameraPreset,
    trajectoryProgress,
    halleyLabActive,
    showHalleyLabArrows,
  } = props;
  const mountRef = useRef<HTMLDivElement>(null);
  const boosterInsetRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const halleyLabCameraRef = useRef<{ radius: number; theta: number; phi: number } | null>(null);
  const halleyRef = useRef<ReturnType<typeof createHalleyComet> | null>(null);
  const kuiperBeltRef = useRef<ReturnType<typeof createKuiperBelt> | null>(null);
  const kuiperOverviewRef = useRef<ScaleMode | null>(null);
  const asteroidBeltRef = useRef<ReturnType<typeof createAsteroidBelt> | null>(null);
  const beltOverviewRef = useRef<ScaleMode | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);

  const sunMeshRef = useRef<THREE.Mesh | null>(null);
  const sunCoronaRef = useRef<THREE.Mesh | null>(null);
  const sunLightRef = useRef<THREE.PointLight | null>(null);
  const earthGroupRef = useRef<THREE.Group | null>(null);
  const setLaunchEarthDetailRef = useRef<((enabled: boolean) => void) | null>(null);
  const earthMeshRef = useRef<THREE.Mesh | null>(null);
  const earthSunDirectionRef = useRef(new THREE.Vector3(-1, 0, 0));
  const earthAtmoRef = useRef<THREE.Mesh | null>(null);
  const earthRotationAxisRef = useRef<THREE.Mesh | null>(null);
  const moonGroupRef = useRef<THREE.Group | null>(null);
  const moonMeshRef = useRef<THREE.Mesh | null>(null);
  const lunarSOIMeshRef = useRef<THREE.Mesh | null>(null);

  // Orbit Line Refs
  const earthOrbitLineRef = useRef<THREE.Line | null>(null);
  const moonOrbitLineRef = useRef<THREE.Line | null>(null);
  const composedMoonSunLineRef = useRef<THREE.Line | null>(null);
  const lagrangeGroupsRef = useRef<Record<LagrangePoint['system'], THREE.Group> | null>(null);
  const geocentricSolarOrbitLineRef = useRef<THREE.Line | null>(null);
  const earthUmbraShadowConeRef = useRef<THREE.Mesh | null>(null);
  const geoBeltLineRef = useRef<THREE.Line | null>(null);
  const leoBeltLineRef = useRef<THREE.Line | null>(null);
  const lineOfNodesLineRef = useRef<THREE.Line | null>(null);

  // Dynamic Live Trail Breadcrumb Refs

  const launchVehicleRef = useRef<LaunchVehicle | null>(null);
  const closeupRef = useRef(false);
  const followBoosterRef = useRef(false);
  const closeupZoomRef = useRef(1);
  const launchTimeRef = useRef(0);
  const exhaustParticlesRef = useRef<THREE.Points | null>(null);
  const launchpadMarkerRef = useRef<THREE.Group | null>(null);
  const spaceportCameraTargetRef = useRef<Spaceport | null>(null);
  const launchPathsRef = useRef<LaunchPaths | null>(null);
  const launchOverviewRef = useRef(false);
  const launchEpochRef = useRef(0);

  const transferTrajectoryLineRef = useRef<THREE.Line | null>(null);
  const milestoneBadgesGroupRef = useRef<THREE.Group | null>(null);
  const spacecraftMarkerRef = useRef<THREE.Group | null>(null);

  // Planetary Systems Refs (Mercury, Venus, Mars, Jupiter, Saturn, Uranus, Neptune)
  const planetRenderNodesRef = useRef<
    Map<
      string,
      {
        key: PlanetKey;
        config: PlanetConfig;
        group: THREE.Group;
        mesh: THREE.Mesh;
        ringMesh?: THREE.Mesh;
        labelSprite: THREE.Sprite;
        orbitLine: THREE.Line;
      }
    >
  >(new Map());
  const moonRenderNodesRef = useRef(new Map<CameraPreset, {
    config: (typeof PLANETARY_MOONS)[number];
    host: PlanetConfig;
    mesh: THREE.Mesh;
    label: THREE.Sprite;
    orbit: THREE.Line;
    distanceScale: number;
    radius: number;
  }>());
  const earthLabelSpriteRef = useRef<THREE.Sprite | null>(null);
  const moonLabelSpriteRef = useRef<THREE.Sprite | null>(null);

  const isDraggingRef = useRef(false);
  const prevMousePosRef = useRef({ x: 0, y: 0 });
  const systemOrbitView = appMode === 'system' && cameraPreset === 'free';
  const systemOrbitViewRef = useRef(systemOrbitView);
  const openingRadius = systemOrbitView ? getSystemOrbitRadius(scaleMode) : 140;
  const cameraSphericalRef = useRef({ radius: openingRadius, ...ORBIT_VIEW_ANGLES });
  const targetRadiusRef = useRef(openingRadius);
  const maxCameraDistanceRef = useRef(DEFAULT_MAX_CAMERA_DISTANCE);
  const trueScaleSystemRef = useRef(false);
  const launchpadCameraUpRef = useRef<THREE.Vector3 | null>(null);
  const bodyFocusRef = useRef<{ preset: CameraPreset; defaultRadius: number; minimumRadius: number } | null>(null);
  const cameraTargetRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 0, 0));

  useImperativeHandle(
    ref,
    () => ({
      zoomIn: (factor = 0.7) => {
        if (closeupRef.current) {
          closeupZoomRef.current = Math.max(0.75, closeupZoomRef.current * factor);
          return;
        }
        targetRadiusRef.current = Math.max(launchpadCameraUpRef.current ? LAUNCHPAD_MIN_CAMERA_DISTANCE : (bodyFocusRef.current?.minimumRadius ?? 1.5), targetRadiusRef.current * factor);
      },
      zoomOut: (factor = 1.4) => {
        if (closeupRef.current) {
          closeupZoomRef.current = Math.min(3, closeupZoomRef.current * factor);
          return;
        }
        targetRadiusRef.current = Math.min(maxCameraDistanceRef.current, targetRadiusRef.current * factor);
      },
      resetZoom: () => {
        if (closeupRef.current) {
          closeupZoomRef.current = 1;
          return;
        }
        const scales = getScalingConfig(scaleMode);
        let defaultRadius = 140;
        if (bodyFocusRef.current?.preset === cameraPreset) defaultRadius = bodyFocusRef.current.defaultRadius;
        else if (cameraPreset === 'sun') defaultRadius = scales.sunCameraRadius;
        else if (cameraPreset === 'kuiper_belt' && cameraRef.current) defaultRadius = getKuiperBeltCameraRadius(scaleMode, cameraRef.current);
        else if (cameraPreset === 'asteroid_belt') {
          defaultRadius = getAsteroidBeltCameraRadius(scaleMode, cameraRef.current?.aspect ?? 1);
        }
        else if (cameraPreset === 'spaceport') defaultRadius = appMode === 'launch' ? LAUNCHPAD_CAMERA_DISTANCE : scales.earthCameraRadius * 0.55;
        else if (cameraPreset === 'launch_overview' && launchPathsRef.current) defaultRadius = launchPathsRef.current.overviewRadius * 2.9;
        else if (cameraPreset === 'rocket') defaultRadius = appMode === 'launch' ? 1.2 : 18;
        else if (cameraPreset === 'earthrise') defaultRadius = scales.moonCameraRadius * 0.7;
        else if (cameraPreset === 'infographic') defaultRadius = scales.earthMoonDistance * 1.35;
        else if (appMode === 'system' && scaleMode === 'true' && cameraRef.current) {
          defaultRadius = getTrueScaleCameraDistances(cameraRef.current).fit;
        } else if (scaleMode === 'true') defaultRadius = scales.earthMoonDistance * 0.75;

        targetRadiusRef.current = defaultRadius;
      },
    }),
    [scaleMode, cameraPreset, appMode]
  );

  useEffect(() => {
    if (!mountRef.current) return;

    while (mountRef.current.firstChild) {
      mountRef.current.removeChild(mountRef.current.firstChild);
    }

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    scene.background = new THREE.Color(0x02040a);

    const width = mountRef.current.clientWidth || window.innerWidth || 1200;
    const height = mountRef.current.clientHeight || window.innerHeight || 800;
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, DEFAULT_CAMERA_FAR);
    cameraRef.current = camera;
    const boosterCamera = new THREE.PerspectiveCamera(42, 16 / 9, 0.001, DEFAULT_CAMERA_FAR);
    camera.position.set(0, 100, 150);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      renderer = new THREE.WebGLRenderer({ antialias: false });
    }

    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    mountRef.current.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Starfield Background
    const starCount = 3000;
    const starGeo = new THREE.BufferGeometry();
    const starPos = new Float32Array(starCount * 3);
    const starColors = new Float32Array(starCount * 3);

    for (let i = 0; i < starCount * 3; i += 3) {
      const r = 2500 + Math.random() * 2000;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      starPos[i] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i + 1] = r * Math.sin(phi) * Math.sin(theta);
      starPos[i + 2] = r * Math.cos(phi);

      const colVal = 0.7 + Math.random() * 0.3;
      const isBlue = Math.random() > 0.8;
      const isRed = Math.random() < 0.15;
      starColors[i] = isRed ? 1.0 : isBlue ? colVal * 0.8 : colVal;
      starColors[i + 1] = isRed ? colVal * 0.7 : colVal;
      starColors[i + 2] = isBlue ? 1.0 : colVal;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
    const starMat = new THREE.PointsMaterial({
      size: 2.2,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
    });
    const starfield = new THREE.Points(starGeo, starMat);
    scene.add(starfield);

    const ceres = DWARF_PLANET_CONFIGS.find(body => body.key === 'ceres')!;
    const asteroidBelt = createAsteroidBelt(renderer.getPixelRatio(), ceres.semiMajorAxis / EARTH.semiMajorAxis, ceres.visualDistance);
    const kuiperBelt = createKuiperBelt(renderer.getPixelRatio());
    kuiperBeltRef.current = kuiperBelt;
    scene.add(asteroidBelt, kuiperBelt);
    asteroidBeltRef.current = asteroidBelt;
    const halley = createHalleyComet();
    halleyRef.current = halley;
    scene.add(halley.group);

    // Dynamic Lighting
    const ambientLight = new THREE.AmbientLight(0x334155, 1.2);
    scene.add(ambientLight);

    const dirFillLight = new THREE.DirectionalLight(0x94a3b8, 0.8);
    dirFillLight.position.set(100, 200, 100);
    scene.add(dirFillLight);

    const sunLight = new THREE.PointLight(0xffffff, 3.0, 0, 0);
    sunLight.position.set(-280, 0, 0);
    scene.add(sunLight);
    sunLightRef.current = sunLight;

    // Sun Mesh
    const sunTex = createSunTexture();
    const sunGeo = new THREE.SphereGeometry(SCALING.visual.sunRadius, 48, 48);
    const sunMat = new THREE.MeshBasicMaterial({ map: sunTex });
    const sunMesh = new THREE.Mesh(sunGeo, sunMat);
    sunMesh.position.set(-280, 0, 0);
    scene.add(sunMesh);
    sunMeshRef.current = sunMesh;

    const coronaGeo = new THREE.SphereGeometry(SCALING.visual.sunRadius * 1.25, 32, 32);
    const coronaMat = new THREE.MeshBasicMaterial({
      color: 0xffa500,
      transparent: true,
      opacity: 0.25,
      side: THREE.BackSide,
    });
    const sunCorona = new THREE.Mesh(coronaGeo, coronaMat);
    sunMesh.add(sunCorona);
    sunCoronaRef.current = sunCorona;

    // Earth Group
    const earthGroup = new THREE.Group();
    scene.add(earthGroup);
    earthGroupRef.current = earthGroup;

    const earthTex = new THREE.TextureLoader().load(earthSurfaceUrl);
    earthTex.colorSpace = THREE.SRGBColorSpace;
    earthTex.wrapS = THREE.RepeatWrapping;
    earthTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const earthRadius = SCALING.visual.earthRadius;
    const earthGeo = new THREE.SphereGeometry(earthRadius, 96, 64);
    const earthMat = new THREE.MeshStandardMaterial({
      map: earthTex,
      roughness: 0.88,
    });
    const earthSunDirection = earthSunDirectionRef.current;
    const earthLaunchDetail = { value: 0 };
    earthMat.onBeforeCompile = shader => {
      shader.uniforms.earthSunDirection = { value: earthSunDirection };
      shader.uniforms.earthLaunchDetail = earthLaunchDetail;
      shader.vertexShader = `${earthSurfaceDetailVarying}\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nearthSurfacePosition = position;',
      );
      // Boost surface color in direct sunlight, fading to zero at the terminator.
      shader.fragmentShader = `${earthSurfaceDetailFunctions}\nuniform vec3 earthSunDirection;\n${shader.fragmentShader}`
        .replace('#include <map_fragment>', earthSurfaceDetailColor).replace(
        '#include <lights_fragment_end>',
        `
          #include <lights_fragment_end>
          vec3 sunDirection = mat3(viewMatrix) * earthSunDirection;
          float daylight = max(dot(normal, sunDirection), 0.0);
          reflectedLight.directDiffuse += diffuseColor.rgb * (0.65 * daylight);
        `
      );
    };
    const earthMesh = new THREE.Mesh(earthGeo, earthMat);
    // Apply the fixed ecliptic tilt after the surface spins around its local Y axis.
    earthMesh.rotation.order = 'ZYX';
    earthMesh.rotation.z = EARTH.axialTilt;
    earthGroup.add(earthMesh);
    earthMeshRef.current = earthMesh;
    let launchEarthGeo: THREE.SphereGeometry | undefined;
    let launchEarthTexture: THREE.Texture | undefined;
    let alive = true;
    setLaunchEarthDetailRef.current = enabled => {
      earthLaunchDetail.value = enabled ? 1 : 0;
      if (enabled) {
        launchEarthGeo ??= new THREE.SphereGeometry(earthRadius, 320, 192);
        earthMesh.geometry = launchEarthGeo;
        launchEarthTexture ??= new THREE.TextureLoader().load(launchEarthSurfaceUrl, texture => {
          if (alive && earthLaunchDetail.value > 0) earthMat.map = texture;
        });
        launchEarthTexture.colorSpace = THREE.SRGBColorSpace;
        launchEarthTexture.wrapS = THREE.RepeatWrapping;
        launchEarthTexture.anisotropy = earthTex.anisotropy;
        if (launchEarthTexture.image) earthMat.map = launchEarthTexture;
      } else {
        earthMesh.geometry = earthGeo;
        earthMat.map = earthTex;
      }
    };

    const atmoGeo = new THREE.SphereGeometry(earthRadius * 1.025, 64, 48);
    const atmoMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying vec3 surfaceNormal;
        varying vec3 viewDirection;
        void main() {
          vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
          surfaceNormal = normalMatrix * normal;
          viewDirection = -viewPosition.xyz;
          gl_Position = projectionMatrix * viewPosition;
        }
      `,
      fragmentShader: `
        varying vec3 surfaceNormal;
        varying vec3 viewDirection;
        void main() {
          float facing = clamp(dot(normalize(surfaceNormal), normalize(viewDirection)), 0.0, 1.0);
          float rim = pow(1.0 - facing, 5.0) * smoothstep(0.0, 0.24, facing);
          gl_FragColor = vec4(0.22, 0.57, 1.0, rim * 0.72);
          #include <colorspace_fragment>
        }
      `,
    });
    const earthAtmo = new THREE.Mesh(atmoGeo, atmoMat);
    earthMesh.add(earthAtmo);
    earthAtmoRef.current = earthAtmo;

    // Local Y crosses both geographic poles and stays fixed as the surface spins.
    const axisGeo = new THREE.CylinderGeometry(earthRadius * 0.009, earthRadius * 0.009, earthRadius * 2.5, 12);
    const axisMat = new THREE.MeshBasicMaterial({ color: 0xffce78, toneMapped: false });
    const earthAxis = new THREE.Mesh(axisGeo, axisMat);
    earthAxis.name = 'Earth rotation axis';
    earthAxis.visible = false;
    earthMesh.add(earthAxis);
    earthRotationAxisRef.current = earthAxis;

    const launchpadGroup = new THREE.Group();
    launchpadGroup.name = 'Launch base marker';
    launchpadGroup.visible = false;
    const pinGeo = new THREE.ConeGeometry(0.5, 1.8, 16);
    const pinMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff });
    const pinMesh = new THREE.Mesh(pinGeo, pinMat);
    pinMesh.rotation.x = Math.PI;
    pinMesh.position.y = 0.9;
    launchpadGroup.add(pinMesh);

    const ringGeo = new THREE.RingGeometry(0.8, 1.2, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.7,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = Math.PI / 2;
    launchpadGroup.add(ringMesh);
    earthMesh.add(launchpadGroup);
    launchpadMarkerRef.current = launchpadGroup;

    // Earth Billboard Label Sprite
    const earthLabelTex = createPlanetLabelTexture('Earth', '#2b65ec');
    const earthLabelSprite = new ViewportBillboard(earthLabelTex, PLANET_BADGE_HEIGHT, false);
    earthLabelSprite.position.y = SCALING.visual.earthRadius;
    earthLabelSprite.center.y = -0.18;
    earthGroup.add(earthLabelSprite);
    earthLabelSpriteRef.current = earthLabelSprite;

    // Moon Group
    const moonGroup = new THREE.Group();
    scene.add(moonGroup);
    moonGroupRef.current = moonGroup;

    const moonTex = createMoonTexture();
    const moonGeo = new THREE.SphereGeometry(SCALING.visual.moonRadius, 36, 36);
    const moonMat = new THREE.MeshStandardMaterial({
      map: moonTex,
      roughness: 0.85,
      metalness: 0.05,
    });
    const moonMesh = new THREE.Mesh(moonGeo, moonMat);
    moonGroup.add(moonMesh);
    moonMeshRef.current = moonMesh;

    const moonLabelTex = createPlanetLabelTexture('Moon', '#c8c8c8');
    const moonLabelSprite = new ViewportBillboard(moonLabelTex, PLANET_BADGE_HEIGHT, false);
    moonLabelSprite.name = 'Moon name badge';
    moonLabelSprite.position.y = SCALING.visual.moonRadius;
    moonLabelSprite.center.y = -0.18;
    moonGroup.add(moonLabelSprite);
    moonLabelSpriteRef.current = moonLabelSprite;

    const soiGeo = new THREE.SphereGeometry(SCALING.visual.moonRadius * 4.5, 24, 24);
    const soiMat = new THREE.MeshBasicMaterial({
      color: 0x9333ea,
      wireframe: true,
      transparent: true,
      opacity: 0.25,
    });
    const soiMesh = new THREE.Mesh(soiGeo, soiMat);
    moonGroup.add(soiMesh);
    lunarSOIMeshRef.current = soiMesh;

    const lagrangeGroups = { 'Earth-Moon': new THREE.Group(), 'Sun-Earth': new THREE.Group() };
    lagrangeGroupsRef.current = lagrangeGroups;
    for (const [system, lagrangeGroup] of Object.entries(lagrangeGroups)) {
      const sunEarth = system === 'Sun-Earth';
      lagrangeGroup.name = system + ' Lagrange points';
      scene.add(lagrangeGroup);
      for (const lpName of LAGRANGE_POINT_NAMES) {
        // The exaggerated Earth can cover nearby Sun–Earth points.
        const nearEarth = sunEarth && (lpName === 'L1' || lpName === 'L2');
        const lpMarker = new THREE.Group();
        lpMarker.name = lpName;
        const color = lpName === 'L4' || lpName === 'L5' ? '#10b981' : '#f59e0b';

        const markerGeo = new THREE.OctahedronGeometry(0.8, 0);
        const markerMat = new THREE.MeshBasicMaterial({
          color,
          wireframe: true,
          depthTest: !nearEarth,
          depthWrite: !nearEarth,
        });
        const markerMesh = new THREE.Mesh(markerGeo, markerMat);
        if (nearEarth) markerMesh.renderOrder = 2;
        lpMarker.add(markerMesh);

        const haloGeo = new THREE.RingGeometry(1.2, 1.6, 16);
        const haloMat = new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.4,
          side: THREE.DoubleSide,
          depthTest: !nearEarth,
          depthWrite: !nearEarth,
        });
        const haloMesh = new THREE.Mesh(haloGeo, haloMat);
        haloMesh.rotation.x = Math.PI / 2;
        lpMarker.add(haloMesh);

        const texture = createPlanetLabelTexture(lpName, color, color, sunEarth ? 'circle' : 'square');
        const label = new ViewportBillboard(texture, 23, false);
        label.name = 'Lagrange point badge';
        label.position.y = 0.8;
        label.center.y = -0.18;
        if (nearEarth) label.center.x = lpName === 'L1' ? 1.45 : -0.45;
        lpMarker.add(label);

        lagrangeGroup.add(lpMarker);
      }
    }

    // Planetary Systems: Mercury, Venus, Mars, Jupiter, Saturn, Uranus, Neptune
    planetRenderNodesRef.current.clear();
    [...PLANET_CONFIGS, ...DWARF_PLANET_CONFIGS].filter((p) => p.key !== 'earth').forEach((cfg) => {
      const planetGroup = new THREE.Group();
      planetGroup.name = `planet_group_${cfg.key}`;
      scene.add(planetGroup);

      let tex: THREE.CanvasTexture;
      switch (cfg.key) {
        case 'mercury':
          tex = createMercuryTexture();
          break;
        case 'venus':
          tex = createVenusTexture();
          break;
        case 'mars':
          tex = createMarsTexture();
          break;
        case 'jupiter':
          tex = createJupiterTexture();
          break;
        case 'saturn':
          tex = createSaturnTexture();
          break;
        case 'uranus':
          tex = createUranusTexture();
          break;
        case 'neptune':
          tex = createNeptuneTexture();
          break;
        case 'ceres':
          tex = createCeresTexture();
          break;
        case 'pluto':
          tex = createPlutoTexture();
          break;
        default:
          tex = createMercuryTexture();
          break;
      }

      const geo = new THREE.SphereGeometry(cfg.visualRadius, 36, 36);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.7,
        metalness: 0.1,
      });
      const mesh = new THREE.Mesh(geo, mat);
      if (cfg.key === 'pluto' || cfg.key === 'ceres') mesh.rotation.order = 'ZYX';
      mesh.rotation.z = cfg.axialTiltRad;
      planetGroup.add(mesh);

      let ringMesh: THREE.Mesh | undefined;
      if (cfg.hasRings) {
        // Saturn Rings
        const ringTex = createSaturnRingTexture();
        const innerR = cfg.visualRadius * 1.25;
        const outerR = cfg.visualRadius * 2.35;
        const ringGeo = new THREE.RingGeometry(innerR, outerR, 64);

        const posAttr = ringGeo.attributes.position;
        const uvAttr = ringGeo.attributes.uv;
        for (let i = 0; i < posAttr.count; i++) {
          const vx = posAttr.getX(i);
          const vy = posAttr.getY(i);
          const rDist = Math.sqrt(vx * vx + vy * vy);
          const u = (rDist - innerR) / (outerR - innerR);
          uvAttr.setXY(i, u, 0.5);
        }
        uvAttr.needsUpdate = true;

        const ringMat = new THREE.MeshStandardMaterial({
          map: ringTex,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.95,
          roughness: 0.6,
        });
        ringMesh = new THREE.Mesh(ringGeo, ringMat);
        ringMesh.rotation.x = Math.PI / 2;
        mesh.add(ringMesh);
      }

      // Billboard Planet Label Sprite
      const labelTex = createPlanetLabelTexture(cfg.name, cfg.colorHex);
      const labelSprite = new ViewportBillboard(labelTex, PLANET_BADGE_HEIGHT, false);
      labelSprite.position.y = cfg.visualRadius;
      labelSprite.center.y = -0.18;
      planetGroup.add(labelSprite);

      const orbitGeo = new THREE.BufferGeometry();
      const isNeptuneOrbit = cfg.key === 'neptune';
      const orbitMat = new THREE.LineBasicMaterial({
        color: isNeptuneOrbit ? 0x639bff : cfg.color,
        transparent: true,
        opacity: isNeptuneOrbit ? 0.8 : 0.45,
        linewidth: 1.5,
      });
      const orbitLine = new THREE.Line(orbitGeo, orbitMat);
      scene.add(orbitLine);

      planetRenderNodesRef.current.set(cfg.key, {
        key: cfg.key,
        config: cfg,
        group: planetGroup,
        mesh,
        ringMesh,
        labelSprite,
        orbitLine,
      });
    });

    const moonNodes = moonRenderNodesRef.current;
    for (const config of PLANETARY_MOONS) {
      const host = planetRenderNodesRef.current.get(config.host)!;
      const irregular = config.host === 'mars';
      const jupiterMoon = config.host === 'jupiter';
      const geometry = irregular
        ? new THREE.IcosahedronGeometry(1, 2)
        : new THREE.SphereGeometry(1, jupiterMoon ? 64 : 24, jupiterMoon ? 40 : 16);
      let map: THREE.Texture | null = null;
      if (config.key === 'io' || config.key === 'ganymede') {
        map = new THREE.TextureLoader().load(config.key === 'io' ? ioSurfaceUrl : ganymedeSurfaceUrl);
        map.colorSpace = THREE.SRGBColorSpace;
        map.wrapS = THREE.RepeatWrapping;
      } else if (config.key === 'europa') {
        map = createEuropaTexture();
      } else if (config.key === 'callisto') {
        map = createCallistoTexture();
      } else if (irregular) {
        map = createMoonTexture();
      }

      const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
        color: jupiterMoon ? 0xffffff : config.color,
        map,
        roughness: map ? 0.95 : 0.8,
        emissive: jupiterMoon ? 0xffffff : config.color,
        emissiveMap: jupiterMoon ? map : null,
        emissiveIntensity: jupiterMoon ? 0.23 : 0.12,
      }));
      mesh.name = `moon_${config.key}`;
      const label = new ViewportBillboard(createPlanetLabelTexture(config.name, config.color), 21, false);
      label.center.y = -0.18;
      const orbit = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({
        color: config.color,
        transparent: true,
        opacity: 0.55,
      }));
      orbit.name = `moon_orbit_${config.key}`;
      host.group.add(mesh, label, orbit);
      moonNodes.set(config.key, { config, host: host.config, mesh, label, orbit, distanceScale: 1, radius: 1 });
    }

    // 1. Earth Orbit Line (Heliocentric)
    const earthOrbitGeo = new THREE.BufferGeometry();
    const earthOrbitMat = new THREE.LineBasicMaterial({
      color: 0x06b6d4, // Bright Cyan
      transparent: true,
      opacity: 0.6,
      linewidth: 2,
    });
    const earthOrbitLine = new THREE.Line(earthOrbitGeo, earthOrbitMat);
    scene.add(earthOrbitLine);
    earthOrbitLineRef.current = earthOrbitLine;

    // Moon path around the Sun
    const composedMoonGeo = new THREE.BufferGeometry();
    const composedMoonMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      linewidth: 2,
      blending: THREE.AdditiveBlending,
    });
    const composedMoonSunLine = new THREE.Line(composedMoonGeo, composedMoonMat);
    scene.add(composedMoonSunLine);
    composedMoonSunLineRef.current = composedMoonSunLine;

    // 2b. Geocentric Celestial Suite Objects
    // Apparent Ecliptic Solar Orbit (Sun path around Earth)
    const eclipticSolarGeo = new THREE.BufferGeometry();
    const eclipticSolarMat = new THREE.LineBasicMaterial({
      color: 0xf59e0b, // Amber / Gold
      transparent: true,
      opacity: 0.85,
      linewidth: 2,
    });
    const geocentricSolarOrbitLine = new THREE.Line(eclipticSolarGeo, eclipticSolarMat);
    scene.add(geocentricSolarOrbitLine);
    geocentricSolarOrbitLineRef.current = geocentricSolarOrbitLine;

    // Earth Umbra Shadow Cone (pointing opposite the Sun)
    const shadowConeGeo = new THREE.ConeGeometry(1, 1, 24, 8, true);
    shadowConeGeo.translate(0, -0.5, 0); // apex at origin (0,0,0)
    const shadowConeMat = new THREE.MeshBasicMaterial({
      color: 0x060919,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const earthUmbraShadowCone = new THREE.Mesh(shadowConeGeo, shadowConeMat);

    // White semitransparent wireframe cage overlay
    const shadowWireframeMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      wireframe: true,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    const shadowWireframeMesh = new THREE.Mesh(shadowConeGeo, shadowWireframeMat);
    earthUmbraShadowCone.add(shadowWireframeMesh);

    scene.add(earthUmbraShadowCone);
    earthUmbraShadowConeRef.current = earthUmbraShadowCone;

    // Local equatorial circles inherit Earth's tilt and scale from the mesh.
    const equatorialOrbit = (radius: number, segments: number) => {
      const points = new THREE.EllipseCurve(0, 0, radius, radius).getPoints(segments);
      return new THREE.BufferGeometry().setFromPoints(points.map(({ x, y }) => new THREE.Vector3(x, 0, y)));
    };
    const geoBeltGeo = equatorialOrbit(SCALING.visual.earthRadius * 42164 / 6371, 96);
    const geoBeltMat = new THREE.LineBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.7,
      linewidth: 1.5,
    });
    const geoBeltLine = new THREE.Line(geoBeltGeo, geoBeltMat);
    earthMesh.add(geoBeltLine);
    geoBeltLineRef.current = geoBeltLine;

    const leoBeltGeo = equatorialOrbit(SCALING.visual.earthRadius * 1.08, 64);
    const leoBeltMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.6,
    });
    const leoBeltLine = new THREE.Line(leoBeltGeo, leoBeltMat);
    earthMesh.add(leoBeltLine);
    leoBeltLineRef.current = leoBeltLine;

    // Ecliptic-Lunar Line of Nodes
    const lineOfNodesGeo = new THREE.BufferGeometry();
    const lineOfNodesMat = new THREE.LineBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.85,
      linewidth: 2,
    });
    const lineOfNodesLine = new THREE.Line(lineOfNodesGeo, lineOfNodesMat);
    scene.add(lineOfNodesLine);
    lineOfNodesLineRef.current = lineOfNodesLine;

    // 3. Moon Orbit Line around Earth (Geocentric)
    const moonOrbitPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 128; i++) {
      const theta = (i / 128) * Math.PI * 2;
      const pt = calculateLunarOrbitPoint(theta, SCALING.visual.earthMoonDistance);
      moonOrbitPts.push(new THREE.Vector3(pt.x, pt.y, pt.z));
    }
    const moonOrbitGeo = new THREE.BufferGeometry().setFromPoints(moonOrbitPts);
    const moonOrbitMat = new THREE.LineBasicMaterial({
      color: 0xa855f7, // Purple
      transparent: true,
      opacity: 0.7,
      linewidth: 2,
    });
    const moonOrbitLine = new THREE.Line(moonOrbitGeo, moonOrbitMat);
    earthGroup.add(moonOrbitLine);
    moonOrbitLineRef.current = moonOrbitLine;

    const launchVehicle = new LaunchVehicle();
    launchVehicle.addTo(scene);
    launchVehicleRef.current = launchVehicle;

    const particleCount = 120;
    const particleGeo = new THREE.BufferGeometry();
    const particlePositions = new Float32Array(particleCount * 3);
    for (let i = 1; i < particlePositions.length; i += 3) {
      particlePositions[i] = -Math.random() * 3;
    }
    particleGeo.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));

    const particleTex = createParticleTexture();
    const particleMat = new THREE.PointsMaterial({
      size: 0.015 * LAUNCH_MODEL_SCALE,
      map: particleTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const exhaustParticles = new THREE.Points(particleGeo, particleMat);
    exhaustParticles.scale.set(0.035, 0.023, 0.035).multiplyScalar(LAUNCH_MODEL_SCALE);
    launchVehicle.exhaustMount.add(exhaustParticles);
    exhaustParticlesRef.current = exhaustParticles;

    const launchPaths = new LaunchPaths(scene);
    launchPathsRef.current = launchPaths;

    const transferGeo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(new Float32Array(MAX_TRAIL_POINTS * 3), 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    transferGeo.setAttribute('position', posAttr);

    const colorAttr = new THREE.BufferAttribute(new Float32Array(MAX_TRAIL_POINTS * 3), 3);
    colorAttr.setUsage(THREE.DynamicDrawUsage);
    transferGeo.setAttribute('color', colorAttr);
    transferGeo.setDrawRange(0, 0);

    const transferMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      linewidth: 3,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const transferLine = new THREE.Line(transferGeo, transferMat);
    transferLine.name = 'spacecraft_trajectory_trail';
    transferLine.renderOrder = 10;
    scene.add(transferLine);
    transferTrajectoryLineRef.current = transferLine;

    // High-Visibility Lunar Mission Spacecraft & HUD Target Beacon
    const scGroup = new THREE.Group();
    scGroup.name = 'lunar_spacecraft';

    // 1. Service Module Body (Cylindrical hull)
    const smGeo = new THREE.CylinderGeometry(0.9, 0.9, 2.2, 24);
    const smMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.25,
      metalness: 0.8,
    });
    const smMesh = new THREE.Mesh(smGeo, smMat);
    smMesh.rotation.x = Math.PI / 2;
    scGroup.add(smMesh);

    // 2. Command Module (Gold thermal insulation capsule)
    const cmGeo = new THREE.ConeGeometry(0.9, 1.4, 24);
    const cmMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b, // Gold thermal foil
      roughness: 0.2,
      metalness: 0.9,
    });
    const cmMesh = new THREE.Mesh(cmGeo, cmMat);
    cmMesh.position.z = 1.8;
    cmMesh.rotation.x = Math.PI / 2;
    scGroup.add(cmMesh);

    // 3. Main Propulsion Engine Bell (Titanium)
    const engineGeo = new THREE.ConeGeometry(0.5, 0.8, 16);
    const engineMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.95 });
    const engineMesh = new THREE.Mesh(engineGeo, engineMat);
    engineMesh.position.z = -1.4;
    engineMesh.rotation.x = -Math.PI / 2;
    scGroup.add(engineMesh);

    // 4. Extended Quad Solar Panel Wings
    const wingGeo = new THREE.BoxGeometry(6.4, 0.08, 0.85);
    const wingMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7, // Solar cell blue
      roughness: 0.3,
      metalness: 0.85,
    });
    const wingMesh1 = new THREE.Mesh(wingGeo, wingMat);
    wingMesh1.position.z = -0.2;
    scGroup.add(wingMesh1);

    const wingMesh2 = new THREE.Mesh(wingGeo, wingMat);
    wingMesh2.position.z = -0.2;
    wingMesh2.rotation.z = Math.PI / 2;
    scGroup.add(wingMesh2);

    // 5. Luminous HUD Target Reticle Diamond & Beacon Halo (Guarantees extreme visibility from any distance)
    const reticleGeo = new THREE.OctahedronGeometry(3.6, 0);
    const reticleMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff, // Electric Cyan
      wireframe: true,
      transparent: true,
      opacity: 0.85,
    });
    const reticleMesh = new THREE.Mesh(reticleGeo, reticleMat);
    scGroup.add(reticleMesh);

    const haloGeo = new THREE.RingGeometry(4.2, 4.8, 32);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.65,
    });
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    scGroup.add(haloMesh);

    // 6. Beacon Point Light (Illuminates vehicle and immediate cislunar path)
    const scBeaconLight = new THREE.PointLight(0x00f0ff, 3.5, 45, 1.2);
    scGroup.add(scBeaconLight);

    scene.add(scGroup);
    spacecraftMarkerRef.current = scGroup;

    // Controls
    const dom = mountRef.current;
    const onMouseDown = (e: MouseEvent) => {
      if (closeupRef.current) return;
      isDraggingRef.current = true;
      prevMousePosRef.current = { x: e.clientX, y: e.clientY };
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!isDraggingRef.current) return;
      const dx = e.clientX - prevMousePosRef.current.x;
      const dy = e.clientY - prevMousePosRef.current.y;
      prevMousePosRef.current = { x: e.clientX, y: e.clientY };

      cameraSphericalRef.current.theta -= dx * 0.006;
      cameraSphericalRef.current.phi = Math.max(
        0.05,
        Math.min(Math.PI - 0.05, cameraSphericalRef.current.phi - dy * 0.006)
      );
    };

    const onMouseUp = () => {
      isDraggingRef.current = false;
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const zoomFactor = Math.exp(e.deltaY * 0.0015);
      if (closeupRef.current) {
        closeupZoomRef.current = THREE.MathUtils.clamp(closeupZoomRef.current * zoomFactor, 0.75, 3);
        return;
      }
      targetRadiusRef.current = Math.max(
        launchpadCameraUpRef.current ? LAUNCHPAD_MIN_CAMERA_DISTANCE : (bodyFocusRef.current?.minimumRadius ?? 1.5),
        Math.min(maxCameraDistanceRef.current, targetRadiusRef.current * zoomFactor)
      );
    };

    dom.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    dom.addEventListener('wheel', onWheel, { passive: false });

    let viewportHeight = 1;
    const handleResize = () => {
      if (!mountRef.current || !rendererRef.current || !cameraRef.current) return;
      const w = mountRef.current.clientWidth || window.innerWidth || 800;
      const h = mountRef.current.clientHeight || window.innerHeight || 600;
      viewportHeight = h;
      const camera = cameraRef.current;
      camera.aspect = w / h;
      if (trueScaleSystemRef.current) {
        const { maxDistance, far } = getTrueScaleCameraDistances(camera);
        maxCameraDistanceRef.current = maxDistance;
        camera.far = far;
        targetRadiusRef.current = Math.min(targetRadiusRef.current, maxDistance);
      }
      camera.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
    };

    const resizeObserver = new ResizeObserver(() => {
      handleResize();
    });
    resizeObserver.observe(mountRef.current);
    window.addEventListener('resize', handleResize);

    handleResize();

    let animId: number;
    let lastExhaustTime = 0;
    const viewSpacePin = new THREE.Vector3();
    const animate = () => {
      animId = requestAnimationFrame(animate);

      if (closeupRef.current) {
        const verticalHalfFov = THREE.MathUtils.degToRad(camera.fov / 2);
        const followBooster = followBoosterRef.current && launchVehicle.boosterFramingRadius > 0;
        // Leave room for the launch console and telemetry on either side of the booster.
        const framingWidth = followBooster ? 0.5 : 1;
        const horizontalHalfFov = Math.atan(Math.tan(verticalHalfFov) * camera.aspect * framingWidth);
        const halfFov = Math.min(verticalHalfFov, horizontalHalfFov);
        const target = followBooster ? launchVehicle.boosterTarget : launchVehicle.target;
        const radius = followBooster ? launchVehicle.boosterFramingRadius : launchVehicle.framingRadius;
        const weight = followBooster ? 0 : launchVehicle.separationWeight;
        const zoom = THREE.MathUtils.lerp(closeupZoomRef.current, Math.max(1, closeupZoomRef.current), weight);
        const distance = Math.max(0.12 * LAUNCH_MODEL_SCALE, radius / Math.sin(halfFov) * 1.12) * zoom;
        camera.position.copy(target).addScaledVector(followBooster ? launchVehicle.boosterCameraDirection : launchVehicle.cameraDirection, distance);
        camera.up.copy(followBooster ? launchVehicle.boosterCameraUp : launchVehicle.cameraUp);
        camera.lookAt(target);
      } else {
        if (launchpadCameraUpRef.current) camera.up.copy(launchpadCameraUpRef.current);
        else camera.up.set(0, 1, 0);
        const diff = targetRadiusRef.current - cameraSphericalRef.current.radius;
        if (Math.abs(diff) > 0.005) {
          cameraSphericalRef.current.radius += diff * 0.15;
        } else {
          cameraSphericalRef.current.radius = targetRadiusRef.current;
        }

        const { radius, theta, phi } = cameraSphericalRef.current;
        const target = cameraTargetRef.current;

        camera.position.x = target.x + radius * Math.sin(phi) * Math.sin(theta);
        camera.position.y = target.y + radius * Math.cos(phi);
        camera.position.z = target.z + radius * Math.sin(phi) * Math.cos(theta);
        camera.lookAt(target);
      }

      if (trueScaleSystemRef.current) {
        const near = Math.max(0.1, cameraSphericalRef.current.radius / 10_000);
        if (camera.near !== near) {
          camera.near = near;
          camera.updateProjectionMatrix();
        }
      }

      if (launchpadGroup.visible) {
        camera.updateMatrixWorld();
        const depth = -launchpadGroup.getWorldPosition(viewSpacePin).applyMatrix4(camera.matrixWorldInverse).z;
        const worldPerPixel = 2 * Math.max(depth, camera.near) / (camera.projectionMatrix.elements[5] * viewportHeight);
        // This group inherits Earth's scale. Keep the 2.4-unit ring near 28 screen pixels.
        const localScale = 28 * worldPerPixel / (2.4 * earthMesh.scale.x);
        launchpadGroup.scale.setScalar(Math.min(0.42, localScale));
      }

      if (exhaustParticles.visible && launchTimeRef.current !== lastExhaustTime) {
        lastExhaustTime = launchTimeRef.current;
        const pAttr = exhaustParticles.geometry.attributes.position as THREE.BufferAttribute;
        const arr = pAttr.array as Float32Array;
        for (let i = 0; i < particleCount; i++) {
          const idx = i * 3;
          arr[idx + 1] -= 0.15 + Math.random() * 0.1;
          arr[idx] += (Math.random() - 0.5) * 0.05;
          arr[idx + 2] += (Math.random() - 0.5) * 0.05;

          if (arr[idx + 1] < -3.0) {
            arr[idx] = (Math.random() - 0.5) * 0.2;
            arr[idx + 1] = 0;
            arr[idx + 2] = (Math.random() - 0.5) * 0.2;
          }
        }
        pAttr.needsUpdate = true;
      }

      renderer.render(scene, camera);

      const inset = boosterInsetRef.current;
      if (inset && launchVehicle.boosterFramingRadius > 0) {
        const area = inset.getBoundingClientRect();
        const canvas = renderer.domElement.getBoundingClientRect();
        const x = Math.round(area.left - canvas.left);
        const y = Math.round(canvas.bottom - area.bottom);
        const w = Math.round(area.width);
        const h = Math.round(area.height);
        if (w <= 0 || h <= 0 || x < 0 || y < 0 || x + w > Math.ceil(canvas.width) || y + h > Math.ceil(canvas.height)) return;
        const aspect = w / h;
        if (boosterCamera.aspect !== aspect) {
          boosterCamera.aspect = aspect;
          boosterCamera.updateProjectionMatrix();
        }
        const distance = launchVehicle.boosterFramingRadius * 5.3 / Math.min(1, aspect);
        boosterCamera.position.copy(launchVehicle.boosterTarget).addScaledVector(launchVehicle.boosterCameraDirection, distance);
        boosterCamera.up.copy(launchVehicle.boosterCameraUp);
        boosterCamera.lookAt(launchVehicle.boosterTarget);

        renderer.setViewport(x, y, w, h);
        renderer.setScissor(x, y, w, h);
        renderer.setScissorTest(true);
        renderer.render(scene, boosterCamera);
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, canvas.width, canvas.height);
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      dom.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      dom.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', handleResize);
      if (rendererRef.current && rendererRef.current.domElement && dom.contains(rendererRef.current.domElement)) {
        dom.removeChild(rendererRef.current.domElement);
        rendererRef.current.dispose();
      }
      alive = false;
      setLaunchEarthDetailRef.current = null;
      launchEarthGeo?.dispose();
      launchEarthTexture?.dispose();
      earthTex.dispose();
      earthGeo.dispose();
      earthMat.dispose();
      earthLabelTex.dispose();
      earthLabelSprite.material.dispose();
      moonLabelTex.dispose();
      moonLabelSprite.material.dispose();
      for (const group of Object.values(lagrangeGroups)) {
        group.traverse(object => {
          if (object instanceof THREE.Sprite) {
            object.material.map?.dispose();
            object.material.dispose();
          } else if (object instanceof THREE.Mesh) {
            object.geometry.dispose();
            (object.material as THREE.Material).dispose();
          }
        });
      }
      atmoGeo.dispose();
      atmoMat.dispose();
      axisGeo.dispose();
      axisMat.dispose();
      pinGeo.dispose();
      pinMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      halley.dispose();
      halleyRef.current = null;
      kuiperBelt.geometry.dispose();
      kuiperBelt.material.dispose();
      asteroidBelt.geometry.dispose();
      asteroidBelt.material.dispose();
      launchPaths.dispose();
      launchVehicle.dispose();
      particleGeo.dispose();
      particleMat.dispose();
      particleTex.dispose();
      for (const { mesh, label, orbit } of moonNodes.values()) {
        mesh.geometry.dispose();
        const material = mesh.material as THREE.MeshStandardMaterial;
        material.map?.dispose();
        material.dispose();
        label.material.map?.dispose();
        label.material.dispose();
        orbit.geometry.dispose();
        (orbit.material as THREE.Material).dispose();
      }
      moonNodes.clear();
      planetRenderNodesRef.current.forEach((node) => {
        scene.remove(node.group);
        scene.remove(node.orbitLine);
        node.mesh.geometry.dispose();
        (node.mesh.material as THREE.Material).dispose();
        node.orbitLine.geometry.dispose();
        (node.orbitLine.material as THREE.Material).dispose();
        node.labelSprite.material.map?.dispose();
        node.labelSprite.material.dispose();
        if (node.ringMesh) {
          node.ringMesh.geometry.dispose();
          (node.ringMesh.material as THREE.Material).dispose();
        }
      });
      planetRenderNodesRef.current.clear();
    };
  }, []);

  useEffect(() => {
    setLaunchEarthDetailRef.current?.(appMode === 'launch');
  }, [appMode]);

  useEffect(() => {
    if (!launchpadMarkerRef.current) return;
    const latRad = (selectedSpaceport.latitude * Math.PI) / 180;
    const lonRad = (selectedSpaceport.longitude * Math.PI) / 180;
    const r = SCALING.visual.earthRadius;

    const x = r * Math.cos(latRad) * Math.cos(lonRad);
    const y = r * Math.sin(latRad);
    const z = -r * Math.cos(latRad) * Math.sin(lonRad);

    const marker = launchpadMarkerRef.current;
    marker.position.set(x, y, z);
    marker.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), marker.position.clone().normalize());
  }, [selectedSpaceport]);

  useEffect(() => {
    const { earthRadius, moonRadius, sunEarthDistance } = getScalingConfig(scaleMode);
    if (earthLabelSpriteRef.current) earthLabelSpriteRef.current.position.y = earthRadius;
    if (moonLabelSpriteRef.current) moonLabelSpriteRef.current.position.y = moonRadius;
    const earthOrbit = samplePlanetOrbit(EARTH_ORBIT, scaleMode, sunEarthDistance);
    if (earthOrbitLineRef.current) {
      earthOrbitLineRef.current.geometry.setFromPoints(earthOrbit).computeBoundingSphere();
    }
    if (geocentricSolarOrbitLineRef.current) {
      const sunOrbit = earthOrbit.map(point => point.clone().negate());
      geocentricSolarOrbitLineRef.current.geometry.setFromPoints(sunOrbit).computeBoundingSphere();
    }

    planetRenderNodesRef.current.forEach(({ config, mesh, orbitLine, labelSprite }) => {
      const radius = getPlanetDisplayRadius(config, scaleMode);
      mesh.scale.setScalar(radius / config.visualRadius);
      labelSprite.position.y = radius;
      orbitLine.geometry.setFromPoints(samplePlanetOrbit(config, scaleMode, sunEarthDistance)).computeBoundingSphere();
    });

    for (const node of moonRenderNodesRef.current.values()) {
      const { config, host, mesh, orbit } = node;
      node.distanceScale = getMoonOrbitScale(host, scaleMode);
      node.radius = getMoonDisplayRadius(config, host, scaleMode);
      mesh.scale.setScalar(node.radius);
      if (config.host === 'mars') {
        mesh.scale.y *= 0.68;
        mesh.scale.z *= 0.83;
      }
      const samples = Array.from({ length: 129 }, (_, index) => {
        const pos = calculatePlanetaryMoonPosition(config, host, index / 128 * config.orbitalPeriod);
        return new THREE.Vector3(pos.x, pos.y, pos.z).multiplyScalar(node.distanceScale);
      });
      orbit.geometry.setFromPoints(samples).computeBoundingSphere();
    }
  }, [scaleMode]);

  useEffect(() => {
    spaceportCameraTargetRef.current = null;
  }, [appMode, scaleMode]);

  useEffect(() => {
    if (!sceneRef.current) return;

    const scales = getScalingConfig(scaleMode);
    const emDistScale = scales.earthMoonDistance;
    const sunDist = scales.sunEarthDistance;

    // Dynamically scale celestial body meshes
    if (earthMeshRef.current) {
      earthMeshRef.current.scale.setScalar(scales.earthRadius / SCALING.visual.earthRadius);
    }
    if (moonMeshRef.current) {
      moonMeshRef.current.scale.setScalar(scales.moonRadius / SCALING.visual.moonRadius);
    }
    if (sunMeshRef.current) {
      sunMeshRef.current.scale.setScalar(scales.sunRadius / SCALING.visual.sunRadius);
    }
    if (lunarSOIMeshRef.current) {
      // Laplace SOI: 66,100 km / 384,400 km = 0.172x Earth-Moon distance
      const soiRadius = emDistScale * 0.172;
      const baseSoiRadius = SCALING.visual.moonRadius * 4.5;
      lunarSOIMeshRef.current.scale.setScalar(soiRadius / baseSoiRadius);
    }

    // Rebuild exact Keplerian Moon Orbit Line around Earth
    if (moonOrbitLineRef.current) {
      const moonOrbitPts: THREE.Vector3[] = [];
      for (let i = 0; i <= 128; i++) {
        const theta = (i / 128) * Math.PI * 2;
        const pt = calculateLunarOrbitPoint(theta, emDistScale);
        moonOrbitPts.push(new THREE.Vector3(pt.x, pt.y, pt.z));
      }
      moonOrbitLineRef.current.geometry.dispose();
      moonOrbitLineRef.current.geometry = new THREE.BufferGeometry().setFromPoints(moonOrbitPts);
      moonOrbitLineRef.current.scale.setScalar(1);
    }

    // Dynamic Rolling 1-Year Lunar Epicycloid Orbit Trail
    // Trails exactly up to 1 Earth orbital revolution (365.25 days).
    // As soon as 1 revolution completes, older trail points gradually fade and dissolve,
    // seamlessly replaced by the new forming orbital cycle.
    if (composedMoonSunLineRef.current && appMode === 'system' && referenceFrame === 'heliocentric' && showComposedMoonSunOrbit && !halleyLabActive) {
      const composedMoonPts: THREE.Vector3[] = [];
      const colorArr: number[] = [];
      const totalSteps = 1200;

      const curTime = ephemeris.timeSeconds;
      const trailSpan = Math.min(curTime, EARTH.orbitalPeriod);
      const isPreview = trailSpan < 60;
      const startTime = isPreview ? 0 : curTime - trailSpan;
      const duration = isPreview ? EARTH.orbitalPeriod : trailSpan;

      for (let i = 0; i <= totalSteps; i++) {
        const u = i / totalSteps;
        const tSample = startTime + u * duration;
        const earth = projectPlanet(calculatePlanetOrbit(EARTH_ORBIT, tSample).position, EARTH_ORBIT, scaleMode, sunDist);
        const relMoon = calculateLunarOrbitPoint(tSample / MOON.orbitalPeriod * 2 * Math.PI, emDistScale);
        composedMoonPts.push(earth.add(new THREE.Vector3(relMoon.x, relMoon.y, relMoon.z)));

        const intensity = isPreview ? 0.4 : 0.04 + 0.96 * Math.pow(u, 1.6);
        colorArr.push(0.96 * intensity, (0.12 + 0.15 * u) * intensity, (0.55 + 0.45 * u) * intensity);
      }

      const geo = composedMoonSunLineRef.current.geometry;
      geo.setFromPoints(composedMoonPts);
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colorArr, 3));
      geo.computeBoundingSphere();
      composedMoonSunLineRef.current.scale.setScalar(1);
    }
    // In Lunar Mission mode, synchronize celestial bodies directly with the spacecraft timeline
    if (appMode === 'launch' && rocketTelemetry.phase === 'pad') launchEpochRef.current = ephemeris.timeSeconds;
    const activeMissionTime = (appMode === 'transfer' && activeTrajectory && activeTrajectory.points.length > 0)
      ? activeTrajectory.points[Math.min(activeTrajectory.points.length - 1, Math.floor(trajectoryProgress * (activeTrajectory.points.length - 1)))].t
      : ephemeris.timeSeconds;

    const moonAngle = (activeMissionTime / MOON.orbitalPeriod) * (2 * Math.PI);
    const moonPos = calculateLunarOrbitPoint(moonAngle, emDistScale);
    const moonRelativeToEarth = new THREE.Vector3(moonPos.x, moonPos.y, moonPos.z);

    // Dynamically rotate Earth surface based on active mission time
    if (earthMeshRef.current) {
      const earthTime = appMode === 'launch' ? launchEpochRef.current : activeMissionTime;
      earthMeshRef.current.rotation.y = (earthTime / EARTH.rotationPeriod) * (2 * Math.PI);
    }

    const earthHeliocentric = projectPlanet(ephemeris.earth.position, EARTH_ORBIT, scaleMode, sunDist);
    const sunWorldPos = getSolarSystemOffset(referenceFrame, earthHeliocentric, moonRelativeToEarth);
    for (const [belt, enabled] of [[asteroidBeltRef.current, showAsteroidBelt], [kuiperBeltRef.current, showKuiperBelt]] as const) {
      if (!belt) continue;
      belt.visible = appMode === 'system' && enabled;
      if (belt.visible) {
        belt.position.copy(sunWorldPos);
        belt.material.uniforms.elapsedDays.value = ephemeris.timeSeconds / 86400;
        belt.material.uniforms.sceneUnitsPerAu.value = sunDist;
        belt.material.uniforms.visualMode.value = scaleMode === 'visual';
      }
    }
    const halley = halleyRef.current;
    if (halley) {
      halley.group.visible = appMode === 'system';
      if (halley.group.visible) {
        halley.group.position.copy(sunWorldPos);
        halley.update(ephemeris.timeSeconds, sunDist, halleyLabActive || showPlanetaryOrbits,
          halleyLabActive || showPlanetLabels, halleyLabActive && showHalleyLabArrows);
      }
    }
    const currentEarthWorldPos = earthHeliocentric.clone().add(sunWorldPos);
    const currentMoonWorldPos = currentEarthWorldPos.clone().add(moonRelativeToEarth);

    earthGroupRef.current?.position.copy(currentEarthWorldPos);
    if (moonGroupRef.current) {
      moonGroupRef.current.position.copy(currentMoonWorldPos);
      moonGroupRef.current.visible = true;
    }
    if (sunMeshRef.current) {
      sunMeshRef.current.position.copy(sunWorldPos);
      sunMeshRef.current.visible = referenceFrame === 'heliocentric' || appMode === 'system';
    }
    sunLightRef.current?.position.copy(sunWorldPos);
    earthSunDirectionRef.current.subVectors(sunWorldPos, currentEarthWorldPos).normalize();

    if (referenceFrame === 'heliocentric') {
      // Heliocentric orbit lines centered at Sun (0, 0, 0)
      if (earthOrbitLineRef.current) {
        earthOrbitLineRef.current.position.set(0, 0, 0);
        earthOrbitLineRef.current.visible = showEarthOrbit && appMode === 'system';
      }
      if (composedMoonSunLineRef.current) {
        composedMoonSunLineRef.current.position.set(0, 0, 0);
        composedMoonSunLineRef.current.visible = showComposedMoonSunOrbit && appMode === 'system' && !halleyLabActive;
      }
      if (geocentricSolarOrbitLineRef.current) geocentricSolarOrbitLineRef.current.visible = false;
      if (earthUmbraShadowConeRef.current) earthUmbraShadowConeRef.current.visible = false;
      if (geoBeltLineRef.current) geoBeltLineRef.current.visible = false;
      if (leoBeltLineRef.current) leoBeltLineRef.current.visible = false;
      if (lineOfNodesLineRef.current) lineOfNodesLineRef.current.visible = false;
    } else {
      if (earthOrbitLineRef.current) {
        earthOrbitLineRef.current.visible = false;
      }
      if (composedMoonSunLineRef.current) {
        composedMoonSunLineRef.current.visible = false;
      }

      // Apparent solar orbit, translated with Earth in the barycentric view.
      if (geocentricSolarOrbitLineRef.current) {
        geocentricSolarOrbitLineRef.current.position.copy(currentEarthWorldPos);
        geocentricSolarOrbitLineRef.current.visible = showGeocentricSolarOrbit && appMode === 'system';
      }

      // 2. Earth Umbra Shadow Cone (pointing directly opposite the Sun)
      if (earthUmbraShadowConeRef.current) {
        const shadowDir = currentEarthWorldPos.clone().sub(sunWorldPos).normalize();
        const shadowLen = emDistScale * 1.5;
        earthUmbraShadowConeRef.current.position.copy(currentEarthWorldPos);
        earthUmbraShadowConeRef.current.scale.set(
          scales.earthRadius * 1.6,
          shadowLen,
          scales.earthRadius * 1.6
        );
        earthUmbraShadowConeRef.current.quaternion.setFromUnitVectors(
          new THREE.Vector3(0, -1, 0),
          shadowDir
        );
        earthUmbraShadowConeRef.current.visible = showEarthUmbraShadow && appMode === 'system';
      }

      if (geoBeltLineRef.current) geoBeltLineRef.current.visible = showGeoLeoBelts && appMode === 'system';
      if (leoBeltLineRef.current) leoBeltLineRef.current.visible = showGeoLeoBelts && appMode === 'system';

      // 4. Ecliptic-Lunar Line of Nodes (intersection of Lunar orbit plane and Ecliptic Y=0 along X-axis)
      if (lineOfNodesLineRef.current) {
        const nodeDist = emDistScale * 1.35;
        const nodePts = [
          new THREE.Vector3(-nodeDist, 0, 0),
          new THREE.Vector3(nodeDist, 0, 0),
        ];
        lineOfNodesLineRef.current.position.copy(currentEarthWorldPos);
        lineOfNodesLineRef.current.geometry.dispose();
        lineOfNodesLineRef.current.geometry = new THREE.BufferGeometry().setFromPoints(nodePts);
        lineOfNodesLineRef.current.visible = showLineOfNodes && appMode === 'system';
      }
    }

    // Moon Orbit around Earth (purple)
    if (moonOrbitLineRef.current) {
      moonOrbitLineRef.current.visible = showMoonOrbit;
    }

    if (moonMeshRef.current) {
      moonMeshRef.current.rotation.y = moonAngle;
    }

    if (earthRotationAxisRef.current) earthRotationAxisRef.current.visible = appMode === 'system';
    if (earthAtmoRef.current) {
      earthAtmoRef.current.visible = showAtmosphereGlow;
    }
    if (lunarSOIMeshRef.current) {
      lunarSOIMeshRef.current.visible = showLunarSOI;
    }

    if (moonLabelSpriteRef.current) moonLabelSpriteRef.current.visible = showPlanetLabels && appMode === 'system';

    // Update planetary positions in current reference frame
    if (ephemeris.planets) {
      [...ephemeris.planets, ...ephemeris.dwarfPlanets].forEach((p) => {
        if (p.key === 'earth') {
          if (earthLabelSpriteRef.current) {
            earthLabelSpriteRef.current.visible = showPlanetLabels && appMode === 'system';
          }
          return;
        }
        const node = planetRenderNodesRef.current.get(p.key);
        if (!node) return;

        node.group.position.copy(projectPlanet(p.position, node.config, scaleMode, sunDist)).add(sunWorldPos);
        node.orbitLine.visible = referenceFrame === 'heliocentric' && showPlanetaryOrbits && appMode === 'system';
        node.mesh.rotation.y = p.rotationAngle;

        node.group.visible = appMode === 'system';
        node.labelSprite.visible = showPlanetLabels && appMode === 'system';
      });
    }

    for (const { config, host, mesh, label, orbit, distanceScale, radius } of moonRenderNodesRef.current.values()) {
      const pos = calculatePlanetaryMoonPosition(config, host, ephemeris.timeSeconds);
      mesh.position.set(pos.x, pos.y, pos.z).multiplyScalar(distanceScale);
      if (config.key === 'io' || config.key === 'europa') {
        const inclination = THREE.MathUtils.degToRad(config.inclinationDeg);
        const pole = new THREE.Vector3(0, Math.cos(inclination), Math.sin(inclination))
          .applyAxisAngle(new THREE.Vector3(0, 0, 1), host.axialTiltRad);
        const towardJupiter = mesh.position.clone().normalize().negate();
        const right = new THREE.Vector3().crossVectors(pole, towardJupiter).normalize();
        mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, pole, towardJupiter));
      } else {
        mesh.rotation.y = Math.atan2(pos.x, pos.z);
      }
      label.position.copy(mesh.position);
      label.position.y += radius;
      label.visible = showPlanetLabels;
      orbit.visible = showPlanetaryOrbits;
    }

    const lagrangeGroups = lagrangeGroupsRef.current;
    if (lagrangeGroups) {
      lagrangeGroups['Earth-Moon'].visible = showEarthMoonLagrange && appMode === 'system';
      lagrangeGroups['Sun-Earth'].visible = showSunEarthLagrange && appMode === 'system';
      for (const point of ephemeris.lagrangePoints) {
        const marker = lagrangeGroups[point.system].getObjectByName(point.name);
        if (!marker) continue;

        const label = marker.getObjectByName('Lagrange point badge');
        if (label) label.visible = showPlanetLabels;
        const { x, y, z } = point.position;
        if (point.system === 'Earth-Moon') {
          marker.position.set(x, y, z).multiplyScalar(emDistScale / MOON.semiMajorAxis).add(currentEarthWorldPos);
        } else {
          marker.position.copy(projectPlanet(point.position, EARTH_ORBIT, scaleMode, sunDist)).add(sunWorldPos);
        }
      }
    }

    const launchVehicle = launchVehicleRef.current;
    const launchPaths = launchPathsRef.current;
    const launchOverview = appMode === 'launch' && cameraPreset === 'launch_overview';
    const enteringLaunchOverview = launchOverview && !launchOverviewRef.current;
    launchOverviewRef.current = launchOverview;
    if (launchPaths) launchPaths.group.visible = appMode === 'launch';
    followBoosterRef.current = appMode === 'launch' && cameraPreset === 'booster';
    const closeup = appMode === 'launch' && (cameraPreset === 'rocket_closeup' || followBoosterRef.current) && !!launchVehicle;
    if (closeup && (!closeupRef.current || rocketTelemetry.phase === 'pad' && launchTimeRef.current > 0)) {
      closeupZoomRef.current = 1;
    }
    closeupRef.current = closeup;
    const launchpadCamera = appMode === 'launch' && cameraPreset === 'spaceport';
    if (!launchpadCamera) launchpadCameraUpRef.current = null;
    const near = closeup || launchpadCamera ? 0.003 : 0.1;
    const camera = cameraRef.current;
    const trueScaleSystem = appMode === 'system' && scaleMode === 'true';
    if (camera && (trueScaleSystemRef.current !== trueScaleSystem || (!trueScaleSystem && camera.near !== near))) {
      trueScaleSystemRef.current = trueScaleSystem;
      const distances = trueScaleSystem ? getTrueScaleCameraDistances(camera) : undefined;
      maxCameraDistanceRef.current = distances?.maxDistance ?? DEFAULT_MAX_CAMERA_DISTANCE;
      targetRadiusRef.current = Math.min(targetRadiusRef.current, maxCameraDistanceRef.current);
      cameraSphericalRef.current.radius = Math.min(cameraSphericalRef.current.radius, maxCameraDistanceRef.current);
      camera.near = near;
      camera.far = distances?.far ?? DEFAULT_CAMERA_FAR;
      camera.updateProjectionMatrix();
    }
    launchVehicle?.setVisible(appMode === 'launch');
    if (launchpadMarkerRef.current) launchpadMarkerRef.current.visible = appMode !== 'system' && !closeup;

    if (appMode === 'launch') {
      if (launchVehicle && launchpadMarkerRef.current) {

        // Obtain exact world position of the launchpad on Earth's surface
        const padWorldPos = new THREE.Vector3();
        launchpadMarkerRef.current.getWorldPosition(padWorldPos);

        const earthWorldCenter = new THREE.Vector3();
        if (earthMeshRef.current) {
          earthMeshRef.current.getWorldPosition(earthWorldCenter);
        } else {
          earthWorldCenter.copy(currentEarthWorldPos);
        }

        // Radial outward normal vector from Earth center through the launchpad into the sky
        const upNormal = new THREE.Vector3().subVectors(padWorldPos, earthWorldCenter).normalize();

        // Eastward horizontal flight vector for downrange ascent
        const earthAxis = new THREE.Vector3(0, 1, 0).applyAxisAngle(new THREE.Vector3(0, 0, 1), EARTH.axialTilt);
        const eastTangent = new THREE.Vector3().crossVectors(earthAxis, upNormal).normalize();
        if (eastTangent.lengthSq() < 0.01) {
          eastTangent.set(1, 0, 0);
        }

        launchVehicle.update(activeRocket, rocketTelemetry, padWorldPos, upNormal, eastTangent, scales.earthRadius,
          boosterReturn, hasSuperHeavyCatchTower(selectedSpaceport));
        launchPaths?.update(earthWorldCenter, scales.earthRadius, rocketTelemetry, launchVehicle.group.position, upNormal);
        launchTimeRef.current = rocketTelemetry.time;

        if (enteringLaunchOverview) {
          const direction = upNormal.clone().addScaledVector(eastTangent, 0.45).add(new THREE.Vector3(0, 0.42, 0)).normalize();
          cameraSphericalRef.current.theta = Math.atan2(direction.x, direction.z);
          cameraSphericalRef.current.phi = Math.acos(direction.y);
        }

        if (exhaustParticlesRef.current) {
          exhaustParticlesRef.current.visible = rocketTelemetry.thrust > 0;
        }
      }

      if (spacecraftMarkerRef.current) {
        spacecraftMarkerRef.current.visible = false;
      }
      if (transferTrajectoryLineRef.current) {
        transferTrajectoryLineRef.current.visible = false;
      }
    } else if (appMode === 'transfer' && activeTrajectory) {
      // Get exact world position of the launch base on Earth's surface
      const padWorldPos = new THREE.Vector3();
      if (launchpadMarkerRef.current) {
        launchpadMarkerRef.current.getWorldPosition(padWorldPos);
      } else {
        padWorldPos.copy(currentEarthWorldPos);
      }

      // High-Fidelity Cislunar Space Spline
      // In True 1:1 Scale Mode: Pure linear Cartesian mapping preserves 100% physical geometry without distortion
      const isTrueScale = scaleMode === 'true';
      const trueScaleFactor = scales.earthRadius / EARTH.radius;
      const rEarthVisual = scales.earthRadius;
      const rMoonVisual = scales.earthMoonDistance;

      const rawSplinePts: THREE.Vector3[] = activeTrajectory.points.map((pt) => {
        if (isTrueScale) {
          return new THREE.Vector3(
            currentEarthWorldPos.x + pt.position.x * trueScaleFactor,
            currentEarthWorldPos.y + pt.position.y * trueScaleFactor,
            currentEarthWorldPos.z + pt.position.z * trueScaleFactor
          );
        }

        const dE = pt.distanceToEarth;
        const h = Math.max(0, dE - EARTH.radius);
        const rLeoVisual = rEarthVisual * 1.08;
        let rScene = rEarthVisual;
        if (h <= 200000) {
          rScene = rEarthVisual + (h / 200000) * (rLeoVisual - rEarthVisual);
        } else {
          const u = Math.max(0, Math.min(1, (dE - (EARTH.radius + 200000)) / (MOON.semiMajorAxis - (EARTH.radius + 200000))));
          rScene = rLeoVisual + u * (rMoonVisual - rLeoVisual);
        }
        const pMag = Math.sqrt(pt.position.x * pt.position.x + pt.position.y * pt.position.y + pt.position.z * pt.position.z) || 1;

        return new THREE.Vector3(
          currentEarthWorldPos.x + (pt.position.x / pMag) * rScene,
          currentEarthWorldPos.y + (pt.position.y / pMag) * rScene,
          currentEarthWorldPos.z + (pt.position.z / pMag) * rScene
        );
      });

      // Spacecraft Marker: Continuous time-based interpolation along physical states
      let scPos = rawSplinePts[0] ? rawSplinePts[0].clone() : new THREE.Vector3();
      let lowerIdx = 0;
      let upperIdx = Math.max(0, rawSplinePts.length - 1);
      const totalDuration = activeTrajectory.points.length > 1
        ? activeTrajectory.points[activeTrajectory.points.length - 1].t - activeTrajectory.points[0].t
        : 1;

      if (rawSplinePts.length > 0) {
        const currentT = activeTrajectory.points[0].t + trajectoryProgress * totalDuration;

        for (let i = 0; i < activeTrajectory.points.length - 1; i++) {
          if (activeTrajectory.points[i + 1].t >= currentT) {
            lowerIdx = i;
            upperIdx = i + 1;
            break;
          }
        }

        const p0 = rawSplinePts[lowerIdx];
        const p1 = rawSplinePts[upperIdx];
        const t0 = activeTrajectory.points[lowerIdx].t;
        const t1 = activeTrajectory.points[upperIdx].t;
        const alpha = t1 > t0 ? Math.max(0, Math.min(1, (currentT - t0) / (t1 - t0))) : 0;

        scPos = new THREE.Vector3().lerpVectors(p0, p1, alpha);

        if (spacecraftMarkerRef.current) {
          spacecraftMarkerRef.current.position.copy(scPos);
          spacecraftMarkerRef.current.visible = true;
          if (upperIdx < rawSplinePts.length) {
            spacecraftMarkerRef.current.lookAt(p1);
          }
        }
      }

      // Draw Trajectory as the Dynamic Trail of the Spaceship
      const trailPts: THREE.Vector3[] = [];
      for (let i = 0; i <= lowerIdx; i++) {
        trailPts.push(rawSplinePts[i]);
      }
      trailPts.push(scPos.clone());

      if (transferTrajectoryLineRef.current && trailPts.length > 1) {
        const line = transferTrajectoryLineRef.current;
        const geo = line.geometry;
        const posAttr = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
        const colorAttr = geo.getAttribute('color') as THREE.BufferAttribute | undefined;

        if (posAttr && colorAttr) {
          const posArray = posAttr.array as Float32Array;
          const colorArray = colorAttr.array as Float32Array;

          const count = Math.min(trailPts.length, MAX_TRAIL_POINTS);
          for (let i = 0; i < count; i++) {
            const pt = trailPts[i];
            posArray[i * 3] = pt.x;
            posArray[i * 3 + 1] = pt.y;
            posArray[i * 3 + 2] = pt.z;

            const frac = i < lowerIdx
              ? (activeTrajectory.points[i].t - activeTrajectory.points[0].t) / (totalDuration || 1)
              : trajectoryProgress;

            let r = 0.06, g = 0.73, b = 0.51; // emerald default
            if (activeTrajectory.type === 'free_return') {
              if (frac < 0.45) {
                // Outbound translunar leg: cyan -> emerald
                const u = Math.min(1, frac / 0.45);
                r = 0.04 * (1 - u) + 0.02 * u;
                g = 0.72 * (1 - u) + 0.71 * u;
                b = 0.51 * (1 - u) + 0.83 * u;
              } else if (frac < 0.55) {
                // Lunar perilune encounter: brilliant gold
                r = 0.98; g = 0.75; b = 0.14;
              } else {
                // Inbound return leg: warm amber-orange
                const u = Math.min(1, (frac - 0.55) / 0.45);
                r = 0.96 * (1 - u) + 0.92 * u;
                g = 0.62 * (1 - u) + 0.35 * u;
                b = 0.07 * (1 - u) + 0.05 * u;
              }
            } else if (activeTrajectory.type === 'direct_loi') {
              if (frac < 0.82) {
                r = 0.02; g = 0.71; b = 0.83; // cyan translunar
              } else {
                r = 0.06; g = 0.73; b = 0.51; // emerald orbit capture
              }
            } else {
              // Lunar flyby & escape
              if (frac < 0.50) {
                r = 0.02; g = 0.71; b = 0.83; // cyan
              } else {
                r = 0.66; g = 0.33; b = 0.97; // purple flyby escape
              }
            }

            // Boost luminance at the trail head right at the spacecraft exhaust
            if (i >= count - 2) {
              r = Math.min(1, r * 1.35);
              g = Math.min(1, g * 1.35);
              b = Math.min(1, b * 1.35);
            }

            colorArray[i * 3] = r;
            colorArray[i * 3 + 1] = g;
            colorArray[i * 3 + 2] = b;
          }

          posAttr.needsUpdate = true;
          colorAttr.needsUpdate = true;
          geo.setDrawRange(0, count);
          geo.computeBoundingSphere();
          line.visible = true;
        }
      }

      // Render 3D Numbered Milestone Badges (1 to 8)
      if (milestoneBadgesGroupRef.current && activeTrajectory.milestones) {
        // Clear previous badges
        while (milestoneBadgesGroupRef.current.children.length > 0) {
          const child = milestoneBadgesGroupRef.current.children[0];
          milestoneBadgesGroupRef.current.remove(child);
        }

        activeTrajectory.milestones.forEach((m) => {
          const ptIdx = Math.min(rawSplinePts.length - 1, m.pointIndex ?? Math.floor(m.tFraction * (rawSplinePts.length - 1)));
          const badgePos = rawSplinePts[ptIdx];
          if (!badgePos) return;

          const texture = createMilestoneBadgeTexture(m.id, m.color);
          const sprite = new ViewportBillboard(texture, 32, false);
          sprite.position.copy(badgePos);
          milestoneBadgesGroupRef.current?.add(sprite);
        });
        milestoneBadgesGroupRef.current.visible = true;
      }
    } else {
      if (transferTrajectoryLineRef.current) transferTrajectoryLineRef.current.visible = false;
      if (milestoneBadgesGroupRef.current) milestoneBadgesGroupRef.current.visible = false;
      if (spacecraftMarkerRef.current) spacecraftMarkerRef.current.visible = false;
    }

    const enteringSystemOrbitView = systemOrbitView && !systemOrbitViewRef.current;
    systemOrbitViewRef.current = systemOrbitView;
    const focusedMoon = moonRenderNodesRef.current.get(cameraPreset);
    if (cameraPreset !== 'spaceport') spaceportCameraTargetRef.current = null;
    if (cameraPreset !== 'kuiper_belt') kuiperOverviewRef.current = null;
    if (cameraPreset !== 'asteroid_belt') beltOverviewRef.current = null;
    if (!halleyLabActive && halleyLabCameraRef.current) {
      cameraSphericalRef.current = halleyLabCameraRef.current;
      targetRadiusRef.current = cameraSphericalRef.current.radius;
      halleyLabCameraRef.current = null;
    }
    const planetNode = planetRenderNodesRef.current.get(cameraPreset);
    const isMoon = cameraPreset === 'moon' || !!focusedMoon;
    if (!halleyLabActive && (cameraPreset === 'earth' || planetNode || isMoon)) {
      const bodyRadius = planetNode ? getPlanetDisplayRadius(planetNode.config, scaleMode)
        : focusedMoon ? focusedMoon.radius
        : isMoon ? scales.moonRadius : scales.earthRadius;
      const defaultRadius = cameraPreset === 'earth' ? scales.earthCameraRadius
        : cameraPreset === 'moon' ? scales.moonCameraRadius
        : focusedMoon ? Math.max(2, bodyRadius * 5)
        : scaleMode === 'true' ? Math.max(5, bodyRadius * 3.5) : bodyRadius * 2.8;
      const minimumRadius = Math.max(isMoon ? 0.2 : 1.5, bodyRadius * 1.05 + 0.1);
      const previous = bodyFocusRef.current;
      // Only reset zoom when entering a body preset or when its scale changes.
      if (previous?.preset !== cameraPreset || previous.defaultRadius !== defaultRadius || previous.minimumRadius !== minimumRadius) {
        bodyFocusRef.current = { preset: cameraPreset, defaultRadius, minimumRadius };
        cameraSphericalRef.current.radius = defaultRadius;
        targetRadiusRef.current = defaultRadius;
      }
    } else {
      bodyFocusRef.current = null;
    }
    if (halleyLabActive && halley) {
      const distanceAu = halley.nucleus.position.length() / sunDist;
      const overview = THREE.MathUtils.smoothstep(distanceAu, 1.6, 5);
      const aspect = Math.min(1, camera?.aspect ?? 1);
      const outbound = ephemeris.timeSeconds > HALLEY_PERIHELION_SECONDS
        ? THREE.MathUtils.smoothstep(distanceAu, 0.75, 1.2) : 0;
      const distance = sunDist * THREE.MathUtils.lerp(
        (1.05 + 1.25 * outbound) / aspect, distanceAu * 1.55 / aspect, overview,
      );
      const framing = 1 - Math.max(overview * 0.48, outbound * 0.42);
      cameraTargetRef.current.copy(halley.nucleus.position).multiplyScalar(framing).add(sunWorldPos);
      if (!halleyLabCameraRef.current) {
        halleyLabCameraRef.current = { ...cameraSphericalRef.current };
        cameraSphericalRef.current = { radius: distance, theta: 0.5, phi: 0.32 };
      }
      targetRadiusRef.current = distance;
    } else if (cameraPreset === 'kuiper_belt' && camera) {
      cameraTargetRef.current.copy(sunWorldPos);
      if (kuiperOverviewRef.current !== scaleMode) {
        kuiperOverviewRef.current = scaleMode;
        const radius = getKuiperBeltCameraRadius(scaleMode, camera);
        cameraSphericalRef.current = { radius, theta: 0.42, phi: 0.52 };
        targetRadiusRef.current = radius;
      }
    } else if (cameraPreset === 'asteroid_belt') {
      cameraTargetRef.current.copy(sunWorldPos);
      if (beltOverviewRef.current !== scaleMode) {
        beltOverviewRef.current = scaleMode;
        const radius = getAsteroidBeltCameraRadius(scaleMode, camera?.aspect ?? 1);
        cameraSphericalRef.current = { radius, theta: 0.42, phi: 0.52 };
        targetRadiusRef.current = radius;
      }
    } else if (cameraPreset === 'halley' && halley) {
      cameraTargetRef.current.copy(halley.nucleus.position).add(sunWorldPos);
      cameraSphericalRef.current.radius = sunDist * 0.9;
      targetRadiusRef.current = sunDist * 0.9;
    } else if (cameraPreset === 'free') {
      cameraTargetRef.current.set(0, 0, 0);
      if (enteringSystemOrbitView) {
        const radius = getSystemOrbitRadius(scaleMode);
        cameraSphericalRef.current = { radius, ...ORBIT_VIEW_ANGLES };
        targetRadiusRef.current = radius;
      }
    } else if (cameraPreset === 'earth') {
      cameraTargetRef.current.copy(currentEarthWorldPos);
    } else if (cameraPreset === 'moon' && moonGroupRef.current) {
      cameraTargetRef.current.copy(currentMoonWorldPos);
    } else if (cameraPreset === 'sun') {
      cameraTargetRef.current.copy(sunWorldPos);
      cameraSphericalRef.current.radius = scales.sunCameraRadius;
      targetRadiusRef.current = scales.sunCameraRadius;
    } else if (cameraPreset === 'spaceport' && launchpadMarkerRef.current) {
      launchpadMarkerRef.current.getWorldPosition(cameraTargetRef.current);
      const normal = cameraTargetRef.current.clone().sub(currentEarthWorldPos).normalize();
      if (launchpadCamera) launchpadCameraUpRef.current = normal;
      if (spaceportCameraTargetRef.current !== selectedSpaceport) {
        spaceportCameraTargetRef.current = selectedSpaceport;
        const direction = normal.clone();
        if (launchpadCamera) {
          const side = new THREE.Vector3(0, 1, 0).cross(direction).normalize();
          direction.multiplyScalar(0.62).addScaledVector(side, 0.78);
        } else {
          direction.y += 0.38;
        }
        direction.normalize();
        cameraSphericalRef.current.theta = Math.atan2(direction.x, direction.z);
        cameraSphericalRef.current.phi = Math.acos(direction.y);
        targetRadiusRef.current = launchpadCamera ? LAUNCHPAD_CAMERA_DISTANCE : scales.earthCameraRadius * 0.55;
        cameraSphericalRef.current.radius = targetRadiusRef.current;
      }
    } else if (launchOverview && launchPaths) {
      cameraTargetRef.current.copy(currentEarthWorldPos);
      const aspect = camera?.aspect ?? 1;
      targetRadiusRef.current = launchPaths.overviewRadius * 2.9 / Math.min(1, aspect);
      if (enteringLaunchOverview) cameraSphericalRef.current.radius = targetRadiusRef.current;
    } else if (cameraPreset === 'rocket') {
      if (appMode === 'launch' && launchVehicle) {
        cameraTargetRef.current.copy(launchVehicle.target);
        cameraSphericalRef.current.radius = 1.2;
        targetRadiusRef.current = 1.2;
      } else if (appMode === 'transfer' && spacecraftMarkerRef.current) {
        cameraTargetRef.current.copy(spacecraftMarkerRef.current.position);
        cameraSphericalRef.current.radius = 18;
        targetRadiusRef.current = 18;
      }
    } else if (cameraPreset === 'earthrise' && moonGroupRef.current) {
      cameraTargetRef.current.copy(currentMoonWorldPos);
      cameraSphericalRef.current.radius = scales.moonCameraRadius * 0.7;
      targetRadiusRef.current = scales.moonCameraRadius * 0.7;
    } else if (cameraPreset === 'infographic') {
      // Infographic Overview (Frames Earth at top, Moon at bottom in vertical figure-8 perspective)
      const midX = (currentEarthWorldPos.x + currentMoonWorldPos.x) / 2;
      const midY = (currentEarthWorldPos.y + currentMoonWorldPos.y) / 2;
      const midZ = (currentEarthWorldPos.z + currentMoonWorldPos.z) / 2;
      cameraTargetRef.current.set(midX, midY, midZ);
      cameraSphericalRef.current.radius = scales.earthMoonDistance * 1.35;
      targetRadiusRef.current = scales.earthMoonDistance * 1.35;
      cameraSphericalRef.current.phi = 0.25; // Top-down inclined perspective
      cameraSphericalRef.current.theta = Math.PI / 2;
    } else if (focusedMoon) {
      focusedMoon.mesh.getWorldPosition(cameraTargetRef.current);
    } else if (planetNode) {
      planetNode.group.getWorldPosition(cameraTargetRef.current);
    }
  }, [
    appMode,
    ephemeris,
    referenceFrame,
    scaleMode,
    showEarthMoonLagrange,
    showSunEarthLagrange,
    showEarthOrbit,
    showMoonOrbit,
    showComposedMoonSunOrbit,
    showLunarSOI,
    showAtmosphereGlow,
    showGeocentricSolarOrbit,
    showEarthUmbraShadow,
    showGeoLeoBelts,
    showLineOfNodes,
    showPlanetaryOrbits,
    showAsteroidBelt,
    showKuiperBelt,
    showPlanetLabels,
    selectedSpaceport,
    activeRocket,
    rocketTelemetry,
    boosterReturn,
    activeTrajectory,
    cameraPreset,
    trajectoryProgress,
    halleyLabActive,
    showHalleyLabArrows,
    systemOrbitView,
  ]);

  return (
    <>
      <div
        ref={mountRef}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
        className={`select-none overflow-hidden ${(cameraPreset === 'rocket_closeup' || cameraPreset === 'booster') ? '' : 'cursor-grab active:cursor-grabbing'}`}
      />
      {showBoosterInset && appMode === 'launch' && boosterPhase && cameraPreset !== 'booster' && (
        <figure
          aria-label="Super Heavy tracking camera"
          className="pointer-events-none absolute bottom-5 left-1/2 z-[21] w-[min(70vw,22rem)] -translate-x-1/2 overflow-hidden rounded-lg border border-amber-500/60 shadow-xl"
        >
          <figcaption className="flex flex-wrap justify-between gap-x-3 bg-gray-950 px-2.5 py-1.5 text-xs text-amber-200">
            <span className="font-semibold">Super Heavy</span>
            <span>{boosterPhase}</span>
          </figcaption>
          <div ref={boosterInsetRef} className="aspect-video" />
        </figure>
      )}
    </>
  );
});

ThreeViewport.displayName = 'ThreeViewport';
