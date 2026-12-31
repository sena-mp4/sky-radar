/**
 * Deep-space & Galactic 100% Universal ASCII layer:
 *  - True 3D parallax catalog stars (stars.json) rendered with crisp ASCII sprites (`.·:+*xo`).
 *  - Wide, flat, 4-arm logarithmic spiral Milky Way tilted ~60° to the ecliptic, separated
 *    far outside the Solar System (`>= 100×` Pluto orbit) so it never intersects planets.
 *    Inside planetary/solar scale a distant celestial sky-band wraps cleanly around the far sky.
 *  - Sagittarius A* pitch-black depth-writing event horizon + relativistic ASCII accretion vortex.
 *  - 5 fly-through volumetric nebulae shaded in screen-space Track 2 ASCII gas.
 *  - Strict depthTest: true on all elements so opaque planets ALWAYS occlude deep space.
 *  - All 4 Three.js logarithmic depth buffer chunks explicitly included.
 */

import * as THREE from 'three';
import {
  GALACTIC_CENTER_WORLD_POS,
  NEBULA_DEFS,
  type CelestialRegistry,
} from '../../core/celestialRegistry';
import type { LayerPreferences, QualityProfile, VisualPreset } from '../../core/preferences';
import {
  GALAXY_BASE_KM,
  GALAXY_RADIUS_LY,
  galacticLyToWorldKm,
  worldToCameraRelative,
} from '../../core/universeScale';
import {
  createCelestialGlyphSpriteSheet,
  STAR_GLYPH_COUNT,
  type CelestialGlyphSpriteHandle,
} from '../ascii/celestialGlyphSprites';
import { NOCTURNAL_NEBULA_PALETTES } from '../ascii/celestialPalette';
import {
  createGlyphAtlas,
  getResponsiveCellSizeCss,
  type GlyphAtlasHandle,
} from '../ascii/glyphAtlas';
import type { PickableEntry, SceneFrameContext, UniverseSceneLayer } from '../universeEngine';

type StarRecord = [number, number, number, number, string?];

const DEG2RAD = Math.PI / 180;
/** Max spiral arm radius kept strictly smaller than Sgr A* distance so arms never swallow Sol. */
const MILKY_WAY_SPIRAL_RADIUS_KM =
  Math.min(1.55e12, (galacticLyToWorldKm(GALAXY_RADIUS_LY) - GALAXY_BASE_KM) * 0.92);

function bvToRgb(bv: number): [number, number, number] {
  const t = Math.max(-0.35, Math.min(2.0, bv));
  if (t < -0.1) return [0.68, 0.80, 1.0];
  if (t < 0.25) return [0.88, 0.93, 1.0];
  if (t < 0.6) return [1.0, 0.97, 0.90];
  if (t < 1.15) return [1.0, 0.84, 0.62];
  return [1.0, 0.64, 0.45];
}

function hashFloat(i: number): number {
  let x = (i ^ 61) ^ (i >>> 16);
  x = x + (x << 3);
  x = x ^ (x >>> 4);
  x = Math.imul(x, 0x27d4eb2d);
  x = x ^ (x >>> 15);
  return (x >>> 0) / 4294967296;
}

const STAR_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

attribute float aSize;
attribute float aPhase;
attribute float aHdr;
attribute float aGlyph;
uniform float uTime;
uniform float uPixelRatio;

varying vec3 vColor;
varying float vTwinkle;
varying float vHdr;
varying float vGlyph;

void main() {
  vColor = color;
  vHdr = aHdr;
  vGlyph = aGlyph;
  float wave = sin(uTime * (0.45 + fract(aPhase) * 0.85) + aPhase * 6.2831);
  vTwinkle = 0.86 + 0.14 * wave;

  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  float dist = max(1.0, -mvPos.z);
  float proxBoost = clamp(1.0 + 3.5e11 / dist, 1.0, 2.3);
  gl_PointSize = clamp(aSize * uPixelRatio * proxBoost, 3.0, 20.0);
  gl_Position = projectionMatrix * mvPos;
  #include <logdepthbuf_vertex>
}
`;

const STAR_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform sampler2D uSpriteSheet;
uniform float uOpacity;
uniform float uAsciiIntensity;
varying vec3 vColor;
varying float vTwinkle;
varying float vHdr;
varying float vGlyph;

void main() {
  vec2 p = gl_PointCoord - vec2(0.5);
  float r = length(p) * 2.0;
  if (r > 1.0) discard;

  float core = exp(-r * r * 6.0);
  float halo = exp(-r * r * 2.0) * 0.36;
  float dotMask = clamp(core + halo, 0.0, 1.0);

  // Sample crisp celestial ASCII sprite (. middle-dot : + * x o)
  float col = clamp(floor(vGlyph), 0.0, ${(STAR_GLYPH_COUNT - 1).toFixed(1)});
  vec2 uv = vec2((col + clamp(gl_PointCoord.x, 0.04, 0.96)) / ${STAR_GLYPH_COUNT.toFixed(1)}, clamp(1.0 - gl_PointCoord.y, 0.04, 0.96));
  float glyphAlpha = smoothstep(0.18, 0.78, texture2D(uSpriteSheet, uv).r);

  float mask = mix(dotMask, max(glyphAlpha, core * 0.18), uAsciiIntensity);
  float alpha = mask * uOpacity * vTwinkle;
  if (alpha < 0.02) discard;

  vec3 colOut = vColor * mix(0.88, vHdr, max(glyphAlpha, core));
  gl_FragColor = vec4(colOut, alpha);
  #include <logdepthbuf_fragment>
}
`;

const MILKYWAY_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

attribute float aRadius;
attribute float aAngle;
attribute float aHeight;
attribute float aSize;
attribute float aHdr;
attribute float aGlyph;
uniform float uTime;
uniform float uPixelRatio;
uniform float uSpiralRadiusKm;

varying vec3 vColor;
varying float vHdr;
varying float vGlyph;

void main() {
  vColor = color;
  vHdr = aHdr;
  vGlyph = aGlyph;

  float rNorm = clamp(aRadius, 0.01, 1.0);
  float omega = 0.010 / (rNorm + 0.18);
  float angle = aAngle + uTime * omega;
  float radiusKm = aRadius * uSpiralRadiusKm;

  vec3 pos = vec3(cos(angle) * radiusKm, aHeight, sin(angle) * radiusKm);
  vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
  float dist = max(1e9, -mvPos.z);
  gl_PointSize = clamp(aSize * uPixelRatio * (1.8e12 / (dist + 1.1e12)), 2.5, 11.0);
  gl_Position = projectionMatrix * mvPos;
  #include <logdepthbuf_vertex>
}
`;

const MILKYWAY_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform sampler2D uSpriteSheet;
uniform float uOpacity;
uniform float uAsciiIntensity;
varying vec3 vColor;
varying float vHdr;
varying float vGlyph;

void main() {
  vec2 p = gl_PointCoord - vec2(0.5);
  float r = length(p) * 2.0;
  if (r > 1.0) discard;

  float dotGlow = exp(-r * r * 3.8);
  float colIdx = clamp(floor(vGlyph), 0.0, ${(STAR_GLYPH_COUNT - 1).toFixed(1)});
  vec2 sUv = vec2((colIdx + clamp(gl_PointCoord.x, 0.05, 0.95)) / ${STAR_GLYPH_COUNT.toFixed(1)}, clamp(1.0 - gl_PointCoord.y, 0.05, 0.95));
  float glyph = smoothstep(0.18, 0.78, texture2D(uSpriteSheet, sUv).r);

  float mask = mix(dotGlow, glyph * 0.92 + dotGlow * 0.14, uAsciiIntensity);
  float alpha = mask * uOpacity;
  if (alpha < 0.015) discard;

  vec3 col = vColor * vHdr * (0.58 + 0.42 * mask);
  gl_FragColor = vec4(col, alpha);
  #include <logdepthbuf_fragment>
}
`;

const SKYBAND_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const SKYBAND_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform sampler2D uAtlas;
uniform float uOpacity;
uniform float uTime;
uniform float uAsciiIntensity;
uniform float uDpr;
uniform vec2 uCellSizeCss;
varying vec3 vDir;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 41.2);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p *= 2.06;
    a *= 0.5;
  }
  return v;
}
float sampleTrack2(float lumIndex, vec2 cellUv) {
  float col = clamp(floor(lumIndex * 15.999), 0.0, 15.0);
  vec2 uv = vec2((col + clamp(cellUv.x, 0.04, 0.96)) / 16.0, (2.0 + clamp(1.0 - cellUv.y, 0.04, 0.96)) / 3.0);
  return texture2D(uAtlas, uv).r;
}

void main() {
  if (uOpacity < 0.01) discard;
  vec3 d = normalize(vDir);
  // Galactic band latitude centered softly around equator of tilted sky sphere
  float band = exp(-pow(d.y * 4.4, 2.0));
  if (band < 0.02) discard;

  float lon = atan(d.z, d.x);
  vec2 cellSizePx = max(vec2(4.0, 6.0), uCellSizeCss * uDpr);
  vec2 cellLocal = fract(gl_FragCoord.xy / cellSizePx);

  float n1 = fbm(vec2(lon * 2.8 + uTime * 0.002, d.y * 9.0));
  float n2 = fbm(vec2(lon * 5.6 - n1 * 0.8, d.y * 16.0));
  // Dark dust lane bisecting the Milky Way plane
  float dust = 1.0 - exp(-pow((d.y - (n1 - 0.5) * 0.08) * 14.0, 2.0)) * 0.58;
  float density = band * smoothstep(0.24, 0.85, n1 * 0.58 + n2 * 0.42) * dust;
  if (density < 0.03) discard;

  vec3 col = mix(vec3(0.20, 0.30, 0.48), vec3(0.66, 0.60, 0.54), smoothstep(0.32, 0.78, n2));
  float glyph = smoothstep(0.16, 0.74, sampleTrack2(clamp(density * 1.15, 0.0, 1.0), cellLocal));
  vec3 colOut = col * mix(1.0, glyph * 1.25, uAsciiIntensity);
  float alpha = density * uOpacity * mix(0.45, mix(0.05, 0.78, glyph), uAsciiIntensity);
  if (alpha < 0.01) discard;

  gl_FragColor = vec4(colOut, alpha);
  #include <logdepthbuf_fragment>
}
`;

const ACCRETION_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

varying vec2 vLocal;

void main() {
  vLocal = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const ACCRETION_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform sampler2D uAtlas;
uniform float uTime;
uniform float uInner;
uniform float uOuter;
uniform float uAsciiIntensity;
uniform float uDpr;
uniform vec2 uCellSizeCss;

varying vec2 vLocal;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float sampleTrack2(float lumIndex, vec2 cellUv) {
  float col = clamp(floor(lumIndex * 15.999), 0.0, 15.0);
  vec2 uv = vec2((col + clamp(cellUv.x, 0.04, 0.96)) / 16.0, (2.0 + clamp(1.0 - cellUv.y, 0.04, 0.96)) / 3.0);
  return texture2D(uAtlas, uv).r;
}

void main() {
  float r = length(vLocal);
  float rNorm = clamp((r - uInner) / max(0.001, uOuter - uInner), 0.0, 1.0);
  float edgeMask = smoothstep(0.0, 0.08, rNorm) * smoothstep(1.0, 0.14, rNorm);
  if (edgeMask < 0.01) discard;

  float angle = atan(vLocal.y, vLocal.x);
  float swirl = angle + uTime * (0.95 / (rNorm + 0.25)) + rNorm * 5.2;
  float streak = noise(vec2(cos(swirl) * 2.4 + 2.0, rNorm * 9.0 - uTime * 0.22));
  float fine = noise(vec2(swirl * 3.0, rNorm * 22.0));
  float density = (0.48 + 0.52 * streak) * (0.72 + 0.28 * fine);
  float doppler = 0.78 + 0.42 * cos(angle - 0.6);

  vec2 cellSizePx = max(vec2(4.0, 6.0), uCellSizeCss * uDpr);
  vec2 cellLocal = fract(gl_FragCoord.xy / cellSizePx);
  float glyph = smoothstep(0.14, 0.72, sampleTrack2(clamp(density * edgeMask * 1.1, 0.0, 1.0), cellLocal));

  vec3 innerHot = vec3(1.55, 1.32, 0.92);
  vec3 midAmber = vec3(1.28, 0.68, 0.28);
  vec3 outerEmber = vec3(0.42, 0.16, 0.09);

  vec3 col = rNorm < 0.35
    ? mix(innerHot, midAmber, rNorm / 0.35)
    : mix(midAmber, outerEmber, (rNorm - 0.35) / 0.65);

  col *= density * doppler;
  vec3 outCol = mix(col, col * (0.14 + 1.08 * glyph), uAsciiIntensity);
  float alpha = edgeMask * density * mix(0.92, mix(0.16, 1.0, glyph), uAsciiIntensity);
  gl_FragColor = vec4(outCol, alpha);
  #include <logdepthbuf_fragment>
}
`;

const NEBULA_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const NEBULA_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform sampler2D uAtlas;
uniform vec3 uCoreColor;
uniform vec3 uOuterColor;
uniform vec3 uAccentColor;
uniform float uTime;
uniform float uSeed;
uniform float uOpacity;
uniform float uAsciiIntensity;
uniform float uDpr;
uniform vec2 uCellSizeCss;

varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float fbm(vec2 p) {
  float value = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    value += amp * noise(p);
    p = rot * p * 2.06 + vec2(uSeed * 3.1, -uSeed * 1.7);
    amp *= 0.5;
  }
  return value;
}
float sampleTrack2(float lumIndex, vec2 cellUv) {
  float col = clamp(floor(lumIndex * 15.999), 0.0, 15.0);
  vec2 uv = vec2((col + clamp(cellUv.x, 0.04, 0.96)) / 16.0, (2.0 + clamp(1.0 - cellUv.y, 0.04, 0.96)) / 3.0);
  return texture2D(uAtlas, uv).r;
}

void main() {
  vec2 c = vUv - vec2(0.5);
  float dist = length(c) * 2.0;
  float radial = smoothstep(1.0, 0.06, dist);
  if (radial < 0.01) discard;

  vec2 drift = vec2(uTime * 0.008, -uTime * 0.006);
  float n1 = fbm(vUv * 3.4 + drift + uSeed);
  float n2 = fbm(vUv * 5.8 - drift * 1.3 + n1 * 0.85);
  float cloud = smoothstep(0.24, 0.86, n1 * 0.55 + n2 * 0.45) * radial;
  if (cloud < 0.02) discard;

  vec3 col = mix(uOuterColor, uCoreColor, smoothstep(0.15, 0.72, n2));
  col = mix(col, uAccentColor, smoothstep(0.62, 0.96, n1 * radial) * 0.65);

  vec2 cellSizePx = max(vec2(4.0, 6.0), uCellSizeCss * uDpr);
  vec2 cellLocal = fract(gl_FragCoord.xy / cellSizePx);
  float glyph = smoothstep(0.16, 0.74, sampleTrack2(clamp(cloud * 1.15, 0.0, 1.0), cellLocal));

  float coreHot = exp(-dist * dist * 4.5) * 0.56;
  vec3 photoCol = col * (0.46 + coreHot * 1.12);
  vec3 asciiCol = col * (0.48 + coreHot * 1.15) * (0.08 + 1.14 * glyph);
  vec3 finalCol = mix(photoCol, asciiCol, uAsciiIntensity);
  float alpha = cloud * (0.28 + coreHot * 0.44) * uOpacity * mix(1.0, mix(0.08, 1.0, glyph), uAsciiIntensity);

  gl_FragColor = vec4(finalCol, alpha);
  #include <logdepthbuf_fragment>
}
`;

export class GalaxyLayer implements UniverseSceneLayer {
  public readonly group = new THREE.Group();

  private readonly registry: CelestialRegistry;
  private readonly atlas: GlyphAtlasHandle;
  private readonly starSprites: CelestialGlyphSpriteHandle;
  private readonly disposables: Array<{ dispose(): void }> = [];
  private readonly starGroup = new THREE.Group();
  private readonly galaxyGroup = new THREE.Group();
  private readonly skyBandGroup = new THREE.Group();
  private readonly sgrGroup = new THREE.Group();
  private readonly nebulaGroup = new THREE.Group();
  private readonly nebulaEntries: Array<{
    id: string;
    group: THREE.Group;
    pickMesh: THREE.Mesh;
    materials: THREE.ShaderMaterial[];
    starMat: THREE.ShaderMaterial;
    worldPos: { x: number; y: number; z: number };
    radiusKm: number;
  }> = [];

  private starMaterial: THREE.ShaderMaterial | null = null;
  private milkyWayMaterial: THREE.ShaderMaterial | null = null;
  private skyBandMaterial: THREE.ShaderMaterial | null = null;
  private accretionMaterial: THREE.ShaderMaterial | null = null;
  private sgrPickMesh!: THREE.Mesh;
  private layerPrefs: LayerPreferences;
  private asciiIntensity = 0.72;
  private pickables: PickableEntry[] = [];
  private disposed = false;

  constructor(
    registry: CelestialRegistry,
    quality: QualityProfile,
    initialLayers: LayerPreferences,
    initialAsciiIntensity = 0.72,
  ) {
    this.registry = registry;
    this.layerPrefs = { ...initialLayers };
    this.asciiIntensity = Math.max(0, Math.min(1, initialAsciiIntensity));
    this.atlas = createGlyphAtlas();
    this.starSprites = createCelestialGlyphSpriteSheet();

    this.group.add(this.skyBandGroup, this.starGroup, this.galaxyGroup, this.sgrGroup, this.nebulaGroup);

    this.buildDistantSkyBand();
    this.buildMilkyWay(quality);
    this.buildSagittariusA();
    this.buildVolumetricNebulae();
    this.rebuildPickables();
    void this.loadCatalogStars();
  }

  public setLayers(layers: LayerPreferences): void {
    this.layerPrefs = { ...layers };
    this.starGroup.visible = layers.stars;
    this.galaxyGroup.visible = layers.milkyWay;
    this.skyBandGroup.visible = layers.milkyWay;
    this.nebulaGroup.visible = layers.milkyWay || layers.stars;
  }

  public setVisualPreferences(_preset: VisualPreset, asciiIntensity: number): void {
    this.asciiIntensity = Math.max(0, Math.min(1, asciiIntensity));
    if (this.starMaterial) this.starMaterial.uniforms.uAsciiIntensity.value = this.asciiIntensity;
    if (this.milkyWayMaterial) this.milkyWayMaterial.uniforms.uAsciiIntensity.value = this.asciiIntensity;
    if (this.skyBandMaterial) this.skyBandMaterial.uniforms.uAsciiIntensity.value = this.asciiIntensity;
    if (this.accretionMaterial) this.accretionMaterial.uniforms.uAsciiIntensity.value = this.asciiIntensity;
    for (const neb of this.nebulaEntries) {
      neb.starMat.uniforms.uAsciiIntensity.value = this.asciiIntensity;
      for (const mat of neb.materials) {
        mat.uniforms.uAsciiIntensity.value = this.asciiIntensity;
      }
    }
  }

  public getPickables(): PickableEntry[] {
    return this.pickables;
  }

  public update(ctx: SceneFrameContext): void {
    const camPos = ctx.cameraPose.position;
    const { galaxy } = ctx.scaleWeights;
    const dpr = ctx.dpr ?? Math.min(window.devicePixelRatio || 1, 2.0);
    const cellCss = getResponsiveCellSizeCss(ctx.viewportWidth, dpr);

    // Distant ASCII celestial Milky Way sky-band wraps cleanly around the far sky when inside Sol
    this.skyBandGroup.position.set(0, 0, 0);
    if (this.skyBandMaterial) {
      this.skyBandMaterial.uniforms.uTime.value = ctx.elapsedSec;
      this.skyBandMaterial.uniforms.uDpr.value = dpr;
      this.skyBandMaterial.uniforms.uCellSizeCss.value.set(cellCss.widthCss, cellCss.heightCss);
      this.skyBandMaterial.uniforms.uOpacity.value = this.layerPrefs.milkyWay
        ? Math.max(0, (1 - galaxy * 0.85) * 0.52)
        : 0;
    }

    // Catalog stars in true 3D space strictly outside the Solar System
    const sunRel = worldToCameraRelative({ x: 0, y: 0, z: 0 }, camPos);
    this.starGroup.position.set(sunRel.x, sunRel.y, sunRel.z);
    if (this.starMaterial) {
      this.starMaterial.uniforms.uTime.value = ctx.elapsedSec;
      this.starMaterial.uniforms.uPixelRatio.value = dpr;
      this.starMaterial.uniforms.uOpacity.value = this.layerPrefs.stars
        ? 0.78 + galaxy * 0.22
        : 0;
    }

    // True 3D multi-arm Milky Way spiral anchored at Sagittarius A* (never overlaps Sol)
    const sgrRel = worldToCameraRelative(GALACTIC_CENTER_WORLD_POS, camPos);
    this.galaxyGroup.position.set(sgrRel.x, sgrRel.y, sgrRel.z);
    if (this.milkyWayMaterial) {
      this.milkyWayMaterial.uniforms.uTime.value = ctx.elapsedSec;
      this.milkyWayMaterial.uniforms.uPixelRatio.value = dpr;
      // Smoothly transition from distant sky-band inside Sol into the sprawling 3D spiral in Galaxy view
      this.milkyWayMaterial.uniforms.uOpacity.value = this.layerPrefs.milkyWay
        ? 0.14 + galaxy * 0.82
        : 0;
    }

    // Sagittarius A* black hole + ASCII relativistic accretion disk
    this.sgrGroup.position.set(sgrRel.x, sgrRel.y, sgrRel.z);
    if (this.accretionMaterial) {
      this.accretionMaterial.uniforms.uTime.value = ctx.elapsedSec;
      this.accretionMaterial.uniforms.uDpr.value = dpr;
      this.accretionMaterial.uniforms.uCellSizeCss.value.set(cellCss.widthCss, cellCss.heightCss);
    }

    // 5 Fly-through volumetric ASCII nebulae anchored far beyond Pluto
    for (const neb of this.nebulaEntries) {
      const nRel = worldToCameraRelative(neb.worldPos, camPos);
      neb.group.position.set(nRel.x, nRel.y, nRel.z);
      const dist = Math.hypot(nRel.x, nRel.y, nRel.z);
      const nearFade = Math.min(1.0, Math.max(0.35, dist / (neb.radiusKm * 0.45)));
      // Keep nebulae subtle from planetary orbits, blossoming smoothly in galactic view
      const nebOpacity = (0.14 + galaxy * 0.72) * nearFade;
      neb.starMat.uniforms.uTime.value = ctx.elapsedSec;
      neb.starMat.uniforms.uPixelRatio.value = dpr;
      neb.starMat.uniforms.uOpacity.value = 0.35 + galaxy * 0.55;
      for (const mat of neb.materials) {
        mat.uniforms.uTime.value = ctx.elapsedSec;
        mat.uniforms.uDpr.value = dpr;
        mat.uniforms.uCellSizeCss.value.set(cellCss.widthCss, cellCss.heightCss);
        mat.uniforms.uOpacity.value = nebOpacity;
      }
    }
  }

  public dispose(): void {
    this.disposed = true;
    for (const d of this.disposables) d.dispose();
    this.atlas.dispose();
    this.starSprites.dispose();
    this.disposables.length = 0;
  }

  private buildDistantSkyBand(): void {
    // Huge BackSide sky sphere centered on camera — strictly behind all planets via depthTest: true
    const geo = new THREE.SphereGeometry(1.4e13, 48, 32);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uAtlas: { value: this.atlas.texture },
        uOpacity: { value: 0.45 },
        uTime: { value: 0 },
        uAsciiIntensity: { value: this.asciiIntensity },
        uDpr: { value: 1 },
        uCellSizeCss: { value: new THREE.Vector2(5.5, 8.5) },
      },
      vertexShader: SKYBAND_VERT,
      fragmentShader: SKYBAND_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
    });
    this.skyBandMaterial = mat;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.set(0.55, 0.25, -0.45);
    mesh.frustumCulled = false;
    this.skyBandGroup.add(mesh);
    this.disposables.push(geo, mat);
  }

  private async loadCatalogStars(): Promise<void> {
    try {
      const res = await fetch('./data/stars.json');
      if (!res.ok || this.disposed) return;
      const stars = (await res.json()) as StarRecord[];
      if (!Array.isArray(stars) || this.disposed) return;

      const count = stars.length;
      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const sizes = new Float32Array(count);
      const phases = new Float32Array(count);
      const hdrs = new Float32Array(count);
      const glyphs = new Float32Array(count);

      for (let i = 0; i < count; i++) {
        const [raHours, decDeg, mag, bv] = stars[i];
        const ra = raHours * 15 * DEG2RAD;
        const dec = decDeg * DEG2RAD;
        const cosDec = Math.cos(dec);

        const magNorm = Math.max(0, Math.min(1, (mag + 1.5) / 8.0));
        const jitter = hashFloat(i * 17 + 3);
        const depthLy = 45 + Math.pow(magNorm, 1.45) * 44_000 + jitter * (3_500 + magNorm * 22_000);
        // Strictly outside planetary orbits (>= GALAXY_BASE_KM)
        const distKm = Math.max(GALAXY_BASE_KM * 1.15, galacticLyToWorldKm(depthLy) * 1.15);

        positions[i * 3] = distKm * cosDec * Math.cos(ra);
        positions[i * 3 + 1] = distKm * Math.sin(dec);
        positions[i * 3 + 2] = -distKm * cosDec * Math.sin(ra);

        const brightness = Math.max(0.24, Math.min(1.0, (6.5 - mag) / 6.6));
        const [r, g, b] = bvToRgb(bv);
        colors[i * 3] = r * (0.45 + 0.55 * brightness);
        colors[i * 3 + 1] = g * (0.45 + 0.55 * brightness);
        colors[i * 3 + 2] = b * (0.45 + 0.55 * brightness);

        sizes[i] = 4.2 + Math.pow(brightness, 1.8) * 7.5;
        phases[i] = hashFloat(i * 31 + 11);
        hdrs[i] = mag < 1.6 ? 1.38 + (1.6 - mag) * 0.22 : mag < 3.2 ? 0.96 : 0.74;
        // Brightest stars get `*`/`x`/`o`, dimmest get `.`/`·`/`:`
        glyphs[i] = Math.min(
          STAR_GLYPH_COUNT - 1,
          Math.floor(Math.pow(brightness, 1.1) * (STAR_GLYPH_COUNT - 0.01)),
        );
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
      geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
      geo.setAttribute('aHdr', new THREE.BufferAttribute(hdrs, 1));
      geo.setAttribute('aGlyph', new THREE.BufferAttribute(glyphs, 1));

      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uSpriteSheet: { value: this.starSprites.texture },
          uTime: { value: 0 },
          uPixelRatio: { value: 1 },
          uOpacity: { value: 0.9 },
          uAsciiIntensity: { value: this.asciiIntensity },
        },
        vertexShader: STAR_VERT,
        fragmentShader: STAR_FRAG,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: THREE.AdditiveBlending,
      });

      this.starMaterial = mat;
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      this.starGroup.add(pts);
      this.disposables.push(geo, mat);
    } catch {
      // Graceful offline fallback
    }
  }

  private buildMilkyWay(quality: QualityProfile): void {
    const count = quality === 'balanced' ? 11_000 : quality === 'ultra' ? 22_000 : 16_000;
    const arms = 4;

    const dummyPos = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const radii = new Float32Array(count);
    const angles = new Float32Array(count);
    const heights = new Float32Array(count);
    const sizes = new Float32Array(count);
    const hdrs = new Float32Array(count);
    const glyphs = new Float32Array(count);

    let seed = 42_1337;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const coreColor = new THREE.Color('#e8cfa8');
    const armColor = new THREE.Color('#5a7ca8');
    const nebulaTint = new THREE.Color('#80597c');
    const dustColor = new THREE.Color('#23324a');
    const tmp = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const rNorm = Math.pow(rand(), 1.48);
      const armIndex = i % arms;
      const armAngle = (armIndex / arms) * Math.PI * 2;
      const spiralTwist = rNorm * 4.85;
      const spread = (rand() - 0.5) * (0.34 + rNorm * 0.88);
      const angle = armAngle + spiralTwist + spread;
      const height =
        (rand() - 0.5) * MILKY_WAY_SPIRAL_RADIUS_KM * (0.028 + 0.065 * Math.exp(-rNorm * 4.5));

      radii[i] = rNorm;
      angles[i] = angle;
      heights[i] = height;

      if (rNorm < 0.16) {
        tmp.copy(coreColor).lerp(armColor, rNorm / 0.16);
      } else if (rand() < 0.12) {
        tmp.copy(nebulaTint).lerp(armColor, rand() * 0.5);
      } else {
        tmp.copy(armColor).lerp(dustColor, Math.min(1, (rNorm - 0.16) * 1.15));
      }

      const jitter = 0.55 + rand() * 0.45;
      colors[i * 3] = tmp.r * jitter;
      colors[i * 3 + 1] = tmp.g * jitter;
      colors[i * 3 + 2] = tmp.b * jitter;

      sizes[i] = 3.2 + rand() * (rNorm < 0.2 ? 4.8 : 3.4);
      hdrs[i] = rNorm < 0.12 ? 1.28 + rand() * 0.42 : 0.72 + rand() * 0.42;
      glyphs[i] = rNorm < 0.14 ? 4 + Math.floor(rand() * 3) : Math.floor(rand() * 5);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(dummyPos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aRadius', new THREE.BufferAttribute(radii, 1));
    geo.setAttribute('aAngle', new THREE.BufferAttribute(angles, 1));
    geo.setAttribute('aHeight', new THREE.BufferAttribute(heights, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aHdr', new THREE.BufferAttribute(hdrs, 1));
    geo.setAttribute('aGlyph', new THREE.BufferAttribute(glyphs, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uSpriteSheet: { value: this.starSprites.texture },
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uOpacity: { value: 0.45 },
        uAsciiIntensity: { value: this.asciiIntensity },
        uSpiralRadiusKm: { value: MILKY_WAY_SPIRAL_RADIUS_KM },
      },
      vertexShader: MILKYWAY_VERT,
      fragmentShader: MILKYWAY_FRAG,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });

    this.milkyWayMaterial = mat;
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    // Tilted ~60° relative to the ecliptic plane
    this.galaxyGroup.rotation.set(1.02, 0.28, -0.35);
    this.galaxyGroup.add(pts);
    this.disposables.push(geo, mat);
  }

  private buildSagittariusA(): void {
    const horizonRadius = 1.8e9;
    const innerRing = horizonRadius * 1.45;
    const outerRing = horizonRadius * 7.8;

    const horizonGeo = new THREE.SphereGeometry(horizonRadius, 36, 28);
    const horizonMat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        void main() {
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        void main() {
          gl_FragColor = vec4(0.004, 0.005, 0.008, 1.0);
          #include <logdepthbuf_fragment>
        }
      `,
    });
    const horizonMesh = new THREE.Mesh(horizonGeo, horizonMat);
    this.sgrPickMesh = horizonMesh;

    const diskGeo = new THREE.RingGeometry(innerRing, outerRing, 96, 2);
    const diskMat = new THREE.ShaderMaterial({
      uniforms: {
        uAtlas: { value: this.atlas.texture },
        uTime: { value: 0 },
        uInner: { value: innerRing },
        uOuter: { value: outerRing },
        uAsciiIntensity: { value: this.asciiIntensity },
        uDpr: { value: 1 },
        uCellSizeCss: { value: new THREE.Vector2(5.5, 8.5) },
      },
      vertexShader: ACCRETION_VERT,
      fragmentShader: ACCRETION_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.accretionMaterial = diskMat;
    const diskMesh = new THREE.Mesh(diskGeo, diskMat);
    diskMesh.rotation.x = Math.PI * 0.42;
    diskMesh.rotation.y = 0.25;

    const haloGeo = new THREE.RingGeometry(horizonRadius * 1.12, horizonRadius * 2.15, 72);
    const haloMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.45, 1.12, 0.72),
      transparent: true,
      opacity: 0.30,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    haloMesh.rotation.set(0.28, -0.45, 0.1);

    this.sgrGroup.add(horizonMesh, diskMesh, haloMesh);
    this.disposables.push(horizonGeo, horizonMat, diskGeo, diskMat, haloGeo, haloMat);
  }

  private buildVolumetricNebulae(): void {
    const planeGeo = new THREE.PlaneGeometry(1, 1);
    const pickGeo = new THREE.SphereGeometry(0.45, 10, 8);
    const pickMat = new THREE.MeshBasicMaterial({ visible: false });
    this.disposables.push(planeGeo, pickGeo, pickMat);

    const orientations: ReadonlyArray<[number, number, number]> = [
      [0, 0, 0],
      [Math.PI * 0.5, 0, 0.4],
      [0.35, Math.PI * 0.45, 0.2],
      [-0.45, Math.PI * 0.22, 0.85],
      [0.18, -Math.PI * 0.38, -0.3],
    ];

    for (let nIdx = 0; nIdx < NEBULA_DEFS.length; nIdx++) {
      const def = NEBULA_DEFS[nIdx];
      const pal = NOCTURNAL_NEBULA_PALETTES[def.id] ?? {
        coreColor: def.coreColor,
        outerColor: def.outerColor,
        accentColor: def.accentColor,
      };
      const nebGrp = new THREE.Group();
      const materials: THREE.ShaderMaterial[] = [];

      for (let p = 0; p < orientations.length; p++) {
        const mat = new THREE.ShaderMaterial({
          uniforms: {
            uAtlas: { value: this.atlas.texture },
            uCoreColor: { value: new THREE.Color(pal.coreColor) },
            uOuterColor: { value: new THREE.Color(pal.outerColor) },
            uAccentColor: { value: new THREE.Color(pal.accentColor) },
            uTime: { value: 0 },
            uSeed: { value: (nIdx + 1) * 3.7 + p * 1.9 },
            uOpacity: { value: 0.55 },
            uAsciiIntensity: { value: this.asciiIntensity },
            uDpr: { value: 1 },
            uCellSizeCss: { value: new THREE.Vector2(5.5, 8.5) },
          },
          vertexShader: NEBULA_VERT,
          fragmentShader: NEBULA_FRAG,
          transparent: true,
          depthWrite: false,
          depthTest: true,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        });
        const sheet = new THREE.Mesh(planeGeo, mat);
        const [rx, ry, rz] = orientations[p];
        sheet.rotation.set(rx, ry, rz);
        const sizeScale = def.radiusKm * (1.85 + p * 0.22);
        sheet.scale.set(sizeScale, sizeScale, 1);
        nebGrp.add(sheet);
        materials.push(mat);
        this.disposables.push(mat);
      }

      const starCount = 36;
      const sPos = new Float32Array(starCount * 3);
      const sCol = new Float32Array(starCount * 3);
      const sSize = new Float32Array(starCount);
      const sPhase = new Float32Array(starCount);
      const sHdr = new Float32Array(starCount);
      const sGlyph = new Float32Array(starCount);
      const accent = new THREE.Color(pal.accentColor);
      for (let i = 0; i < starCount; i++) {
        const a = hashFloat(nIdx * 100 + i * 7) * Math.PI * 2;
        const b = (hashFloat(nIdx * 100 + i * 13) - 0.5) * Math.PI;
        const rr = Math.pow(hashFloat(nIdx * 100 + i * 19), 1.4) * def.radiusKm * 0.72;
        sPos[i * 3] = Math.cos(a) * Math.cos(b) * rr;
        sPos[i * 3 + 1] = Math.sin(b) * rr;
        sPos[i * 3 + 2] = Math.sin(a) * Math.cos(b) * rr;
        sCol[i * 3] = accent.r;
        sCol[i * 3 + 1] = accent.g;
        sCol[i * 3 + 2] = accent.b;
        sSize[i] = 5.0 + hashFloat(nIdx * 100 + i * 29) * 5.8;
        sPhase[i] = hashFloat(nIdx * 100 + i * 41);
        sHdr[i] = 1.25 + hashFloat(nIdx * 100 + i * 53) * 0.55;
        sGlyph[i] = 2 + Math.floor(hashFloat(nIdx * 100 + i * 67) * (STAR_GLYPH_COUNT - 2));
      }
      const sGeo = new THREE.BufferGeometry();
      sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
      sGeo.setAttribute('color', new THREE.BufferAttribute(sCol, 3));
      sGeo.setAttribute('aSize', new THREE.BufferAttribute(sSize, 1));
      sGeo.setAttribute('aPhase', new THREE.BufferAttribute(sPhase, 1));
      sGeo.setAttribute('aHdr', new THREE.BufferAttribute(sHdr, 1));
      sGeo.setAttribute('aGlyph', new THREE.BufferAttribute(sGlyph, 1));
      const sMat = new THREE.ShaderMaterial({
        uniforms: {
          uSpriteSheet: { value: this.starSprites.texture },
          uTime: { value: 0 },
          uPixelRatio: { value: 1 },
          uOpacity: { value: 0.75 },
          uAsciiIntensity: { value: this.asciiIntensity },
        },
        vertexShader: STAR_VERT,
        fragmentShader: STAR_FRAG,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: THREE.AdditiveBlending,
      });
      const cluster = new THREE.Points(sGeo, sMat);
      nebGrp.add(cluster);
      this.disposables.push(sGeo, sMat);

      const pickMesh = new THREE.Mesh(pickGeo, pickMat);
      pickMesh.scale.setScalar(def.radiusKm);
      nebGrp.add(pickMesh);

      this.nebulaGroup.add(nebGrp);
      this.nebulaEntries.push({
        id: def.id,
        group: nebGrp,
        pickMesh,
        materials: [...materials],
        starMat: sMat,
        worldPos: { ...def.worldPos },
        radiusKm: def.radiusKm,
      });
    }
  }

  private rebuildPickables(): void {
    const next: PickableEntry[] = [];
    const sgrDef = this.registry.getBody('sgr-a');
    if (sgrDef) {
      next.push({
        id: 'sgr-a',
        name: sgrDef.def.name,
        object: this.sgrPickMesh,
        getWorldPos: () => this.registry.getBody('sgr-a')?.worldPos ?? GALACTIC_CENTER_WORLD_POS,
        radiusKm: sgrDef.def.radiusKm,
        screenFallbackPx: 30,
      });
    }
    for (const neb of this.nebulaEntries) {
      const st = this.registry.getBody(neb.id);
      if (!st) continue;
      next.push({
        id: neb.id,
        name: st.def.name,
        object: neb.pickMesh,
        getWorldPos: () => neb.worldPos,
        radiusKm: neb.radiusKm,
        screenFallbackPx: 26,
      });
    }
    this.pickables = next;
  }
}
