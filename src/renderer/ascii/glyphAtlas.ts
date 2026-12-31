/**
 * Procedural 3-track high-density ASCII glyph atlas (1024×288, zero external font fetches, CSP-safe).
 * Vertical monospace cell proportions (64×96 px per cell, 16 columns × 3 rows) with light/regular
 * stroke weight so screen-space micro-cells (~5.5×8.5 CSS px desktop, ~4.8×7.5 mobile) knit cleanly
 * with zero chunky blocks.
 * Row 0: Land / Rock / Solid terrain
 * Row 1: Ocean / Reflective liquid (delicate horizontal shimmer streaks)
 * Row 2: Gas / Clouds / Rings (wispy directional glyphs)
 */

import * as THREE from 'three';
import type { VisualPreset } from '../../core/preferences';

export const ASCII_CELLS_PER_ROW = 16;
export const ASCII_TRACK_COUNT = 3;
export const ASCII_ATLAS_WIDTH = 1024;
export const ASCII_ATLAS_HEIGHT = 288;
export const ASCII_CELL_WIDTH_PX = 5.5;
export const ASCII_CELL_HEIGHT_PX = 8.5;
export const ASCII_MOBILE_CELL_WIDTH_PX = 4.8;
export const ASCII_MOBILE_CELL_HEIGHT_PX = 7.5;
export const ASCII_MOBILE_BREAKPOINT_PX = 640;

/**
 * 16 glyphs per track ordered strictly from delicate low-light punctuation to dense ink.
 * Track 0: land / rock / solid planetary surface
 * Track 1: ocean / reflective water streaks
 * Track 2: gas giants / clouds / rings
 */
export const ASCII_TRACK_CHARS: readonly [string, string, string] = [
  " .':,-~=/+ox*8Q@",
  '  ..--==~~--==00',
  "  .':~-/\\=*+x%#Q",
];

export function presetToShaderMode(preset: VisualPreset): number {
  if (preset === 'tactical-radar') return 1;
  if (preset === 'subtle-glyphs') return 2;
  return 0;
}

/**
 * Returns base CSS-pixel cell dimensions tightened gracefully on narrow mobile viewports.
 */
export function getResponsiveCellSizeCss(viewportWidth?: number): {
  widthCss: number;
  heightCss: number;
} {
  if (viewportWidth !== undefined && Number.isFinite(viewportWidth) && viewportWidth < ASCII_MOBILE_BREAKPOINT_PX) {
    return {
      widthCss: ASCII_MOBILE_CELL_WIDTH_PX,
      heightCss: ASCII_MOBILE_CELL_HEIGHT_PX,
    };
  }
  return {
    widthCss: ASCII_CELL_WIDTH_PX,
    heightCss: ASCII_CELL_HEIGHT_PX,
  };
}

/** Computes crisp DPR-aware screen-space monospace cell size in physical pixels. */
export function computeScreenCellSizePx(
  dpr: number,
  cellScale = 1.0,
  viewportWidth?: number,
): { widthPx: number; heightPx: number } {
  const safeDpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1.0;
  const safeScale = Number.isFinite(cellScale) && cellScale > 0 ? cellScale : 1.0;
  const { widthCss, heightCss } = getResponsiveCellSizeCss(viewportWidth);
  return {
    widthPx: Math.max(3.0, widthCss * safeDpr * safeScale),
    heightPx: Math.max(5.0, heightCss * safeDpr * safeScale),
  };
}

export interface GlyphAtlasHandle {
  readonly texture: THREE.CanvasTexture;
  dispose(): void;
}

/**
 * Renders the 3-track ASCII atlas onto an offscreen canvas with regular stroke weight
 * and crisp non-mipmapped filtering so micro-glyphs stay needle-sharp at ~5.5×8.5 CSS px.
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

  const cellW = ASCII_ATLAS_WIDTH / ASCII_CELLS_PER_ROW; // 64px
  const cellH = ASCII_ATLAS_HEIGHT / ASCII_TRACK_COUNT; // 96px

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Regular weight (~82% cell height) keeps punctuation fine and avoids chunky bold blocks
  ctx.font = `400 ${Math.floor(cellH * 0.82)}px Consolas, "Cascadia Mono", "Courier New", monospace`;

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
