/**
 * Celestial ASCII Sprite Sheet for point-rendered stars & ring ice particles.
 * Renders crisp monospace glyphs (`.`, `·`, `:`, `+`, `*`, `x`, `o`) into a single
 * 7-column strip (448×64) with zero external font fetches (CSP-safe).
 */

import * as THREE from 'three';

export const STAR_GLYPH_CHARS = '.·:+*xo';
export const STAR_GLYPH_COUNT = STAR_GLYPH_CHARS.length;
export const STAR_SPRITE_CELL_PX = 64;

export interface CelestialGlyphSpriteHandle {
  readonly texture: THREE.CanvasTexture;
  dispose(): void;
}

export function createCelestialGlyphSpriteSheet(): CelestialGlyphSpriteHandle {
  const canvas = document.createElement('canvas');
  canvas.width = STAR_SPRITE_CELL_PX * STAR_GLYPH_COUNT;
  canvas.height = STAR_SPRITE_CELL_PX;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D context for celestial ASCII sprite sheet.');
  }

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${Math.floor(STAR_SPRITE_CELL_PX * 0.82)}px Consolas, "Cascadia Mono", "Courier New", monospace`;

  for (let i = 0; i < STAR_GLYPH_COUNT; i++) {
    const ch = STAR_GLYPH_CHARS[i];
    const cx = i * STAR_SPRITE_CELL_PX + STAR_SPRITE_CELL_PX * 0.5;
    const cy = STAR_SPRITE_CELL_PX * 0.53;
    ctx.fillText(ch, cx, cy);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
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
