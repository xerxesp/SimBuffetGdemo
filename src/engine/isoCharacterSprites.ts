/**
 * Unified Isometric Character Sprite Loader & Renderer
 *
 * Uses the 4 high-resolution 2x2 character sprite sheets painted in the exact
 * `style_isometric_tycoon` hand-painted watercolor-and-ink aesthetic matching
 * the upgraded floor tiles and furniture sprites.
 *
 * Processing pipeline (mirrors isoFurnitureSprites.ts):
 * - Slices each 2x2 sheet with a 2% cell inset to prevent quadrant bleed.
 * - Flood-fills pure white (#FFFFFF) outer studio background to alpha = 0,
 *   plus 1px neutral-edge defringe to eliminate white halos.
 * - Tightly crops to opaque ink/paint bounds and measures actual foot-anchor X
 *   from the bottom 12% opaque pixels so characters stand accurately on their feet.
 * - Generates 2-tier mipmaps for crisp downscaling at any canvas zoom level.
 */

import coreStaffSheetUrl from '../assets/images/iso_chars_core_staff_1795853063928.jpg';
import specialtyStaffSheetUrl from '../assets/images/iso_chars_specialty_staff_1795853064316.jpg';
import guestsMainSheetUrl from '../assets/images/iso_chars_guests_main_1795853087226.jpg';
import guestsSpecialSheetUrl from '../assets/images/iso_chars_guests_special_1795853088037.jpg';
import specialPartnersSheetUrl from '../assets/images/iso_chars_special_partners_v2_1795856643587.jpg';
import type { IsoAnimState, IsoFacing } from './isoCharacterAnimations';

export type IsoCharacterSpriteKey =
  | 'MANAGER'
  | 'MANAGER_BACK'
  | 'MANAGER_F'
  | 'SPECIAL_LIN_XI'
  | 'SPECIAL_SHEN_ZHIWEI'
  | 'SPECIAL_SU_XINGYAO'
  | 'CHEF'
  | 'HOST'
  | 'SERVER'
  | 'SUSHI_CHEF'
  | 'TECHNICIAN'
  | 'CLERK'
  | 'GUEST_M'
  | 'GUEST_M2'
  | 'GUEST_F'
  | 'FOODIE'
  | 'VIP'
  | 'ELDER'
  | 'HEIRESS'
  | 'INSPECTOR';

type CharSheetId =
  | 'core_staff'
  | 'specialty_staff'
  | 'guests_main'
  | 'guests_special'
  | 'special_partners';

interface CharSpriteMeta {
  sheet: CharSheetId;
  col: 0 | 1;
  row: 0 | 1;
  /** The facing direction painted in the sprite sheet (SE/NE = right-leaning, SW/NW = left-leaning). */
  naturalFacing: 'SE' | 'SW' | 'NW';
  /** Fine vertical height calibration relative to canonical character height (1.0 = standard). */
  heightScale: number;
}

const SHEET_URLS: Record<CharSheetId, string> = {
  core_staff: coreStaffSheetUrl,
  specialty_staff: specialtyStaffSheetUrl,
  guests_main: guestsMainSheetUrl,
  guests_special: guestsSpecialSheetUrl,
  special_partners: specialPartnersSheetUrl,
};

const CHAR_SPRITE_REGISTRY: Record<IsoCharacterSpriteKey, CharSpriteMeta> = {
  // Core staff sheet (2x2)
  MANAGER: { sheet: 'core_staff', col: 0, row: 0, naturalFacing: 'SE', heightScale: 1.04 },
  CHEF: { sheet: 'core_staff', col: 1, row: 0, naturalFacing: 'SW', heightScale: 1.07 },
  HOST: { sheet: 'core_staff', col: 0, row: 1, naturalFacing: 'SE', heightScale: 1.0 },
  SERVER: { sheet: 'core_staff', col: 1, row: 1, naturalFacing: 'SW', heightScale: 0.99 },

  // Specialty staff sheet (2x2)
  SUSHI_CHEF: { sheet: 'specialty_staff', col: 0, row: 0, naturalFacing: 'SE', heightScale: 1.02 },
  TECHNICIAN: { sheet: 'specialty_staff', col: 1, row: 0, naturalFacing: 'SE', heightScale: 1.01 },
  CLERK: { sheet: 'specialty_staff', col: 0, row: 1, naturalFacing: 'SE', heightScale: 1.0 },
  MANAGER_F: { sheet: 'specialty_staff', col: 1, row: 1, naturalFacing: 'SW', heightScale: 1.01 },

  // Bespoke Special Partners & Rear-View Protagonist sheet (2x2)
  SPECIAL_LIN_XI: { sheet: 'special_partners', col: 0, row: 0, naturalFacing: 'SE', heightScale: 1.01 },
  SPECIAL_SHEN_ZHIWEI: { sheet: 'special_partners', col: 1, row: 0, naturalFacing: 'SW', heightScale: 1.04 },
  SPECIAL_SU_XINGYAO: { sheet: 'special_partners', col: 0, row: 1, naturalFacing: 'SE', heightScale: 1.0 },
  MANAGER_BACK: { sheet: 'special_partners', col: 1, row: 1, naturalFacing: 'NW', heightScale: 1.04 },

  // Main guests sheet (2x2)
  GUEST_M: { sheet: 'guests_main', col: 0, row: 0, naturalFacing: 'SE', heightScale: 1.01 },
  FOODIE: { sheet: 'guests_main', col: 1, row: 0, naturalFacing: 'SW', heightScale: 0.96 },
  VIP: { sheet: 'guests_main', col: 0, row: 1, naturalFacing: 'SE', heightScale: 1.04 },
  ELDER: { sheet: 'guests_main', col: 1, row: 1, naturalFacing: 'SE', heightScale: 0.97 },

  // Special guests sheet (2x2)
  HEIRESS: { sheet: 'guests_special', col: 0, row: 0, naturalFacing: 'SE', heightScale: 1.0 },
  INSPECTOR: { sheet: 'guests_special', col: 1, row: 0, naturalFacing: 'SE', heightScale: 1.03 },
  GUEST_F: { sheet: 'guests_special', col: 0, row: 1, naturalFacing: 'SE', heightScale: 0.98 },
  GUEST_M2: { sheet: 'guests_special', col: 1, row: 1, naturalFacing: 'SE', heightScale: 1.02 },
};

interface ProcessedCharSprite {
  canvas: HTMLCanvasElement;
  mip1: HTMLCanvasElement;
  mip2: HTMLCanvasElement;
  width: number;
  height: number;
  /** Center of feet (0..1 of cropped width). */
  footCenterXRatio: number;
  /** Width of feet contact span (0..1 of cropped width). */
  footSpanRatio: number;
}

const sheetLoaded: Partial<Record<CharSheetId, boolean>> = {};
const sheetLoading: Partial<Record<CharSheetId, boolean>> = {};
const spriteCache: Partial<Record<IsoCharacterSpriteKey, ProcessedCharSprite>> = {};
let preloadedAll = false;

function buildMipmap(source: HTMLCanvasElement, scale: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(source.width * scale));
  c.height = Math.max(1, Math.round(source.height * scale));
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, c.width, c.height);
  }
  return c;
}

function processCharacterCell(
  img: HTMLImageElement,
  col: 0 | 1,
  row: 0 | 1
): ProcessedCharSprite | null {
  const cellW = Math.floor(img.naturalWidth / 2);
  const cellH = Math.floor(img.naturalHeight / 2);
  if (cellW <= 8 || cellH <= 8) return null;

  // 2.2% inset per quadrant prevents any neighboring cell seam from leaking in
  const insetX = Math.max(2, Math.floor(cellW * 0.022));
  const insetY = Math.max(2, Math.floor(cellH * 0.022));
  const sx = col * cellW + insetX;
  const sy = row * cellH + insetY;
  const sw = cellW - insetX * 2;
  const sh = cellH - insetY * 2;

  const rawCanvas = document.createElement('canvas');
  rawCanvas.width = sw;
  rawCanvas.height = sh;
  const rctx = rawCanvas.getContext('2d', { willReadFrequently: true });
  if (!rctx) return null;

  rctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  const imgData = rctx.getImageData(0, 0, sw, sh);
  const data = imgData.data;

  // Border flood-fill white background keying
  const visited = new Uint8Array(sw * sh);
  const isBg = new Uint8Array(sw * sh);
  const queue = new Int32Array(sw * sh);
  let head = 0;
  let tail = 0;

  const isNearWhiteBg = (idx: number): boolean => {
    const p = idx * 4;
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const minC = Math.min(r, g, b);
    const maxC = Math.max(r, g, b);
    // Pure white studio backdrop (JPEG compression tolerant, preserves chef white toque via warm ink outlines)
    return minC >= 230 && maxC - minC <= 24;
  };

  const enqueueIfBg = (x: number, y: number) => {
    const idx = y * sw + x;
    if (visited[idx]) return;
    visited[idx] = 1;
    if (isNearWhiteBg(idx)) {
      isBg[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < sw; x++) {
    enqueueIfBg(x, 0);
    enqueueIfBg(x, sh - 1);
  }
  for (let y = 1; y < sh - 1; y++) {
    enqueueIfBg(0, y);
    enqueueIfBg(sw - 1, y);
  }

  while (head < tail) {
    const cur = queue[head++];
    const cx = cur % sw;
    const cy = (cur - cx) / sw;

    if (cx > 0) enqueueIfBg(cx - 1, cy);
    if (cx < sw - 1) enqueueIfBg(cx + 1, cy);
    if (cy > 0) enqueueIfBg(cx, cy - 1);
    if (cy < sh - 1) enqueueIfBg(cx, cy + 1);
  }

  // Clear background pixels & apply 1px soft edge defringe against white halos
  for (let i = 0; i < sw * sh; i++) {
    if (isBg[i]) {
      data[i * 4 + 3] = 0;
    }
  }

  // Soft fringe pass on pixels adjacent to background
  for (let y = 1; y < sh - 1; y++) {
    for (let x = 1; x < sw - 1; x++) {
      const idx = y * sw + x;
      if (isBg[idx]) continue;
      if (
        isBg[idx - 1] ||
        isBg[idx + 1] ||
        isBg[idx - sw] ||
        isBg[idx + sw]
      ) {
        const p = idx * 4;
        const r = data[p];
        const g = data[p + 1];
        const b = data[p + 2];
        const lum = r * 0.299 + g * 0.587 + b * 0.114;
        const sat = Math.max(r, g, b) - Math.min(r, g, b);
        if (lum >= 216 && sat <= 24) {
          const fade = Math.max(0, Math.min(1, (242 - lum) / 28));
          data[p + 3] = Math.round(fade * 255);
        }
      }
    }
  }

  rctx.putImageData(imgData, 0, 0);

  // Measure tight opaque bounding box (ignore sparse isolated 1px JPEG specks)
  let minX = sw;
  let maxX = 0;
  let minY = sh;
  let maxY = 0;
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      if (data[(y * sw + x) * 4 + 3] > 32) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) return null;

  const pad = 2;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(sw - 1, maxX + pad);
  maxY = Math.min(sh - 1, maxY + pad);

  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;

  // Measure foot anchor center & width from bottom 12% of the cropped character
  const footBandTop = Math.max(minY, maxY - Math.max(6, Math.round(cropH * 0.12)));
  let footMinX = maxX;
  let footMaxX = minX;
  let footSumX = 0;
  let footCount = 0;
  for (let y = footBandTop; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (data[(y * sw + x) * 4 + 3] > 64) {
        if (x < footMinX) footMinX = x;
        if (x > footMaxX) footMaxX = x;
        footSumX += x - minX;
        footCount++;
      }
    }
  }

  const footCenterXRatio =
    footCount > 0 ? footSumX / footCount / cropW : 0.5;
  const footSpanRatio =
    footCount > 0
      ? Math.max(0.28, Math.min(0.85, (footMaxX - footMinX + 1) / cropW))
      : 0.48;

  const cropped = document.createElement('canvas');
  cropped.width = cropW;
  cropped.height = cropH;
  const cctx = cropped.getContext('2d');
  if (!cctx) return null;
  cctx.drawImage(rawCanvas, minX, minY, cropW, cropH, 0, 0, cropW, cropH);

  const mip1 = buildMipmap(cropped, 0.5);
  const mip2 = buildMipmap(mip1, 0.5);

  return {
    canvas: cropped,
    mip1,
    mip2,
    width: cropW,
    height: cropH,
    footCenterXRatio,
    footSpanRatio,
  };
}

function ensureSheetLoaded(sheetId: CharSheetId) {
  if (sheetLoaded[sheetId] || sheetLoading[sheetId]) return;
  if (typeof window === 'undefined' || typeof Image === 'undefined') return;
  sheetLoading[sheetId] = true;

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    (Object.keys(CHAR_SPRITE_REGISTRY) as IsoCharacterSpriteKey[]).forEach((key) => {
      const meta = CHAR_SPRITE_REGISTRY[key];
      if (meta.sheet !== sheetId) return;
      const processed = processCharacterCell(img, meta.col, meta.row);
      if (processed) {
        spriteCache[key] = processed;
      }
    });
    sheetLoaded[sheetId] = true;
    sheetLoading[sheetId] = false;
  };
  img.onerror = () => {
    sheetLoading[sheetId] = false;
  };
  img.src = SHEET_URLS[sheetId];
}

export function preloadAllIsoCharacterSprites(): void {
  if (preloadedAll) return;
  preloadedAll = true;
  (Object.keys(SHEET_URLS) as CharSheetId[]).forEach(ensureSheetLoaded);
}

export function resolveCharacterSpriteKey(params: {
  role: string;
  characterId?: string;
  specialStaffId?: string;
  facing?: IsoFacing;
  seed?: number;
}): IsoCharacterSpriteKey {
  const { role, characterId, specialStaffId, facing, seed = 0 } = params;
  if (specialStaffId === 'lin_xi') return 'SPECIAL_LIN_XI';
  if (specialStaffId === 'shen_zhiwei') return 'SPECIAL_SHEN_ZHIWEI';
  if (specialStaffId === 'su_xingyao') return 'SPECIAL_SU_XINGYAO';

  switch (role) {
    case 'MANAGER':
      if (characterId === 'hotel_director') return 'MANAGER_F';
      if (facing === 'NE' || facing === 'NW') return 'MANAGER_BACK';
      return 'MANAGER';
    case 'CHEF':
      return 'CHEF';
    case 'HOST':
      return 'HOST';
    case 'SERVER':
      return 'SERVER';
    case 'SUSHI_CHEF':
      return 'SUSHI_CHEF';
    case 'TEPPAN_CHEF':
      return 'CHEF';
    case 'DESSERT_BARISTA':
      return 'HOST';
    case 'TECHNICIAN':
      return 'TECHNICIAN';
    case 'CLERK':
      return 'CLERK';
    case 'VIP':
      return 'VIP';
    case 'FOODIE':
      return 'FOODIE';
    case 'ELDER':
      return 'ELDER';
    case 'HEIRESS':
      return 'HEIRESS';
    case 'INSPECTOR':
      return 'INSPECTOR';
    case 'GUEST':
    default: {
      // Deterministic mix of everyday diner variants for natural crowd variety
      const idx = Math.abs(Math.floor(seed)) % 3;
      if (idx === 0) return 'GUEST_M';
      if (idx === 1) return 'GUEST_F';
      return 'GUEST_M2';
    }
  }
}

export interface DrawIsoCharSpriteOpts {
  spriteKey: IsoCharacterSpriteKey;
  footX: number;
  footY: number;
  /** Desired rendered character standing height in screen/iso pixels. */
  targetHeightPx: number;
  facing: IsoFacing;
  animState: IsoAnimState;
  timeSec: number;
  seed: number;
  seated?: boolean;
  isMoving?: boolean;
  isWorking?: boolean;
  isResting?: boolean;
  isEating?: boolean;
  isVip?: boolean;
}

/**
 * Draws the unified high-res isometric character sprite at `(footX, footY)`.
 * Returns `true` if the sprite was ready and rendered, or `false` if still loading
 * (allowing `isoCharacterArt.ts` to gracefully fall back to the vector character rig).
 */
export function drawIsoCharacterSprite(
  ctx: CanvasRenderingContext2D,
  opts: DrawIsoCharSpriteOpts
): boolean {
  preloadAllIsoCharacterSprites();
  const meta = CHAR_SPRITE_REGISTRY[opts.spriteKey];
  if (!meta) return false;
  const sprite = spriteCache[opts.spriteKey];
  if (!sprite) return false;

  const {
    footX,
    footY,
    targetHeightPx,
    facing,
    animState,
    timeSec,
    seed,
    seated = false,
    isMoving = false,
    isWorking = false,
    isResting = false,
    isEating = false,
    isVip = false,
  } = opts;

  const phase = timeSec * 5.2 + seed * 1.73;

  // Natural motion modifiers (subtle, grounded — no rubbery stretching)
  let bobY = 0;
  let tiltRad = 0;
  let scaleX = 1;
  let scaleY = 1;

  if (isResting || animState === 'RESTING') {
    bobY = Math.sin(timeSec * 1.9 + seed) * 1.1;
    tiltRad = Math.sin(timeSec * 1.3 + seed) * 0.025;
  } else if (seated || animState === 'DINING_EAT' || animState === 'DINING_WAIT') {
    if (isEating || animState === 'DINING_EAT') {
      bobY = Math.sin(timeSec * 4.4 + seed) * 1.15;
      tiltRad = Math.sin(timeSec * 2.2 + seed) * 0.032;
    } else {
      bobY = Math.sin(timeSec * 2.1 + seed) * 0.65;
    }
  } else if (
    isMoving ||
    animState === 'WALK' ||
    animState === 'CARRY_POT' ||
    animState === 'CARRY_TRAY' ||
    animState === 'CARRY_DISHES'
  ) {
    const stride = Math.sin(phase * 1.45);
    bobY = -Math.abs(stride) * 2.4;
    tiltRad = stride * 0.035;
    scaleY = 1 + Math.abs(stride) * 0.018;
    scaleX = 1 - Math.abs(stride) * 0.012;
  } else if (
    isWorking ||
    animState === 'PREP_CHOP' ||
    animState === 'COOK_WOK' ||
    animState === 'RESTOCK' ||
    animState === 'CLEAR_WIPE' ||
    animState === 'WASH_DISHES' ||
    animState === 'SET_TABLE' ||
    animState === 'SERVE_POT' ||
    animState === 'WELCOME_GUEST'
  ) {
    const workWave = Math.sin(timeSec * 7.2 + seed);
    bobY = -Math.abs(workWave) * 1.3;
    tiltRad = workWave * 0.04;
  } else {
    // Gentle idle breathing
    const breath = Math.sin(timeSec * 2.4 + seed);
    bobY = breath * 0.55;
    scaleY = 1 + breath * 0.008;
  }

  const drawH = targetHeightPx * meta.heightScale;
  const drawW = (drawH / sprite.height) * sprite.width;

  // Select optimal mipmap tier for razor-sharp rendering without aliasing
  const srcCanvas =
    drawH <= sprite.mip2.height * 1.15
      ? sprite.mip2
      : drawH <= sprite.mip1.height * 1.15
      ? sprite.mip1
      : sprite.canvas;

  const wantsLeft = facing === 'SW' || facing === 'NW';
  const spriteFacesLeft = meta.naturalFacing === 'SW' || meta.naturalFacing === 'NW';
  const flipX = wantsLeft !== spriteFacesLeft;

  // Soft grounded contact shadow (tightly fitted to foot span)
  if (!seated) {
    ctx.save();
    const shadowRx = Math.max(8, drawW * sprite.footSpanRatio * 0.62);
    const shadowRy = Math.max(4, shadowRx * 0.44);
    const grad = ctx.createRadialGradient(
      footX,
      footY + 1,
      shadowRx * 0.12,
      footX,
      footY + 1,
      shadowRx
    );
    grad.addColorStop(0, isVip ? 'rgba(42, 26, 12, 0.34)' : 'rgba(24, 18, 12, 0.30)');
    grad.addColorStop(0.65, 'rgba(24, 18, 12, 0.14)');
    grad.addColorStop(1, 'rgba(24, 18, 12, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(footX, footY + 1, shadowRx, shadowRy, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Render sprite anchored cleanly at feet (or waist/lap when seated)
  ctx.save();
  const anchorOffsetX = (sprite.footCenterXRatio - 0.5) * drawW;

  if (seated) {
    // Seated characters tuck their lower legs behind chair/table cleanly
    const seatDrop = drawH * 0.12;
    ctx.translate(footX, footY + seatDrop + bobY);
    ctx.rotate(tiltRad);
    ctx.scale((flipX ? -1 : 1) * scaleX, scaleY);

    // Curved bottom clip at ~74% height so knees/legs sit naturally behind the table/chair
    const visibleH = drawH * 0.74;
    ctx.beginPath();
    ctx.moveTo(-drawW * 0.65, -drawH * 1.06);
    ctx.lineTo(drawW * 0.65, -drawH * 1.06);
    ctx.lineTo(drawW * 0.65, -drawH + visibleH - 2);
    ctx.quadraticCurveTo(0, -drawH + visibleH + 5, -drawW * 0.65, -drawH + visibleH - 2);
    ctx.closePath();
    ctx.clip();

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      srcCanvas,
      -drawW * 0.5 - anchorOffsetX,
      -drawH,
      drawW,
      drawH
    );
  } else {
    ctx.translate(footX, footY + 2 + bobY);
    ctx.rotate(tiltRad);
    ctx.scale((flipX ? -1 : 1) * scaleX, scaleY);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      srcCanvas,
      -drawW * 0.5 - anchorOffsetX,
      -drawH,
      drawW,
      drawH
    );
  }

  ctx.restore();
  return true;
}
