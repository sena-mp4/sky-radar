export type GraphicsTier = 'low' | 'medium' | 'high';

export interface GraphicsProfile {
  tier: GraphicsTier;
  label: string;
  shortLabel: string;
  maxDpr: number;
  antialias: boolean;
  /** 0 = dirty-only rendering (no continuous animation loop) */
  targetFps: number;
  dirtyOnly: boolean;
  textureSize: number;
  earthTextureWidth: number;
  meshPreset: GraphicsTier;
  milkyWayCount: number;
  galaxyStarCount: number;
  galaxyNebulaCount: number;
  enableCustomShaders: boolean;
  enableNormalMaps: boolean;
  enableWarpStreaks: boolean;
  enableRealPlanetTextures: boolean;
  maxAnisotropy: number;
  enableClouds: boolean;
  enableCityLights: boolean;
  enableSunPlasma: boolean;
  enableGalileanMoons: boolean;
  enableRingShadows: boolean;
  enableStarScintillation: boolean;
  enableBackdropGlass: boolean;
  enableSmoothFlyTo: boolean;
  toneMapping: boolean;
  description: string;
}

export interface QualityDetectionEnv {
  prefersReducedMotion?: boolean;
  hardwareConcurrency?: number;
  deviceMemory?: number;
  isCoarsePointer?: boolean;
  viewportWidth?: number;
}

export const GRAPHICS_PROFILES: Record<GraphicsTier, GraphicsProfile> = {
  low: {
    tier: 'low',
    label: 'Eco · PC Fraco',
    shortLabel: 'ECO',
    maxDpr: 1.25,
    antialias: false,
    targetFps: 0,
    dirtyOnly: true,
    textureSize: 256,
    earthTextureWidth: 512,
    meshPreset: 'low',
    milkyWayCount: 400,
    galaxyStarCount: 4500,
    galaxyNebulaCount: 24,
    enableCustomShaders: false,
    enableNormalMaps: false,
    enableWarpStreaks: false,
    enableRealPlanetTextures: true,
    maxAnisotropy: 1,
    enableClouds: false,
    enableCityLights: false,
    enableSunPlasma: false,
    enableGalileanMoons: false,
    enableRingShadows: false,
    enableStarScintillation: false,
    enableBackdropGlass: false,
    enableSmoothFlyTo: false,
    toneMapping: false,
    description:
      'Renderização sob demanda (dirty flag), DPR travado em 1.25, shaders simples e consumo mínimo de GPU.',
  },
  medium: {
    tier: 'medium',
    label: 'Equilibrado',
    shortLabel: 'MED',
    maxDpr: 1.5,
    antialias: true,
    targetFps: 30,
    dirtyOnly: false,
    textureSize: 512,
    earthTextureWidth: 1024,
    meshPreset: 'medium',
    milkyWayCount: 1100,
    galaxyStarCount: 18000,
    galaxyNebulaCount: 72,
    enableCustomShaders: true,
    enableNormalMaps: true,
    enableWarpStreaks: true,
    enableRealPlanetTextures: true,
    maxAnisotropy: 4,
    enableClouds: true,
    enableCityLights: true,
    enableSunPlasma: false,
    enableGalileanMoons: true,
    enableRingShadows: false,
    enableStarScintillation: true,
    enableBackdropGlass: true,
    enableSmoothFlyTo: true,
    toneMapping: true,
    description:
      'Visual equilibrado a 30 FPS com nuvens, luzes urbanas, luas galileanas e transições suaves.',
  },
  high: {
    tier: 'high',
    label: 'Ultra · Cinema',
    shortLabel: 'HIGH',
    maxDpr: 2.0,
    antialias: true,
    targetFps: 60,
    dirtyOnly: false,
    textureSize: 1024,
    earthTextureWidth: 2048,
    meshPreset: 'high',
    milkyWayCount: 2200,
    galaxyStarCount: 42000,
    galaxyNebulaCount: 140,
    enableCustomShaders: true,
    enableNormalMaps: true,
    enableWarpStreaks: true,
    enableRealPlanetTextures: true,
    maxAnisotropy: 8,
    enableClouds: true,
    enableCityLights: true,
    enableSunPlasma: true,
    enableGalileanMoons: true,
    enableRingShadows: true,
    enableStarScintillation: true,
    enableBackdropGlass: true,
    enableSmoothFlyTo: true,
    toneMapping: true,
    description:
      'Fidelidade máxima a 60 FPS com plasma solar animado, sombras de anéis, Via Láctea densa e tone mapping.',
  },
};

export function getGraphicsProfile(tier: GraphicsTier): GraphicsProfile {
  return GRAPHICS_PROFILES[tier] ?? GRAPHICS_PROFILES.low;
}

export function nextGraphicsTier(tier: GraphicsTier): GraphicsTier {
  if (tier === 'low') return 'medium';
  if (tier === 'medium') return 'high';
  return 'low';
}

function readBrowserQualityEnv(): QualityDetectionEnv {
  if (typeof window === 'undefined') {
    return {};
  }
  const nav = typeof navigator !== 'undefined'
    ? (navigator as Navigator & { deviceMemory?: number })
    : undefined;
  return {
    prefersReducedMotion:
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false,
    hardwareConcurrency: nav?.hardwareConcurrency,
    deviceMemory: nav?.deviceMemory,
    isCoarsePointer:
      window.matchMedia?.('(pointer: coarse)')?.matches ?? false,
    viewportWidth: window.innerWidth,
  };
}

/**
 * Pure, testable quality recommendation helper.
 * Respects reduced-motion preference and conservative hardware budgets.
 */
export function detectRecommendedQuality(
  env?: QualityDetectionEnv,
): GraphicsTier {
  const e = env ?? readBrowserQualityEnv();

  if (e.prefersReducedMotion) return 'low';

  const cores = typeof e.hardwareConcurrency === 'number' && Number.isFinite(e.hardwareConcurrency)
    ? e.hardwareConcurrency
    : 4;
  const mem = typeof e.deviceMemory === 'number' && Number.isFinite(e.deviceMemory)
    ? e.deviceMemory
    : 4;
  const width = typeof e.viewportWidth === 'number' && Number.isFinite(e.viewportWidth)
    ? e.viewportWidth
    : 1280;
  const coarse = Boolean(e.isCoarsePointer);

  if (cores <= 2 || mem <= 2 || (coarse && width < 768)) {
    return 'low';
  }
  if (cores >= 8 && mem >= 8 && !coarse && width >= 1200) {
    return 'high';
  }
  return 'medium';
}
