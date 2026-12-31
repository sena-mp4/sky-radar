/**
 * Cinematic Relativistic Black Hole Renderer (Interstellar / Gargantua class).
 * Used for `Sagittarius A*` (golden-amber supermassive) and `Cygnus X-1`
 * (blue-white stellar-mass black hole with twin X-ray polar jets).
 *
 * Implements Schwarzschild null-geodesic raybending in normalized r_s coordinates:
 *   a = -1.5 * |p × v|^2 * p / |p|^5
 * producing:
 *  - Pitch-black event horizon shadow (opaque core sphere guarantees occlusion).
 *  - Razor-thin incandescent HDR photon ring wrapping the critical curve.
 *  - Gravitationally lensed accretion disk arching visibly OVER the top and UNDER
 *    the bottom of the shadow from every viewing angle.
 *  - Animated swirling Keplerian fBM plasma filaments with relativistic Doppler beaming.
 *  - Subtle Einstein-ring luminous halo bending ambient light around the rim.
 *  - All 4 Three.js logarithmic depth buffer chunks explicitly included.
 */

import * as THREE from 'three';

export interface BlackHoleOptions {
  kind: 'supermassive' | 'stellar';
  eventHorizonRadiusKm: number;
  tiltEuler?: readonly [number, number, number];
  maxSteps?: number;
}

export interface BlackHoleHandle {
  readonly group: THREE.Group;
  readonly pickMesh: THREE.Mesh;
  readonly boundRadiusKm: number;
  update(elapsedSec: number, relPosToCamera: { x: number; y: number; z: number }): void;
  setRaymarchVisible(visible: boolean): void;
  setMaxSteps(steps: number): void;
  dispose(): void;
}

const BH_BOUND_RADIUS = 19.0; // units of r_s

const BH_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

varying vec3 vLocalPos;

void main() {
  vLocalPos = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const BH_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

uniform vec3 uCamLocal;
uniform float uTime;
uniform float uBoundRadius;
uniform vec3 uHotColor;
uniform vec3 uMidColor;
uniform vec3 uCoolColor;
uniform vec3 uEinsteinColor;
uniform float uGlowGain;
uniform int uMaxSteps;

varying vec3 vLocalPos;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbm2(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += a * noise2(p);
    p = rot * p * 2.07;
    a *= 0.48;
  }
  return v;
}

vec3 sampleDiskColor(vec3 hitPos, vec3 rayDir, float hitCount) {
  float r = length(hitPos.xz);
  float innerR = 2.15;
  float outerR = 13.8;
  if (r < innerR * 0.92 || r > outerR) return vec3(0.0);

  float rNorm = clamp((r - innerR) / (outerR - innerR), 0.0, 1.0);
  float radialFade = smoothstep(0.0, 0.06, rNorm) * pow(1.0 - rNorm, 1.35);

  float phi = atan(hitPos.z, hitPos.x);
  // Dual-phase flow-map tangential shear distortion (non-looping Keplerian plasma advection)
  float shear = phi + uTime * (1.25 / pow(max(r * 0.36, 0.4), 0.72)) + log(max(r, 1.0)) * 4.4;
  float phaseA = fract(uTime * 0.14);
  float phaseB = fract(phaseA + 0.5);
  float flowBlend = abs(phaseA * 2.0 - 1.0);
  vec2 flowDir = vec2(-sin(shear), cos(shear)) * (0.65 + (1.0 - rNorm) * 0.85);
  vec2 baseUv = vec2(cos(shear) * 1.9 + sin(shear) * 0.45, sin(shear) * 1.9) * (0.9 + rNorm * 0.85);
  float swirlA = mix(
    fbm2(baseUv + flowDir * phaseA + vec2(r * 0.55, 0.0)),
    fbm2(baseUv + flowDir * phaseB + vec2(r * 0.55, 1.7)),
    flowBlend
  );
  float swirlB = fbm2(vec2(shear * 2.6, r * 1.85 - uTime * 0.25) + flowDir * 0.28);
  float fineRing = 0.62 + 0.38 * sin(r * 5.8 + swirlA * 4.2);

  float filaments = clamp(swirlA * 0.58 + swirlB * 0.42, 0.0, 1.0);
  float density = radialFade * (0.28 + 0.95 * pow(filaments, 1.25)) * fineRing;

  // Relativistic Doppler beaming: approaching plasma blazes white-gold; receding dims to crimson-amber
  vec3 orbVel = normalize(vec3(-hitPos.z, 0.0, hitPos.x));
  float approach = dot(orbVel, -rayDir);
  float beaming = pow(clamp(1.0 + 0.56 * approach, 0.26, 1.95), 1.65);

  // Gravitational temperature gradient: hot incandescent inner rim -> fiery amber -> deep ember
  float temp = clamp(pow(1.0 - rNorm, 1.15) * (0.68 + 0.52 * approach) + (hitCount > 1.5 ? 0.24 : 0.0), 0.0, 1.35);
  vec3 col = temp > 0.55
    ? mix(uMidColor, uHotColor, clamp((temp - 0.55) / 0.65, 0.0, 1.0))
    : mix(uCoolColor, uMidColor, clamp(temp / 0.55, 0.0, 1.0));

  // Secondary lensed arcs and photon ring crossing glow even sharper
  float lensedBoost = hitCount > 1.5 ? 1.55 : 1.0;
  return col * density * beaming * lensedBoost * uGlowGain;
}

void main() {
  vec3 ro = uCamLocal;
  vec3 rd = normalize(vLocalPos - ro);
  vec3 rdInit = rd;

  // Analytical entry intersection with bounding sphere so we waste zero steps in empty space
  float rCam = length(ro);
  float tStart = 0.0;
  if (rCam > uBoundRadius * 0.999) {
    float b = dot(ro, rd);
    float c = dot(ro, ro) - uBoundRadius * uBoundRadius;
    float disc = b * b - c;
    if (disc <= 0.0) discard;
    tStart = max(0.0, -b - sqrt(disc));
  }

  vec3 pos = ro + rd * tStart;
  float h2 = dot(cross(pos, rd), cross(pos, rd));

  vec3 accum = vec3(0.0);
  float accumAlpha = 0.0;
  bool absorbed = false;
  float minR = rCam;
  float diskHits = 0.0;

  // Exact Schwarzschild null-geodesic raymarching (adaptive step count via live uMaxSteps)
  float stepBudgetScale = mix(1.95, 1.0, clamp((float(uMaxSteps) - 16.0) / 60.0, 0.0, 1.0));
  for (int i = 0; i < 76; i++) {
    if (i >= uMaxSteps) break;
    float r = length(pos);
    minR = min(minR, r);

    if (r < 1.03) {
      absorbed = true;
      break;
    }
    if (r > uBoundRadius * 1.06 && dot(pos, rd) > 0.0) {
      break;
    }

    // Tight step near photon sphere & equatorial plane for razor-sharp Gargantua arches
    float stepBase = max(0.085, (r - 0.85) * 0.145) * stepBudgetScale;
    float diskProx = abs(pos.y);
    float dt = min(stepBase, max(0.08, diskProx * 0.52 + 0.04) * stepBudgetScale);

    vec3 prevPos = pos;
    float invR5 = 1.0 / max(0.05, r * r * r * r * r);
    vec3 accel = -1.5 * h2 * pos * invR5;
    rd = normalize(rd + accel * dt);
    pos += rd * dt;

    // 1. Exact plane-crossing check catches both front equatorial disk & lensed top/bottom arches
    if ((prevPos.y > 0.0 && pos.y <= 0.0) || (prevPos.y < 0.0 && pos.y >= 0.0)) {
      float frac = abs(prevPos.y) / max(1e-5, abs(prevPos.y - pos.y));
      vec3 crossP = mix(prevPos, pos, frac);
      float rc = length(crossP.xz);
      if (rc >= 2.05 && rc <= 13.8) {
        diskHits += 1.0;
        vec3 dCol = sampleDiskColor(crossP, rd, diskHits);
        float transmittance = max(0.0, 1.0 - accumAlpha * 0.72);
        accum += dCol * transmittance * 1.15;
        accumAlpha = clamp(accumAlpha + length(dCol) * 0.42, 0.0, 0.99);
      }
    }

    // 2. Thin volumetric slab glow gives the swirling disk luminous 3D body
    float rNow = length(pos.xz);
    float slabHalf = mix(0.14, 0.52, clamp((rNow - 2.1) / 11.7, 0.0, 1.0));
    if (abs(pos.y) < slabHalf && rNow > 2.05 && rNow < 13.8) {
      float yProfile = exp(-pow(pos.y / (slabHalf * 0.65), 2.0));
      vec3 vCol = sampleDiskColor(pos, rd, max(1.0, diskHits)) * yProfile * dt * 0.95;
      float transmittance = max(0.0, 1.0 - accumAlpha * 0.65);
      accum += vCol * transmittance;
      accumAlpha = clamp(accumAlpha + yProfile * dt * 0.28, 0.0, 0.98);
    }
  }

  // 3. Razor-thin incandescent HDR photon ring strictly hugging the critical curve
  float photonRing = exp(-pow((minR - 1.54) * 9.5, 2.0)) * (absorbed ? 0.85 : 1.0);
  if (photonRing > 0.01) {
    accum += mix(uMidColor, uHotColor, 0.82) * photonRing * 2.25 * uGlowGain;
    accumAlpha = clamp(accumAlpha + photonRing * 0.92, 0.0, 1.0);
  }

  // 4. Subtle volumetric Einstein-ring light distortion sheen around outer shadow
  if (!absorbed) {
    float bend = length(rd - rdInit);
    float einstein = smoothstep(0.28, 1.42, bend) * exp(-pow((minR - 2.75) * 0.60, 2.0));
    float sheen = 0.82 + 0.18 * sin(atan(rd.y, rd.x) * 6.0 + uTime * 0.35);
    if (einstein > 0.008) {
      accum += uEinsteinColor * einstein * sheen * 0.52;
      accumAlpha = clamp(accumAlpha + einstein * 0.48, 0.0, 1.0);
    }
  }

  if (absorbed) {
    // Pitch-black shadow inside event horizon, keeping foreground equatorial disk crossing
    vec3 outCol = mix(vec3(0.0002, 0.0003, 0.0005), accum, clamp(accumAlpha * 1.15, 0.0, 1.0));
    gl_FragColor = vec4(outCol, 1.0);
  } else {
    if (accumAlpha < 0.01) discard;
    gl_FragColor = vec4(accum, accumAlpha);
  }
  #include <logdepthbuf_fragment>
}
`;

const JET_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const JET_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float uTime;
uniform vec3 uColor;
varying vec2 vUv;

void main() {
  float along = vUv.y;
  float edge = 1.0 - abs(vUv.x * 2.0 - 1.0);
  float pulse = 0.72 + 0.28 * sin(along * 18.0 - uTime * 5.2);
  float fade = smoothstep(0.0, 0.14, along) * smoothstep(1.0, 0.08, along);
  float alpha = pow(max(0.0, edge), 2.4) * fade * pulse * 0.78;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(uColor * (1.2 + 0.8 * pulse) * alpha, alpha);
  #include <logdepthbuf_fragment>
}
`;

export function createBlackHoleObject(options: BlackHoleOptions): BlackHoleHandle {
  const { kind, eventHorizonRadiusKm, tiltEuler = [0.24, 0.30, -0.14], maxSteps = 48 } = options;
  const group = new THREE.Group();
  group.rotation.set(tiltEuler[0], tiltEuler[1], tiltEuler[2]);

  const disposables: Array<{ dispose(): void }> = [];

  // Opaque pitch-black inner event-horizon core guarantees background stars/nebulae stay occluded
  const coreGeo = new THREE.SphereGeometry(1.0, 40, 28);
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    depthWrite: true,
    depthTest: true,
  });
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  coreMesh.scale.setScalar(eventHorizonRadiusKm);
  coreMesh.renderOrder = 2;
  group.add(coreMesh);
  disposables.push(coreGeo, coreMat);

  // Raymarched Schwarzschild gravitational-lensing shell (BackSide works inside & outside!)
  const boundGeo = new THREE.SphereGeometry(BH_BOUND_RADIUS, 48, 32);
  const isStellar = kind === 'stellar';
  const bhMat = new THREE.ShaderMaterial({
    uniforms: {
      uCamLocal: { value: new THREE.Vector3(0, 4, 28) },
      uTime: { value: 0 },
      uBoundRadius: { value: BH_BOUND_RADIUS },
      uHotColor: {
        value: isStellar
          ? new THREE.Color(1.45, 2.05, 2.75)
          : new THREE.Color(2.45, 1.92, 1.24),
      },
      uMidColor: {
        value: isStellar
          ? new THREE.Color(0.55, 1.15, 2.15)
          : new THREE.Color(1.85, 0.88, 0.24),
      },
      uCoolColor: {
        value: isStellar
          ? new THREE.Color(0.24, 0.28, 0.85)
          : new THREE.Color(0.88, 0.22, 0.06),
      },
      uEinsteinColor: {
        value: isStellar
          ? new THREE.Color(0.65, 1.15, 1.95)
          : new THREE.Color(1.45, 1.18, 0.86),
      },
      uGlowGain: { value: isStellar ? 1.12 : 1.05 },
      uMaxSteps: { value: Math.max(16, Math.min(76, Math.round(maxSteps))) },
    },
    vertexShader: BH_VERT,
    fragmentShader: BH_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.BackSide,
  });
  const bhMesh = new THREE.Mesh(boundGeo, bhMat);
  bhMesh.scale.setScalar(eventHorizonRadiusKm);
  bhMesh.frustumCulled = false;
  bhMesh.renderOrder = 3;
  group.add(bhMesh);
  disposables.push(boundGeo, bhMat);

  // Twin relativistic X-ray polar jets for stellar-mass black hole Cygnus X-1
  const jetMaterials: THREE.ShaderMaterial[] = [];
  let jetPivotRef: THREE.Group | null = null;
  if (isStellar) {
    const jetGeo = new THREE.CylinderGeometry(1.45, 0.14, 24.0, 22, 1, true);
    const jetMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(0.75, 1.45, 2.45) },
      },
      vertexShader: JET_VERT,
      fragmentShader: JET_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const topJet = new THREE.Mesh(jetGeo, jetMat);
    topJet.position.set(0, 12.2, 0);
    const botJet = new THREE.Mesh(jetGeo, jetMat);
    botJet.rotation.x = Math.PI;
    botJet.position.set(0, -12.2, 0);
    const jetPivot = new THREE.Group();
    jetPivot.scale.setScalar(eventHorizonRadiusKm);
    jetPivot.add(topJet, botJet);
    group.add(jetPivot);
    jetPivotRef = jetPivot;
    jetMaterials.push(jetMat);
    disposables.push(jetGeo, jetMat);
  }

  // Invisible raycast pick target sized generously around shadow + inner disk
  const pickGeo = new THREE.SphereGeometry(eventHorizonRadiusKm * 4.5, 12, 8);
  const pickMat = new THREE.MeshBasicMaterial({ visible: false });
  const pickMesh = new THREE.Mesh(pickGeo, pickMat);
  group.add(pickMesh);
  disposables.push(pickGeo, pickMat);

  const invQuat = new THREE.Quaternion();
  const camLocal = new THREE.Vector3();
  let raymarchActive = true;

  return {
    group,
    pickMesh,
    boundRadiusKm: eventHorizonRadiusKm * BH_BOUND_RADIUS,
    update(elapsedSec: number, relPosToCamera: { x: number; y: number; z: number }): void {
      group.position.set(relPosToCamera.x, relPosToCamera.y, relPosToCamera.z);
      if (!raymarchActive) return;
      // Camera is pinned at (0,0,0), so vector from black hole center to camera is -relPosToCamera
      invQuat.copy(group.quaternion).invert();
      camLocal
        .set(-relPosToCamera.x, -relPosToCamera.y, -relPosToCamera.z)
        .applyQuaternion(invQuat)
        .divideScalar(eventHorizonRadiusKm);

      bhMat.uniforms.uCamLocal.value.copy(camLocal);
      bhMat.uniforms.uTime.value = elapsedSec;
      for (const jm of jetMaterials) {
        jm.uniforms.uTime.value = elapsedSec;
      }
    },
    setRaymarchVisible(visible: boolean): void {
      raymarchActive = visible;
      bhMesh.visible = visible;
      coreMesh.visible = visible;
      if (jetPivotRef) jetPivotRef.visible = visible;
    },
    setMaxSteps(steps: number): void {
      bhMat.uniforms.uMaxSteps.value = Math.max(16, Math.min(76, Math.round(steps)));
    },
    dispose(): void {
      for (const d of disposables) d.dispose();
    },
  };
}
