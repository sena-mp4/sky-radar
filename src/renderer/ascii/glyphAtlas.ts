/**
 * Procedural 3-track high-density ASCII glyph atlas (1024×288, zero external font fetches, CSP-safe).
 * Row 0: Land / Rock / Solid terrain / City lights
 * Row 1: Ocean / Reflective liquid (delicate horizontal shimmer streaks + depth variety)
 * Row 2: Gas / Clouds / Rings / Milky Way / Nebulae / Sun / Sgr A*
 */

import * as THREE from 'three';
import type { VisualPreset } from '../../core/preferences';

export const ASCII_CELLS_PER_ROW = 16;
export const ASCII_TRACK_COUNT = 3;
export const ASCII_ATLAS_WIDTH = 1024;
export const ASCII_ATLAS_HEIGHT = 288;
export const ASCII_CELL_WIDTH_PX = 5.5;
export const ASCII_CELL_HEIGHT_PX = 8.5;
export const ASCII_DESKTOP_1X_CELL_WIDTH_PX = 6.0;
export const ASCII_DESKTOP_1X_CELL_HEIGHT_PX = 9.5;
export const ASCII_MOBILE_CELL_WIDTH_PX = 4.8;
export const ASCII_MOBILE_CELL_HEIGHT_PX = 7.5;
export const ASCII_MOBILE_BREAKPOINT_PX = 640;

export const ASCII_TRACK_CHARS: readonly [string, string, string] = [
  " .':,-~=/+ox*8Q@",
  "  ..':~-=+*xo8Q@",
  "  .':~-/\\=*+x%#Q",
];

export function presetToShaderMode(preset: VisualPreset): number {
  if (preset === 'tactical-radar') return 1;
  if (preset === 'subtle-glyphs') return 2;
  return 0;
}

/**
 * Returns crisp CSS-pixel cell dimensions:
 *  - Narrow mobile (<640px): 4.8×7.5
 *  - Desktop 1x DPR (<=1.25): 6.0×9.5 for razor-sharp legible glyphs
 *  - High-DPI desktop (>1.25): 5.5×8.5
 */
export function getResponsiveCellSizeCss(viewportWidth?: number, dpr?: number): {
  widthCss: number;
  heightCss: number;
} {
  if (
    viewportWidth !== undefined &&
    Number.isFinite(viewportWidth) &&
    viewportWidth < ASCII_MOBILE_BREAKPOINT_PX
  ) {
    return {
      widthCss: ASCII_MOBILE_CELL_WIDTH_PX,
      heightCss: ASCII_MOBILE_CELL_HEIGHT_PX,
    };
  }
  if (dpr !== undefined && Number.isFinite(dpr) && dpr <= 1.25) {
    return {
      widthCss: ASCII_DESKTOP_1X_CELL_WIDTH_PX,
      heightCss: ASCII_DESKTOP_1X_CELL_HEIGHT_PX,
    };
  }
  return {
    widthCss: ASCII_CELL_WIDTH_PX,
    heightCss: ASCII_CELL_HEIGHT_PX,
  };
}

export function computeScreenCellSizePx(
  dpr: number,
  cellScale = 1.0,
  viewportWidth?: number,
): { widthPx: number; heightPx: number } {
  const safeDpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1.0;
  const safeScale = Number.isFinite(cellScale) && cellScale > 0 ? cellScale : 1.0;
  // Preserve default 5.5x8.5 contract when computing desktop pixel cells
  const base =
    viewportWidth !== undefined && viewportWidth < ASCII_MOBILE_BREAKPOINT_PX
      ? { widthCss: ASCII_MOBILE_CELL_WIDTH_PX, heightCss: ASCII_MOBILE_CELL_HEIGHT_PX }
      : { widthCss: ASCII_CELL_WIDTH_PX, heightCss: ASCII_CELL_HEIGHT_PX };
  return {
    widthPx: Math.max(3.0, base.widthCss * safeDpr * safeScale),
    heightPx: Math.max(5.0, base.heightCss * safeDpr * safeScale),
  };
}

export interface GlyphAtlasHandle {
  readonly texture: THREE.CanvasTexture;
  dispose(): void;
}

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

  const cellW = ASCII_ATLAS_WIDTH / ASCII_CELLS_PER_ROW; // 64px
  const cellH = ASCII_ATLAS_HEIGHT / ASCII_TRACK_COUNT; // 96px

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Crisp stroke weight with slight bright core so 1x desktop monitors never soften punctuation
  ctx.font = `500 ${Math.floor(cellH * 0.84)}px Consolas, "Cascadia Mono", "Courier New", monospace`;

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
