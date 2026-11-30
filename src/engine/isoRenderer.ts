import {
  BACKSTAGE_ROOM_DEFS,
  getBackstageOuterMaxX,
  STALL_TYPE_DEFS,
} from '../data/buildingConfig';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  getFrontHallBounds,
  getFrontHallEntranceLayout,
} from '../data/gameConfig';
import { BACKSTAGE_ROOMS } from '../data/policyAndTechConfig';
import { getCharacterDef, getSpecialStaffDef } from '../data/storyConfig';
import { getDecorThemeDef } from '../data/tycoonSystemsConfig';
import { BackstageRoomKind, BuffetZoneId, GameWorld, QueueCustomer } from '../types/game';
import { getBackstageSlotSpecialNpcId } from './buildingSystem';
import {
  resolveManagerAnimAndFacing,
  resolveStaffAnimAndFacing,
} from './isoCharacterAnimations';
import {
  drawIsoCharacter,
  getIsoCharacterHeadAnchorZ,
  getStaffVisualPreset,
  ISO_CHARACTER_ROLE_SCALE,
  resolveCustomerVisual,
} from './isoCharacterArt';
import {
  drawIsoBackstageRoomProps,
  drawIsoHotpotTable,
  drawIsoReceptionDesk,
  drawIsoTextTag,
  drawIsoZonePad,
} from './isoFurnitureArt';
import {
  collectIsoInteriorWallDepthItems,
  drawIsoArchitecturalBackdrop,
  drawIsoFoundationSlab,
  drawIsoSceneFloors,
  drawIsoSceneForegroundRimAndLights,
  drawIsoSceneWalls,
  SceneAtmosphere,
} from './isoSceneArt';
import { getBackstagePlayerRoom } from './policyAndTech';
import { CanvasViewportTransform, drawSeasonalVisualLayer, SceneCamera } from './renderer';
import { getVisibleFrontHallPads } from './storyAndFacilities';

// ==========================================
// UNIFIED GRAND MAP 45° ISOMETRIC PROJECTION
// Front Hall:     wx in [0, frontW], wy in [0, frontH] (auto-expands with shopLevel Lv.1..Lv.5!)
// Partition Wall: wy in [-22, 0]     (3 aligned golden archways connecting front & back)
// Backstage Wing: wx in [0, 960],    wy in [-662, -22] (localY = wy - BACKSTAGE_OFFSET_Y)
// ==========================================

export const BACKSTAGE_OFFSET_Y = -662;
export const UNIFIED_MIN_Y = -662;
export const UNIFIED_MAX_Y = CANVAS_HEIGHT; // 640 (Lv.1 base)
export const UNIFIED_MAX_X = CANVAS_WIDTH; // 960 (Lv.1 base)

// Crisp 2:1 Architectural Isometric basis
export const ISO_COS = 0.72;
export const ISO_SIN = 0.36;

export interface IsoMapMetrics {
  frontW: number;
  frontH: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  boundsW: number;
  boundsH: number;
  centerX: number;
  centerY: number;
}

const isoMapMetricsCache = new Map<number, IsoMapMetrics>();

export function getIsoMapMetrics(shopLevel = 1): IsoMapMetrics {
  const cached = isoMapMetricsCache.get(shopLevel);
  if (cached) return cached;

  const bounds = getFrontHallBounds(shopLevel);
  const entrance = getFrontHallEntranceLayout(shopLevel);
  const frontW = bounds.width;
  const frontH = bounds.height;
  const ver = entrance.veranda;

  const backMaxX = getBackstageOuterMaxX(shopLevel);
  // Hull corners of the unified L-shaped Backstage + Front Hall + Extended Exterior South Waiting Veranda
  const corners = [
    worldToIso(-14, UNIFIED_MIN_Y - 14, 78),
    worldToIso(backMaxX, UNIFIED_MIN_Y - 14, 78),
    worldToIso(backMaxX + 8, UNIFIED_MIN_Y, 0),
    worldToIso(frontW + 8, -14, 48),
    worldToIso(frontW + 8, frontH + 24, -22),
    worldToIso(ver.x + ver.w + 14, ver.y + ver.h + 18, -16),
    worldToIso(Math.min(-14, ver.x - 10), ver.y + ver.h + 18, -16),
  ];

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const c of corners) {
    if (c.x < minX) minX = c.x;
    if (c.x > maxX) maxX = c.x;
    if (c.y < minY) minY = c.y;
    if (c.y > maxY) maxY = c.y;
  }

  minX -= 16;
  maxX += 24;
  minY -= 14;
  maxY += 28;

  const metrics: IsoMapMetrics = {
    frontW,
    frontH,
    minX,
    maxX,
    minY,
    maxY,
    boundsW: maxX - minX,
    boundsH: maxY - minY,
    centerX: (minX + maxX) * 0.5,
    centerY: (minY + maxY) * 0.5,
  };
  isoMapMetricsCache.set(shopLevel, metrics);
  return metrics;
}

// Base Lv.1 constants kept exported for backwards compatibility
export const ISO_MIN_X = -495;
export const ISO_MAX_X = 1205;
export const ISO_MIN_Y = -345;
export const ISO_MAX_Y = 625;
export const ISO_BOUNDS_W = ISO_MAX_X - ISO_MIN_X;
export const ISO_BOUNDS_H = ISO_MAX_Y - ISO_MIN_Y;
export const ISO_CENTER_X = (ISO_MIN_X + ISO_MAX_X) / 2;
export const ISO_CENTER_Y = (ISO_MIN_Y + ISO_MAX_Y) / 2;

export function worldToIso(wx: number, wy: number, wz = 0): { x: number; y: number } {
  return {
    x: (wx - wy) * ISO_COS,
    y: (wx + wy) * ISO_SIN - wz,
  };
}

export function isoToWorld(ix: number, iy: number): { x: number; y: number } {
  const a = ix / ISO_COS; // wx - wy
  const b = iy / ISO_SIN; // wx + wy
  return {
    x: (a + b) * 0.5,
    y: (b - a) * 0.5,
  };
}

export function getIsoViewportTransform(
  backingWidth: number,
  backingHeight: number,
  camera?: SceneCamera,
  shopLevel = 1
): CanvasViewportTransform {
  const m = getIsoMapMetrics(shopLevel);
  const baseScale = Math.min(backingWidth / m.boundsW, backingHeight / m.boundsH) * 1.03;
  const zoom = camera ? Math.max(0.65, Math.min(2.6, camera.zoom)) : 1;
  const scale = baseScale * zoom;
  const panX = camera ? camera.panX : 0;
  const panY = camera ? camera.panY : 0;
  const offsetX = backingWidth / 2 - (m.centerX + panX) * scale;
  const offsetY = backingHeight / 2 - (m.centerY + panY) * scale;
  return { scale, offsetX, offsetY };
}

export function screenBufToUnifiedWorld(
  bufX: number,
  bufY: number,
  backingWidth: number,
  backingHeight: number,
  camera?: SceneCamera,
  shopLevel = 1
): { x: number; y: number } {
  const vt = getIsoViewportTransform(backingWidth, backingHeight, camera, shopLevel);
  const ix = (bufX - vt.offsetX) / vt.scale;
  const iy = (bufY - vt.offsetY) / vt.scale;
  return isoToWorld(ix, iy);
}

// ==========================================
// SEASON & WEATHER VISUAL TRANSITION TRACKER
// ==========================================
let lastTrackedSeason: string | null = null;
let lastTrackedWeather: string | null = null;
let atmoSweepStartSec = -10;
let atmoSweepKind: 'SEASON' | 'WEATHER' = 'WEATHER';
let atmoSweepColor = 'rgba(255, 226, 152, 0.22)';

// Offscreen static architectural layer cache (backdrop + foundation slab + floors + outer walls)
// Eliminates redundant 200+ polygon geometry fills every frame during long sessions!
let staticLayerCanvas: HTMLCanvasElement | null = null;
let staticLayerKey = '';

// ==========================================
// MAIN UNIFIED ISOMETRIC GRAND MAP RENDERER
// ==========================================

export interface BuildPlacementPreview {
  category: 'FIXTURE' | 'STALL' | 'BACKSTAGE_ROOM' | 'DEMOLISH';
  fixtureKind?: 'TABLE' | 'STERILIZER' | 'SAUCE_BAR' | 'BROTH_COUNTER';
  stallZoneId?: BuffetZoneId;
  roomKind?: BackstageRoomKind;
  wx: number;
  wy: number;
  w: number;
  d: number;
  valid: boolean;
  pinned?: boolean;
  label?: string;
}

function drawBuildPlusMedallion(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  isHovered: boolean,
  variant: 'FRONT' | 'BACKSTAGE'
) {
  const r = isHovered ? 13.5 : 11.5;
  ctx.save();
  ctx.fillStyle = isHovered
    ? variant === 'BACKSTAGE'
      ? 'rgba(14, 58, 82, 0.94)'
      : 'rgba(72, 42, 16, 0.94)'
    : variant === 'BACKSTAGE'
      ? 'rgba(15, 34, 48, 0.86)'
      : 'rgba(34, 22, 14, 0.84)';
  ctx.strokeStyle = isHovered
    ? '#FDE047'
    : variant === 'BACKSTAGE'
      ? '#7DD3FC'
      : '#E8C97A';
  ctx.lineWidth = isHovered ? 2.0 : 1.4;
  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Crisp centered '+' symbol
  ctx.strokeStyle = isHovered ? '#FEF08A' : '#FFFBEB';
  ctx.lineWidth = 2.0;
  ctx.lineCap = 'round';
  const arm = r * 0.44;
  ctx.beginPath();
  ctx.moveTo(sx - arm, sy);
  ctx.lineTo(sx + arm, sy);
  ctx.moveTo(sx, sy - arm);
  ctx.lineTo(sx, sy + arm);
  ctx.stroke();
  ctx.restore();
}

function drawFloatingStockBar(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  ratio: number,
  width = 46,
  needsAlertDot = false
) {
  const clamped = Math.max(0, Math.min(1, ratio));
  const h = 6;
  const x0 = sx - width * 0.5;
  const y0 = sy - h * 0.5;
  ctx.save();
  // Soft dark frame with thin brass outline
  ctx.fillStyle = 'rgba(16, 12, 10, 0.86)';
  ctx.strokeStyle = clamped <= 0.2 ? 'rgba(248, 113, 113, 0.92)' : 'rgba(232, 201, 122, 0.65)';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.roundRect(x0 - 1, y0 - 1, width + 2, h + 2, 3);
  ctx.fill();
  ctx.stroke();

  // Stock fill color
  ctx.fillStyle =
    clamped <= 0.2 ? '#EF4444' : clamped <= 0.55 ? '#F59E0B' : '#34D399';
  if (clamped > 0.01) {
    ctx.beginPath();
    ctx.roundRect(x0, y0, Math.max(3, width * clamped), h, 2);
    ctx.fill();
  }

  // Optional tiny amber alert dot beside bar (e.g. needs assigned staff, zero text)
  if (needsAlertDot) {
    const ax = x0 + width + 7;
    const ay = sy;
    ctx.fillStyle = '#F59E0B';
    ctx.strokeStyle = '#FEF08A';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.arc(ax, ay, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1E1108';
    ctx.font = 'bold 7.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', ax, ay + 0.4);
  }
  ctx.restore();
}

function drawSimpleIsoBox(
  ctx: CanvasRenderingContext2D,
  wx: number,
  wy: number,
  w: number,
  d: number,
  h: number,
  top: string,
  left: string,
  right: string,
  stroke = 'rgba(26, 20, 16, 0.72)'
) {
  const t0 = worldToIso(wx, wy, h);
  const t1 = worldToIso(wx + w, wy, h);
  const t2 = worldToIso(wx + w, wy + d, h);
  const t3 = worldToIso(wx, wy + d, h);
  const b1 = worldToIso(wx + w, wy, 0);
  const b2 = worldToIso(wx + w, wy + d, 0);
  const b3 = worldToIso(wx, wy + d, 0);

  ctx.save();
  ctx.lineWidth = 0.85;
  ctx.strokeStyle = stroke;

  // South-west face
  ctx.fillStyle = left;
  ctx.beginPath();
  ctx.moveTo(t3.x, t3.y);
  ctx.lineTo(t2.x, t2.y);
  ctx.lineTo(b2.x, b2.y);
  ctx.lineTo(b3.x, b3.y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // South-east face
  ctx.fillStyle = right;
  ctx.beginPath();
  ctx.moveTo(t1.x, t1.y);
  ctx.lineTo(t2.x, t2.y);
  ctx.lineTo(b2.x, b2.y);
  ctx.lineTo(b1.x, b1.y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Top face
  ctx.fillStyle = top;
  ctx.beginPath();
  ctx.moveTo(t0.x, t0.y);
  ctx.lineTo(t1.x, t1.y);
  ctx.lineTo(t2.x, t2.y);
  ctx.lineTo(t3.x, t3.y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function renderUnifiedIsoCanvas(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  timeSec: number,
  hoverPos: { x: number; y: number } | null,
  backingWidth: number,
  backingHeight: number,
  camera?: SceneCamera,
  buildPreview?: BuildPlacementPreview | null
) {
  const frontBounds = getFrontHallBounds(world.shopLevel);
  const frontW = frontBounds.width;
  const frontH = frontBounds.height;
  const vt = getIsoViewportTransform(backingWidth, backingHeight, camera, world.shopLevel);
  const decor = getDecorThemeDef(world.activeDecorThemeId);
  const atmo: SceneAtmosphere = {
    season: world.season,
    weather: world.weather,
    phase: world.phase,
    dayProgress: Math.max(0, Math.min(1, world.dayTime / Math.max(1, world.dayDuration))),
    timeSec,
    holiday: world.holiday,
    rushHourActive: world.rushHourActive,
  };

  const activeBackstageRoom =
    world.activeScene === 'BACKSTAGE' ? getBackstagePlayerRoom(world) : null;
  let hoverRoomId = '';
  if (hoverPos) {
    if (world.build?.backstageSlots) {
      for (const s of world.build.backstageSlots) {
        const rwy = s.y + BACKSTAGE_OFFSET_Y;
        if (hoverPos.x >= s.x && hoverPos.x <= s.x + s.w && hoverPos.y >= rwy && hoverPos.y <= rwy + s.h) {
          hoverRoomId = s.slotId;
          break;
        }
      }
    } else {
      for (const r of BACKSTAGE_ROOMS) {
        const rwy = r.y + BACKSTAGE_OFFSET_Y;
        if (hoverPos.x >= r.x && hoverPos.x <= r.x + r.w && hoverPos.y >= rwy && hoverPos.y <= rwy + r.h) {
          hoverRoomId = r.id;
          break;
        }
      }
    }
  }
  const buildSlotsKey = world.build
    ? world.build.backstageSlots
        .map((s) => `${s.minShopLevel <= world.shopLevel ? 1 : 0}:${s.roomKind ?? '_'}:${s.level}`)
        .join(',')
    : 'legacy';
  const hasAnimatedFloor = world.weather === 'RAINY' || world.weather === 'TYPHOON';
  const timeBucket = hasAnimatedFloor ? Math.floor(timeSec * 6) : Math.floor(atmo.dayProgress * 14);
  const nextStaticKey = [
    backingWidth,
    backingHeight,
    Math.round(vt.scale * 1000),
    Math.round(vt.offsetX),
    Math.round(vt.offsetY),
    world.shopLevel,
    decor.id,
    world.season,
    world.weather,
    world.phase,
    world.holiday,
    world.rushHourActive ? 1 : 0,
    activeBackstageRoom ?? '',
    hoverRoomId,
    buildSlotsKey,
    timeBucket,
  ].join('|');

  const useModularBackstage = Boolean(world.build && world.build.backstageSlots.length > 0);
  const builtBackstageSlots = useModularBackstage
    ? world.build!.backstageSlots.filter(
        (s) => s.minShopLevel <= world.shopLevel && s.roomKind !== null
      )
    : undefined;

  if (typeof document !== 'undefined') {
    if (!staticLayerCanvas) {
      staticLayerCanvas = document.createElement('canvas');
    }
    if (staticLayerCanvas.width !== backingWidth || staticLayerCanvas.height !== backingHeight) {
      staticLayerCanvas.width = backingWidth;
      staticLayerCanvas.height = backingHeight;
      staticLayerKey = '';
    }
    if (staticLayerKey !== nextStaticKey) {
      const sctx = staticLayerCanvas.getContext('2d');
      if (sctx) {
        sctx.setTransform(1, 0, 0, 1, 0, 0);
        sctx.clearRect(0, 0, backingWidth, backingHeight);
        // 1. Style-3 Deep Architectural Jade-Slate Backdrop Void
        drawIsoArchitecturalBackdrop(sctx, backingWidth, backingHeight, vt.scale, atmo);
        // 2. Foundation Slab, Floors & Cutaway Walls
        sctx.save();
        sctx.setTransform(vt.scale, 0, 0, vt.scale, vt.offsetX, vt.offsetY);
        drawIsoFoundationSlab(
          sctx,
          frontW,
          frontH,
          UNIFIED_MIN_Y,
          UNIFIED_MAX_X,
          world.shopLevel,
          useModularBackstage
        );
        drawIsoSceneFloors(
          sctx,
          world,
          decor.id,
          frontW,
          frontH,
          activeBackstageRoom,
          hoverPos,
          UNIFIED_MIN_Y,
          UNIFIED_MAX_X,
          BACKSTAGE_OFFSET_Y,
          atmo
        );
        drawIsoSceneWalls(
          sctx,
          frontW,
          frontH,
          UNIFIED_MIN_Y,
          UNIFIED_MAX_X,
          BACKSTAGE_OFFSET_Y,
          decor.id,
          atmo,
          world.shopLevel,
          useModularBackstage,
          builtBackstageSlots
        );
        sctx.restore();
      }
      staticLayerKey = nextStaticKey;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(staticLayerCanvas, 0, 0);
  } else {
    drawIsoArchitecturalBackdrop(ctx, backingWidth, backingHeight, vt.scale, atmo);
  }

  ctx.save();
  ctx.setTransform(vt.scale, 0, 0, vt.scale, vt.offsetX, vt.offsetY);

  // ==========================================
  // 5. DEPTH-SORTED 3D PROPS, STATIONS, TABLES & CHARACTERS
  // ==========================================
  type DepthItem = { depth: number; draw: () => void };
  const items: DepthItem[] = [];

  // 5.0 Depth-Sorted Interior Backstage Partition Walls & Front-Back Grand Partition Wall
  items.push(
    ...collectIsoInteriorWallDepthItems(
      ctx,
      UNIFIED_MIN_Y,
      BACKSTAGE_OFFSET_Y,
      useModularBackstage,
      builtBackstageSlots
    )
  );

  // 5A. Backstage Rooms (Modular 10-Slot Build System OR Legacy 7 Rooms)
  if (world.build && world.build.backstageSlots.length > 0) {
    const buildState = world.build;
    const renderedNpcIds = new Set<string>();
    for (const slot of buildState.backstageSlots) {
      if (slot.minShopLevel > world.shopLevel) continue;
      const rwy = slot.y + BACKSTAGE_OFFSET_Y;
      const cx = slot.x + slot.w * 0.5;
      const cy = rwy + slot.h * 0.5;
      const isHov =
        hoverPos !== null &&
        hoverPos.x >= slot.x &&
        hoverPos.x <= slot.x + slot.w &&
        hoverPos.y >= rwy &&
        hoverPos.y <= rwy + slot.h;
      items.push({
        depth: slot.roomKind ? cx + cy : -88000 + cx + cy,
        draw: () => {
          const pCenter = worldToIso(cx, cy, slot.roomKind ? 32 : 8);
          if (!slot.roomKind) {
            // Req 5: Unlocked empty backstage slot shows ONLY a clean build '+' button (no room, no text box)
            if (world.phase === 'PREP' || isHov) {
              drawBuildPlusMedallion(ctx, pCenter.x, pCenter.y, isHov, 'BACKSTAGE');
            }
            return;
          }
          if (slot.roomKind === 'warehouse_basic' || slot.roomKind === 'warehouse_ambient') {
            drawSimpleIsoBox(ctx, slot.x + 26, rwy + 40, 44, 28, 28, '#D6B082', '#9F7448', '#7C5835');
            drawSimpleIsoBox(ctx, slot.x + 86, rwy + 42, 46, 30, 32, '#C89E6E', '#8F673D', '#6D4C2B');
            drawSimpleIsoBox(ctx, slot.x + 36, rwy + 112, 54, 28, 20, '#E2C39B', '#B08556', '#88633C');
          } else if (slot.roomKind === 'warehouse_live') {
            drawSimpleIsoBox(ctx, slot.x + 24, rwy + 38, 120, 44, 28, '#67E8F9', '#0E7490', '#155E75');
            drawSimpleIsoBox(ctx, slot.x + 30, rwy + 108, 108, 42, 22, '#38BDF8', '#0369A1', '#075985');
          } else if (slot.roomKind === 'dish_washroom') {
            const isAuto = buildState.logistics.autoDishwasher;
            drawSimpleIsoBox(
              ctx,
              slot.x + 24,
              rwy + 42,
              118,
              40,
              isAuto ? 32 : 24,
              isAuto ? '#A5F3FC' : '#CBD5E1',
              isAuto ? '#0284C7' : '#64748B',
              isAuto ? '#0369A1' : '#475569'
            );
            drawSimpleIsoBox(ctx, slot.x + 34, rwy + 114, 92, 34, 18, '#E2E8F0', '#94A3B8', '#64748B');
          } else if (slot.roomKind === 'hot_kitchen') {
            drawSimpleIsoBox(ctx, slot.x + 24, rwy + 42, 118, 42, 26, '#FDBA74', '#C2410C', '#9A3412');
            drawSimpleIsoBox(ctx, slot.x + 38, rwy + 116, 94, 34, 20, '#E2E8F0', '#94A3B8', '#64748B');
          } else if (slot.roomKind === 'office') {
            const deskTop = slot.level >= 3 ? '#F6D379' : slot.level === 2 ? '#B47B47' : '#8E623C';
            drawSimpleIsoBox(ctx, slot.x + 34, rwy + 72, 92, 46, 22, deskTop, '#6E4526', '#4E3019');
            drawSimpleIsoBox(ctx, slot.x + 24, rwy + 28, 118, 22, 36, '#7C4D2B', '#5C371D', '#422614');
          } else if (slot.roomKind === 'equipment_room') {
            drawSimpleIsoBox(ctx, slot.x + 24, rwy + 42, 54, 42, 34, '#FDE047', '#CA8A04', '#854D0E');
            drawSimpleIsoBox(ctx, slot.x + 92, rwy + 48, 52, 42, 30, '#38BDF8', '#0284C7', '#0369A1');
          } else if (slot.roomKind === 'dormitory') {
            drawSimpleIsoBox(ctx, slot.x + 24, rwy + 42, 54, 72, 22, '#FDE68A', '#B45309', '#92400E');
            drawSimpleIsoBox(ctx, slot.x + 94, rwy + 42, 54, 72, 22, '#FDE68A', '#B45309', '#92400E');
          } else if (slot.roomKind === 'restroom') {
            drawSimpleIsoBox(ctx, slot.x + 24, rwy + 40, 44, 48, 30, '#99F6E4', '#0F766E', '#115E59');
            drawSimpleIsoBox(ctx, slot.x + 86, rwy + 40, 44, 48, 30, '#99F6E4', '#0F766E', '#115E59');
          } else {
            drawSimpleIsoBox(
              ctx,
              slot.x + 28,
              rwy + 44,
              108,
              46,
              32,
              '#BAE6FD',
              '#0284C7',
              '#0369A1'
            );
          }

          // Special Staff NPC in matching built backstage room (keep Special NPC name tag per Req 4)
          const roomNpcId = getBackstageSlotSpecialNpcId(slot.roomKind);
          if (roomNpcId && !renderedNpcIds.has(roomNpcId)) {
            const npcBond = world.specialStaffBonds[roomNpcId];
            if (npcBond && !npcBond.recruited && !world.mainStoryCompleted) {
              renderedNpcIds.add(roomNpcId);
              const npcDef = getSpecialStaffDef(roomNpcId);
              const npcWx = slot.x + slot.w * 0.72;
              const npcWy = rwy + slot.h * 0.62;
              const preset = getStaffVisualPreset(npcDef.role);
              drawIsoCharacter(ctx, {
                wx: npcWx,
                wy: npcWy,
                archetype: preset.archetype,
                staffRole: npcDef.role,
                specialStaffId: roomNpcId,
                bodyColor: preset.bodyColor,
                trimColor: preset.trimColor,
                pantsColor: preset.pantsColor,
                hairColor: preset.hairColor,
                hairStyle: preset.hairStyle,
                facing: 'SW',
                animState: 'IDLE',
                animTime: timeSec,
                highlightRing: '#38BDF8',
                scale: ISO_CHARACTER_ROLE_SCALE.BACKSTAGE_NPC,
              });
              const np = worldToIso(
                npcWx,
                npcWy,
                getIsoCharacterHeadAnchorZ(ISO_CHARACTER_ROLE_SCALE.BACKSTAGE_NPC, 9)
              );
              drawIsoTextTag(ctx, `★ ${npcDef.name}`, np.x, np.y, {
                color: '#FFFBEB',
                bg: 'rgba(30, 18, 12, 0.9)',
                border: npcDef.color,
                fontSize: 9.5,
              });
            }
          }

          // Subtle non-text alert icon dot for power/water outage or overload (no text box!)
          const hasCriticalAlert =
            (slot.roomKind === 'dish_washroom' &&
              (buildState.dishwashOverloaded || buildState.powerOutage || buildState.waterOutage)) ||
            (slot.roomKind === 'warehouse_live' && buildState.powerOutage) ||
            ((slot.roomKind === 'restroom' || slot.roomKind === 'shower_room') &&
              buildState.waterOutage) ||
            (slot.roomKind === 'dormitory' && world.staff.length > buildState.dormitoryBeds);
          if (hasCriticalAlert) {
            const pulse = 0.75 + Math.sin(timeSec * 6.0) * 0.25;
            ctx.save();
            ctx.globalAlpha = pulse;
            ctx.fillStyle = '#DC2626';
            ctx.strokeStyle = '#FECACA';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.arc(pCenter.x, pCenter.y - 10, 7, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#FFFFFF';
            ctx.font = 'bold 10px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('!', pCenter.x, pCenter.y - 9.5);
            ctx.restore();
          }
        },
      });
    }
  } else {
    for (const r of BACKSTAGE_ROOMS) {
      const rwy = r.y + BACKSTAGE_OFFSET_Y;
      const isHov =
        hoverPos !== null &&
        hoverPos.x >= r.x &&
        hoverPos.x <= r.x + r.w &&
        hoverPos.y >= rwy &&
        hoverPos.y <= rwy + r.h;
      items.push({
        depth: r.x + r.w * 0.5 + (rwy + r.h * 0.5),
        draw: () =>
          drawIsoBackstageRoomProps(
            ctx,
            r,
            world,
            timeSec,
            activeBackstageRoom === r.id,
            isHov,
            BACKSTAGE_OFFSET_Y
          ),
      });
    }
  }

  // 5B. Front Hall starts empty of fixed top kitchen counters (Broth prep & hot kitchen are handled via backstage archway pass)

  // 5C. Adaptive Front-Entrance Reception Counter (right inside the front door!)
  const entrance = getFrontHallEntranceLayout(world.shopLevel);
  const rec = entrance.reception;
  const recHover =
    hoverPos !== null &&
    Math.abs(hoverPos.x - rec.x) <= rec.w * 0.65 &&
    Math.abs(hoverPos.y - rec.y) <= rec.h * 0.7;
  items.push({
    depth: rec.x + rec.y,
    draw: () => drawIsoReceptionDesk(ctx, world, recHover),
  });

  // 5D. Fixed Front-Hall Stall Pads (Modular 3 -> 15 pads OR legacy visiblePads)
  if (world.build && world.build.frontStalls.length > 0) {
    for (const stall of world.build.frontStalls) {
      if (stall.minShopLevel > world.shopLevel) continue;
      const isHov =
        hoverPos !== null &&
        hoverPos.x >= stall.x &&
        hoverPos.x <= stall.x + stall.w &&
        hoverPos.y >= stall.y &&
        hoverPos.y <= stall.y + stall.h;
      const synthPad = {
        id: stall.padId,
        label: stall.label,
        wingLabel: '前场档口',
        x: stall.x,
        y: stall.y,
        w: stall.w,
        h: stall.h,
        orientation: stall.orientation,
        minShopLevel: stall.minShopLevel,
        purchaseCost: 0,
        buildDays: 0,
      };
      const mappedZone =
        stall.zoneId === 'raw_marinated'
          ? 'ice_seafood'
          : stall.zoneId === 'wagyu_carving'
            ? 'teppan_bbq'
            : stall.zoneId;
      items.push({
        depth: stall.zoneId
          ? stall.x + stall.w * 0.5 + (stall.y + stall.h * 0.5)
          : -99999 + stall.x + stall.y,
        draw: () => {
          drawIsoZonePad(
            ctx,
            synthPad,
            mappedZone,
            world,
            timeSec,
            isHov,
            'PURCHASED',
            null
          );
          const pTop = worldToIso(stall.x + stall.w * 0.5, stall.y + stall.h * 0.5, stall.zoneId ? 38 : 6);
          if (!stall.zoneId) {
            // Req 3: Buildable stall pad shows ONLY a crisp '+' circular icon medallion (zero text)
            if (world.phase === 'PREP' || isHov) {
              drawBuildPlusMedallion(ctx, pTop.x, pTop.y, isHov, 'FRONT');
            }
          } else {
            // Req 2: Built stall shows ONLY a floating stock bar (no level text, no stock text)
            const sDef = STALL_TYPE_DEFS[stall.zoneId];
            const totalStock = stall.dishConfigs.reduce((s, d) => s + d.currentStock, 0);
            const totalCap = Math.max(1, stall.dishConfigs.reduce((s, d) => s + d.targetStock, 0));
            const needsStaff = sDef.serviceMode !== 'SELF_SERVE' && stall.assignedStaffIds.length === 0;
            drawFloatingStockBar(ctx, pTop.x, pTop.y - 6, totalStock / totalCap, 48, needsStaff);
          }
        },
      });
    }
  } else {
    const visiblePads = getVisibleFrontHallPads(world);
    for (const { pad, purchased, buildingDays, zoneId } of visiblePads) {
      const isHov =
        hoverPos !== null &&
        hoverPos.x >= pad.x &&
        hoverPos.x <= pad.x + pad.w &&
        hoverPos.y >= pad.y &&
        hoverPos.y <= pad.y + pad.h;
      const padStatus = purchased ? 'PURCHASED' : buildingDays !== null ? 'BUILDING' : 'BUYABLE';
      items.push({
        depth: zoneId ? pad.x + pad.w * 0.5 + (pad.y + pad.h * 0.5) : -99999 + pad.x + pad.y,
        draw: () => drawIsoZonePad(ctx, pad, zoneId, world, timeSec, isHov, padStatus, buildingDays),
      });
    }
  }

  // 5D2. Free-Placed Customer Fixtures (消毒柜 STERILIZER / 小料台 SAUCE_BAR / 锅底台 BROTH_COUNTER)
  if (world.build && world.build.frontFixtures.length > 0) {
    for (const fx of world.build.frontFixtures) {
      items.push({
        depth: fx.x + fx.y,
        draw: () => {
          const ratio = Math.max(0, Math.min(1, fx.stock / Math.max(1, fx.maxStock)));
          if (fx.kind === 'STERILIZER') {
            // Gleaming stainless steel UV dish sterilizer cabinet
            drawSimpleIsoBox(ctx, fx.x - 24, fx.y - 18, 48, 36, 36, '#E2E8F0', '#94A3B8', '#64748B');
            drawSimpleIsoBox(ctx, fx.x - 18, fx.y - 12, 36, 24, 37.5, '#A5F3FC', '#38BDF8', '#0284C7');
          } else if (fx.kind === 'BROTH_COUNTER') {
            // Cast-iron & brass twin-pot hotpot broth station (红油麻辣锅 + 黄金鲜菌锅)
            drawSimpleIsoBox(ctx, fx.x - 28, fx.y - 19, 56, 38, 26, '#57534E', '#292524', '#1C1917', '#A8A29E');
            drawSimpleIsoBox(ctx, fx.x - 25, fx.y - 16, 50, 32, 28, '#D97706', '#B45309', '#78350F');
            // Twin simmering broth cauldrons
            drawSimpleIsoBox(ctx, fx.x - 20, fx.y - 11, 18, 22, 31.5, '#DC2626', '#991B1B', '#7F1D1D', '#FCA5A5');
            drawSimpleIsoBox(ctx, fx.x + 2, fx.y - 11, 18, 22, 31.5, '#F59E0B', '#B45309', '#92400E', '#FDE68A');
            // Subtle warm rising steam shimmer
            const pulse = 0.25 + 0.15 * Math.sin(timeSec * 4.2 + fx.x);
            const sp = worldToIso(fx.x, fx.y, 34);
            ctx.save();
            ctx.fillStyle = `rgba(255, 237, 213, ${pulse.toFixed(2)})`;
            ctx.beginPath();
            ctx.arc(sp.x - 8, sp.y - 4 - ((timeSec * 10) % 7), 3.4, 0, Math.PI * 2);
            ctx.arc(sp.x + 8, sp.y - 5 - (((timeSec * 10) + 3.5) % 7), 3.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          } else {
            // Warm timber self-serve dipping sauce bar with condiment bowls
            drawSimpleIsoBox(ctx, fx.x - 26, fx.y - 18, 52, 36, 24, '#D9A773', '#9C6B3C', '#784E27');
            drawSimpleIsoBox(ctx, fx.x - 18, fx.y - 12, 14, 14, 27, '#FDE047', '#CA8A04', '#A16207');
            drawSimpleIsoBox(ctx, fx.x + 2, fx.y - 12, 14, 14, 27, '#EF4444', '#B91C1C', '#991B1B');
          }
          const tp = worldToIso(
            fx.x,
            fx.y,
            fx.kind === 'STERILIZER' ? 44 : fx.kind === 'BROTH_COUNTER' ? 40 : 34
          );
          // Compact floating stock bar only (no text box)
          drawFloatingStockBar(ctx, tp.x, tp.y, ratio, 36, false);
        },
      });
    }
  }

  // 5E. Dining Hall Hotpot Tables (only unlocked tables!)
  for (const table of world.tables) {
    if (table.status === 'LOCKED') continue;
    const isHov =
      hoverPos !== null &&
      Math.abs(hoverPos.x - table.x) <= 44 &&
      Math.abs(hoverPos.y - table.y) <= 44;
    items.push({
      depth: table.x + table.y,
      draw: () => drawIsoHotpotTable(ctx, table, world, timeSec, isHov),
    });
  }

  // 5F. Queuing Guests OUTSIDE the Front Entrance Gate on the Exterior Stone Veranda!
  world.queue.forEach((qItem: QueueCustomer, idx: number) => {
    const party = qItem.party;
    const slotPos = entrance.getQueueSlotPos(idx);
    const qx = slotPos.x;
    const qy = slotPos.y;
    const vis = resolveCustomerVisual(party, `${party.id}_${idx}`);
    const ratio = Math.max(0, Math.min(1, party.patience / Math.max(1, party.maxPatience)));

    items.push({
      depth: qx + qy,
      draw: () => {
        drawIsoCharacter(ctx, {
          wx: qx,
          wy: qy,
          archetype: vis.archetype,
          bodyColor: vis.bodyColor,
          trimColor: vis.trimColor,
          pantsColor: vis.pantsColor,
          hairColor: vis.hairColor,
          hairStyle: vis.hairStyle,
          isVip: party.isVip,
          facing: 'NE',
          animState: 'QUEUE_WAIT',
          animTime: timeSec + idx * 0.83,
          patienceRatio: ratio,
          scale: ISO_CHARACTER_ROLE_SCALE.QUEUE_GUEST,
        });
        const p = worldToIso(
          qx,
          qy,
          getIsoCharacterHeadAnchorZ(ISO_CHARACTER_ROLE_SCALE.QUEUE_GUEST, 8)
        );
        ctx.fillStyle = 'rgba(18, 12, 8, 0.85)';
        ctx.fillRect(p.x - 16, p.y - 2, 32, 4.4);
        ctx.fillStyle = ratio > 0.5 ? '#4ADE80' : ratio > 0.25 ? '#FBBF24' : '#EF4444';
        ctx.fillRect(p.x - 15.5, p.y - 1.5, 31 * ratio, 3.4);
        if (party.displayName) {
          drawIsoTextTag(ctx, `★ ${party.displayName}`, p.x, p.y - 12, {
            color: '#FEF08A',
            bg: 'rgba(34, 20, 14, 0.9)',
            border: '#E8C97A',
            fontSize: 9.5,
          });
        }
      },
    });
  });

  // 5F2. Dynamic Walking Guests (fetching tableware / sauce / stall dishes / visiting restroom) & Automated Logistics Carts
  if (world.build) {
    for (const gw of world.build.guestWalkers) {
      items.push({
        depth: gw.x + gw.y,
        draw: () => {
          const facing =
            gw.targetX >= gw.x
              ? gw.targetY >= gw.y
                ? 'SE'
                : 'NE'
              : gw.targetY >= gw.y
                ? 'SW'
                : 'NW';
          const guestCarrying = gw.hasFood
            ? 'SEAFOOD_TRAY'
            : gw.carryingPlate
              ? 'CLEAN_TABLEWARE'
              : 'NONE';
          const guestAnim =
            gw.state === 'IN_RESTROOM' || gw.state === 'RESTROOM_QUEUE'
              ? 'IDLE'
              : gw.hasFood
                ? 'CARRY_TRAY'
                : gw.carryingPlate
                  ? 'CARRY_DISHES'
                  : 'WALK';
          drawIsoCharacter(ctx, {
            wx: gw.x,
            wy: gw.y,
            archetype: gw.isVip ? 'VIP' : 'GUEST',
            bodyColor: gw.color,
            trimColor: '#FDE68A',
            pantsColor: '#334155',
            hairColor: '#1E1B18',
            hairStyle: 'SHORT',
            facing,
            animState: guestAnim,
            carrying: guestCarrying,
            animTime: timeSec,
            walkCycle: gw.walkCycle,
            scale: ISO_CHARACTER_ROLE_SCALE.QUEUE_GUEST,
          });
        },
      });
    }

    for (const cart of world.build.autoCarts) {
      items.push({
        depth: cart.x + cart.y,
        draw: () => {
          const cTop =
            cart.kind === 'BUSSING'
              ? '#CBD5E1'
              : cart.kind === 'MATERIAL'
                ? '#FDE047'
                : '#7DD3FC';
          const cSide =
            cart.kind === 'BUSSING'
              ? '#64748B'
              : cart.kind === 'MATERIAL'
                ? '#CA8A04'
                : '#0284C7';
          drawSimpleIsoBox(ctx, cart.x - 16, cart.y - 12, 32, 24, 18, cTop, cSide, '#334155');
        },
      });
    }
  }

  // 5G. Hired Staff (Front Hall active duty OR Backstage Restroom / Dormitory break seats when resting!)
  const canChatStaff =
    !world.mainStoryCompleted && (world.phase === 'PREP' || world.phase === 'CLOSING');
  const restroomRoom = BACKSTAGE_ROOMS.find((r) => r.id === 'restroom');
  const dormRoom = BACKSTAGE_ROOMS.find((r) => r.id === 'dormitory');
  const restSeats: Array<{ wx: number; wy: number; facing: 'SE' | 'SW' }> = [
    // Seats 0 & 1: Backstage Restroom wooden break chairs around the tea table
    {
      wx: (restroomRoom?.x ?? 28) + 224,
      wy: (restroomRoom?.y ?? 362) + 134 + BACKSTAGE_OFFSET_Y,
      facing: 'SE',
    },
    {
      wx: (restroomRoom?.x ?? 28) + 230,
      wy: (restroomRoom?.y ?? 362) + 196 + BACKSTAGE_OFFSET_Y,
      facing: 'SW',
    },
    // Seats 2 & 3: Backstage Dormitory tea lounge cushions
    {
      wx: (dormRoom?.x ?? 644) + 102,
      wy: (dormRoom?.y ?? 362) + 168 + BACKSTAGE_OFFSET_Y,
      facing: 'SE',
    },
    {
      wx: (dormRoom?.x ?? 644) + 156,
      wy: (dormRoom?.y ?? 362) + 174 + BACKSTAGE_OFFSET_Y,
      facing: 'SW',
    },
  ];

  for (const s of world.staff) {
    const preset = getStaffVisualPreset(s.role);
    const staffAnim = resolveStaffAnimAndFacing(s, world, timeSec);
    const isResting = Boolean(s.isResting);
    const seat = isResting ? restSeats[(s.restSeatIndex ?? 0) % restSeats.length] : null;
    const drawWx = seat ? seat.wx : s.x;
    const drawWy = seat ? seat.wy : s.y;
    const seedVal = s.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);

    items.push({
      depth: drawWx + drawWy + (isResting ? 1.5 : 0),
      draw: () => {
        drawIsoCharacter(ctx, {
          wx: drawWx,
          wy: drawWy,
          archetype: preset.archetype,
          staffRole: s.role,
          specialStaffId: s.specialStaffId,
          bodyColor: preset.bodyColor,
          trimColor: preset.trimColor,
          pantsColor: preset.pantsColor,
          hairColor: preset.hairColor,
          hairStyle: preset.hairStyle,
          seated: isResting,
          facing: seat ? seat.facing : staffAnim.facing,
          animState: isResting ? 'RESTING' : staffAnim.animState,
          animTime: staffAnim.animTime,
          walkCycle: isResting ? 0 : s.walkCycle,
          carrying: isResting ? 'NONE' : s.carrying,
          isResting,
          restMoraleRatio: s.morale / 100,
          seed: seedVal,
          highlightRing: isResting
            ? 'rgba(74, 222, 128, 0.55)'
            : canChatStaff && !world.staffChattedTodayIds.includes(s.id)
              ? 'rgba(232, 201, 122, 0.75)'
              : undefined,
          scale: ISO_CHARACTER_ROLE_SCALE.STAFF,
        });
        if (isResting) {
          const sp = worldToIso(
            drawWx,
            drawWy,
            getIsoCharacterHeadAnchorZ(ISO_CHARACTER_ROLE_SCALE.STAFF, 10)
          );
          const ratio = Math.max(0, Math.min(1, s.morale / 100));
          ctx.fillStyle = 'rgba(15, 32, 26, 0.88)';
          ctx.fillRect(sp.x - 18, sp.y - 1, 36, 4.6);
          ctx.fillStyle = '#4ADE80';
          ctx.fillRect(sp.x - 17, sp.y, 34 * ratio, 2.6);
        }
        // Req 4: Name tags ONLY for Special Staff (regular staff stay clean)
        if (s.isSpecial) {
          const sp = worldToIso(
            drawWx,
            drawWy,
            getIsoCharacterHeadAnchorZ(ISO_CHARACTER_ROLE_SCALE.STAFF, 12)
          );
          drawIsoTextTag(ctx, `★ ${s.name}`, sp.x, sp.y - (isResting ? 8 : 0), {
            color: '#FEF08A',
            bg: 'rgba(34, 20, 14, 0.9)',
            border: '#E8C97A',
            fontSize: 9.5,
          });
        }
      },
    });
  }

  // 5H. Unified Player Manager Avatar (4-dir walk, carrying pot/tray/dishes, washing, welcoming!)
  const charDef = getCharacterDef(world.characterId);
  const isBackstageActive = world.activeScene === 'BACKSTAGE';
  const managerWx = isBackstageActive ? world.backstagePlayer.x : world.player.x;
  const managerWy = isBackstageActive
    ? world.backstagePlayer.y + BACKSTAGE_OFFSET_Y
    : world.player.y;
  const managerWalk = isBackstageActive ? world.backstagePlayer.walkCycle : world.player.walkCycle;
  const managerAnim = resolveManagerAnimAndFacing(world.player, world, timeSec, isBackstageActive);

  const isGhostMode =
    world.activeScene === 'DINING_HALL' && (world.player.ghostModeTimer ?? 0) > 0;

  items.push({
    depth: managerWx + managerWy + 1,
    draw: () => {
      ctx.save();
      if (isGhostMode) {
        ctx.globalAlpha = 0.62;
      }
      drawIsoCharacter(ctx, {
        wx: managerWx,
        wy: managerWy,
        archetype: 'MANAGER',
        characterId: world.characterId,
        bodyColor: '#6D282C',
        trimColor: '#F6DA8D',
        pantsColor: '#363231',
        hairColor: '#1E1510',
        hairStyle: 'PARTED',
        isManager: true,
        facing: managerAnim.facing,
        animState: managerAnim.animState,
        animTime: managerAnim.animTime,
        walkCycle: managerWalk,
        carrying: world.activeScene === 'DINING_HALL' ? world.player.carrying : 'NONE',
        highlightRing: isGhostMode ? '#67E8F9' : '#FDE047',
        scale: ISO_CHARACTER_ROLE_SCALE.MANAGER,
      });
      ctx.restore();
      const mp = worldToIso(
        managerWx,
        managerWy,
        getIsoCharacterHeadAnchorZ(ISO_CHARACTER_ROLE_SCALE.MANAGER, 11)
      );
      drawIsoTextTag(ctx, `店长·${charDef.name}`, mp.x, mp.y, {
        color: isGhostMode ? '#A5F3FC' : '#FEF08A',
        bg: 'rgba(38, 20, 12, 0.9)',
        border: isGhostMode ? '#67E8F9' : '#E8C97A',
        fontSize: 10,
      });
    },
  });

  // Sort back-to-front by isometric depth (wx + wy) and paint!
  items.sort((a, b) => a.depth - b.depth);
  for (const it of items) {
    it.draw();
  }

  // 5I. Translucent Drag-to-Place Ghost Building Preview + Green/Red Frame (Req 7)
  if (buildPreview) {
    const bw = buildPreview.w;
    const bd = buildPreview.d;
    const gx = buildPreview.wx - bw * 0.5;
    const gy = buildPreview.wy - bd * 0.5;
    const isDel = buildPreview.category === 'DEMOLISH';
    const isGreen = !isDel && buildPreview.valid;

    // 1. Translucent ground validity window frame (Green if buildable, Red if invalid/demolish)
    const f0 = worldToIso(gx - 4, gy - 4, 1);
    const f1 = worldToIso(gx + bw + 4, gy - 4, 1);
    const f2 = worldToIso(gx + bw + 4, gy + bd + 4, 1);
    const f3 = worldToIso(gx - 4, gy + bd + 4, 1);

    ctx.save();
    ctx.fillStyle = isGreen ? 'rgba(34, 197, 94, 0.28)' : 'rgba(239, 68, 68, 0.30)';
    ctx.strokeStyle = isGreen ? '#4ADE80' : '#F87171';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(f0.x, f0.y);
    ctx.lineTo(f1.x, f1.y);
    ctx.lineTo(f2.x, f2.y);
    ctx.lineTo(f3.x, f3.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 2. High-transparency isometric building volume preview (globalAlpha = 0.52)
    ctx.globalAlpha = 0.52;
    const boxH =
      isDel
        ? 14
        : buildPreview.category === 'BACKSTAGE_ROOM'
          ? 34
          : buildPreview.category === 'STALL'
            ? 28
            : buildPreview.fixtureKind === 'STERILIZER'
              ? 36
              : buildPreview.fixtureKind === 'BROTH_COUNTER'
                ? 30
                : 24;
    const topC = isGreen ? '#86EFAC' : '#FCA5A5';
    const leftC = isGreen ? '#22C55E' : '#EF4444';
    const rightC = isGreen ? '#15803D' : '#B91C1C';
    drawSimpleIsoBox(ctx, gx, gy, bw, bd, boxH, topC, leftC, rightC, isGreen ? '#DCFCE7' : '#FEE2E2');
    ctx.restore();

    // 3. Compact green/red status window frame above the dragged ghost
    const gp = worldToIso(buildPreview.wx, buildPreview.wy, boxH + 14);
    const titleStr = buildPreview.label ? `${buildPreview.label} · ` : '';
    const statusText = isDel
      ? buildPreview.valid
        ? `${titleStr}双击确认拆除`
        : '移至已建建筑上双击拆除'
      : buildPreview.valid
        ? `${titleStr}双击确认建造`
        : `${titleStr}此处不可建造`;
    drawIsoTextTag(ctx, statusText, gp.x, gp.y, {
      color: '#FFFFFF',
      bg: isGreen ? 'rgba(6, 78, 59, 0.94)' : 'rgba(127, 29, 29, 0.94)',
      border: isGreen ? '#4ADE80' : '#F87171',
      fontSize: 10,
    });
  }

  // ==========================================
  // 6. LOW FRONT ARCHITECTURAL CUTAWAY RIM, TIMBER ENTRY GATE & WARM LANTERNS
  // ==========================================
  drawIsoSceneForegroundRimAndLights(
    ctx,
    frontW,
    frontH,
    UNIFIED_MIN_Y,
    UNIFIED_MAX_X,
    timeSec,
    decor.id,
    atmo,
    world.shopLevel,
    useModularBackstage
  );
  // Keep canvas clean without static wing text banners (Req 4)
  void BACKSTAGE_ROOM_DEFS;

  // ==========================================
  // 7. WORLD PARTICLES, FLOATING FEEDBACK TEXTS & WEATHER / EVENING ATMOSPHERE
  // ==========================================
  for (const pt of world.particles) {
    const progress = 1 - pt.life / Math.max(0.05, pt.maxLife);
    const alpha = Math.max(0, Math.min(1, pt.life / Math.max(0.05, pt.maxLife * 0.6)));
    const zLift =
      pt.kind === 'STEAM'
        ? 24 + progress * 26
        : pt.kind === 'SPARKLE'
          ? 28 + Math.sin(progress * Math.PI * 0.85) * 20
          : pt.kind === 'SPLASH'
            ? 20 + Math.sin(progress * Math.PI) * 12
            : pt.kind === 'FLY'
              ? 26 + Math.sin(timeSec * 14 + pt.x) * 4
              : 34 + progress * 12;
    const pp = worldToIso(pt.x, pt.y, zLift);
    ctx.save();
    ctx.globalAlpha = alpha;
    if (pt.kind === 'STEAM') {
      const winterSteamBoost = world.season === 'WINTER' || world.weather === 'SNOWY' ? 1.26 : 1.0;
      const r = pt.radius * (0.78 + progress * 0.95) * winterSteamBoost;
      const puffGrad = ctx.createRadialGradient(pp.x - r * 0.2, pp.y - r * 0.2, r * 0.1, pp.x, pp.y, r);
      puffGrad.addColorStop(
        0,
        pt.color ||
          (winterSteamBoost > 1 ? 'rgba(255, 250, 236, 0.84)' : 'rgba(255, 252, 244, 0.72)')
      );
      puffGrad.addColorStop(1, 'rgba(255, 248, 236, 0)');
      ctx.fillStyle = puffGrad;
      ctx.beginPath();
      ctx.arc(pp.x, pp.y, r, 0, Math.PI * 2);
      ctx.fill();
    } else if (pt.kind === 'SPARKLE') {
      const isGoldCoin =
        !pt.color ||
        pt.color.toUpperCase().includes('FDE') ||
        pt.color.toUpperCase().includes('FBB') ||
        pt.color.toUpperCase().includes('F59') ||
        pt.color.toUpperCase().includes('EAB');
      if (isGoldCoin) {
        // Spinning antique gold coin with gleaming edge & square center mint hole (铜钱/金币)
        const spin = Math.max(0.24, Math.abs(Math.cos(timeSec * 9.5 + pt.x * 0.13)));
        const r = Math.max(2.9, pt.radius * 1.15);
        ctx.fillStyle = '#F5C451';
        ctx.strokeStyle = '#784814';
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.ellipse(pp.x, pp.y, r * spin, r, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.ellipse(pp.x - r * 0.18 * spin, pp.y - r * 0.18, r * 0.45 * spin, r * 0.45, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // Crisp 4-point warm starlight glint
      const s = Math.max(2.4, pt.radius * 1.25);
      ctx.strokeStyle = pt.color || '#FEF08A';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(pp.x - s, pp.y);
      ctx.lineTo(pp.x + s, pp.y);
      ctx.moveTo(pp.x, pp.y - s);
      ctx.lineTo(pp.x, pp.y + s);
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(pp.x, pp.y, s * 0.28, 0, Math.PI * 2);
      ctx.fill();
    } else if (pt.kind === 'SPLASH') {
      const dr = Math.max(1.6, pt.radius * 0.78);
      ctx.fillStyle = pt.color || '#7DD3FC';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.arc(pp.x, pp.y, dr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (pt.kind === 'FLY') {
      const wingFlutter = Math.sin(timeSec * 42 + pt.y) * 1.6;
      ctx.fillStyle = '#1E1B18';
      ctx.beginPath();
      ctx.arc(pp.x, pp.y, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(220, 235, 240, 0.65)';
      ctx.beginPath();
      ctx.ellipse(pp.x - 1.4, pp.y - 1.2 + wingFlutter * 0.3, 1.6, 0.8, -0.4, 0, Math.PI * 2);
      ctx.ellipse(pp.x + 1.4, pp.y - 1.2 - wingFlutter * 0.3, 1.6, 0.8, 0.4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // ANGRY puff
      ctx.fillStyle = pt.color || '#EF4444';
      ctx.beginPath();
      ctx.arc(pp.x, pp.y, Math.max(2.0, pt.radius * 0.85), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  for (const ft of world.floatingTexts) {
    const fp = worldToIso(ft.x, ft.y, 56 + (1 - ft.life / Math.max(0.1, ft.maxLife)) * 22);
    const alpha = Math.max(0, Math.min(1, ft.life / Math.max(0.1, ft.maxLife * 0.45)));
    ctx.save();
    ctx.globalAlpha = alpha;
    drawIsoTextTag(ctx, ft.text, fp.x, fp.y, {
      color: ft.color,
      fontSize: Math.max(11, (ft.size ?? 13) - 1),
    });
    ctx.restore();
  }

  ctx.restore();

  // Screen-space atmospheric lighting, distinct seasonal grading & rich weather layers
  if (world.phase === 'PREP' && world.weather !== 'RAINY' && world.weather !== 'TYPHOON') {
    // Crisp morning harbor dawn light sweeping gently from top-left
    ctx.save();
    const dawnGrad = ctx.createLinearGradient(0, 0, backingWidth * 0.72, backingHeight * 0.85);
    dawnGrad.addColorStop(0, 'rgba(255, 244, 210, 0.13)');
    dawnGrad.addColorStop(0.5, 'rgba(220, 245, 248, 0.045)');
    dawnGrad.addColorStop(1, 'rgba(255, 240, 210, 0)');
    ctx.fillStyle = dawnGrad;
    ctx.fillRect(0, 0, backingWidth, backingHeight);
    ctx.restore();
  } else if (world.phase === 'CLOSING') {
    // Cozy harbor evening twilight vignette leaving warm lantern-lit interior bright!
    ctx.save();
    const twGrad = ctx.createRadialGradient(
      backingWidth * 0.5,
      backingHeight * 0.52,
      backingHeight * 0.24,
      backingWidth * 0.5,
      backingHeight * 0.5,
      Math.max(backingWidth, backingHeight) * 0.78
    );
    twGrad.addColorStop(0, 'rgba(255, 196, 118, 0.06)');
    twGrad.addColorStop(0.58, 'rgba(14, 24, 42, 0.17)');
    twGrad.addColorStop(1, 'rgba(8, 15, 28, 0.36)');
    ctx.fillStyle = twGrad;
    ctx.fillRect(0, 0, backingWidth, backingHeight);
    ctx.restore();
  } else if (
    world.phase === 'PLAYING' &&
    atmo.dayProgress > 0.54 &&
    (world.weather === 'SUNNY' || world.weather === 'HEATWAVE')
  ) {
    // Warm golden-hour dusk sunlight wash sweeping softly from top-right
    const duskT = Math.min(1, (atmo.dayProgress - 0.54) / 0.42);
    ctx.save();
    const duskGrad = ctx.createLinearGradient(backingWidth, 0, backingWidth * 0.15, backingHeight);
    duskGrad.addColorStop(0, `rgba(255, 178, 86, ${(0.16 * duskT).toFixed(3)})`);
    duskGrad.addColorStop(0.55, `rgba(248, 152, 68, ${(0.06 * duskT).toFixed(3)})`);
    duskGrad.addColorStop(1, 'rgba(18, 28, 46, 0.06)');
    ctx.fillStyle = duskGrad;
    ctx.fillRect(0, 0, backingWidth, backingHeight);
    ctx.restore();
  }

  // Vibrant Crimson-Amber Banquet Rush-Hour Bloom (pulses gently during peak dinner/lunch rush)
  if (world.rushHourActive && world.phase === 'PLAYING') {
    const rushPulse = 0.82 + Math.sin(timeSec * 2.8) * 0.18;
    ctx.save();
    const rushGrad = ctx.createRadialGradient(
      backingWidth * 0.5,
      backingHeight * 0.5,
      backingHeight * 0.3,
      backingWidth * 0.5,
      backingHeight * 0.5,
      Math.max(backingWidth, backingHeight) * 0.76
    );
    rushGrad.addColorStop(0, 'rgba(255, 194, 102, 0)');
    rushGrad.addColorStop(0.68, `rgba(235, 114, 48, ${(0.065 * rushPulse).toFixed(3)})`);
    rushGrad.addColorStop(1, `rgba(176, 46, 26, ${(0.145 * rushPulse).toFixed(3)})`);
    ctx.fillStyle = rushGrad;
    ctx.fillRect(0, 0, backingWidth, backingHeight);
    ctx.restore();
  }

  // Festive Holiday Floating Golden Lantern Sparks / Celebratory Confetti Overlay
  if (world.holiday !== 'NONE') {
    ctx.save();
    const isLanternFest = world.holiday === 'MID_AUTUMN' || world.holiday === 'NEW_YEAR_EVE';
    const sparkCount = 22;
    for (let i = 0; i < sparkCount; i++) {
      const layer = i % 2;
      const sx =
        ((i * 223 + Math.sin(timeSec * (0.9 + layer * 0.4) + i * 1.3) * 42 + timeSec * (isLanternFest ? 12 : 24)) %
          (backingWidth + 80)) -
        40;
      const sy = isLanternFest
        ? ((backingHeight + 60 - ((i * 137 + timeSec * (18 + layer * 10)) % (backingHeight + 80))) %
            (backingHeight + 80)) -
          20
        : ((i * 131 + timeSec * (22 + layer * 12)) % (backingHeight + 80)) - 40;
      const shimmer = 0.55 + Math.sin(timeSec * 3.8 + i * 1.9) * 0.4;
      if (isLanternFest) {
        const rad = 2.0 + layer * 1.2;
        const glow = ctx.createRadialGradient(sx, sy, 0.4, sx, sy, rad * 3.2);
        glow.addColorStop(0, `rgba(255, 240, 178, ${(0.82 * shimmer).toFixed(2)})`);
        glow.addColorStop(0.45, `rgba(248, 166, 62, ${(0.34 * shimmer).toFixed(2)})`);
        glow.addColorStop(1, 'rgba(248, 166, 62, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(sx, sy, rad * 3.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(timeSec * (1.8 + layer) + i);
        ctx.fillStyle =
          i % 3 === 0
            ? `rgba(226, 68, 52, ${(0.62 * shimmer).toFixed(2)})`
            : `rgba(252, 211, 77, ${(0.68 * shimmer).toFixed(2)})`;
        ctx.fillRect(-3, -1.6, 6, 3.2);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  // Simulation-Driven Four-Season Visual Layers (Spring sakura petals, Summer heatwave distortion,
  // Autumn falling leaves, Winter snow blanket coverage & snowflakes, plus cross-season sweep!)
  drawSeasonalVisualLayer(ctx, world, timeSec, backingWidth, backingHeight);

  // Intense Storm Weather Effects: Rain & Typhoon (with cloud shadows, lightning fork & rain curtains!)
  if (world.weather === 'RAINY' || world.weather === 'TYPHOON') {
    const isTyphoon = world.weather === 'TYPHOON';
    ctx.save();
    // Atmospheric cool harbor storm grading
    const stormGrad = ctx.createLinearGradient(0, 0, 0, backingHeight);
    stormGrad.addColorStop(0, isTyphoon ? 'rgba(12, 28, 44, 0.25)' : 'rgba(18, 38, 54, 0.14)');
    stormGrad.addColorStop(1, isTyphoon ? 'rgba(16, 36, 52, 0.17)' : 'rgba(20, 42, 58, 0.08)');
    ctx.fillStyle = stormGrad;
    ctx.fillRect(0, 0, backingWidth, backingHeight);

    // Sweeping diagonal storm-cloud shadow bands & distant forked sky flash during TYPHOON
    if (isTyphoon) {
      for (let c = 0; c < 2; c++) {
        const cx = ((timeSec * (85 + c * 35) + c * 420) % (backingWidth + 520)) - 260;
        const cloudBand = ctx.createLinearGradient(cx - 180, 0, cx + 180, backingHeight);
        cloudBand.addColorStop(0, 'rgba(6, 16, 28, 0)');
        cloudBand.addColorStop(0.5, 'rgba(6, 16, 28, 0.11)');
        cloudBand.addColorStop(1, 'rgba(6, 16, 28, 0)');
        ctx.fillStyle = cloudBand;
        ctx.fillRect(0, 0, backingWidth, backingHeight);
      }

      const boltCycle = (timeSec * 0.22) % 1;
      if (boltCycle > 0.94 && boltCycle < 0.985) {
        const flashIntensity = Math.sin(((boltCycle - 0.94) / 0.045) * Math.PI) * 0.16;
        ctx.fillStyle = `rgba(220, 240, 255, ${flashIntensity.toFixed(3)})`;
        ctx.fillRect(0, 0, backingWidth, backingHeight);

        // Subtle distant forked harbor lightning silhouette in top-right sky margin
        const bx = backingWidth * 0.82;
        ctx.strokeStyle = `rgba(232, 246, 255, ${(flashIntensity * 3.8).toFixed(2)})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(bx, 0);
        ctx.lineTo(bx - 18, backingHeight * 0.07);
        ctx.lineTo(bx - 6, backingHeight * 0.13);
        ctx.lineTo(bx - 26, backingHeight * 0.21);
        ctx.stroke();
      }
    }

    // Two-depth rain curtains (distant fine rain + bold wind-driven foreground streaks)
    const drops = isTyphoon ? 136 : 86;
    for (let i = 0; i < drops; i++) {
      const fg = i % 3 === 0;
      const windDx = isTyphoon ? (fg ? -32 : -22) : fg ? -16 : -10;
      const lenY = isTyphoon ? (fg ? 44 : 28) : fg ? 34 : 22;
      const speedX = isTyphoon ? (fg ? 780 : 540) : fg ? 480 : 340;
      const speedY = isTyphoon ? (fg ? 1040 : 760) : fg ? 780 : 580;
      const rx = ((i * 197 + timeSec * speedX) % (backingWidth + 240)) - 120;
      const ry = ((i * 131 + timeSec * speedY) % (backingHeight + 160)) - 80;
      ctx.strokeStyle = isTyphoon
        ? fg
          ? 'rgba(196, 232, 255, 0.44)'
          : 'rgba(164, 212, 248, 0.26)'
        : fg
          ? 'rgba(212, 242, 255, 0.34)'
          : 'rgba(182, 224, 246, 0.20)';
      ctx.lineWidth = fg ? (isTyphoon ? 1.85 : 1.45) : 1.0;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx + windDx, ry + lenY);
      ctx.stroke();
    }

    // Soft coastal rain-mist wisps along lower corners
    for (let m = 0; m < 2; m++) {
      const mx = m === 0 ? backingWidth * 0.16 : backingWidth * 0.84;
      const my = backingHeight * 0.92;
      const mist = ctx.createRadialGradient(mx, my, 12, mx, my, backingWidth * 0.26);
      mist.addColorStop(0, isTyphoon ? 'rgba(182, 224, 245, 0.13)' : 'rgba(182, 224, 245, 0.075)');
      mist.addColorStop(1, 'rgba(182, 224, 245, 0)');
      ctx.fillStyle = mist;
      ctx.fillRect(0, backingHeight * 0.65, backingWidth, backingHeight * 0.35);
    }
    ctx.restore();
  }

  // Graceful Weather Transition Sweep (Season transitions are handled by world.seasonalVisual)
  if (world.phase === 'MAIN_MENU' || world.phase === 'CHARACTER_SELECT') {
    lastTrackedSeason = null;
    lastTrackedWeather = null;
  } else {
    if (lastTrackedSeason !== null && lastTrackedWeather !== null && world.weather !== lastTrackedWeather) {
      atmoSweepStartSec = timeSec;
      atmoSweepKind = 'WEATHER';
      atmoSweepColor =
        world.weather === 'TYPHOON' || world.weather === 'RAINY'
          ? 'rgba(125, 211, 252, 0.22)'
          : world.weather === 'SNOWY'
            ? 'rgba(224, 242, 254, 0.26)'
            : world.weather === 'HEATWAVE'
              ? 'rgba(251, 191, 36, 0.24)'
              : 'rgba(255, 244, 200, 0.18)';
    }
    lastTrackedSeason = world.season;
    lastTrackedWeather = world.weather;

    const sweepAge = timeSec - atmoSweepStartSec;
    const sweepDur = atmoSweepKind === 'SEASON' ? 2.6 : 1.9;
    if (sweepAge >= 0 && sweepAge < sweepDur) {
      const t = sweepAge / sweepDur;
      const alpha = Math.sin(t * Math.PI);
      const bandX = -backingWidth * 0.25 + t * backingWidth * 1.5;
      ctx.save();
      ctx.globalAlpha = alpha * 0.85;
      const swGrad = ctx.createLinearGradient(bandX - 180, 0, bandX + 180, backingHeight * 0.65);
      swGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
      swGrad.addColorStop(0.5, atmoSweepColor);
      swGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = swGrad;
      ctx.fillRect(0, 0, backingWidth, backingHeight);
      ctx.restore();
    }
  }
}
