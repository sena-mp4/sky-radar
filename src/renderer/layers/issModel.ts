/**
 * Detailed procedural 3D International Space Station (ISS) assembly.
 * Uses custom linear-HDR ShaderMaterials (all 4 Three.js `logdepthbuf` chunks included)
 * because Sky Radar's Floating-Origin scene has zero Three.js Light objects.
 * Shaded with crisp solar key light + subtle cool-blue Earthshine fill + golden solar-array
 * photovoltaic grid + warm/cyan/emerald navigation beacons so the station always gleams
 * unmistakably above Earth's curved glowing horizon.
 */

import * as THREE from 'three';

export interface IssModelHandle {
  readonly group: THREE.Group;
  readonly pickMesh: THREE.Mesh;
  update(elapsedSec: number, sunDir: THREE.Vector3, earthshineDir: THREE.Vector3): void;
  dispose(): void;
}

const ISS_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

varying vec2 vUv;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;

void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
  #include <logdepthbuf_vertex>
}
`;

const ISS_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform vec3 uBaseColor;
uniform vec3 uEarthshineColor;
uniform vec3 uSunDir;
uniform vec3 uEarthDir;
uniform float uMetalness;
uniform float uGridMode; // 0 = hull, 1 = golden solar array (alpha-masked truss cutout), 2 = radiator fins
uniform float uEmissive;

varying vec2 vUv;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);
  vec3 E = normalize(uEarthDir);

  vec3 albedo = uBaseColor;
  float edgeMask = 0.0;
  if (uGridMode > 0.5 && uGridMode < 1.5) {
    // Iconic golden/copper photovoltaic wings with crisp alpha-masked truss cutouts
    float gx = abs(fract(vUv.x * 16.0) - 0.5);
    float gy = abs(fract(vUv.y * 6.0) - 0.5);
    float mastCut = step(0.42, abs(vUv.x - 0.5)) * step(0.43, gy);
    if (mastCut > 0.5) discard;
    float line = step(0.42, gx) + step(0.40, gy);
    albedo = mix(uBaseColor, vec3(0.06, 0.05, 0.03), clamp(line, 0.0, 1.0) * 0.72);
    float sheen = 0.85 + 0.30 * sin(vUv.y * 28.0);
    albedo *= sheen;
    edgeMask = clamp(step(0.41, gx) + step(0.39, gy), 0.0, 1.0);
  } else if (uGridMode >= 1.5) {
    // White corrugated thermal radiator panels with crisp seam wear
    float rib = 0.88 + 0.12 * sin(vUv.x * 48.0);
    albedo *= rib;
    edgeMask = smoothstep(0.38, 0.5, abs(fract(vUv.x * 8.0) - 0.5));
  } else {
    // Structural hull panel edge wear along module seams & high-curvature grazing edges
    float seam = max(
      smoothstep(0.44, 0.5, abs(fract(vUv.x * 6.0) - 0.5)),
      smoothstep(0.44, 0.5, abs(fract(vUv.y * 4.0) - 0.5))
    );
    edgeMask = seam * 0.85;
  }

  float ndl = max(dot(N, L), 0.0);
  // Cheap 1-line analytical Earthshine bounce on orbital shadow side
  float earthFill = max(dot(N, E), 0.0) * 0.40;
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  float rim = fresnel * 0.28;
  // Metallic edge wear catchlight along sharp panel seams & silhouettes
  float edgeWear = (edgeMask * 0.32 + smoothstep(0.55, 0.92, fresnel) * 0.48) * uMetalness;

  vec3 H = normalize(L + V);
  float specPow = mix(24.0, 56.0, uMetalness);
  float spec = pow(max(dot(N, H), 0.0), specPow) * (0.28 + 0.65 * uMetalness) * smoothstep(0.0, 0.25, ndl);

  vec3 lit =
    albedo * (0.09 + 0.96 * ndl) +
    albedo * uEarthshineColor * earthFill +
    vec3(0.95, 0.96, 1.0) * spec +
    mix(vec3(0.62, 0.82, 1.0), uBaseColor, 0.35) * rim +
    vec3(0.92, 0.96, 1.0) * edgeWear * (0.25 + 0.75 * ndl) +
    uBaseColor * uEmissive;

  gl_FragColor = vec4(lit, 1.0);
  #include <logdepthbuf_fragment>
}
`;

function createIssMaterial(opts: {
  baseColor: string;
  metalness?: number;
  gridMode?: number;
  emissive?: number;
  doubleSide?: boolean;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: new THREE.Color(opts.baseColor) },
      uEarthshineColor: { value: new THREE.Color('#6db4ff') },
      uSunDir: { value: new THREE.Vector3(1, 0.25, 0.4).normalize() },
      uEarthDir: { value: new THREE.Vector3(0, -1, 0) },
      uMetalness: { value: opts.metalness ?? 0.55 },
      uGridMode: { value: opts.gridMode ?? 0 },
      uEmissive: { value: opts.emissive ?? 0 },
    },
    vertexShader: ISS_VERT,
    fragmentShader: ISS_FRAG,
    side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
}

export function createIssModel(visualHalfSpanKm = 18.0): IssModelHandle {
  const root = new THREE.Group();
  const craft = new THREE.Group();
  // Normalize unit craft with span ~1.0 along X, then scale cleanly to visualHalfSpanKm
  craft.scale.setScalar(visualHalfSpanKm);
  root.add(craft);

  const disposables: Array<{ dispose(): void }> = [];
  const mats: THREE.ShaderMaterial[] = [];

  const hullMat = createIssMaterial({ baseColor: '#dce4ed', metalness: 0.65 });
  const darkMetalMat = createIssMaterial({ baseColor: '#8d99a8', metalness: 0.82 });
  const goldPanelMat = createIssMaterial({
    baseColor: '#d99a3c',
    metalness: 0.78,
    gridMode: 1,
    doubleSide: true,
  });
  const radiatorMat = createIssMaterial({
    baseColor: '#eff5fc',
    metalness: 0.25,
    gridMode: 2,
    doubleSide: true,
  });
  const cupolaGlowMat = createIssMaterial({
    baseColor: '#7ce8ff',
    metalness: 0.4,
    emissive: 0.95,
  });
  const navRedMat = new THREE.MeshBasicMaterial({ color: 0xff5a5a });
  const navGreenMat = new THREE.MeshBasicMaterial({ color: 0x52ff9e });
  const navWhiteMat = new THREE.MeshBasicMaterial({ color: 0xf4fbff });

  mats.push(hullMat, darkMetalMat, goldPanelMat, radiatorMat, cupolaGlowMat);
  disposables.push(...mats, navRedMat, navGreenMat, navWhiteMat);

  // 1. Main Integrated Truss Backbone (along X)
  const trussGeo = new THREE.BoxGeometry(1.92, 0.055, 0.065);
  const truss = new THREE.Mesh(trussGeo, darkMetalMat);
  craft.add(truss);
  disposables.push(trussGeo);

  // Truss joint collars
  const collarGeo = new THREE.BoxGeometry(0.06, 0.095, 0.105);
  for (const cx of [-0.62, -0.26, 0.0, 0.26, 0.62]) {
    const c = new THREE.Mesh(collarGeo, hullMat);
    c.position.set(cx, 0, 0);
    craft.add(c);
  }
  disposables.push(collarGeo);

  // 2. Pressurized Habitat Module Chain (along Z, crossing central truss)
  const mainTubeGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.78, 16);
  mainTubeGeo.rotateX(Math.PI / 2);
  const mainTube = new THREE.Mesh(mainTubeGeo, hullMat);
  mainTube.position.set(0, -0.04, 0.04);
  craft.add(mainTube);

  const labCrossGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.46, 14);
  labCrossGeo.rotateZ(Math.PI / 2);
  const labCross = new THREE.Mesh(labCrossGeo, hullMat);
  labCross.position.set(0, -0.04, 0.24);
  craft.add(labCross);

  // Forward Harmony / Node docking ring + Crew Dragon capsule silhouette
  const dockGeo = new THREE.CylinderGeometry(0.046, 0.056, 0.16, 12);
  dockGeo.rotateX(Math.PI / 2);
  const dock = new THREE.Mesh(dockGeo, darkMetalMat);
  dock.position.set(0, -0.04, 0.49);
  craft.add(dock);

  // Glowing Cupola observation dome underneath Node 3
  const cupolaGeo = new THREE.SphereGeometry(0.048, 12, 8);
  const cupola = new THREE.Mesh(cupolaGeo, cupolaGlowMat);
  cupola.scale.set(1.0, 0.68, 1.0);
  cupola.position.set(0, -0.108, 0.12);
  craft.add(cupola);

  // Subtle glowing lab viewport strips
  const portGeo = new THREE.BoxGeometry(0.024, 0.018, 0.11);
  for (const sx of [-0.069, 0.069]) {
    const p = new THREE.Mesh(portGeo, cupolaGlowMat);
    p.position.set(sx, -0.032, 0.16);
    craft.add(p);
  }
  disposables.push(mainTubeGeo, labCrossGeo, dockGeo, cupolaGeo, portGeo);

  // 3. White Thermal Radiator Fins (aft of central truss)
  const radGeo = new THREE.BoxGeometry(0.11, 0.01, 0.34);
  for (const rx of [-0.21, 0.21]) {
    const rad = new THREE.Mesh(radGeo, radiatorMat);
    rad.position.set(rx, 0.012, -0.22);
    rad.rotation.x = 0.12;
    craft.add(rad);
  }
  disposables.push(radGeo);

  // 4. Four Iconic Golden Double Solar-Array Wing Pairs (outboard port & starboard)
  const wingGeo = new THREE.BoxGeometry(0.145, 0.008, 0.62);
  const mastGeo = new THREE.BoxGeometry(0.022, 0.022, 0.12);
  const xPositions = [-0.88, -0.68, 0.68, 0.88];
  const solarGroups: THREE.Group[] = [];

  for (const wx of xPositions) {
    const pair = new THREE.Group();
    pair.position.set(wx, 0, 0);

    const wingFwd = new THREE.Mesh(wingGeo, goldPanelMat);
    wingFwd.position.set(0, 0, 0.38);
    const wingAft = new THREE.Mesh(wingGeo, goldPanelMat);
    wingAft.position.set(0, 0, -0.38);
    const mast = new THREE.Mesh(mastGeo, darkMetalMat);
    pair.add(wingFwd, wingAft, mast);
    // Slight realistic sun-tracking roll offset
    pair.rotation.x = 0.16;
    craft.add(pair);
    solarGroups.push(pair);
  }
  disposables.push(wingGeo, mastGeo);

  // 5. Navigation Beacon Lights on Wingtips & Module Ends
  const beaconGeo = new THREE.SphereGeometry(0.019, 8, 8);
  const portBeacon = new THREE.Mesh(beaconGeo, navRedMat);
  portBeacon.position.set(-0.98, 0.02, 0.0);
  const stbdBeacon = new THREE.Mesh(beaconGeo, navGreenMat);
  stbdBeacon.position.set(0.98, 0.02, 0.0);
  const strobeBeacon = new THREE.Mesh(beaconGeo, navWhiteMat);
  strobeBeacon.position.set(0.0, 0.068, 0.0);
  craft.add(portBeacon, stbdBeacon, strobeBeacon);
  disposables.push(beaconGeo);

  // Generous invisible raycast pick sphere
  const pickGeo = new THREE.SphereGeometry(1.05, 10, 8);
  const pickMat = new THREE.MeshBasicMaterial({ visible: false });
  const pickMesh = new THREE.Mesh(pickGeo, pickMat);
  craft.add(pickMesh);
  disposables.push(pickGeo, pickMat);

  // Guarantee zero Floating-Origin frustum culling anywhere in the station assembly
  root.traverse((obj) => {
    obj.frustumCulled = false;
  });

  return {
    group: root,
    pickMesh,
    update(elapsedSec: number, sunDir: THREE.Vector3, earthshineDir: THREE.Vector3): void {
      for (const m of mats) {
        m.uniforms.uSunDir.value.copy(sunDir);
        m.uniforms.uEarthDir.value.copy(earthshineDir);
      }
      // Subtle sun-tracking pitch on outboard solar arrays
      const wingPitch = 0.14 + Math.sin(elapsedSec * 0.18) * 0.08;
      for (let i = 0; i < solarGroups.length; i++) {
        solarGroups[i].rotation.x = wingPitch;
      }
      // Crisp aviation strobe blink
      strobeBeacon.visible = Math.sin(elapsedSec * 4.5) > 0.72;
      portBeacon.visible = Math.sin(elapsedSec * 2.2) > -0.35;
      stbdBeacon.visible = portBeacon.visible;
    },
    dispose(): void {
      for (const d of disposables) d.dispose();
    },
  };
}
