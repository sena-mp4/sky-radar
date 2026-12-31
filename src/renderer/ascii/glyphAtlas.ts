/**
 * Procedural 3-track ASCII glyph atlas (512×192, zero external font fetches, CSP-safe).
 * Row 0 (bottom -> top UV mapping handled carefully): Terrain / Rock / Solid
 * Row 1: Ocean / Reflective Liquid (horizontal shimmer)
 * Row 2: Gas / Clouds / Rings (wispy directional glyphs)
 */

import * as THREE from 'three';
import type { VisualPreset } from '../../core/preferences';

export const ASCII_CELLS_PER_ROW = 16;
export const ASCII_TRACK_COUNT = 3;
export const ASCII_ATLAS_WIDTH = 512;
export const ASCII_ATLAS_HEIGHT = 192;

/**
 * 16 glyphs per track ordered strictly from low to high visual ink density.
 * Track 0: solid terrain / rocky bodies
 * Track 1: liquid oceans / shimmering reflections
 * Track 2: gas giants / clouds / rings
 */
export const ASCII_TRACK_CHARS: readonly [string, string, string] = [
  ' .:-=+*#%8Q@MW$#',
  '  ..--==~~00==--',
  '  .:~/\\=*+#%%@#*',
];

export function presetToShaderMode(preset: VisualPreset): number {
  if (preset === 'tactical-radar') return 1;
  if (preset === 'subtle-glyphs') return 2;
  return 0;
}

export interface GlyphAtlasHandle {
  readonly texture: THREE.CanvasTexture;
  dispose(): void;
}

/**
 * Renders the 3-track ASCII atlas onto an offscreen canvas and uploads it as a
 * crisp non-mipmapped texture so characters never blur across grazing angles.
 */
export function createGlyphAtlas(): GlyphAtlasHandle {
  const canvas = document.createElement('canvas');
  canvas.width = ASCII_ATLAS_WIDTH;
  canvas.height = ASCII_ATLAS_HEIGHT;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D context for ASCII glyph atlas.');
  }

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, ASCII_ATLAS_WIDTH, ASCII_ATLAS_HEIGHT);

  const cellW = ASCII_ATLAS_WIDTH / ASCII_CELLS_PER_ROW; // 32px
  const cellH = ASCII_ATLAS_HEIGHT / ASCII_TRACK_COUNT; // 64px

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.floor(cellH * 0.72)}px ui-monospace, "Cascadia Mono", Consolas, Menlo, monospace`;

  for (let track = 0; track < ASCII_TRACK_COUNT; track++) {
    const rowChars = ASCII_TRACK_CHARS[track];
    const cy = track * cellH + cellH * 0.52;
    for (let col = 0; col < ASCII_CELLS_PER_ROW; col++) {
      const ch = rowChars[col] ?? ' ';
      if (ch === ' ') continue;
      const cx = col * cellW + cellW * 0.5;
      ctx.fillText(ch, cx, cy);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false; // Row 0 sits cleanly at V in [0, 1/3]
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;

  return {
    texture,
    dispose(): void {
      texture.dispose();
    },
  };
}
