import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Shape,
  SphereGeometry,
  TorusGeometry,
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

/**
 * Hero 3rd-person explorer starship ("Valkyrie-IX") procedural fallback model.
 * Orientation in Three.js Y-up: nose forward along `-Z`, tail/thrusters `+Z`,
 * dorsal up `+Y`, starboard `+X` (cyan nav light), port `-X` (amber nav light).
 */
export function createProceduralStarshipModel(
  tier: SpacecraftDetailTier = 'medium',
): ProceduralSpacecraftHandle {
  const group = new Group();
  group.name = 'ProceduralStarship';

  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];
  const radialSegs = segsForTier(tier);
  const bevelEnabled = tier !== 'low';

  const trackGeo = <T extends BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const ivoryMat = trackMat(
    new MeshStandardMaterial({ color: 0xe8e5dd, roughness: 0.36, metalness: 0.16 }),
  );
  const slateMat = trackMat(
    new MeshStandardMaterial({ color: 0x3d4756, roughness: 0.38, metalness: 0.8 }),
  );
  const darkAlloyMat = trackMat(
    new MeshStandardMaterial({ color: 0x2c333f, roughness: 0.34, metalness: 0.86 }),
  );
  const orangeMat = trackMat(
    new MeshStandardMaterial({ color: 0xf0571a, roughness: 0.32, metalness: 0.14 }),
  );
  const canopyMat = trackMat(
    new MeshStandardMaterial({
      color: 0x0f4284,
      emissive: 0x0a2956,
      emissiveIntensity: 0.55,
      roughness: 0.08,
      metalness: 0.42,
    }),
  );
  const goldMat = trackMat(
    new MeshStandardMaterial({ color: 0xdcb85c, roughness: 0.28, metalness: 0.78 }),
  );
  const cyanGlowMat = trackMat(new MeshBasicMaterial({ color: 0x28ecff }));
  const amberGlowMat = trackMat(new MeshBasicMaterial({ color: 0xffa62e }));

  // Stepped fuselage core (oriented forward along -Z)
  const hullGeo = trackGeo(new RoundedBoxGeometry(1.56, 0.54, 3.6, bevelEnabled ? 2 : 1, 0.08));
  const dorsalHull = new Mesh(hullGeo, ivoryMat);
  dorsalHull.name = 'StarshipFuselage';
  dorsalHull.position.set(0, 0.12, 0.38);
  group.add(dorsalHull);

  const bellyGeo = trackGeo(new RoundedBoxGeometry(1.48, 0.26, 3.7, 1, 0.04));
  const ventralBelly = new Mesh(bellyGeo, slateMat);
  ventralBelly.position.set(0, -0.14, 0.38);
  group.add(ventralBelly);

  // Faceted forward nose cone & thermal cap (-Z)
  const noseGeo = trackGeo(new ConeGeometry(0.76, 1.95, Math.max(6, Math.min(radialSegs, 10))));
  noseGeo.rotateX(-Math.PI / 2);
  noseGeo.scale(1.04, 0.52, 1);
  const nose = new Mesh(noseGeo, ivoryMat);
  nose.position.set(0, 0.02, -2.28);
  group.add(nose);

  const capGeo = trackGeo(new ConeGeometry(0.14, 0.32, Math.max(6, Math.min(radialSegs, 10))));
  capGeo.rotateX(-Math.PI / 2);
  const noseCap = new Mesh(capGeo, slateMat);
  noseCap.position.set(0, 0.01, -3.14);
  group.add(noseCap);

  const pitotGeo = trackGeo(new CylinderGeometry(0.014, 0.016, 0.26, 6));
  pitotGeo.rotateX(Math.PI / 2);
  const pitot = new Mesh(pitotGeo, darkAlloyMat);
  pitot.position.set(0, 0.01, -3.35);
  group.add(pitot);

  // NASA orange fuselage trim band & dorsal spine pinstripes
  const bandGeo = trackGeo(new CylinderGeometry(0.19, 0.22, 0.14, Math.max(8, Math.min(radialSegs, 12))));
  bandGeo.rotateX(Math.PI / 2);
  const noseBand = new Mesh(bandGeo, orangeMat);
  noseBand.position.set(0, 0.02, -2.74);
  group.add(noseBand);

  const stripeGeo = trackGeo(new BoxGeometry(0.06, 0.04, 1.0));
  for (const sx of [-0.28, 0.28]) {
    const stripe = new Mesh(stripeGeo, orangeMat);
    stripe.position.set(sx, 0.44, 1.24);
    group.add(stripe);
  }

  // Panoramic sapphire cockpit canopy & dark mullion
  const canopyGeo = trackGeo(new RoundedBoxGeometry(0.66, 0.28, 1.2, bevelEnabled ? 2 : 1, 0.07));
  const canopy = new Mesh(canopyGeo, canopyMat);
  canopy.name = 'StarshipCanopy';
  canopy.position.set(0, 0.42, -1.06);
  canopy.rotation.x = 0.16;
  group.add(canopy);

  const mullionGeo = trackGeo(new BoxGeometry(0.036, 0.04, 0.56));
  const mullion = new Mesh(mullionGeo, darkAlloyMat);
  mullion.position.set(0, 0.5, -1.32);
  mullion.rotation.x = 0.36;
  group.add(mullion);

  // Dorsal spine hatch & comms dish
  const hatchGeo = trackGeo(new CylinderGeometry(0.18, 0.19, 0.06, Math.max(8, Math.min(radialSegs, 12))));
  const hatch = new Mesh(hatchGeo, darkAlloyMat);
  hatch.position.set(0, 0.41, 0.25);
  group.add(hatch);

  const dishMastGeo = trackGeo(new CylinderGeometry(0.026, 0.03, 0.28, 8));
  const dishMast = new Mesh(dishMastGeo, goldMat);
  dishMast.position.set(0.32, 0.54, 0.68);
  group.add(dishMast);

  const dishPts = [
    new Vector2(0.01, 0),
    new Vector2(0.09, 0.015),
    new Vector2(0.19, 0.065),
    new Vector2(0.18, 0.075),
    new Vector2(0.01, 0.014),
  ];
  const dishGeo = trackGeo(new LatheGeometry(dishPts, Math.max(8, radialSegs)));
  const dish = new Mesh(dishGeo, goldMat);
  dish.position.set(0.32, 0.68, 0.64);
  dish.rotation.set(-0.9, 0, -0.2);
  group.add(dish);

  // Swept delta main wings (XZ plane via ExtrudeGeometry rotated -PI/2 around X)
  const makeWing = (side: 1 | -1): Mesh => {
    const shape = new Shape();
    shape.moveTo(0.62 * side, -0.58);
    shape.lineTo(2.14 * side, 1.1);
    shape.lineTo(2.14 * side, 1.78);
    shape.lineTo(0.62 * side, 1.94);
    shape.closePath();

    const geo = trackGeo(
      new ExtrudeGeometry(shape, {
        depth: 0.09,
        bevelEnabled,
        bevelThickness: 0.015,
        bevelSize: 0.015,
        bevelSegments: 1,
      }),
    );
    geo.rotateX(Math.PI / 2);
    const mesh = new Mesh(geo, ivoryMat);
    mesh.position.y = 0.045;
    return mesh;
  };
  group.add(makeWing(1), makeWing(-1));

  // Wing orange accent stripes
  const wingStripeGeo = trackGeo(new BoxGeometry(0.24, 0.03, 1.42));
  for (const side of [-1, 1]) {
    const ws = new Mesh(wingStripeGeo, orangeMat);
    ws.position.set(1.5 * side, 0.055, 1.12);
    group.add(ws);
  }

  // Forward canards
  const canardGeo = trackGeo(new BoxGeometry(0.56, 0.045, 0.34));
  for (const side of [-1, 1]) {
    const canard = new Mesh(canardGeo, ivoryMat);
    canard.position.set(0.66 * side, 0.0, -1.52);
    canard.rotation.y = side * -0.42;
    group.add(canard);
  }

  // Wingtip sensor pods & port amber / starboard cyan beacons
  const podGeo = trackGeo(new CylinderGeometry(0.082, 0.082, 1.02, Math.max(8, Math.min(radialSegs, 12))));
  podGeo.rotateX(Math.PI / 2);
  const beaconGeo = trackGeo(new SphereGeometry(0.058, 8, 6));
  const antennaGeo = trackGeo(new CylinderGeometry(0.012, 0.012, 0.32, 6));
  antennaGeo.rotateX(Math.PI / 2);
  for (const side of [-1, 1]) {
    const pod = new Mesh(podGeo, slateMat);
    pod.position.set(2.16 * side, 0.0, 1.44);
    group.add(pod);

    const ant = new Mesh(antennaGeo, slateMat);
    ant.position.set(2.16 * side, 0.0, 0.8);
    group.add(ant);

    const beacon = new Mesh(beaconGeo, side < 0 ? amberGlowMat : cyanGlowMat);
    beacon.position.set(2.22 * side, 0.06, 1.36);
    group.add(beacon);
  }

  // Twin canted dorsal vertical stabilizers + orange tips
  const finShape = new Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(0.8, 0.82);
  finShape.lineTo(1.16, 0.82);
  finShape.lineTo(1.04, 0);
  finShape.closePath();
  const finGeo = trackGeo(
    new ExtrudeGeometry(finShape, {
      depth: 0.07,
      bevelEnabled: false,
    }),
  );
  finGeo.rotateY(-Math.PI / 2);
  const finTipGeo = trackGeo(new BoxGeometry(0.085, 0.16, 0.42));

  for (const side of [-1, 1]) {
    const finGroup = new Group();
    finGroup.position.set(0.62 * side, 0.24, 1.02);
    finGroup.rotation.z = side * -0.42;

    const fin = new Mesh(finGeo, ivoryMat);
    fin.position.x = 0.035;
    finGroup.add(fin);

    const tip = new Mesh(finTipGeo, orangeMat);
    tip.position.set(0, 0.76, 0.94);
    finGroup.add(tip);

    const strobe = new Mesh(
      trackGeo(new SphereGeometry(0.036, 6, 6)),
      side < 0 ? amberGlowMat : cyanGlowMat,
    );
    strobe.position.set(0, 0.84, 1.02);
    finGroup.add(strobe);

    group.add(finGroup);
  }

  // Twin outboard ion thruster nacelles (intake cowlings, vanes, cyan rings, amber cores)
  const nacGeo = trackGeo(new CylinderGeometry(0.24, 0.24, 1.72, Math.max(8, Math.min(radialSegs, 14))));
  nacGeo.rotateX(Math.PI / 2);
  const intakeGeo = trackGeo(new TorusGeometry(0.22, 0.042, 6, Math.max(10, Math.min(radialSegs, 14))));
  const nacRingGeo = trackGeo(new TorusGeometry(0.165, 0.032, 6, Math.max(10, Math.min(radialSegs, 16))));
  const nacCoreGeo = trackGeo(new CylinderGeometry(0.115, 0.115, 0.05, Math.max(8, Math.min(radialSegs, 12))));
  nacCoreGeo.rotateX(Math.PI / 2);
  const vaneGeo = trackGeo(new BoxGeometry(0.12, 0.022, 0.64));

  for (const side of [-1, 1]) {
    const nx = 1.12 * side;
    const nac = new Mesh(nacGeo, slateMat);
    nac.position.set(nx, 0.02, 1.32);
    group.add(nac);

    const intake = new Mesh(intakeGeo, darkAlloyMat);
    intake.position.set(nx, 0.02, 0.44);
    group.add(intake);

    const ring = new Mesh(nacRingGeo, cyanGlowMat);
    ring.position.set(nx, 0.02, 2.26);
    group.add(ring);

    const core = new Mesh(nacCoreGeo, amberGlowMat);
    core.position.set(nx, 0.02, 2.27);
    group.add(core);

    const vaneCount = tier === 'low' ? 4 : 6;
    for (let i = 0; i < vaneCount; i++) {
      const a = (i / vaneCount) * Math.PI * 2;
      const vane = new Mesh(vaneGeo, darkAlloyMat);
      vane.position.set(nx + Math.cos(a) * 0.255, 0.02 + Math.sin(a) * 0.255, 1.52);
      vane.rotation.z = a;
      group.add(vane);
    }
  }

  // Central main thruster bell + glowing cyan ring & amber plasma core
  const bellGeo = trackGeo(new CylinderGeometry(0.34, 0.42, 0.38, Math.max(10, Math.min(radialSegs, 16))));
  bellGeo.rotateX(Math.PI / 2);
  const bell = new Mesh(bellGeo, darkAlloyMat);
  bell.position.set(0, 0.02, 2.38);
  group.add(bell);

  const mainRingGeo = trackGeo(new TorusGeometry(0.3, 0.052, 8, Math.max(12, Math.min(radialSegs, 18))));
  const mainRing = new Mesh(mainRingGeo, cyanGlowMat);
  mainRing.position.set(0, 0.02, 2.58);
  group.add(mainRing);

  const mainCoreGeo = trackGeo(new CylinderGeometry(0.21, 0.21, 0.055, Math.max(10, Math.min(radialSegs, 14))));
  mainCoreGeo.rotateX(Math.PI / 2);
  const mainCore = new Mesh(mainCoreGeo, amberGlowMat);
  mainCore.position.set(0, 0.02, 2.59);
  group.add(mainCore);

  return {
    group,
    dispose: createDisposer(geometries, materials),
  };
}
