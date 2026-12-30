import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Camera,
  Color,
  DoubleSide,
  Group,
  LineBasicMaterial,
  LineLoop,
  LineSegments,
  Material,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Texture,
  Vector3,
} from 'three';
import {
  createBlackHoleCoreShaderMaterial,
  createGalaxyNebulaShaderMaterial,
  createGalaxyStarShaderMaterial,
} from './planetShaders';

export interface GalaxyVec3 {
  x: number;
  y: number;
  z: number;
}

export type GalaxyLandmarkKind =
  | 'core'
  | 'system'
  | 'nebula'
  | 'pulsar'
  | 'cluster'
  | 'satellite';

export interface GalaxyLandmarkInput {
  id: string;
  name: string;
  category: string;
  region: string;
  position: GalaxyVec3;
  distanceLy: number;
  description: string;
  colorHex: string;
  kind: GalaxyLandmarkKind;
  diveMode?: string;
  radiusScene: number;
}

export interface GalaxyStarBuffersInput {
  positions: Float32Array;
  colors: Float32Array;
  sizes: Float32Array;
  omegas: Float32Array;
  phases: Float32Array;
  count: number;
}

export interface GalaxyNebulaCloudInput {
  position: GalaxyVec3;
  colorHex: string;
  size: number;
  alpha: number;
  omega: number;
  phase: number;
  kind: 'emission' | 'reflection' | 'dust';
}

export interface LivingGalaxyInput {
  diskRadius: number;
  starBuffers: GalaxyStarBuffersInput;
  nebulae: readonly GalaxyNebulaCloudInput[];
  landmarks: readonly GalaxyLandmarkInput[];
  glowTexture: Texture;
  galaxySpiralTex: Texture;
  showGrid?: boolean;
  pixelRatio?: number;
  scaleRingsLy?: readonly number[];
}

export interface ProjectedGalaxyLandmark {
  landmark: GalaxyLandmarkInput;
  x: number;
  y: number;
  z: number;
  visible: boolean;
  distanceToCamera: number;
}

interface BeaconEntry {
  landmark: GalaxyLandmarkInput;
  group: Group;
  primaryRing: LineLoop;
  secondaryRing?: LineLoop;
  coreSprite: Sprite;
  baseRadius: number;
  phaseOffset: number;
  isSol: boolean;
}

const DEFAULT_SCALE_RINGS_LY: readonly number[] = [15000, 30000, 50000];
const LY_PER_SCENE_UNIT = 300;

function buildCircleRingGeometry(radius: number, segments = 64): BufferGeometry {
  const positions = new Float32Array(segments * 3);
  for (let i = 0; i < segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    positions[i * 3] = Math.cos(theta) * radius;
    positions[i * 3 + 1] = 0;
    positions[i * 3 + 2] = Math.sin(theta) * radius;
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(positions, 3));
  return geo;
}

/**
 * Self-contained 3D Living Milky Way galaxy assembly:
 * - GPU-rotating barred 4-arm starfield (`THREE.Points`)
 * - GPU-rotating volumetric nebula puffs (`THREE.Points`)
 * - Sagittarius A* black hole event horizon + relativistic accretion disk + galactic bar glow
 * - Concentric toggleable scale rings (15k, 30k, 50k ly)
 * - Mini 3D tilted Andromeda (M31) spiral disk + LMC/SMC glow sprites
 * - Pulsing landmark beacons (dual cyan/gold ring highlight on `sol`)
 */
export class LivingGalaxyAssembly {
  readonly group: Group;
  readonly diskRadius: number;

  private readonly ownedGeometries: BufferGeometry[] = [];
  private readonly ownedMaterials: Material[] = [];
  private readonly starMaterial: ShaderMaterial;
  private readonly nebulaMaterial: ShaderMaterial;
  private readonly blackHoleMaterial: ShaderMaterial;
  private readonly gridGroup: Group;
  private readonly coreBarSprite: Sprite;
  private readonly beacons: BeaconEntry[] = [];
  private readonly beaconById = new Map<string, BeaconEntry>();
  private readonly satellitesGroup: Group;
  private readonly scratchVec = new Vector3();
  private readonly scratchCamPos = new Vector3();
  private disposed = false;

  constructor(input: LivingGalaxyInput) {
    this.group = new Group();
    this.group.name = 'living-galaxy';
    this.diskRadius =
      Number.isFinite(input.diskRadius) && input.diskRadius > 0 ? input.diskRadius : 180;

    const pixelRatio =
      typeof input.pixelRatio === 'number' && Number.isFinite(input.pixelRatio) && input.pixelRatio > 0
        ? input.pixelRatio
        : 1;

    // 1. GPU-rotating Milky Way starfield
    const starGeo = new BufferGeometry();
    starGeo.setAttribute('position', new BufferAttribute(input.starBuffers.positions, 3));
    starGeo.setAttribute('aColor', new BufferAttribute(input.starBuffers.colors, 3));
    starGeo.setAttribute('aSize', new BufferAttribute(input.starBuffers.sizes, 1));
    starGeo.setAttribute('aOmega', new BufferAttribute(input.starBuffers.omegas, 1));
    starGeo.setAttribute('aPhase', new BufferAttribute(input.starBuffers.phases, 1));
    this.ownedGeometries.push(starGeo);

    this.starMaterial = createGalaxyStarShaderMaterial(pixelRatio, input.glowTexture);
    this.ownedMaterials.push(this.starMaterial);

    const starPoints = new Points(starGeo, this.starMaterial);
    starPoints.name = 'galaxy:stars';
    starPoints.frustumCulled = false;
    this.group.add(starPoints);

    // 2. GPU-rotating volumetric nebula cloud puffs
    const nebCount = input.nebulae.length;
    const nebPositions = new Float32Array(nebCount * 3);
    const nebColors = new Float32Array(nebCount * 3);
    const nebSizes = new Float32Array(nebCount);
    const nebAlphas = new Float32Array(nebCount);
    const nebOmegas = new Float32Array(nebCount);
    const nebPhases = new Float32Array(nebCount);
    const tempColor = new Color();

    for (let i = 0; i < nebCount; i++) {
      const n = input.nebulae[i];
      nebPositions[i * 3] = n.position.x;
      nebPositions[i * 3 + 1] = n.position.y;
      nebPositions[i * 3 + 2] = n.position.z;
      tempColor.set(n.colorHex);
      nebColors[i * 3] = tempColor.r;
      nebColors[i * 3 + 1] = tempColor.g;
      nebColors[i * 3 + 2] = tempColor.b;
      nebSizes[i] = n.size;
      nebAlphas[i] = n.alpha;
      nebOmegas[i] = n.omega;
      nebPhases[i] = n.phase;
    }

    const nebulaGeo = new BufferGeometry();
    nebulaGeo.setAttribute('position', new BufferAttribute(nebPositions, 3));
    nebulaGeo.setAttribute('aColor', new BufferAttribute(nebColors, 3));
    nebulaGeo.setAttribute('aSize', new BufferAttribute(nebSizes, 1));
    nebulaGeo.setAttribute('aAlpha', new BufferAttribute(nebAlphas, 1));
    nebulaGeo.setAttribute('aOmega', new BufferAttribute(nebOmegas, 1));
    nebulaGeo.setAttribute('aPhase', new BufferAttribute(nebPhases, 1));
    this.ownedGeometries.push(nebulaGeo);

    this.nebulaMaterial = createGalaxyNebulaShaderMaterial(input.glowTexture, pixelRatio);
    this.ownedMaterials.push(this.nebulaMaterial);

    const nebulaPoints = new Points(nebulaGeo, this.nebulaMaterial);
    nebulaPoints.name = 'galaxy:nebulae';
    nebulaPoints.frustumCulled = false;
    this.group.add(nebulaPoints);

    // 3. Sagittarius A* black hole core + relativistic accretion ring + galactic bar glow
    const sgrGroup = new Group();
    sgrGroup.name = 'galaxy:sgr-a';

    const horizonGeo = new SphereGeometry(2.1, 24, 16);
    const horizonMat = new MeshBasicMaterial({ color: 0x020205 });
    this.ownedGeometries.push(horizonGeo);
    this.ownedMaterials.push(horizonMat);
    const horizonMesh = new Mesh(horizonGeo, horizonMat);
    sgrGroup.add(horizonMesh);

    const diskGeo = new PlaneGeometry(22, 22, 1, 1);
    this.blackHoleMaterial = createBlackHoleCoreShaderMaterial();
    this.ownedGeometries.push(diskGeo);
    this.ownedMaterials.push(this.blackHoleMaterial);
    const accretionDisk = new Mesh(diskGeo, this.blackHoleMaterial);
    accretionDisk.rotation.x = -Math.PI * 0.44;
    accretionDisk.rotation.z = 0.28;
    sgrGroup.add(accretionDisk);

    const barSpriteMat = new SpriteMaterial({
      map: input.glowTexture,
      color: new Color(0xffdca2),
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    this.ownedMaterials.push(barSpriteMat);
    this.coreBarSprite = new Sprite(barSpriteMat);
    this.coreBarSprite.scale.set(this.diskRadius * 0.68, this.diskRadius * 0.26, 1);
    this.coreBarSprite.position.set(0, 0.2, 0);
    sgrGroup.add(this.coreBarSprite);

    // Soft glowing spiral disk plane beneath the rotating stars so arms pop on every GPU tier
    const spiralDiskGeo = new PlaneGeometry(this.diskRadius * 2.15, this.diskRadius * 2.15, 1, 1);
    const spiralDiskMat = new MeshBasicMaterial({
      map: input.galaxySpiralTex,
      color: new Color(0x9bc4ff),
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    this.ownedGeometries.push(spiralDiskGeo);
    this.ownedMaterials.push(spiralDiskMat);
    const spiralDiskMesh = new Mesh(spiralDiskGeo, spiralDiskMat);
    spiralDiskMesh.name = 'galaxy:spiral-disk';
    spiralDiskMesh.rotation.x = -Math.PI / 2;
    spiralDiskMesh.position.y = -0.8;
    sgrGroup.add(spiralDiskMesh);

    this.group.add(sgrGroup);

    // 4. Concentric toggleable scale rings (15k, 30k, 50k ly) + subtle cardinal axes
    this.gridGroup = new Group();
    this.gridGroup.name = 'galaxy:grid';
    const scaleRings = input.scaleRingsLy ?? DEFAULT_SCALE_RINGS_LY;
    const ringMat = new LineBasicMaterial({
      color: 0x56a8e8,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    this.ownedMaterials.push(ringMat);

    for (const ly of scaleRings) {
      if (!Number.isFinite(ly) || ly <= 0) continue;
      const radius = Math.min(this.diskRadius * 1.12, ly / LY_PER_SCENE_UNIT);
      const geo = buildCircleRingGeometry(radius, 96);
      this.ownedGeometries.push(geo);
      const loop = new LineLoop(geo, ringMat);
      loop.name = `galaxy:ring-${Math.round(ly)}`;
      this.gridGroup.add(loop);
    }

    const crossExtent = this.diskRadius * 1.05;
    const crossGeo = new BufferGeometry();
    crossGeo.setAttribute(
      'position',
      new BufferAttribute(
        new Float32Array([
          -crossExtent, 0, 0, crossExtent, 0, 0,
          0, 0, -crossExtent, 0, 0, crossExtent,
        ]),
        3,
      ),
    );
    const crossMat = new LineBasicMaterial({
      color: 0x3f84bd,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    });
    this.ownedGeometries.push(crossGeo);
    this.ownedMaterials.push(crossMat);
    this.gridGroup.add(new LineSegments(crossGeo, crossMat));
    this.gridGroup.visible = input.showGrid !== false;
    this.group.add(this.gridGroup);

    // 5. Satellite galaxies: mini 3D Andromeda (M31) spiral disk + LMC/SMC glow sprites
    this.satellitesGroup = new Group();
    this.satellitesGroup.name = 'galaxy:satellites';

    const byId = new Map(input.landmarks.map((lm) => [lm.id, lm]));
    const m31 = byId.get('andromeda');
    if (m31) {
      const m31Group = new Group();
      m31Group.name = 'galaxy:m31';
      m31Group.position.set(m31.position.x, m31.position.y, m31.position.z);

      const m31DiskGeo = new PlaneGeometry(46, 46, 1, 1);
      const m31DiskMat = new MeshBasicMaterial({
        map: input.galaxySpiralTex,
        color: new Color(0xdce8ff),
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
      });
      this.ownedGeometries.push(m31DiskGeo);
      this.ownedMaterials.push(m31DiskMat);
      const m31Disk = new Mesh(m31DiskGeo, m31DiskMat);
      m31Disk.rotation.set(-0.92, 0.35, 0.48);
      m31Group.add(m31Disk);

      const m31CoreMat = new SpriteMaterial({
        map: input.glowTexture,
        color: new Color(0xffe6b8),
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        blending: AdditiveBlending,
      });
      this.ownedMaterials.push(m31CoreMat);
      const m31Core = new Sprite(m31CoreMat);
      m31Core.scale.set(16, 16, 1);
      m31Group.add(m31Core);
      this.satellitesGroup.add(m31Group);
    }

    const addSatelliteGlow = (id: string, colorHex: string, scaleX: number, scaleY: number) => {
      const lm = byId.get(id);
      if (!lm) return;
      const mat = new SpriteMaterial({
        map: input.glowTexture,
        color: new Color(colorHex),
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        blending: AdditiveBlending,
      });
      this.ownedMaterials.push(mat);
      const sprite = new Sprite(mat);
      sprite.name = `galaxy:${id}-glow`;
      sprite.position.set(lm.position.x, lm.position.y, lm.position.z);
      sprite.scale.set(scaleX, scaleY, 1);
      this.satellitesGroup.add(sprite);
    };

    addSatelliteGlow('lmc', '#8dc4ff', 28, 18);
    addSatelliteGlow('smc', '#a9d2ff', 18, 12);
    this.group.add(this.satellitesGroup);

    // 6. Pulsing landmark beacons (dual cyan/gold highlight on Sol)
    for (let i = 0; i < input.landmarks.length; i++) {
      const landmark = input.landmarks[i];
      const isSol = landmark.id === 'sol';
      const baseRadius = Math.max(2.6, Math.min(10, landmark.radiusScene * 1.45 || 3.8));
      const beaconGroup = new Group();
      beaconGroup.name = `galaxy:beacon-${landmark.id}`;
      beaconGroup.position.set(landmark.position.x, landmark.position.y, landmark.position.z);

      const coreMat = new SpriteMaterial({
        map: input.glowTexture,
        color: new Color(isSol ? '#5ef2ff' : landmark.colorHex),
        transparent: true,
        opacity: isSol ? 0.95 : 0.78,
        depthWrite: false,
        blending: AdditiveBlending,
      });
      this.ownedMaterials.push(coreMat);
      const coreSprite = new Sprite(coreMat);
      const coreSize = isSol ? baseRadius * 2.1 : baseRadius * 1.45;
      coreSprite.scale.set(coreSize, coreSize, 1);
      beaconGroup.add(coreSprite);

      const ringGeo = buildCircleRingGeometry(baseRadius, 48);
      const ringMat = new LineBasicMaterial({
        color: new Color(isSol ? '#4ce8ff' : landmark.colorHex),
        transparent: true,
        opacity: isSol ? 0.92 : 0.62,
        depthWrite: false,
      });
      this.ownedGeometries.push(ringGeo);
      this.ownedMaterials.push(ringMat);
      const primaryRing = new LineLoop(ringGeo, ringMat);
      beaconGroup.add(primaryRing);

      let secondaryRing: LineLoop | undefined;
      if (isSol) {
        const goldGeo = buildCircleRingGeometry(baseRadius * 1.55, 48);
        const goldMat = new LineBasicMaterial({
          color: new Color('#ffd46b'),
          transparent: true,
          opacity: 0.88,
          depthWrite: false,
        });
        this.ownedGeometries.push(goldGeo);
        this.ownedMaterials.push(goldMat);
        secondaryRing = new LineLoop(goldGeo, goldMat);
        secondaryRing.rotation.x = Math.PI * 0.25;
        beaconGroup.add(secondaryRing);
      }

      const entry: BeaconEntry = {
        landmark,
        group: beaconGroup,
        primaryRing,
        secondaryRing,
        coreSprite,
        baseRadius,
        phaseOffset: i * 0.71,
        isSol,
      };
      this.beacons.push(entry);
      this.beaconById.set(landmark.id, entry);
      this.group.add(beaconGroup);
    }
  }

  setGridVisible(visible: boolean): void {
    this.gridGroup.visible = visible;
  }

  setPixelRatio(dpr: number): void {
    const safeDpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
    this.starMaterial.uniforms.uPixelRatio.value = safeDpr;
    this.nebulaMaterial.uniforms.uPixelRatio.value = safeDpr;
  }

  update(elapsedSec: number, showGrid = this.gridGroup.visible, papercraftMode = false): void {
    if (this.disposed) return;
    const t = Number.isFinite(elapsedSec) ? elapsedSec : 0;
    const paperFlag = papercraftMode ? 1 : 0;

    this.starMaterial.uniforms.uTime.value = t;
    this.starMaterial.uniforms.uPapercraft.value = paperFlag;
    this.nebulaMaterial.uniforms.uTime.value = t;
    this.nebulaMaterial.uniforms.uPapercraft.value = paperFlag;
    this.blackHoleMaterial.uniforms.uTime.value = t;

    this.gridGroup.visible = showGrid;

    // Gentle galactic bar breathing
    const barPulse = 0.96 + 0.04 * Math.sin(t * 0.65);
    this.coreBarSprite.scale.set(
      this.diskRadius * 0.62 * barPulse,
      this.diskRadius * 0.24 * barPulse,
      1,
    );

    // Subtle pulsing beacons (dual counter-pulsing cyan/gold on Sol)
    for (const entry of this.beacons) {
      const wave = 0.5 + 0.5 * Math.sin(t * (entry.isSol ? 2.6 : 1.7) + entry.phaseOffset);
      const ringScale = entry.isSol ? 0.92 + 0.28 * wave : 0.95 + 0.16 * wave;
      entry.primaryRing.scale.setScalar(ringScale);
      const primaryMat = entry.primaryRing.material as LineBasicMaterial;
      primaryMat.opacity = entry.isSol ? 0.62 + 0.34 * wave : 0.38 + 0.34 * wave;

      if (entry.secondaryRing) {
        const counterWave = 0.5 + 0.5 * Math.cos(t * 2.1);
        entry.secondaryRing.scale.setScalar(0.95 + 0.24 * counterWave);
        entry.secondaryRing.rotation.y = t * 0.55;
        const goldMat = entry.secondaryRing.material as LineBasicMaterial;
        goldMat.opacity = 0.52 + 0.40 * counterWave;
      }

      const spriteScale = (entry.isSol ? 2.0 : 1.4) * entry.baseRadius * (0.94 + 0.12 * wave);
      entry.coreSprite.scale.set(spriteScale, spriteScale, 1);
    }
  }

  getLandmarkWorldPosition(id: string, out?: Vector3): Vector3 | null {
    const entry = this.beaconById.get(id);
    if (!entry) return null;
    const target = out ?? new Vector3();
    entry.group.updateWorldMatrix(true, false);
    target.setFromMatrixPosition(entry.group.matrixWorld);
    return target;
  }

  collectProjectedLandmarks(
    camera: Camera,
    viewW: number,
    viewH: number,
  ): ProjectedGalaxyLandmark[] {
    if (this.disposed || viewW <= 0 || viewH <= 0) return [];

    camera.getWorldPosition(this.scratchCamPos);
    const results: ProjectedGalaxyLandmark[] = [];

    for (const entry of this.beacons) {
      entry.group.updateWorldMatrix(true, false);
      this.scratchVec.setFromMatrixPosition(entry.group.matrixWorld);
      const distanceToCamera = this.scratchVec.distanceTo(this.scratchCamPos);

      this.scratchVec.project(camera);
      const inFront = this.scratchVec.z >= -1 && this.scratchVec.z <= 1;
      const x = (this.scratchVec.x * 0.5 + 0.5) * viewW;
      const y = (-this.scratchVec.y * 0.5 + 0.5) * viewH;
      const onScreen = x >= -24 && x <= viewW + 24 && y >= -24 && y <= viewH + 24;

      results.push({
        landmark: entry.landmark,
        x,
        y,
        z: this.scratchVec.z,
        visible: inFront && onScreen,
        distanceToCamera,
      });
    }

    return results;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (const geo of this.ownedGeometries) {
      geo.dispose();
    }
    this.ownedGeometries.length = 0;

    for (const mat of this.ownedMaterials) {
      mat.dispose();
    }
    this.ownedMaterials.length = 0;

    this.beacons.length = 0;
    this.beaconById.clear();
  }
}
