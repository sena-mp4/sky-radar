import {
  AdditiveBlending,
  BackSide,
  Color,
  DoubleSide,
  NormalBlending,
  ShaderMaterial,
  Texture,
  Vector3,
} from 'three';

export interface EarthShaderOptions {
  dayMap: Texture;
  nightMap: Texture;
  cloudMap: Texture;
  specularMap: Texture;
  normalMap?: Texture;
  sunDir: Vector3;
  enableCityLights?: boolean;
  enableClouds?: boolean;
  enableSpecular?: boolean;
  cloudOpacity?: number;
  papercraftMode?: boolean;
}

export interface AtmosphereShellOptions {
  dayColor: number | string | Color;
  twilightColor: number | string | Color;
  power?: number;
  intensity?: number;
  sunDir?: Vector3;
}

export interface PlanetLitShaderOptions {
  map: Texture;
  bumpMap?: Texture;
  normalMap?: Texture;
  sunDir: Vector3;
  rimColor?: number | string | Color;
  rimStrength?: number;
  bandFlowSpeed?: number;
  papercraftMode?: boolean;
}

export interface SaturnRingShaderOptions {
  ringMap: Texture;
  planetCenter: Vector3;
  planetRadius: number;
  sunDir: Vector3;
  enablePlanetShadow?: boolean;
}

function toColor(value: number | string | Color | undefined, fallback: number): Color {
  if (value instanceof Color) return value.clone();
  if (value !== undefined) return new Color(value);
  return new Color(fallback);
}

const GLSL_COTANGENT_PERTURB = /* glsl */ `
  vec3 perturbNormalFromMap(vec3 geomNormal, vec3 worldPos, vec2 uv, vec3 mapN, float strength) {
    vec3 N = normalize(geomNormal);
    vec3 mapNormal = mapN * 2.0 - 1.0;
    mapNormal.xy *= strength;

    vec3 dpdx = dFdx(worldPos);
    vec3 dpdy = dFdy(worldPos);
    vec2 duvdx = dFdx(uv);
    vec2 duvdy = dFdy(uv);

    vec3 dpdyperp = cross(dpdy, N);
    vec3 dpdxperp = cross(N, dpdx);
    vec3 T = dpdyperp * duvdx.x + dpdxperp * duvdy.x;
    vec3 B = dpdyperp * duvdx.y + dpdxperp * duvdy.y;

    float maxSq = max(dot(T, T), dot(B, B));
    if (maxSq <= 1e-10) {
      return N;
    }

    float invmax = inversesqrt(maxSq);
    mat3 tbn = mat3(T * invmax, B * invmax, N);
    return normalize(tbn * mapNormal);
  }
`;

const GLSL_NOISE_2D = /* glsl */ `
  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm4(vec2 p) {
    float sum = 0.0;
    float amp = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      sum += amp * valueNoise(p);
      p = rot * p * 2.03 + vec2(17.1, 31.7);
      amp *= 0.5;
    }
    return sum;
  }
`;

const GLSL_PAPER_GRAIN = /* glsl */ `
  float paperGrain(vec2 uv) {
    float fine = hash21(floor(uv * 512.0)) - 0.5;
    float fiber = valueNoise(uv * vec2(140.0, 42.0)) - 0.5;
    return fine * 0.045 + fiber * 0.04;
  }
`;

/**
 * Custom Earth shader: screen-space cotangent normal relief, Rayleigh orange-coral-violet
 * twilight terminator, ocean specular glint, golden city lights, drifting clouds with soft
 * terrain shadow offset, and optional dead-matte papercraft cardstock mode.
 */
export function createEarthShaderMaterial(options: EarthShaderOptions): ShaderMaterial {
  const cloudOpacity =
    typeof options.cloudOpacity === 'number' && Number.isFinite(options.cloudOpacity)
      ? Math.max(0, Math.min(1, options.cloudOpacity))
      : 0.48;

  return new ShaderMaterial({
    uniforms: {
      uDayMap: { value: options.dayMap },
      uNightMap: { value: options.nightMap },
      uCloudMap: { value: options.cloudMap },
      uSpecularMap: { value: options.specularMap },
      uNormalMap: { value: options.normalMap ?? options.dayMap },
      uHasNormalMap: { value: options.normalMap ? 1 : 0 },
      uSunDir: { value: options.sunDir.clone().normalize() },
      uTime: { value: 0 },
      uEnableCityLights: { value: options.enableCityLights === false ? 0 : 1 },
      uEnableClouds: { value: options.enableClouds === false ? 0 : 1 },
      uEnableSpecular: { value: options.enableSpecular === false ? 0 : 1 },
      uCloudOpacity: { value: cloudOpacity },
      uPapercraft: { value: options.papercraftMode ? 1 : 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vUv = uv;
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPosition.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uDayMap;
      uniform sampler2D uNightMap;
      uniform sampler2D uCloudMap;
      uniform sampler2D uSpecularMap;
      uniform sampler2D uNormalMap;
      uniform float uHasNormalMap;
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uEnableCityLights;
      uniform float uEnableClouds;
      uniform float uEnableSpecular;
      uniform float uCloudOpacity;
      uniform float uPapercraft;

      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      ${GLSL_NOISE_2D}
      ${GLSL_PAPER_GRAIN}
      ${GLSL_COTANGENT_PERTURB}

      void main() {
        vec3 baseN = normalize(vWorldNormal);
        vec3 L = normalize(uSunDir);
        vec3 V = normalize(cameraPosition - vWorldPos);

        vec3 N = baseN;
        if (uHasNormalMap > 0.5 && uPapercraft < 0.5) {
          vec3 mapN = texture2D(uNormalMap, vUv).rgb;
          N = perturbNormalFromMap(baseN, vWorldPos, vUv, mapN, 0.92);
        }

        float geomNdl = dot(baseN, L);
        float ndl = dot(N, L);
        float dayFactor = smoothstep(-0.14, 0.24, geomNdl);

        vec3 dayColor = texture2D(uDayMap, vUv).rgb;
        vec3 nightColor = texture2D(uNightMap, vUv).rgb;
        float specMask = texture2D(uSpecularMap, vUv).r;

        vec2 cloudUv = vec2(fract(vUv.x + uTime * 0.004), vUv.y);
        float cloudShadow = 1.0;
        if (uEnableClouds > 0.5 && geomNdl > -0.1) {
          // Subtle cloud shadow projected opposite the incoming sun direction
          vec3 tangentEast = normalize(cross(vec3(0.0, 1.0, 0.0), baseN) + vec3(1e-5, 0.0, 0.0));
          vec3 tangentNorth = normalize(cross(baseN, tangentEast));
          vec2 shadowShift = vec2(-dot(L, tangentEast), dot(L, tangentNorth)) * 0.0055;
          vec2 shadowUv = vec2(fract(cloudUv.x + shadowShift.x), clamp(cloudUv.y + shadowShift.y, 0.002, 0.998));
          float shadowAlpha = texture2D(uCloudMap, shadowUv).a;
          cloudShadow = 1.0 - shadowAlpha * uCloudOpacity * 0.42 * smoothstep(-0.08, 0.22, geomNdl);
        }

        vec3 lit;
        if (uPapercraft > 0.5) {
          // Dead-matte cardstock shading: stepped diffuse bands, zero specular, warm grain
          float rawDiff = clamp(geomNdl * 0.5 + 0.5, 0.0, 1.0);
          float bands = floor(rawDiff * 4.5 + 0.5) / 4.5;
          float stepped = mix(0.32, 1.04, bands);
          float grain = paperGrain(vUv);
          vec3 cardstock = mix(dayColor, vec3(0.95, 0.91, 0.84), 0.24) + vec3(grain);
          lit = max(cardstock, vec3(0.0)) * stepped * mix(0.90, 1.0, cloudShadow);
        } else {
          // Subtle, physically tight Rayleigh twilight terminator
          float twilightCore = exp(-pow((geomNdl - 0.01) * 14.5, 2.0));
          float twilightViolet = exp(-pow((geomNdl + 0.07) * 14.0, 2.0));
          vec3 twilightColor = vec3(0.98, 0.44, 0.24) * twilightCore * 0.26
            + vec3(0.46, 0.24, 0.68) * twilightViolet * 0.10;

          lit = dayColor * (0.042 + 1.08 * max(ndl, 0.0) * cloudShadow);
          lit += twilightColor * (0.35 + 0.65 * specMask);

          if (uEnableSpecular > 0.5 && ndl > -0.04) {
            vec3 H = normalize(L + V);
            float specTight = pow(max(dot(N, H), 0.0), 56.0);
            float specBroad = pow(max(dot(N, H), 0.0), 14.0) * 0.18;
            float spec = (specTight + specBroad) * specMask * smoothstep(-0.02, 0.25, geomNdl);
            lit += vec3(0.90, 0.95, 1.0) * spec * 0.85 * cloudShadow;
          }
        }

        if (uEnableCityLights > 0.5) {
          float nightMask = 1.0 - smoothstep(-0.24, 0.10, geomNdl);
          float cityBoost = uPapercraft > 0.5 ? 0.55 : 1.45;
          vec3 goldenCities = mix(nightColor, nightColor * vec3(1.12, 0.94, 0.72), 0.35);
          lit += goldenCities * nightMask * cityBoost;
        }

        if (uEnableClouds > 0.5 && uCloudOpacity > 0.001) {
          vec4 cloud = texture2D(uCloudMap, cloudUv);
          float cloudLight = uPapercraft > 0.5
            ? mix(0.32, 1.04, floor(clamp(geomNdl * 0.5 + 0.5, 0.0, 1.0) * 3.0 + 0.5) / 3.0)
            : 0.08 + 1.06 * smoothstep(-0.18, 0.28, geomNdl);
          vec3 cloudCol = uPapercraft > 0.5
            ? mix(vec3(0.96, 0.94, 0.89), cloud.rgb, 0.45) + vec3(paperGrain(cloudUv) * 0.5)
            : cloud.rgb;
          lit = mix(lit, cloudCol * cloudLight, clamp(cloud.a * uCloudOpacity, 0.0, 0.92));
        }

        if (uPapercraft < 0.5) {
          // Subtle atmospheric Fresnel limb glow
          float fresnel = pow(1.0 - max(dot(baseN, V), 0.0), 3.6);
          vec3 rimTint = mix(vec3(0.95, 0.46, 0.26), vec3(0.28, 0.66, 1.0), dayFactor);
          lit += rimTint * fresnel * (0.14 + 0.60 * dayFactor);
        }

        gl_FragColor = vec4(lit, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * Outer atmospheric scattering shell (BackSide, AdditiveBlending, depthWrite: false)
 * with smooth outer edge fade, crisp inner limb glow, and warm sunset scatter across the terminator.
 */
export function createAtmosphereShellMaterial(options: AtmosphereShellOptions): ShaderMaterial {
  const dayColor = toColor(options.dayColor, 0x4da6ff);
  const twilightColor = toColor(options.twilightColor, 0xff7b42);
  const sunDir = options.sunDir ? options.sunDir.clone().normalize() : new Vector3(1, 0.2, 0.3).normalize();

  return new ShaderMaterial({
    uniforms: {
      uDayColor: { value: dayColor },
      uTwilightColor: { value: twilightColor },
      uPower: { value: options.power ?? 3.4 },
      uIntensity: { value: options.intensity ?? 0.85 },
      uSunDir: { value: sunDir },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPosition.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uDayColor;
      uniform vec3 uTwilightColor;
      uniform float uPower;
      uniform float uIntensity;
      uniform vec3 uSunDir;

      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        // On a BackSide shell, dot(N, V) is 0.0 at the outer silhouette edge and negative inward
        float ndv = max(-dot(N, V), 0.0);
        float outerFade = smoothstep(0.0, 0.28, ndv);
        float innerLimb = pow(ndv, max(1.4, uPower)) * outerFade;

        float sunDot = dot(-N, L);
        float sunFacing = smoothstep(-0.32, 0.42, sunDot);
        float sunsetBand = exp(-pow(sunDot * 3.8, 2.0));

        vec3 baseCol = mix(uTwilightColor * 0.65, uDayColor, sunFacing);
        vec3 col = mix(baseCol, uTwilightColor, sunsetBand * 0.72);
        float alpha = innerLimb * uIntensity * (0.28 + 0.72 * sunFacing + 0.22 * sunsetBand);

        gl_FragColor = vec4(col * alpha, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: BackSide,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
}

/**
 * Animated solar plasma shader with 4-octave FBM boiling convection cells,
 * sunspots, bright faculae, and golden limb darkening.
 */
export function createSunPlasmaMaterial(baseMap: Texture): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uBaseMap: { value: baseMap },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vUv = uv;
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPosition.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uBaseMap;
      uniform float uTime;

      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      ${GLSL_NOISE_2D}

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float mu = max(dot(N, V), 0.0);

        float t = uTime * 0.085;
        vec2 warpedUv = vUv * vec2(10.0, 5.0);
        float warpX = fbm4(warpedUv + vec2(t * 0.9, -t * 0.45));
        float warpY = fbm4(warpedUv + vec2(-t * 0.65 + 4.3, t * 0.72 + 1.9));
        vec2 boilCoord = vUv * vec2(18.0, 9.0) + vec2(warpX, warpY) * 2.1;

        float convection = fbm4(boilCoord + vec2(t * 0.8, -t * 0.5));
        float granules = fbm4(boilCoord * 2.3 - vec2(t * 1.4, t * 0.9));
        float boil = convection * 0.62 + granules * 0.38;

        // Sunspot umbra pockets & bright faculae ridges around active regions
        float spotField = fbm4(vUv * vec2(7.5, 4.0) + vec2(t * 0.14, 2.7));
        float sunspots = 1.0 - smoothstep(0.24, 0.34, spotField) * 0.58;
        float spotMask = 1.0 - smoothstep(0.18, 0.30, spotField);
        float faculae = smoothstep(0.66, 0.84, boil) * (1.0 - spotMask * 0.5);

        vec2 uv1 = vec2(fract(vUv.x + t * 0.065), vUv.y);
        vec2 uv2 = vec2(fract(vUv.x - t * 0.042 + 0.37), vUv.y);
        vec3 texA = texture2D(uBaseMap, uv1 + (boil - 0.5) * 0.018).rgb;
        vec3 texB = texture2D(uBaseMap, uv2 - (boil - 0.5) * 0.014).rgb;
        vec3 plasma = mix(texA, texB, 0.46);

        float limb = pow(mu, 0.42);
        vec3 hotCore = vec3(1.0, 0.97, 0.86) * (pow(mu, 2.0) * 0.36 + faculae * 0.42);
        vec3 rimFire = vec3(1.0, 0.34, 0.05) * pow(1.0 - mu, 2.3) * 0.92;

        float surfaceShade = (0.72 + 0.58 * boil) * (0.56 + 0.44 * limb) * mix(1.0, 0.42, spotMask * sunspots);
        vec3 col = plasma * surfaceShade + hotCore + rimFire;

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * Volumetric additive solar corona halo shell with animated coronal rays and smooth limb decay.
 */
export function createSunCoronaMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uInnerColor: { value: new Color(0xffd27a) },
      uOuterColor: { value: new Color(0xff5a18) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vLocalNormal;

      void main() {
        vLocalNormal = normalize(normal);
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPosition.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uInnerColor;
      uniform vec3 uOuterColor;

      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vLocalNormal;

      ${GLSL_NOISE_2D}

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        // On a BackSide shell, dot(N, V) is 0.0 at outer edge and -1.0 behind the Sun
        float ndv = max(-dot(N, V), 0.0);
        float edgeFade = smoothstep(0.0, 0.34, ndv);

        // Smooth angular ray coordinate from view-projected normal
        vec3 refUp = abs(V.y) > 0.92 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
        vec3 camRight = normalize(cross(refUp, V));
        vec3 camUp = normalize(cross(V, camRight));
        float angle = atan(dot(N, camUp), dot(N, camRight));
        vec2 rayCoord = vec2(angle * 3.1831, ndv * 2.2 - uTime * 0.22);
        float raysA = fbm4(rayCoord * vec2(2.6, 1.4) + vec2(uTime * 0.08, 0.0));
        float raysB = valueNoise(vec2(angle * 9.0 - uTime * 0.15, ndv * 3.0 + uTime * 0.12));
        float streamers = 0.72 + 0.56 * mix(raysA, raysB, 0.4);

        float glow = pow(ndv, 3.6) * edgeFade * streamers;
        float pulse = 0.94 + 0.06 * sin(uTime * 1.4 + angle * 2.0);
        vec3 col = mix(uOuterColor, uInnerColor, pow(ndv, 1.55)) * glow * 1.22 * pulse;

        gl_FragColor = vec4(col, clamp(glow * 0.80, 0.0, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: BackSide,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
}

/**
 * Lit planetary shader with optional bump/normal relief, gas-giant zonal shear flow,
 * Fresnel atmospheric rim light, and optional dead-matte papercraft cardstock mode.
 */
export function createPlanetLitShaderMaterial(options: PlanetLitShaderOptions): ShaderMaterial {
  const rimColor = toColor(options.rimColor, 0x7cb8ff);
  return new ShaderMaterial({
    uniforms: {
      uMap: { value: options.map },
      uBumpMap: { value: options.bumpMap ?? options.map },
      uHasBump: { value: options.bumpMap ? 1 : 0 },
      uNormalMap: { value: options.normalMap ?? options.map },
      uHasNormalMap: { value: options.normalMap ? 1 : 0 },
      uSunDir: { value: options.sunDir.clone().normalize() },
      uRimColor: { value: rimColor },
      uRimStrength: { value: options.rimStrength ?? 0.25 },
      uBandFlowSpeed: { value: options.bandFlowSpeed ?? 0 },
      uTime: { value: 0 },
      uPapercraft: { value: options.papercraftMode ? 1 : 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vUv = uv;
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPosition.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform sampler2D uBumpMap;
      uniform float uHasBump;
      uniform sampler2D uNormalMap;
      uniform float uHasNormalMap;
      uniform vec3 uSunDir;
      uniform vec3 uRimColor;
      uniform float uRimStrength;
      uniform float uBandFlowSpeed;
      uniform float uTime;
      uniform float uPapercraft;

      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      ${GLSL_NOISE_2D}
      ${GLSL_PAPER_GRAIN}
      ${GLSL_COTANGENT_PERTURB}

      void main() {
        vec3 baseN = normalize(vWorldNormal);
        vec3 L = normalize(uSunDir);
        vec3 V = normalize(cameraPosition - vWorldPos);

        // Multi-band zonal shear for gas giants (zero drift when uBandFlowSpeed == 0)
        float latBand = sin(vUv.y * 18.8495) * 0.55 + cos(vUv.y * 31.4159) * 0.25;
        float shearWave = sin(vUv.x * 12.566 + uTime * 0.12) * 0.0025 * sign(abs(uBandFlowSpeed));
        float flow = uBandFlowSpeed * uTime * (0.65 + 0.55 * latBand) + shearWave * clamp(abs(uBandFlowSpeed) * 60.0, 0.0, 1.0);
        vec2 uv = vec2(fract(vUv.x + flow), vUv.y);

        vec3 albedo = texture2D(uMap, uv).rgb;
        if (abs(uBandFlowSpeed) > 0.0001 && uPapercraft < 0.5) {
          vec2 uvShear = vec2(fract(uv.x - flow * 0.35), clamp(uv.y + sin(uv.x * 25.13 + uTime * 0.2) * 0.003, 0.002, 0.998));
          albedo = mix(albedo, texture2D(uMap, uvShear).rgb, 0.22);
        }

        vec3 N = baseN;
        if (uHasNormalMap > 0.5 && uPapercraft < 0.5) {
          vec3 mapN = texture2D(uNormalMap, uv).rgb;
          N = perturbNormalFromMap(baseN, vWorldPos, vUv, mapN, 0.95);
        }

        float bumpFactor = 1.0;
        if (uHasBump > 0.5 && uPapercraft < 0.5) {
          float hC = texture2D(uBumpMap, uv).r;
          float hX = texture2D(uBumpMap, vec2(fract(uv.x + 0.002), uv.y)).r;
          float hY = texture2D(uBumpMap, vec2(uv.x, clamp(uv.y + 0.004, 0.0, 1.0))).r;
          float slope = (hX - hC) * 5.2 + (hY - hC) * 2.8;
          bumpFactor = clamp(1.0 + slope, 0.62, 1.38);
        }

        float ndl = dot(N, L);
        vec3 col;
        if (uPapercraft > 0.5) {
          float rawDiff = clamp(dot(baseN, L) * 0.5 + 0.5, 0.0, 1.0);
          float stepped = mix(0.24, 1.06, floor(rawDiff * 4.0 + 0.5) / 4.0);
          vec3 cardstock = mix(albedo, vec3(0.95, 0.91, 0.84), 0.14) + vec3(paperGrain(vUv));
          col = max(cardstock, vec3(0.0)) * stepped;
        } else {
          float diffuse = smoothstep(-0.10, 0.95, ndl) * bumpFactor;
          float fresnel = pow(1.0 - max(dot(baseN, V), 0.0), 3.2);
          float rimLit = fresnel * uRimStrength * (0.18 + 0.82 * smoothstep(-0.22, 0.5, dot(baseN, L)));
          col = albedo * (0.055 + 1.04 * diffuse) + uRimColor * rimLit;
        }

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * Saturn ring shader with analytical ray-sphere shadow cast by the planet onto the rings.
 */
export function createSaturnRingShaderMaterial(options: SaturnRingShaderOptions): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uRingMap: { value: options.ringMap },
      uPlanetCenter: { value: options.planetCenter.clone() },
      uPlanetRadius: { value: options.planetRadius },
      uSunDir: { value: options.sunDir.clone().normalize() },
      uEnableShadow: { value: options.enablePlanetShadow === false ? 0 : 1 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;

      void main() {
        vUv = uv;
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPosition.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uRingMap;
      uniform vec3 uPlanetCenter;
      uniform float uPlanetRadius;
      uniform vec3 uSunDir;
      uniform float uEnableShadow;

      varying vec2 vUv;
      varying vec3 vWorldPos;

      void main() {
        vec4 texel = texture2D(uRingMap, vec2(vUv.x, 0.5));
        if (texel.a < 0.01) discard;

        float shadow = 1.0;
        if (uEnableShadow > 0.5) {
          vec3 oc = vWorldPos - uPlanetCenter;
          vec3 L = normalize(uSunDir);
          float proj = dot(oc, L);
          if (proj < 0.0) {
            vec3 closest = oc - L * proj;
            float dist = length(closest);
            shadow = smoothstep(uPlanetRadius * 0.96, uPlanetRadius * 1.04, dist);
            shadow = mix(0.14, 1.0, shadow);
          }
        }

        gl_FragColor = vec4(texel.rgb * shadow, texel.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
  });
}

/**
 * GPU-rotating Milky Way starfield points shader.
 * Expects BufferGeometry attributes: position (vec3), aColor (vec3), aSize (float), aOmega (float), aPhase (float).
 */
export function createGalaxyStarShaderMaterial(
  pixelRatio: number,
  spriteTex: Texture,
): ShaderMaterial {
  const safeDpr = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1;
  return new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: safeDpr },
      uSprite: { value: spriteTex },
      uPapercraft: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aOmega;
      attribute float aPhase;

      uniform float uTime;
      uniform float uPixelRatio;

      varying vec3 vColor;
      varying float vTwinkle;

      void main() {
        float angle = aOmega * uTime;
        float c = cos(angle);
        float s = sin(angle);
        vec3 rotated = vec3(
          position.x * c - position.z * s,
          position.y,
          position.x * s + position.z * c
        );

        vec4 mvPosition = modelViewMatrix * vec4(rotated, 1.0);
        gl_Position = projectionMatrix * mvPosition;

        float dist = max(-mvPosition.z, 1.0);
        float twinkle = 0.86 + 0.14 * sin(uTime * (1.2 + fract(aPhase) * 2.4) + aPhase * 6.28318);
        vTwinkle = twinkle;
        vColor = aColor;

        float pointSize = aSize * uPixelRatio * (460.0 / dist) * (0.94 + 0.08 * twinkle);
        gl_PointSize = clamp(pointSize, 1.5, 14.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uSprite;
      uniform float uPapercraft;

      varying vec3 vColor;
      varying float vTwinkle;

      void main() {
        vec4 sprite = texture2D(uSprite, gl_PointCoord);
        float radial = 1.0 - clamp(length(gl_PointCoord - vec2(0.5)) * 2.0, 0.0, 1.0);
        float core = pow(radial, 3.2);
        float alpha = clamp(max(sprite.a * 0.72, radial * radial * 0.68) * vTwinkle, 0.0, 1.0);
        if (alpha < 0.015) discard;

        vec3 spectral = vColor * (0.82 + 0.78 * core);
        vec3 paperStar = mix(vColor, vec3(0.98, 0.94, 0.86), 0.35);
        vec3 col = mix(spectral, paperStar, uPapercraft * 0.55);

        gl_FragColor = vec4(col * alpha, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
}

/**
 * GPU-rotating volumetric additive galaxy nebula cloud puffs shader.
 * Expects BufferGeometry attributes: position (vec3), aColor (vec3), aSize (float),
 * aAlpha (float), aOmega (float), aPhase (float).
 */
export function createGalaxyNebulaShaderMaterial(
  spriteTex: Texture,
  pixelRatio = 1,
): ShaderMaterial {
  const safeDpr = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1;
  return new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: safeDpr },
      uSprite: { value: spriteTex },
      uPapercraft: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aAlpha;
      attribute float aOmega;
      attribute float aPhase;

      uniform float uTime;
      uniform float uPixelRatio;

      varying vec3 vColor;
      varying float vAlpha;
      varying float vRot;

      void main() {
        float angle = aOmega * uTime;
        float c = cos(angle);
        float s = sin(angle);
        vec3 rotated = vec3(
          position.x * c - position.z * s,
          position.y,
          position.x * s + position.z * c
        );

        vec4 mvPosition = modelViewMatrix * vec4(rotated, 1.0);
        gl_Position = projectionMatrix * mvPosition;

        float dist = max(-mvPosition.z, 4.0);
        float breathe = 0.88 + 0.12 * sin(uTime * 0.45 + aPhase * 6.28318);
        vColor = aColor;
        vAlpha = aAlpha * breathe * smoothstep(2.0, 22.0, dist);
        vRot = aPhase * 6.28318 + uTime * 0.03 * sign(aOmega + 0.0001);

        float sizePx = aSize * uPixelRatio * (560.0 / dist) * breathe;
        gl_PointSize = clamp(sizePx, 12.0, 260.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uSprite;
      uniform float uPapercraft;

      varying vec3 vColor;
      varying float vAlpha;
      varying float vRot;

      void main() {
        vec2 centered = gl_PointCoord - vec2(0.5);
        float c = cos(vRot);
        float s = sin(vRot);
        vec2 rotUv = vec2(
          centered.x * c - centered.y * s,
          centered.x * s + centered.y * c
        ) + vec2(0.5);

        vec4 texel = texture2D(uSprite, rotUv);
        float falloff = 1.0 - smoothstep(0.05, 0.5, length(centered));
        float alpha = clamp(max(texel.a, falloff * 0.65) * falloff * vAlpha * 1.85 * mix(1.0, 0.72, uPapercraft), 0.0, 1.0);
        if (alpha < 0.005) discard;

        vec3 col = mix(vColor * (0.95 + 0.65 * texel.rgb), mix(vColor, vec3(0.95, 0.90, 0.84), 0.25), uPapercraft);
        gl_FragColor = vec4(col * alpha, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
}

/**
 * Sagittarius A* relativistic accretion disk, dark event horizon shadow, and subtle Einstein ring.
 * Designed for a unit UV [0..1]x[0..1] disk plane.
 */
export function createBlackHoleCoreShaderMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uInnerColor: { value: new Color(0xffe6b0) },
      uOuterColor: { value: new Color(0xff7722) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;

      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uInnerColor;
      uniform vec3 uOuterColor;

      varying vec2 vUv;

      ${GLSL_NOISE_2D}

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;

        float angle = atan(p.y, p.x);

        // Dark event horizon center with sharp photon-ring transition
        float horizonRadius = 0.21;
        float horizonMask = smoothstep(horizonRadius - 0.02, horizonRadius + 0.015, r);
        float photonRing = exp(-pow((r - (horizonRadius + 0.025)) * 28.0, 2.0));

        // Relativistic swirling accretion plasma + subtle Doppler brightening
        float spiralAngle = angle + 4.8 * log(max(r, 0.06)) - uTime * 1.35;
        float swirl = fbm4(vec2(cos(spiralAngle) * 2.2 + r * 5.0, sin(spiralAngle) * 2.2 + uTime * 0.15));
        float rings = 0.72 + 0.28 * sin(r * 38.0 - uTime * 2.1 + swirl * 3.0);
        float doppler = 0.72 + 0.42 * cos(angle + 0.75);

        float diskEnvelope = smoothstep(horizonRadius, horizonRadius + 0.09, r) * (1.0 - smoothstep(0.42, 0.98, r));
        float diskIntensity = diskEnvelope * (0.45 + 0.95 * swirl) * rings * doppler;

        // Subtle outer Einstein gravitational lensing ring
        float einsteinRing = exp(-pow((r - 0.46) * 16.0, 2.0)) * 0.28;

        vec3 diskColor = mix(uOuterColor, uInnerColor, 1.0 - smoothstep(0.22, 0.75, r));
        vec3 glow = diskColor * diskIntensity
          + vec3(1.0, 0.94, 0.78) * photonRing * 1.65
          + vec3(0.98, 0.78, 0.52) * einsteinRing;

        float glowAlpha = clamp(diskIntensity * 0.95 + photonRing * 0.95 + einsteinRing * 0.5, 0.0, 1.0);
        // Inside the event horizon keep opaque dark silhouette
        float horizonOpacity = (1.0 - horizonMask) * 0.98;
        float finalAlpha = clamp(max(horizonOpacity, glowAlpha), 0.0, 1.0);
        vec3 finalColor = mix(vec3(0.01, 0.01, 0.02), glow, horizonMask);

        gl_FragColor = vec4(finalColor, finalAlpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: NormalBlending,
  });
}

/**
 * Animated additive ion plasma thruster plume shader.
 * Expects UVs where vUv.y = 0 at the nozzle mouth and vUv.y = 1 at the fading tail tip.
 */
export function createThrusterPlumeShaderMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uThrust: { value: 0.4 },
      uBoost: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;

      void main() {
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPosition.xyz;
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uThrust;
      uniform float uBoost;

      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;

      void main() {
        float thrust = clamp(uThrust, 0.0, 2.0);
        if (thrust < 0.01) discard;

        float boost = clamp(uBoost, 0.0, 1.0);
        float along = clamp(vUv.y, 0.0, 1.0);

        // Soft volumetric core fading toward edges & tail tip
        float ndv = abs(dot(normalize(vNormal), normalize(vViewPos)));
        float coreFalloff = pow(ndv, 1.35);
        float lengthFade = pow(1.0 - along, 1.75) * smoothstep(0.0, 0.06, along + 0.03);

        // Shock diamonds & high-speed ion flicker
        float diamonds = 0.72 + 0.28 * sin(along * 24.0 - uTime * (26.0 + boost * 18.0));
        float flicker = 0.88 + 0.12 * sin(uTime * 42.0 + vUv.x * 12.566);

        vec3 ionCyan = vec3(0.18, 0.88, 1.0);
        vec3 hotGold = vec3(1.0, 0.94, 0.72);
        vec3 baseColor = mix(ionCyan, hotGold, clamp(boost * 0.85 + (1.0 - along) * 0.35, 0.0, 1.0));
        vec3 whiteCore = vec3(1.0, 0.98, 0.94) * pow(1.0 - along, 3.0) * (0.55 + 0.55 * boost);

        float alpha = clamp(coreFalloff * lengthFade * diamonds * flicker * (0.28 + thrust * 0.62), 0.0, 1.0);
        vec3 col = (baseColor * diamonds * (0.7 + thrust * 0.55) + whiteCore) * alpha * 1.45;

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
}
