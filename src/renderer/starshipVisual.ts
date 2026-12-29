import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  Texture,
  Vector3,
} from 'three';
import { createThrusterPlumeShaderMaterial } from './planetShaders';

export interface FlightPoseInput {
  pos: { x: number; y: number; z: number };
  yawRad: number;
  pitchRad: number;
  rollRad?: number;
  thrustLevel?: number;
  boostActive?: boolean;
  speed?: number;
  visible?: boolean;
}

export interface StarshipVisualRigOptions {
  model?: Group;
  ownedModel?: boolean;
  targetLength?: number;
  enableWarpStreaks?: boolean;
}

interface ThrusterHandle {
  mesh: Mesh;
  material: ShaderMaterial;
  baseScaleY: number;
  baseScaleXZ: number;
}

interface WarpStreakParticle {
  x: number;
  y: number;
  z: number;
  speedMul: number;
}

const LOCAL_Z_AXIS = new Vector3(0, 0, 1);
const STREAK_COUNT = 56;
const STREAK_SPAN_Z = 34;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function disposeObjectTree(root: Group): void {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const textures = new Set<Texture>();

  root.traverse((obj) => {
    const mesh = obj as Mesh;
    if (mesh.geometry && typeof mesh.geometry.dispose === 'function') {
      geometries.add(mesh.geometry);
    }
    const mat = mesh.material;
    if (!mat) return;
    const list = Array.isArray(mat) ? mat : [mat];
    for (const item of list) {
      if (!item) continue;
      materials.add(item);
      const rec = item as unknown as Record<string, unknown>;
      for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']) {
        const candidate = rec[key];
        if (candidate instanceof Texture) textures.add(candidate);
      }
    }
  });

  for (const geo of geometries) geo.dispose();
  for (const mat of materials) mat.dispose();
  for (const tex of textures) tex.dispose();
}

/**
 * 3rd-person hero starship rig aligned to flightMath's orthonormal basis
 * (`forward = -Z`, `right = +X`, `up = +Y`).
 * Supports hot-swapping GLB or procedural models, twin outboard + central ion plumes,
 * navigation strobes, and optional 3D speed-warp star streaks.
 */
export class StarshipVisualRig {
  readonly group: Group;
  private readonly modelMount: Group;
  private currentModel: Group | null = null;
  private ownsCurrentModel = false;
  private readonly ownedGeometries: BufferGeometry[] = [];
  private readonly ownedMaterials: Material[] = [];
  private readonly thrusters: ThrusterHandle[] = [];
  private readonly portStrobeMat: MeshBasicMaterial;
  private readonly starboardStrobeMat: MeshBasicMaterial;
  private readonly dorsalStrobeMat: MeshBasicMaterial;
  private readonly warpStreaks: LineSegments;
  private readonly warpStreakMat: LineBasicMaterial;
  private readonly warpPositions: Float32Array;
  private readonly warpSeeds: WarpStreakParticle[] = [];

  private readonly basisRight = new Vector3();
  private readonly basisUp = new Vector3();
  private readonly basisBack = new Vector3();
  private readonly basisMat = new Matrix4();
  private readonly rollQuat = new Quaternion();
  private readonly modelBox = new Box3();
  private readonly modelSize = new Vector3();
  private readonly modelCenter = new Vector3();

  private disposed = false;

  constructor(options: StarshipVisualRigOptions = {}) {
    this.group = new Group();
    this.group.name = 'starship-rig';

    this.modelMount = new Group();
    this.modelMount.name = 'starship-rig:model-mount';
    this.group.add(this.modelMount);

    // Thruster plume cones: CylinderGeometry oriented with vUv.y=0 at nozzle mouth (+Z aft) and vUv.y=1 at tail tip
    const plumeSpecs = [
      { name: 'plume:center', x: 0, y: 0.0, z: 1.24, radius: 0.16, length: 1.55 },
      { name: 'plume:port', x: -0.62, y: 0.02, z: 1.18, radius: 0.105, length: 1.18 },
      { name: 'plume:starboard', x: 0.62, y: 0.02, z: 1.18, radius: 0.105, length: 1.18 },
    ];

    for (const spec of plumeSpecs) {
      // Shift so y=0 sits at nozzle mouth and y=+length extends along +Y; then rotate X=+90deg so +Y maps to +Z aft
      const geo = new CylinderGeometry(0.015, spec.radius, spec.length, 14, 1, true);
      geo.translate(0, spec.length * 0.5, 0);
      geo.rotateX(Math.PI * 0.5);
      this.ownedGeometries.push(geo);

      const mat = createThrusterPlumeShaderMaterial();
      this.ownedMaterials.push(mat);

      const mesh = new Mesh(geo, mat);
      mesh.name = spec.name;
      mesh.position.set(spec.x, spec.y, spec.z);
      this.group.add(mesh);

      this.thrusters.push({
        mesh,
        material: mat,
        baseScaleY: 1,
        baseScaleXZ: 1,
      });
    }

    // Subtle navigation strobes: port red, starboard green, dorsal white
    const strobeGeo = new SphereGeometry(0.048, 10, 8);
    this.ownedGeometries.push(strobeGeo);

    this.portStrobeMat = new MeshBasicMaterial({
      color: 0xff3b58,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.starboardStrobeMat = new MeshBasicMaterial({
      color: 0x2dff9e,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.dorsalStrobeMat = new MeshBasicMaterial({
      color: 0xf4f9ff,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.ownedMaterials.push(this.portStrobeMat, this.starboardStrobeMat, this.dorsalStrobeMat);

    const portStrobe = new Mesh(strobeGeo, this.portStrobeMat);
    portStrobe.name = 'strobe:port';
    portStrobe.position.set(-1.38, -0.02, 0.36);

    const starboardStrobe = new Mesh(strobeGeo, this.starboardStrobeMat);
    starboardStrobe.name = 'strobe:starboard';
    starboardStrobe.position.set(1.38, -0.02, 0.36);

    const dorsalStrobe = new Mesh(strobeGeo, this.dorsalStrobeMat);
    dorsalStrobe.name = 'strobe:dorsal';
    dorsalStrobe.position.set(0, 0.42, 0.16);

    this.group.add(portStrobe, starboardStrobe, dorsalStrobe);

    // Optional 3D speed-warp star streaks around ship
    const rand = mulberry32(20261231);
    this.warpPositions = new Float32Array(STREAK_COUNT * 2 * 3);
    for (let i = 0; i < STREAK_COUNT; i++) {
      const angle = rand() * Math.PI * 2;
      const radius = 1.9 + rand() * 5.2;
      const seed: WarpStreakParticle = {
        x: Math.cos(angle) * radius,
        y: Math.sin(angle) * radius * 0.72,
        z: (rand() - 0.5) * STREAK_SPAN_Z,
        speedMul: 0.75 + rand() * 0.7,
      };
      this.warpSeeds.push(seed);
    }

    const warpGeo = new BufferGeometry();
    warpGeo.setAttribute('position', new BufferAttribute(this.warpPositions, 3));
    this.ownedGeometries.push(warpGeo);

    this.warpStreakMat = new LineBasicMaterial({
      color: 0xaee8ff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.ownedMaterials.push(this.warpStreakMat);

    this.warpStreaks = new LineSegments(warpGeo, this.warpStreakMat);
    this.warpStreaks.name = 'starship-rig:warp-streaks';
    this.warpStreaks.visible = Boolean(options.enableWarpStreaks);
    this.warpStreaks.frustumCulled = false;
    this.group.add(this.warpStreaks);

    if (options.model) {
      this.setModel(options.model, options.targetLength ?? 2.6, options.ownedModel ?? true);
    }
  }

  /**
   * Hot-swaps the active ship visual model (.glb or procedural fallback), normalizing
   * bounds cleanly around the rig origin with forward nose pointing along `-Z`.
   */
  setModel(model: Group, targetLength = 2.6, takeOwnership = true): void {
    if (this.disposed) return;

    if (this.currentModel) {
      this.modelMount.remove(this.currentModel);
      if (this.ownsCurrentModel) {
        disposeObjectTree(this.currentModel);
      }
      this.currentModel = null;
      this.ownsCurrentModel = false;
    }

    this.modelMount.add(model);
    model.updateMatrixWorld(true);
    this.modelBox.setFromObject(model);

    if (!this.modelBox.isEmpty()) {
      this.modelBox.getSize(this.modelSize);
      this.modelBox.getCenter(this.modelCenter);
      const maxSpan = Math.max(this.modelSize.x, this.modelSize.y, this.modelSize.z);
      const safeTarget = Number.isFinite(targetLength) && targetLength > 0 ? targetLength : 2.6;
      if (maxSpan > 1e-4) {
        const s = safeTarget / maxSpan;
        model.scale.multiplyScalar(s);
        model.position.set(
          -this.modelCenter.x * s,
          -this.modelCenter.y * s,
          -this.modelCenter.z * s,
        );
      }
    }

    this.currentModel = model;
    this.ownsCurrentModel = takeOwnership;
  }

  syncPose(
    pose: FlightPoseInput,
    elapsedSec: number,
    enableWarpStreaks = true,
    papercraftMode = false,
  ): void {
    if (this.disposed) return;

    const t = Number.isFinite(elapsedSec) ? elapsedSec : 0;
    const isVisible = pose.visible !== false;
    this.group.visible = isVisible;
    if (!isVisible) return;

    const px = Number.isFinite(pose.pos.x) ? pose.pos.x : 0;
    const py = Number.isFinite(pose.pos.y) ? pose.pos.y : 0;
    const pz = Number.isFinite(pose.pos.z) ? pose.pos.z : 0;
    this.group.position.set(px, py, pz);

    // Match flightMath orthonormal basis exactly: +X right, +Y up, -Z forward (+Z back)
    const yaw = Number.isFinite(pose.yawRad) ? pose.yawRad : 0;
    const pitch = clamp(Number.isFinite(pose.pitchRad) ? pose.pitchRad : 0, -1.431, 1.431);
    const roll = clamp(Number.isFinite(pose.rollRad ?? 0) ? pose.rollRad ?? 0 : 0, -1.2, 1.2);

    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);

    this.basisRight.set(-sinY, 0, cosY);
    this.basisUp.set(-cosY * sinP, cosP, -sinY * sinP);
    this.basisBack.set(-cosY * cosP, -sinP, -sinY * cosP);
    this.basisMat.makeBasis(this.basisRight, this.basisUp, this.basisBack);
    this.group.quaternion.setFromRotationMatrix(this.basisMat);

    // Positive rollRad banks starboard (+X) wing down around aft (+Z) axis
    this.rollQuat.setFromAxisAngle(LOCAL_Z_AXIS, -roll);
    this.group.quaternion.multiply(this.rollQuat);

    const boost = pose.boostActive ? 1 : 0;
    const speed = Number.isFinite(pose.speed ?? 0) ? Math.max(0, pose.speed ?? 0) : 0;
    const rawThrust =
      typeof pose.thrustLevel === 'number' && Number.isFinite(pose.thrustLevel)
        ? pose.thrustLevel
        : boost
          ? 1.45
          : clamp(speed / 24, 0.14, 1.0);
    const thrust = clamp(rawThrust, 0.08, 1.85);

    // Animate ion thruster plumes
    const lengthScale = 0.35 + thrust * 0.85 + boost * 0.45;
    const widthScale = 0.85 + clamp(thrust * 0.18, 0, 0.32) + boost * 0.14;
    for (let i = 0; i < this.thrusters.length; i++) {
      const th = this.thrusters[i];
      th.material.uniforms.uTime.value = t + i * 0.41;
      th.material.uniforms.uThrust.value = thrust;
      th.material.uniforms.uBoost.value = boost;
      th.mesh.scale.set(
        th.baseScaleXZ * widthScale,
        th.baseScaleXZ * widthScale,
        th.baseScaleY * lengthScale,
      );
    }

    // Subtle navigation strobes
    const navPulse = 0.68 + 0.32 * Math.sin(t * 2.2);
    const flash = Math.pow(Math.max(0, Math.sin(t * 4.2)), 12);
    this.portStrobeMat.opacity = navPulse;
    this.starboardStrobeMat.opacity = navPulse;
    this.dorsalStrobeMat.opacity = 0.3 + 0.7 * flash;

    // Speed-warp star streaks when enabled and speed/boost exceeds threshold
    const warpIntensity =
      enableWarpStreaks && (boost > 0 || speed > 8 || thrust > 0.72)
        ? clamp((boost * 0.85 + Math.max(0, speed - 6) / 36 + Math.max(0, thrust - 0.65)), 0, 1)
        : 0;

    if (warpIntensity > 0.02) {
      this.warpStreaks.visible = true;
      this.warpStreakMat.opacity = warpIntensity * (papercraftMode ? 0.32 : 0.62);
      this.warpStreakMat.color.setHex(boost > 0 ? 0xffefc2 : 0x9be6ff);

      const flowSpeed = 14 + speed * 0.9 + boost * 28;
      const streakLen = 1.2 + warpIntensity * (3.6 + boost * 2.8);
      const halfSpan = STREAK_SPAN_Z * 0.5;
      for (let i = 0; i < STREAK_COUNT; i++) {
        const s = this.warpSeeds[i];
        const rawZ = s.z + t * flowSpeed * s.speedMul;
        const wrappedZ = (((rawZ + halfSpan) % STREAK_SPAN_Z) + STREAK_SPAN_Z) % STREAK_SPAN_Z - halfSpan;
        const base = i * 6;
        this.warpPositions[base] = s.x;
        this.warpPositions[base + 1] = s.y;
        this.warpPositions[base + 2] = wrappedZ - streakLen * 0.5;
        this.warpPositions[base + 3] = s.x;
        this.warpPositions[base + 4] = s.y;
        this.warpPositions[base + 5] = wrappedZ + streakLen * 0.5;
      }
      const attr = this.warpStreaks.geometry.getAttribute('position') as BufferAttribute;
      attr.needsUpdate = true;
    } else {
      this.warpStreaks.visible = false;
      this.warpStreakMat.opacity = 0;
    }

    // Gentle matte roughness adjustment for papercraft mode on standard materials
    if (this.currentModel) {
      this.currentModel.traverse((obj) => {
        const mesh = obj as Mesh;
        if (!mesh.isMesh) return;
        const mat = mesh.material;
        if (mat instanceof MeshStandardMaterial) {
          if (mat.userData.baseRoughness === undefined) {
            mat.userData.baseRoughness = mat.roughness;
            mat.userData.baseMetalness = mat.metalness;
          }
          mat.roughness = papercraftMode ? 0.96 : (mat.userData.baseRoughness as number);
          mat.metalness = papercraftMode ? 0.0 : (mat.userData.baseMetalness as number);
        }
      });
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.currentModel) {
      this.modelMount.remove(this.currentModel);
      if (this.ownsCurrentModel) {
        disposeObjectTree(this.currentModel);
      }
      this.currentModel = null;
      this.ownsCurrentModel = false;
    }

    for (const geo of this.ownedGeometries) {
      geo.dispose();
    }
    this.ownedGeometries.length = 0;

    for (const mat of this.ownedMaterials) {
      mat.dispose();
    }
    this.ownedMaterials.length = 0;

    this.thrusters.length = 0;
  }
}
