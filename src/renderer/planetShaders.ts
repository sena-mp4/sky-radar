import {
  AdditiveBlending,
  BackSide,
  Color,
  DoubleSide,
  ShaderMaterial,
  Texture,
  Vector3,
} from 'three';

export interface EarthShaderOptions {
  dayMap: Texture;
  nightMap: Texture;
  cloudMap: Texture;
  specularMap: Texture;
  sunDir: Vector3;
  enableCityLights?: boolean;
  enableClouds?: boolean;
  enableSpecular?: boolean;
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
  sunDir: Vector3;
  rimColor?: number | string | Color;
  rimStrength?: number;
  bandFlowSpeed?: number;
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

/**
 * Custom Earth shader: day/night terminator wrap, twilight band, optional clouds drift,
 * ocean specular glint, and night-side golden city lights.
 */
export function createEarthShaderMaterial(options: EarthShaderOptions): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uDayMap: { value: options.dayMap },
      uNightMap: { value: options.nightMap },
      uCloudMap: { value: options.cloudMap },
      uSpecularMap: { value: options.specularMap },
      uSunDir: { value: options.sunDir.clone().normalize() },
      uTime: { value: 0 },
      uEnableCityLights: { value: options.enableCityLights === false ? 0 : 1 },
      uEnableClouds: { value: options.enableClouds === false ? 0 : 1 },
      uEnableSpecular: { value: options.enableSpecular === false ? 0 : 1 },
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
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uEnableCityLights;
      uniform float uEnableClouds;
      uniform float uEnableSpecular;

      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 L = normalize(uSunDir);
        vec3 V = normalize(cameraPosition - vWorldPos);

        float ndl = dot(N, L);
        float dayFactor = smoothstep(-0.14, 0.22, ndl);
        float twilight = exp(-pow(ndl * 6.5, 2.0)) * 0.45;

        vec3 dayColor = texture2D(uDayMap, vUv).rgb;
        vec3 nightColor = texture2D(uNightMap, vUv).rgb;
        float specMask = texture2D(uSpecularMap, vUv).r;

        vec3 lit = dayColor * (0.045 + 1.05 * max(ndl, 0.0));
        lit += vec3(0.95, 0.44, 0.22) * twilight * (0.25 + 0.75 * specMask);

        if (uEnableSpecular > 0.5 && ndl > -0.05) {
          vec3 H = normalize(L + V);
          float spec = pow(max(dot(N, H), 0.0), 42.0) * specMask * max(ndl, 0.0);
          lit += vec3(0.88, 0.94, 1.0) * spec * 0.78;
        }

        if (uEnableCityLights > 0.5) {
          float nightMask = smoothstep(0.12, -0.22, ndl);
          lit += nightColor * nightMask * 1.35;
        }

        if (uEnableClouds > 0.5) {
          vec2 cloudUv = vec2(fract(vUv.x + uTime * 0.004), vUv.y);
          vec4 cloud = texture2D(uCloudMap, cloudUv);
          float cloudLight = 0.08 + 1.02 * smoothstep(-0.18, 0.28, ndl);
          lit = mix(lit, cloud.rgb * cloudLight, cloud.a * 0.78);
        }

        // Subtle atmospheric Fresnel limb glow
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);
        vec3 rimTint = mix(vec3(0.95, 0.46, 0.26), vec3(0.28, 0.64, 1.0), dayFactor);
        lit += rimTint * fresnel * (0.14 + 0.58 * dayFactor);

        gl_FragColor = vec4(lit, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * Outer atmospheric scattering shell (BackSide, AdditiveBlending, depthWrite: false).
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

        // On a BackSide shell, dot(N, V) is negative inside and 0.0 at the outer silhouette edge
        float ndv = max(-dot(N, V), 0.0);
        float edgeFade = smoothstep(0.0, 0.22, ndv);
        float rim = pow(ndv, max(1.5, uPower)) * edgeFade;
        float sunFacing = smoothstep(-0.35, 0.45, dot(-N, L));
        vec3 col = mix(uTwilightColor, uDayColor, sunFacing);
        float alpha = rim * uIntensity * (0.35 + 0.65 * sunFacing);

        gl_FragColor = vec4(col * alpha, alpha);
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
 * Animated solar plasma shader with boiling granulation drift via uTime and limb darkening.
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

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float mu = max(dot(N, V), 0.0);

        float t = uTime * 0.09;
        vec2 uv1 = vec2(fract(vUv.x + t * 0.08), vUv.y);
        vec2 uv2 = vec2(fract(vUv.x - t * 0.05 + 0.37), vUv.y);

        float swirl = noise(vUv * vec2(18.0, 9.0) + vec2(t * 1.4, -t * 0.7));
        float fine = noise(vUv * vec2(36.0, 18.0) - vec2(t * 2.1, t * 1.1));
        float boil = swirl * 0.6 + fine * 0.4;

        vec3 texA = texture2D(uBaseMap, uv1 + (boil - 0.5) * 0.015).rgb;
        vec3 texB = texture2D(uBaseMap, uv2 - (boil - 0.5) * 0.012).rgb;
        vec3 plasma = mix(texA, texB, 0.45);

        // Hot core + golden limb darkening
        float limb = pow(mu, 0.38);
        vec3 hotCore = vec3(1.0, 0.96, 0.84) * pow(mu, 2.2) * 0.35;
        vec3 rimFire = vec3(1.0, 0.36, 0.06) * pow(1.0 - mu, 2.4) * 0.85;

        vec3 col = plasma * (0.72 + 0.52 * boil) * (0.55 + 0.45 * limb) + hotCore + rimFire;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * Volumetric additive solar corona halo shell.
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

      void main() {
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

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        // On a BackSide shell, dot(N, V) is 0.0 at outer edge and -1.0 at center behind the Sun
        float ndv = max(-dot(N, V), 0.0);
        float edgeFade = smoothstep(0.0, 0.35, ndv);
        float glow = pow(ndv, 3.8) * edgeFade;
        float pulse = 0.94 + 0.06 * sin(uTime * 1.4);
        vec3 col = mix(uOuterColor, uInnerColor, pow(ndv, 1.6)) * glow * 1.15 * pulse;
        gl_FragColor = vec4(col, glow * 0.78);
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
 * Lit planetary shader with optional bump relief, gas-giant band flow, and Fresnel rim light.
 */
export function createPlanetLitShaderMaterial(options: PlanetLitShaderOptions): ShaderMaterial {
  const rimColor = toColor(options.rimColor, 0x7cb8ff);
  return new ShaderMaterial({
    uniforms: {
      uMap: { value: options.map },
      uBumpMap: { value: options.bumpMap ?? options.map },
      uHasBump: { value: options.bumpMap ? 1 : 0 },
      uSunDir: { value: options.sunDir.clone().normalize() },
      uRimColor: { value: rimColor },
      uRimStrength: { value: options.rimStrength ?? 0.25 },
      uBandFlowSpeed: { value: options.bandFlowSpeed ?? 0 },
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
      uniform sampler2D uMap;
      uniform sampler2D uBumpMap;
      uniform float uHasBump;
      uniform vec3 uSunDir;
      uniform vec3 uRimColor;
      uniform float uRimStrength;
      uniform float uBandFlowSpeed;
      uniform float uTime;

      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 L = normalize(uSunDir);
        vec3 V = normalize(cameraPosition - vWorldPos);

        float flow = uBandFlowSpeed * uTime * (0.7 + 0.3 * sin(vUv.y * 12.566));
        vec2 uv = vec2(fract(vUv.x + flow), vUv.y);
        vec3 albedo = texture2D(uMap, uv).rgb;

        float bumpFactor = 1.0;
        if (uHasBump > 0.5) {
          float hC = texture2D(uBumpMap, uv).r;
          float hX = texture2D(uBumpMap, uv + vec2(0.002, 0.0)).r;
          float hY = texture2D(uBumpMap, uv + vec2(0.0, 0.004)).r;
          float slope = (hX - hC) * 4.5 + (hY - hC) * 2.5;
          bumpFactor = clamp(1.0 + slope, 0.65, 1.35);
        }

        float ndl = dot(N, L);
        float diffuse = smoothstep(-0.1, 0.95, ndl) * bumpFactor;
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);
        float rimLit = fresnel * uRimStrength * (0.2 + 0.8 * smoothstep(-0.2, 0.5, ndl));

        vec3 col = albedo * (0.06 + 1.02 * diffuse) + uRimColor * rimLit;
        gl_FragColor = vec4(col, 1.0);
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
        #include <colorspace_fragment>
      }
    `,
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
  });
}
