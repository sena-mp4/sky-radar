import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  BufferGeometry,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  Vector2,
} from 'three';

export type SpacecraftDetailTier = 'low' | 'medium' | 'high';

export interface ProceduralSpacecraftHandle {
  group: Group;
  dispose(): void;
}

function createDisposer(geometries: BufferGeometry[], materials: Material[]): () => void {
  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    for (const geo of geometries) geo.dispose();
    for (const mat of materials) mat.dispose();
  };
}

function segsForTier(tier: SpacecraftDetailTier): number {
  if (tier === 'high') return 20;
  if (tier === 'medium') return 14;
  return 8;
}

/**
 * Articulated procedural International Space Station fallback model:
 * pressurized stack, radial node, cupola, long main truss, 8 solar array wings,
 * thermal radiators, and navigation beacons.
 */
export function createProceduralIssModel(
  tier: SpacecraftDetailTier = 'medium',
): ProceduralSpacecraftHandle {
  const group = new Group();
  group.name = 'ProceduralISS';

  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];
  const radialSegs = segsForTier(tier);

  const trackGeo = <T extends BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const hullMat = trackMat(
    new MeshStandardMaterial({ color: 0xdbe2ea, roughness: 0.42, metalness: 0.35 }),
  );
  const trussMat = trackMat(
    new MeshStandardMaterial({ color: 0x8f9aa6, roughness: 0.5, metalness: 0.72 }),
  );
  const solarMat = trackMat(
    new MeshStandardMaterial({
      color: 0x204878,
      emissive: 0x0a1c34,
      emissiveIntensity: 0.5,
      roughness: 0.25,
      metalness: 0.65,
    }),
  );
  const radiatorMat = trackMat(
    new MeshStandardMaterial({ color: 0xeef3f8, roughness: 0.35, metalness: 0.2 }),
  );
  const beaconMat = trackMat(new MeshBasicMaterial({ color: 0x1fc8d4 }));
  const warmBeaconMat = trackMat(new MeshBasicMaterial({ color: 0xffb347 }));

  // Central pressurized module stack (along Z axis)
  const moduleGeo = trackGeo(new CylinderGeometry(0.11, 0.11, 1.35, radialSegs));
  moduleGeo.rotateX(Math.PI / 2);
  const coreStack = new Mesh(moduleGeo, hullMat);
  coreStack.name = 'ISSCoreStack';
  group.add(coreStack);

  // Radial node (cross lab modules)
  const crossGeo = trackGeo(new CylinderGeometry(0.095, 0.095, 0.72, radialSegs));
  crossGeo.rotateZ(Math.PI / 2);
  const crossLabs = new Mesh(crossGeo, hullMat);
  crossLabs.position.set(0, 0, -0.26);
  group.add(crossLabs);

  // Cupola observation dome (nadir side)
  const cupolaGeo = trackGeo(new SphereGeometry(0.065, radialSegs, Math.max(6, Math.floor(radialSegs * 0.6))));
  const cupola = new Mesh(cupolaGeo, trussMat);
  cupola.position.set(0, -0.1, -0.26);
  group.add(cupola);

  // Long main integrated truss (along X axis)
  const trussGeo = trackGeo(new RoundedBoxGeometry(2.6, 0.06, 0.06, tier === 'low' ? 1 : 2, 0.01));
  const mainTruss = new Mesh(trussGeo, trussMat);
  mainTruss.name = 'ISSMainTruss';
  group.add(mainTruss);

  // 8 solar array wings (4 on port side, 4 on starboard side)
  const wingGeo = trackGeo(new RoundedBoxGeometry(0.24, 0.012, 0.92, 1, 0.004));
  const mastGeo = trackGeo(new CylinderGeometry(0.016, 0.016, 0.16, Math.max(6, Math.floor(radialSegs * 0.5))));
  mastGeo.rotateX(Math.PI / 2);

  const wingXs = [-1.18, -0.84, 0.84, 1.18];
  const wingZs = [-0.58, 0.58];
  for (const wx of wingXs) {
    const mast = new Mesh(mastGeo, trussMat);
    mast.position.set(wx, 0, 0);
    group.add(mast);

    for (const wz of wingZs) {
      const wing = new Mesh(wingGeo, solarMat);
      wing.position.set(wx, 0, wz);
      group.add(wing);
    }
  }

  // Thermal radiators
  const radGeo = trackGeo(new RoundedBoxGeometry(0.14, 0.01, 0.44, 1, 0.003));
  for (const rx of [-0.46, 0.46]) {
    const rad = new Mesh(radGeo, radiatorMat);
    rad.position.set(rx, 0.04, 0.34);
    group.add(rad);
  }

  // Navigation beacons
  const beaconGeo = trackGeo(new SphereGeometry(0.025, 8, 6));
  const portBeacon = new Mesh(beaconGeo, beaconMat);
  portBeacon.position.set(-1.3, 0.04, 0);
  const stbdBeacon = new Mesh(beaconGeo, warmBeaconMat);
  stbdBeacon.position.set(1.3, 0.04, 0);
  group.add(portBeacon, stbdBeacon);

  return {
    group,
    dispose: createDisposer(geometries, materials),
  };
}

/**
 * Articulated procedural deep-space probe fallback model:
 * hexagonal bus, parabolic dish, solar wings, optical barrel, and magnetometer boom.
 */
export function createProceduralProbeModel(
  tier: SpacecraftDetailTier = 'medium',
): ProceduralSpacecraftHandle {
  const group = new Group();
  group.name = 'ProceduralProbe';

  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];
  const radialSegs = segsForTier(tier);

  const trackGeo = <T extends BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const foilMat = trackMat(
    new MeshStandardMaterial({ color: 0xd4a448, roughness: 0.34, metalness: 0.82 }),
  );
  const dishMat = trackMat(
    new MeshStandardMaterial({ color: 0xe8edf2, roughness: 0.45, metalness: 0.18 }),
  );
  const solarMat = trackMat(
    new MeshStandardMaterial({
      color: 0x1e4c86,
      emissive: 0x0a1e3c,
      emissiveIntensity: 0.45,
      roughness: 0.28,
      metalness: 0.62,
    }),
  );
  const darkMetalMat = trackMat(
    new MeshStandardMaterial({ color: 0x455261, roughness: 0.48, metalness: 0.72 }),
  );

  // Hexagonal spacecraft bus
  const busGeo = trackGeo(new CylinderGeometry(0.28, 0.28, 0.34, 6));
  const bus = new Mesh(busGeo, foilMat);
  bus.name = 'ProbeHexBus';
  group.add(bus);

  // Parabolic high-gain dish (LatheGeometry)
  const dishPts = [
    new Vector2(0.01, 0),
    new Vector2(0.16, 0.03),
    new Vector2(0.32, 0.11),
    new Vector2(0.42, 0.2),
    new Vector2(0.4, 0.21),
    new Vector2(0.14, 0.05),
    new Vector2(0.01, 0.02),
  ];
  const dishGeo = trackGeo(new LatheGeometry(dishPts, radialSegs));
  const dish = new Mesh(dishGeo, dishMat);
  dish.position.set(0, 0.18, 0);
  group.add(dish);

  // Feed horn mast
  const hornGeo = trackGeo(new CylinderGeometry(0.015, 0.025, 0.24, Math.max(6, Math.floor(radialSegs * 0.5))));
  const horn = new Mesh(hornGeo, darkMetalMat);
  horn.position.set(0, 0.34, 0);
  group.add(horn);

  // Solar wings
  const wingGeo = trackGeo(new RoundedBoxGeometry(0.95, 0.018, 0.32, 1, 0.005));
  const leftWing = new Mesh(wingGeo, solarMat);
  leftWing.position.set(-0.78, 0, 0);
  const rightWing = new Mesh(wingGeo, solarMat);
  rightWing.position.set(0.78, 0, 0);
  group.add(leftWing, rightWing);

  // Optical barrel
  const barrelGeo = trackGeo(new CylinderGeometry(0.085, 0.1, 0.34, radialSegs));
  barrelGeo.rotateX(Math.PI / 2);
  const barrel = new Mesh(barrelGeo, darkMetalMat);
  barrel.position.set(0, -0.04, 0.36);
  group.add(barrel);

  // Magnetometer boom
  const boomGeo = trackGeo(new CylinderGeometry(0.01, 0.014, 0.9, 6));
  boomGeo.rotateZ(Math.PI / 2);
  const boom = new Mesh(boomGeo, darkMetalMat);
  boom.position.set(0.45, -0.22, -0.18);
  boom.rotation.y = 0.38;
  group.add(boom);

  return {
    group,
    dispose: createDisposer(geometries, materials),
  };
}

/**
 * Ground-based astronomical observatory fallback model:
 * cylindrical drum, slotted dome, and secondary telemetry radar dish.
 */
export function createProceduralObservatoryModel(): ProceduralSpacecraftHandle {
  const group = new Group();
  group.name = 'ProceduralObservatory';

  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];

  const trackGeo = <T extends BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const drumMat = trackMat(
    new MeshStandardMaterial({ color: 0xc8d0d8, roughness: 0.65, metalness: 0.12 }),
  );
  const domeMat = trackMat(
    new MeshStandardMaterial({ color: 0xe6edf4, roughness: 0.38, metalness: 0.25 }),
  );
  const slitMat = trackMat(
    new MeshStandardMaterial({ color: 0x162230, roughness: 0.6, metalness: 0.4 }),
  );
  const dishMat = trackMat(
    new MeshStandardMaterial({ color: 0xbac6d2, roughness: 0.45, metalness: 0.55 }),
  );

  // Cylindrical base drum
  const drumGeo = trackGeo(new CylinderGeometry(0.48, 0.52, 0.56, 20));
  const drum = new Mesh(drumGeo, drumMat);
  drum.position.set(0, 0.28, 0);
  group.add(drum);

  // Hemispherical dome
  const domeGeo = trackGeo(new SphereGeometry(0.48, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2));
  const dome = new Mesh(domeGeo, domeMat);
  dome.position.set(0, 0.56, 0);
  group.add(dome);

  // Slotted shutter recess
  const slitGeo = trackGeo(new RoundedBoxGeometry(0.14, 0.42, 0.46, 1, 0.01));
  const slit = new Mesh(slitGeo, slitMat);
  slit.position.set(0, 0.78, 0.18);
  slit.rotation.x = -0.35;
  group.add(slit);

  // Secondary telemetry radar dish
  const mastGeo = trackGeo(new CylinderGeometry(0.035, 0.05, 0.46, 10));
  const mast = new Mesh(mastGeo, dishMat);
  mast.position.set(0.72, 0.23, -0.18);
  group.add(mast);

  const dishPts = [
    new Vector2(0.01, 0),
    new Vector2(0.12, 0.03),
    new Vector2(0.24, 0.1),
    new Vector2(0.22, 0.11),
    new Vector2(0.01, 0.02),
  ];
  const radarGeo = trackGeo(new LatheGeometry(dishPts, 14));
  const radar = new Mesh(radarGeo, domeMat);
  radar.position.set(0.72, 0.46, -0.18);
  radar.rotation.set(0.65, 0, -0.45);
  group.add(radar);

  return {
    group,
    dispose: createDisposer(geometries, materials),
  };
}
