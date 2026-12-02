import {
  BROTH_CATALOG,
  FRONT_HALL_ZONES,
  getFrontHallEntranceLayout,
  SEAFOOD_CATALOG,
  STATIONS,
} from '../data/gameConfig';
import { BackstageRoomRect } from '../data/policyAndTechConfig';
import { getSpecialStaffDef } from '../data/storyConfig';
import {
  BackstageRoomKind,
  BackstageRoomSlot,
  BuffetZoneId,
  DiningTable,
  FrontFixture,
  GameWorld,
  LogisticsCartEntity,
  ZonePadDef,
} from '../types/game';
import {
  drawIsoCharacter,
  getGuestStyleBySeed,
  getIsoCharacterHeadAnchorZ,
  ISO_CHARACTER_ROLE_SCALE,
  resolveCustomerVisual,
} from './isoCharacterArt';
import { drawIsoTabletopOverlay } from './isoEnvironmentAssets';
import { drawIsoFurnitureSprite, FurnitureSpriteKey } from './isoFurnitureSprites';

const ISO_COS = 0.72;
const ISO_SIN = 0.36;

// Delicate dark sepia architectural ink (ligne claire, matching isoSceneArt.ts)
const INK = '#241A14';
const INK_SOFT = 'rgba(36, 26, 20, 0.5)';

function w2i(wx: number, wy: number, wz = 0): { x: number; y: number } {
  return {
    x: (wx - wy) * ISO_COS,
    y: (wx + wy) * ISO_SIN - wz,
  };
}

function drawPoly(
  ctx: CanvasRenderingContext2D,
  pts: Array<{ x: number; y: number }>,
  fill: string | CanvasGradient,
  stroke?: string,
  lineWidth = 0.95
) {
  if (pts.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

function drawQuad(
  ctx: CanvasRenderingContext2D,
  wx: number,
  wy: number,
  w: number,
  d: number,
  wz: number,
  fill: string,
  stroke?: string,
  lineWidth = 0.9
) {
  drawPoly(
    ctx,
    [
      w2i(wx, wy, wz),
      w2i(wx + w, wy, wz),
      w2i(wx + w, wy + d, wz),
      w2i(wx, wy + d, wz),
    ],
    fill,
    stroke,
    lineWidth
  );
}

function drawBox(
  ctx: CanvasRenderingContext2D,
  wx: number,
  wy: number,
  w: number,
  d: number,
  h: number,
  colors: {
    top: string;
    left: string; // +Y facing (front-left)
    right: string; // +X facing (front-right)
    stroke?: string;
    lineWidth?: number;
  },
  baseZ = 0
) {
  const stroke = colors.stroke ?? INK;
  const lw = colors.lineWidth ?? 0.92;

  const t0 = w2i(wx, wy, baseZ + h);
  const t1 = w2i(wx + w, wy, baseZ + h);
  const t2 = w2i(wx + w, wy + d, baseZ + h);
  const t3 = w2i(wx, wy + d, baseZ + h);

  const b1 = w2i(wx + w, wy, baseZ);
  const b2 = w2i(wx + w, wy + d, baseZ);
  const b3 = w2i(wx, wy + d, baseZ);

  drawPoly(ctx, [t3, t2, b2, b3], colors.left, stroke, lw);
  drawPoly(ctx, [t2, t1, b1, b2], colors.right, stroke, lw);
  drawPoly(ctx, [t0, t1, t2, t3], colors.top, stroke, lw);
}

/** Draw recessed decorative wood/metal panel insets on the +Y (front-left) and +X (front-right) faces of a cabinet */
function drawCabinetPanels(
  ctx: CanvasRenderingContext2D,
  wx: number,
  wy: number,
  w: number,
  d: number,
  baseZ: number,
  h: number,
  opts: {
    leftFill: string;
    rightFill: string;
    colsX?: number;
    colsY?: number;
    drawHandles?: boolean;
  }
) {
  const colsX = opts.colsX ?? Math.max(1, Math.round(w / 46));
  const colsY = opts.colsY ?? Math.max(1, Math.round(d / 46));
  const padZ = Math.min(3.5, h * 0.18);
  const padS = 4;

  // Front-left face (+Y = wy + d)
  const segW = (w - padS * 2) / colsX;
  for (let i = 0; i < colsX; i++) {
    const px = wx + padS + i * segW + 1.5;
    const pw = Math.max(4, segW - 3);
    const p0 = w2i(px, wy + d, baseZ + h - padZ);
    const p1 = w2i(px + pw, wy + d, baseZ + h - padZ);
    const p2 = w2i(px + pw, wy + d, baseZ + padZ);
    const p3 = w2i(px, wy + d, baseZ + padZ);
    drawPoly(ctx, [p0, p1, p2, p3], opts.leftFill, INK_SOFT, 0.72);
    if (opts.drawHandles) {
      const hm = w2i(px + pw * 0.5, wy + d, baseZ + h * 0.55);
      ctx.fillStyle = '#D9B972';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.ellipse(hm.x, hm.y, 2.2, 1.1, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // Front-right face (+X = wx + w)
  const segD = (d - padS * 2) / colsY;
  for (let i = 0; i < colsY; i++) {
    const py = wy + padS + i * segD + 1.5;
    const pd = Math.max(4, segD - 3);
    const p0 = w2i(wx + w, py, baseZ + h - padZ);
    const p1 = w2i(wx + w, py + pd, baseZ + h - padZ);
    const p2 = w2i(wx + w, py + pd, baseZ + padZ);
    const p3 = w2i(wx + w, py, baseZ + padZ);
    drawPoly(ctx, [p0, p1, p2, p3], opts.rightFill, INK_SOFT, 0.72);
    if (opts.drawHandles) {
      const hm = w2i(wx + w, py + pd * 0.5, baseZ + h * 0.55);
      ctx.fillStyle = '#C7A45C';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.ellipse(hm.x, hm.y, 2.2, 1.1, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
}

export function drawIsoTextTag(
  ctx: CanvasRenderingContext2D,
  text: string,
  ix: number,
  iy: number,
  opts?: {
    color?: string;
    bg?: string;
    border?: string;
    fontSize?: number;
  }
) {
  const fs = opts?.fontSize ?? 11;
  ctx.save();
  ctx.font = `700 ${fs}px "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (opts?.bg) {
    const padX = 7;
    const tw = Math.ceil(ctx.measureText(text).width) + padX * 2;
    const th = fs + 7;
    const bx = ix - tw / 2;
    const by = iy - th / 2;
    ctx.fillStyle = opts.bg;
    ctx.beginPath();
    ctx.roundRect(bx, by, tw, th, 4);
    ctx.fill();
    if (opts.border) {
      ctx.strokeStyle = opts.border;
      ctx.lineWidth = 1.05;
      ctx.stroke();
    }
  } else {
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(16, 12, 10, 0.88)';
    ctx.strokeText(text, ix, iy);
  }
  ctx.fillStyle = opts?.color ?? '#FFF6E5';
  ctx.fillText(text, ix, iy);
  ctx.restore();
}

function drawSteamWisps(
  ctx: CanvasRenderingContext2D,
  ix: number,
  iy: number,
  timeSec: number,
  seed: number,
  intensity = 1,
  tint = '255, 250, 240'
) {
  ctx.save();
  const count = Math.max(3, Math.round(4 * intensity));
  // Soft curling calligraphic steam ribbons (烟火气)
  for (let r = 0; r < 2; r++) {
    const rPhase = (timeSec * 0.58 + seed * 0.29 + r * 0.5) % 1;
    const rAlpha = Math.sin(rPhase * Math.PI) * 0.34 * Math.min(1.25, intensity);
    const ox = (r === 0 ? -3.4 : 3.4) + Math.sin(timeSec * 1.9 + seed + r * 2.1) * 1.6;
    const y0 = iy - rPhase * 12;
    const y1 = y0 - 15 * Math.min(1.3, intensity);
    ctx.strokeStyle = `rgba(${tint}, ${rAlpha.toFixed(3)})`;
    ctx.lineWidth = (1.9 + rPhase * 1.6) * Math.min(1.2, intensity);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ix + ox, y0);
    ctx.bezierCurveTo(
      ix + ox - 5.2,
      y0 - 5,
      ix + ox + 5.2,
      y1 + 5,
      ix + ox + Math.sin(timeSec * 2.4 + r) * 3.0,
      y1
    );
    ctx.stroke();
  }
  // Billowing airy watercolor steam puffs
  for (let i = 0; i < count; i++) {
    const phase = (timeSec * 0.68 + seed * 0.37 + i * (1 / count)) % 1;
    const rise = phase * 31 * intensity;
    const sway = Math.sin(timeSec * 2.0 + seed + i * 2.1) * (3.0 + phase * 4.8);
    const alpha = Math.sin(phase * Math.PI) * 0.42;
    const radius = (2.6 + phase * 6.0) * Math.min(1.22, intensity);
    ctx.fillStyle = `rgba(${tint}, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(ix + sway + (i - (count - 1) * 0.5) * 2.6, iy - rise, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPorcelainStack(
  ctx: CanvasRenderingContext2D,
  wx: number,
  wy: number,
  wz: number,
  count: number,
  radius = 5.5
) {
  const base = w2i(wx, wy, wz);
  for (let i = 0; i < count; i++) {
    const y = base.y - i * 2.4;
    ctx.fillStyle = '#FBF9F4';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.ellipse(base.x, y, radius, radius * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(92, 146, 140, 0.55)';
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.ellipse(base.x, y - 0.3, radius * 0.72, radius * 0.34, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
}

// ==========================================
// 1. SLATTED WOODEN CHAIRS & 4-LEG HOTPOT DINING TABLE
// Matches tycoon_v2_assets_sheet bottom-right!
// ==========================================

function drawSlattedWoodenChair(
  ctx: CanvasRenderingContext2D,
  wx: number,
  wy: number,
  w: number,
  d: number,
  backSide: 'NORTH' | 'WEST' | 'EAST' | 'SOUTH'
) {
  const woodTop = '#B68251';
  const woodLeft = '#8C5C33';
  const woodRight = '#6C4422';
  const legSize = 2.6;
  const seatZ = 9.5;
  const seatH = 2.2;
  const backH = 12.0;

  // 4 slender wooden legs
  const legPositions = [
    [wx + 0.8, wy + 0.8],
    [wx + w - legSize - 0.8, wy + 0.8],
    [wx + 0.8, wy + d - legSize - 0.8],
    [wx + w - legSize - 0.8, wy + d - legSize - 0.8],
  ];
  for (const [lx, ly] of legPositions) {
    drawBox(
      ctx,
      lx,
      ly,
      legSize,
      legSize,
      seatZ,
      { top: woodTop, left: woodLeft, right: woodRight, lineWidth: 0.75 },
      0
    );
  }

  // Seat cushion frame
  drawBox(
    ctx,
    wx,
    wy,
    w,
    d,
    seatH,
    { top: '#C49260', left: woodLeft, right: woodRight, lineWidth: 0.82 },
    seatZ
  );

  // Slatted vertical backrest (2 corner stiles + top rail + 3 visible vertical slats!)
  const backBase = seatZ + seatH;
  const slatThickness = 2.2;
  if (backSide === 'NORTH' || backSide === 'SOUTH') {
    const by = backSide === 'NORTH' ? wy : wy + d - slatThickness;
    // Left & right vertical stiles
    drawBox(ctx, wx, by, 2.3, slatThickness, backH, { top: woodTop, left: woodLeft, right: woodRight, lineWidth: 0.72 }, backBase);
    drawBox(ctx, wx + w - 2.3, by, 2.3, slatThickness, backH, { top: woodTop, left: woodLeft, right: woodRight, lineWidth: 0.72 }, backBase);
    // 3 interior vertical wooden slats
    const innerSpan = w - 6.6;
    for (let i = 0; i < 3; i++) {
      const sx = wx + 3.3 + (i + 0.5) * (innerSpan / 3) - 0.9;
      drawBox(ctx, sx, by + 0.2, 1.8, slatThickness - 0.4, backH - 2.0, { top: '#A87344', left: '#85562E', right: '#663E1E', lineWidth: 0.6 }, backBase);
    }
    // Top horizontal rail
    drawBox(ctx, wx, by, w, slatThickness, 2.5, { top: '#C49260', left: woodLeft, right: woodRight, lineWidth: 0.78 }, backBase + backH - 2.5);
  } else {
    const bx = backSide === 'WEST' ? wx : wx + w - slatThickness;
    drawBox(ctx, bx, wy, slatThickness, 2.3, backH, { top: woodTop, left: woodLeft, right: woodRight, lineWidth: 0.72 }, backBase);
    drawBox(ctx, bx, wy + d - 2.3, slatThickness, 2.3, backH, { top: woodTop, left: woodLeft, right: woodRight, lineWidth: 0.72 }, backBase);
    const innerSpan = d - 6.6;
    for (let i = 0; i < 3; i++) {
      const sy = wy + 3.3 + (i + 0.5) * (innerSpan / 3) - 0.9;
      drawBox(ctx, bx + 0.2, sy, slatThickness - 0.4, 1.8, backH - 2.0, { top: '#A87344', left: '#85562E', right: '#663E1E', lineWidth: 0.6 }, backBase);
    }
    drawBox(ctx, bx, wy, slatThickness, d, 2.5, { top: '#C49260', left: woodLeft, right: woodRight, lineWidth: 0.78 }, backBase + backH - 2.5);
  }
}

export function drawIsoHotpotTable(
  ctx: CanvasRenderingContext2D,
  table: DiningTable,
  world: GameWorld,
  timeSec: number,
  isHovered: boolean
) {
  const half = 28;
  const wx = table.x - half;
  const wy = table.y - half;
  const size = half * 2;

  // Soft ambient architectural contact shadow beneath table + chairs
  drawQuad(ctx, wx - 4, wy - 2, size + 10, size + 10, 0.1, 'rgba(22, 15, 10, 0.20)');

  // Back 2 slatted wooden chairs (North & West)
  drawSlattedWoodenChair(ctx, wx + 17, wy - 14, 22, 13, 'NORTH');
  drawSlattedWoodenChair(ctx, wx - 14, wy + 17, 13, 22, 'WEST');

  // Seated back diners (rendered behind table rim, looking inward toward hotpot!)
  const guest = table.customer;
  const guestBaseSeed = `${guest?.id ?? 't'}_${table.id}`;
  const seatAnimState = table.status === 'DINING' ? 'DINING_EAT' : 'DINING_WAIT';
  if (guest) {
    const leadVis = resolveCustomerVisual(guest, guestBaseSeed);
    const patienceRatio = Math.max(0, Math.min(1, guest.patience / Math.max(1, guest.maxPatience)));

    drawIsoCharacter(ctx, {
      wx: table.x - 1,
      wy: table.y - 33,
      archetype: leadVis.archetype,
      bodyColor: leadVis.bodyColor,
      trimColor: leadVis.trimColor,
      pantsColor: leadVis.pantsColor,
      hairColor: leadVis.hairColor,
      hairStyle: leadVis.hairStyle,
      isVip: guest.isVip,
      seated: true,
      facing: 'SW',
      seatFacing: 'SW',
      animState: seatAnimState,
      animTime: timeSec + table.id * 0.73,
      patienceRatio,
      scale: ISO_CHARACTER_ROLE_SCALE.SEATED_GUEST,
    });

    if (guest.size >= 2) {
      const p2 = getGuestStyleBySeed(guestBaseSeed + 3);
      drawIsoCharacter(ctx, {
        wx: table.x - 33,
        wy: table.y + 1,
        archetype: p2.archetype,
        bodyColor: p2.body,
        trimColor: p2.trim,
        pantsColor: p2.pants,
        hairColor: p2.hair,
        hairStyle: p2.hairStyle,
        seated: true,
        facing: 'SE',
        seatFacing: 'SE',
        animState: seatAnimState,
        animTime: timeSec + table.id * 0.73 + 1.15,
        patienceRatio,
        scale: ISO_CHARACTER_ROLE_SCALE.SEATED_GUEST,
      });
    }
  }

  // Unified hand-drawn Cantonese cedar & dark-bronze induction Hotpot Dining Table sprite
  const drewTableSprite = drawIsoFurnitureSprite(ctx, 'HOTPOT_TABLE', {
    topPt: w2i(wx, wy, 0),
    rightPt: w2i(wx + size, wy, 0),
    bottomPt: w2i(wx + size, wy + size, 0),
    leftPt: w2i(wx, wy + size, 0),
    isHovered,
  });

  if (!drewTableSprite) {
    // 4 slender wooden table corner legs + recessed apron rails fallback while decoding
    const legW = 4.2;
    const legH = 16.5;
    const legWood = { top: '#8B5C34', left: '#6F4624', right: '#543318', lineWidth: 0.8 };
    drawBox(ctx, wx + 3, wy + 3, legW, legW, legH, legWood, 0);
    drawBox(ctx, wx + size - legW - 3, wy + 3, legW, legW, legH, legWood, 0);
    drawBox(ctx, wx + 3, wy + size - legW - 3, legW, legW, legH, legWood, 0);
    drawBox(ctx, wx + size - legW - 3, wy + size - legW - 3, legW, legW, legH, legWood, 0);

    drawBox(
      ctx,
      wx + 5,
      wy + 5,
      size - 10,
      size - 10,
      4.2,
      { top: '#7E522D', left: '#6F4523', right: '#523217', lineWidth: 0.78 },
      12.5
    );

    const topTint = isHovered
      ? '#E3BA7D'
      : table.status === 'READY'
        ? '#CCA06B'
        : table.status === 'DIRTY'
          ? '#AA8258'
          : '#C49560';

    drawBox(
      ctx,
      wx,
      wy,
      size,
      size,
      4.2,
      {
        top: topTint,
        left: '#9A693C',
        right: '#764C28',
        stroke: isHovered ? '#FDE047' : INK,
        lineWidth: isHovered ? 1.85 : 0.98,
      },
      16.5
    );

    drawQuad(ctx, wx + 3.5, wy + 3.5, size - 7, size - 7, 20.8, 'rgba(255,244,224,0.08)', 'rgba(84, 51, 24, 0.45)', 0.7);
    drawQuad(ctx, table.x - 14.5, table.y - 14.5, 29, 29, 20.9, '#3A2A22', '#A87D42', 0.85);
    drawQuad(ctx, table.x - 11.5, table.y - 11.5, 23, 23, 21.0, '#2A201B', '#735733', 0.65);
  }

  const topCenter = w2i(table.x, table.y, 21.5);

  if (
    table.status === 'READY' ||
    table.status === 'ORDERING_BROTH' ||
    table.status === 'PREPPING_BROTH' ||
    table.status === 'WAITING_BROTH'
  ) {
    // 4 neat celadon-rimmed porcelain bowls + crimson folded cloth napkins + bamboo chopsticks
    const settings = [
      { dx: -17, dy: -17 },
      { dx: 17, dy: -17 },
      { dx: -17, dy: 17 },
      { dx: 17, dy: 17 },
    ];
    for (const st of settings) {
      const dp = w2i(table.x + st.dx, table.y + st.dy, 21.1);
      // Folded vintage burgundy napkin diamond tucked beside bowl
      ctx.fillStyle = '#8F2D27';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.55;
      ctx.beginPath();
      ctx.ellipse(dp.x - 3.6, dp.y + 1.2, 2.5, 1.3, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FAF7F0';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.72;
      ctx.beginPath();
      ctx.ellipse(dp.x, dp.y, 4.0, 2.15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#6EA59C';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.ellipse(dp.x, dp.y - 0.2, 2.75, 1.32, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Tiny chopstick pair resting neatly beside bowl
      ctx.strokeStyle = '#684122';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(dp.x + 3.4, dp.y - 1.5);
      ctx.lineTo(dp.x + 7.4, dp.y + 0.6);
      ctx.moveTo(dp.x + 3.8, dp.y - 0.9);
      ctx.lineTo(dp.x + 7.6, dp.y + 1.1);
      ctx.stroke();
    }

    // Center celadon teapot when table is clean & awaiting guests, or glowing induction burner when waiting/prepping broth
    if (
      table.status === 'ORDERING_BROTH' ||
      table.status === 'PREPPING_BROTH' ||
      table.status === 'WAITING_BROTH'
    ) {
      const pulse = 0.75 + Math.sin(timeSec * 5.2 + table.id) * 0.25;
      ctx.save();
      ctx.strokeStyle = `rgba(251, 146, 60, ${(0.72 * pulse).toFixed(2)})`;
      ctx.lineWidth = 1.45;
      ctx.beginPath();
      ctx.ellipse(topCenter.x, topCenter.y + 0.4, 9.5, 4.9, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.save();
      ctx.fillStyle = '#7DBAB0';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.ellipse(topCenter.x, topCenter.y + 0.5, 4.1, 2.7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#B7E1DA';
      ctx.beginPath();
      ctx.ellipse(topCenter.x, topCenter.y - 1.3, 2.3, 1.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  } else if (table.status === 'DIRTY') {
    const drewDirtyOverlay = drawIsoTabletopOverlay(ctx, 'TABLE_DIRTY_DISHES', {
      centerX: topCenter.x,
      centerY: topCenter.y - 1.5,
      maxWidth: 54,
      maxHeight: 38,
    });

    if (!drewDirtyOverlay) {
      const messPts = [
        { dx: -13, dy: -9, c: '#C6BEB1', r: 4.0 },
        { dx: 13, dy: 6, c: '#B7AEA0', r: 3.8 },
        { dx: -5, dy: 14, c: '#C87654', r: 3.5 },
        { dx: 11, dy: -12, c: '#C2B9AC', r: 3.6 },
      ];
      for (const m of messPts) {
        const mp = w2i(table.x + m.dx, table.y + m.dy, 21.1);
        ctx.fillStyle = m.c;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 0.72;
        ctx.beginPath();
        ctx.ellipse(mp.x, mp.y, m.r, m.r * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Subtle faint cooling wisp + tiny orbiting mess indicator flies
    drawSteamWisps(ctx, topCenter.x, topCenter.y - 6, timeSec * 0.45, table.id * 2.1, 0.42, '214, 206, 194');
    ctx.save();
    for (let f = 0; f < 2; f++) {
      const ang = timeSec * 4.2 + table.id * 1.7 + f * Math.PI;
      const fx = topCenter.x + Math.cos(ang) * (8 + f * 3);
      const fy = topCenter.y - 11 + Math.sin(ang * 1.7) * 3.5;
      ctx.fillStyle = '#2B221D';
      ctx.beginPath();
      ctx.arc(fx, fy, 1.15, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

  } else if (table.status === 'NEEDS_TABLEWARE') {
    // Compact visual dot indicator for missing tableware (no text box)
    ctx.save();
    ctx.fillStyle = 'rgba(74, 222, 128, 0.9)';
    ctx.strokeStyle = '#14532D';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(topCenter.x, topCenter.y - 18, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Gleaming Hand-Painted Copper Yin-Yang Hotpot Feast + Live Simmering Bubbles & Steam when DINING
  if (table.status === 'DINING') {
    const brothDef = BROTH_CATALOG.find((b) => b.id === table.customer?.brothId);
    const potC = w2i(table.x, table.y, 22.8);

    // Warm induction-hearth amber glow halo radiating softly onto the cedar tabletop
    const hearthPulse = 0.85 + Math.sin(timeSec * 4.5 + table.id * 1.3) * 0.15;
    const hearthGrad = ctx.createRadialGradient(potC.x, potC.y + 2, 2, potC.x, potC.y + 2, 26);
    hearthGrad.addColorStop(0, `rgba(255, 168, 62, ${(0.34 * hearthPulse).toFixed(2)})`);
    hearthGrad.addColorStop(0.55, `rgba(245, 130, 40, ${(0.14 * hearthPulse).toFixed(2)})`);
    hearthGrad.addColorStop(1, 'rgba(245, 130, 40, 0)');
    ctx.fillStyle = hearthGrad;
    ctx.beginPath();
    ctx.ellipse(potC.x, potC.y + 2.2, 26, 14.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Hand-painted isometric Yuanyang hotpot + seafood prawns, wagyu rolls & greens tabletop feast overlay!
    const drewFeastOverlay = drawIsoTabletopOverlay(ctx, 'TABLE_FEAST_YUANYANG', {
      centerX: potC.x,
      centerY: potC.y + 0.5,
      maxWidth: 58,
      maxHeight: 42,
    });

    if (drewFeastOverlay) {
      // Subtle broth-type color glaze over the pot center so distinct ordered broths shine warmly
      if (brothDef?.color) {
        ctx.save();
        ctx.globalAlpha = 0.24;
        ctx.fillStyle = brothDef.color;
        ctx.beginPath();
        ctx.ellipse(potC.x - 1, potC.y - 1.5, 9.5, 4.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else {
      // Crisp procedural fallback while feast overlay decodes
      drawQuad(ctx, table.x - 24, table.y + 8, 12, 15, 21.1, '#EFEBE1', INK, 0.65);
      drawQuad(ctx, table.x - 22, table.y + 10, 8, 11, 21.3, '#6EA052');
      drawQuad(ctx, table.x + 12, table.y - 23, 12, 15, 21.1, '#EFEBE1', INK, 0.65);
      drawQuad(ctx, table.x + 14, table.y - 21, 8, 11, 21.3, '#CF6A55');

      ctx.fillStyle = '#B57230';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.95;
      ctx.beginPath();
      ctx.ellipse(potC.x, potC.y + 1.8, 11.8, 6.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#E2AA5A';
      ctx.beginPath();
      ctx.ellipse(potC.x, potC.y - 1.1, 11.4, 6.0, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = brothDef?.color ?? '#C83724';
      ctx.beginPath();
      ctx.ellipse(potC.x, potC.y - 1.1, 9.4, 4.7, 0, Math.PI * 0.5, Math.PI * 1.5);
      ctx.fill();

      ctx.fillStyle = '#ECC163';
      ctx.beginPath();
      ctx.ellipse(potC.x, potC.y - 1.1, 9.4, 4.7, 0, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.fill();
    }

    // Lively rolling simmering broth bubbles & appetizing shimmer glints directly atop the bubbling soup
    const bPhase1 = (timeSec * 2.5 + table.id * 0.7) % 1;
    const bPhase2 = (timeSec * 2.2 + table.id * 1.1 + 0.5) % 1;
    const bPhase3 = (timeSec * 2.9 + table.id * 0.4 + 0.25) % 1;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 248, 226, 0.9)';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.arc(potC.x - 4.0, potC.y - 2.0 - bPhase1 * 1.0, 0.75 + bPhase1 * 1.35, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(potC.x + 3.8, potC.y - 1.2 - bPhase2 * 1.0, 0.7 + bPhase2 * 1.25, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 248, 224, 0.92)';
    ctx.beginPath();
    ctx.arc(potC.x - 2.2, potC.y - 0.3 - bPhase3 * 0.7, 1.0, 0, Math.PI * 2);
    ctx.arc(potC.x + 2.4, potC.y - 2.5 - bPhase1 * 0.7, 0.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Rich rising curling watercolor steam plumes ("烟火气" centerpiece!)
    drawSteamWisps(ctx, potC.x, potC.y - 7, timeSec, table.id * 1.7, 1.3);

    // Subtle appetizing warm broth aroma sparkles on lively dining tables
    if (table.status === 'DINING' && guest && (guest.isVip || guest.patience / Math.max(1, guest.maxPatience) > 0.6)) {
      const spPhase = (timeSec * 0.85 + table.id * 0.47) % 1;
      const spAlpha = Math.sin(spPhase * Math.PI) * 0.85;
      const sx = potC.x + Math.sin(timeSec * 2.2 + table.id) * 6;
      const sy = potC.y - 10 - spPhase * 16;
      ctx.save();
      ctx.fillStyle = `rgba(254, 232, 146, ${spAlpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, 1.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  const seatedPatienceRatio = guest ? Math.max(0, Math.min(1, guest.patience / Math.max(1, guest.maxPatience))) : undefined;

  // Front seated guests (size >= 3 & >= 4, back 3/4 view facing inward toward pot!)
  if (guest && guest.size >= 3) {
    const p3 = getGuestStyleBySeed(guestBaseSeed + 5);
    drawIsoCharacter(ctx, {
      wx: table.x + 32,
      wy: table.y + 2,
      archetype: p3.archetype,
      bodyColor: p3.body,
      trimColor: p3.trim,
      pantsColor: p3.pants,
      hairColor: p3.hair,
      hairStyle: p3.hairStyle,
      seated: true,
      facing: 'NW',
      seatFacing: 'NW',
      animState: seatAnimState,
      animTime: timeSec + table.id * 0.73 + 2.3,
      patienceRatio: seatedPatienceRatio,
      scale: ISO_CHARACTER_ROLE_SCALE.SEATED_GUEST,
    });
  }
  if (guest && guest.size >= 4) {
    const p4 = getGuestStyleBySeed(guestBaseSeed + 9);
    drawIsoCharacter(ctx, {
      wx: table.x + 2,
      wy: table.y + 32,
      archetype: p4.archetype,
      bodyColor: p4.body,
      trimColor: p4.trim,
      pantsColor: p4.pants,
      hairColor: p4.hair,
      hairStyle: p4.hairStyle,
      seated: true,
      facing: 'NE',
      seatFacing: 'NE',
      animState: seatAnimState,
      animTime: timeSec + table.id * 0.73 + 3.45,
      patienceRatio: seatedPatienceRatio,
      scale: ISO_CHARACTER_ROLE_SCALE.SEATED_GUEST,
    });
  }

  drawSlattedWoodenChair(ctx, wx + size + 1, wy + 17, 13, 22, 'EAST');
  drawSlattedWoodenChair(ctx, wx + 17, wy + size + 1, 22, 13, 'SOUTH');

  // Waiting-for-broth badge, special guest tag, patience bar & speech bubble
  if (guest) {
    const ratio = Math.max(0, Math.min(1, guest.patience / Math.max(1, guest.maxPatience)));
    const barW = 36;
    const bx = topCenter.x - barW / 2;
    const by = topCenter.y - 49;

    if (table.status === 'ORDERING_BROTH' || table.status === 'WAITING_BROTH') {
      const pulse = 0.72 + Math.sin(timeSec * 5.2 + table.id) * 0.28;
      ctx.save();
      ctx.fillStyle = table.status === 'ORDERING_BROTH' ? '#F59E0B' : '#EA580C';
      ctx.globalAlpha = pulse;
      ctx.beginPath();
      ctx.arc(topCenter.x, by - 8, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.restore();
    } else if (table.status === 'PREPPING_BROTH') {
      const ord = world.build?.brothPrepOrders.find((o) => o.tableId === table.id);
      const total = Math.max(0.5, ord?.prepTotal ?? 2);
      const prog = ord ? Math.max(0, Math.min(1, 1 - ord.prepRemaining / total)) : 0.4;
      ctx.fillStyle = 'rgba(12, 34, 52, 0.88)';
      ctx.fillRect(bx - 1, by - 9, barW + 2, 4.5);
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(bx, by - 8, barW * prog, 2.5);
    }

    if (guest.displayName) {
      drawIsoTextTag(ctx, `★ ${guest.displayName}`, topCenter.x, by - 16, {
        color: '#FDE68A',
        bg: 'rgba(42, 22, 14, 0.92)',
        border: '#E8C97A',
        fontSize: 10,
      });
    }

    ctx.fillStyle = 'rgba(20, 12, 8, 0.85)';
    ctx.fillRect(bx - 1, by - 1, barW + 2, 5.2);
    ctx.fillStyle =
      table.status === 'DINING'
        ? '#38BDF8'
        : ratio > 0.5
          ? '#4ADE80'
          : ratio > 0.25
            ? '#FBBF24'
            : '#EF4444';
    const fillRatio =
      table.status === 'DINING'
        ? Math.max(0, Math.min(1, guest.dineProgress))
        : ratio;
    ctx.fillRect(bx, by, barW * fillRatio, 3.2);
  }
}

// ==========================================
// 2. SIGNATURE RECEPTION CONCIERGE DESK
// ==========================================

export function drawIsoReceptionDesk(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  isHovered: boolean
) {
  const entrance = getFrontHallEntranceLayout(world.shopLevel);
  const rec = entrance.reception;
  const wx = rec.x - rec.w * 0.5;
  const wy = rec.y - rec.h * 0.5;
  const w = rec.w;
  const d = rec.h;

  // Standalone Cantonese-harbor mahogany & brass Reception Desk isometric sprite (fitted contact shadow rendered by sprite)
  const drewSprite = drawIsoFurnitureSprite(ctx, 'RECEPTION', {
    topPt: w2i(wx, wy, 0),
    rightPt: w2i(wx + w, wy, 0),
    bottomPt: w2i(wx + w, wy + d, 0),
    leftPt: w2i(wx, wy + d, 0),
    flipX: true,
    isHovered,
  });

  if (!drewSprite) {
    // Crisp procedural fallback while image decodes
    drawBox(ctx, wx, wy, w, d, 25, {
      top: isHovered ? '#D8A96B' : '#BA8752',
      left: '#8C5B32',
      right: '#684122',
      stroke: isHovered ? '#FDE047' : INK,
      lineWidth: isHovered ? 1.85 : 0.98,
    });
    drawCabinetPanels(ctx, wx, wy, w, d, 1, 22, {
      leftFill: '#784D28',
      rightFill: '#58361B',
      colsX: 2,
      colsY: 1,
      drawHandles: false,
    });
    drawBox(
      ctx,
      wx - 2,
      wy - 2,
      w + 4,
      d + 4,
      3.4,
      {
        top: isHovered ? '#E6BD7F' : '#CFA06A',
        left: '#9B6B3E',
        right: '#764E29',
        stroke: isHovered ? '#FDE047' : INK,
        lineWidth: 0.95,
      },
      25
    );
  }

  // Subtle warm tabletop lantern halo on reception desk corner
  const lampP = w2i(rec.x - w * 0.28, rec.y - d * 0.12, 34);
  const lampGrad = ctx.createRadialGradient(lampP.x, lampP.y, 1, lampP.x, lampP.y, 16);
  lampGrad.addColorStop(0, 'rgba(255, 226, 146, 0.35)');
  lampGrad.addColorStop(1, 'rgba(255, 226, 146, 0)');
  ctx.fillStyle = lampGrad;
  ctx.beginPath();
  ctx.arc(lampP.x, lampP.y, 16, 0, Math.PI * 2);
  ctx.fill();

  // Clean reception desk without floating text plaque
}

// ==========================================
// 3. TIERED TURQUOISE LIVE SEAFOOD AQUARIUMS
// Matches tycoon_v2_assets_sheet bottom-left!
// ==========================================

export function drawIsoTieredAquarium(
  ctx: CanvasRenderingContext2D,
  wx: number,
  wy: number,
  w: number,
  d: number,
  timeSec: number,
  tiers = 2,
  isHovered = false
) {
  const isVert = d > w;
  const drewAqSprite = drawIsoFurnitureSprite(ctx, 'LIVE_AQUARIUM', {
    topPt: w2i(wx, wy, 0),
    rightPt: w2i(wx + w, wy, 0),
    bottomPt: w2i(wx + w, wy + d, 0),
    leftPt: w2i(wx, wy + d, 0),
    flipX: !isVert,
    isHovered,
  });

  if (!drewAqSprite) {
    // Procedural fallback while image decodes
    drawBox(ctx, wx, wy, w, d, 14, {
      top: '#A67247',
      left: '#7F522E',
      right: '#5F3B1F',
      stroke: isHovered ? '#FDE047' : INK,
      lineWidth: isHovered ? 1.8 : 0.95,
    });
    for (let t = 0; t < tiers; t++) {
      const zBase = 14 + t * 20;
      const insetX = isVert ? t * 2 : t * 4;
      const insetY = isVert ? t * 4 : t * 2;
      const tw = Math.max(24, w - insetX * 2);
      const td = Math.max(24, d - insetY * 2);
      drawBox(
        ctx,
        wx + insetX,
        wy + (t === 1 ? 0 : insetY),
        tw,
        td,
        18,
        {
          top: 'rgba(178, 240, 236, 0.84)',
          left: 'rgba(92, 194, 194, 0.82)',
          right: 'rgba(58, 158, 162, 0.86)',
          stroke: '#20565B',
          lineWidth: 0.95,
        },
        zBase
      );
    }
  }

  // Live animated turquoise underwater shimmer, darting fish glints & dual-stream aerator bubbles
  const center = w2i(wx + w * 0.5, wy + d * 0.5, 24);
  const caustShift = Math.sin(timeSec * 2.2 + wx * 0.03) * 5.5;
  ctx.save();
  // Shimmering caustic light ripples across upper & lower tank tiers
  ctx.strokeStyle = 'rgba(222, 255, 252, 0.48)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.ellipse(center.x + caustShift * 0.5, center.y - 8, Math.min(22, w * 0.17), 3.1, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(186, 248, 244, 0.36)';
  ctx.beginPath();
  ctx.ellipse(center.x - caustShift * 0.4, center.y + 3, Math.min(18, w * 0.14), 2.4, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle swimming koi/red-snapper glint silhouettes inside tank water
  for (let f = 0; f < 2; f++) {
    const swim = Math.sin(timeSec * (1.2 + f * 0.4) + f * 3.1 + wx * 0.02);
    const fx = center.x + swim * 14;
    const fy = center.y - (f === 0 ? 5 : -2) + Math.cos(timeSec * 2.4 + f) * 1.4;
    ctx.fillStyle = f === 0 ? 'rgba(255, 146, 98, 0.68)' : 'rgba(220, 248, 255, 0.65)';
    ctx.beginPath();
    ctx.ellipse(fx, fy, 3.1, 1.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Rising sparkling air-stone bubble columns
  for (let b = 0; b < 9; b++) {
    const bOff = (timeSec * (15 + (b % 3) * 3.5) + b * 3.3) % 21;
    const bxOff = -20 + b * 5.0 + Math.sin(timeSec * 3.5 + b * 1.9) * 1.6;
    const br = 0.75 + (b % 3) * 0.32;
    const bAlpha = Math.sin((bOff / 21) * Math.PI) * 0.88;
    ctx.fillStyle = `rgba(240, 255, 255, ${bAlpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(center.x + bxOff, center.y + 7 - bOff, br, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ==========================================
// 4. ALL 7 BUFFET ZONE PADS (HORIZONTAL & VERTICAL)
// ==========================================

export function drawIsoZonePad(
  ctx: CanvasRenderingContext2D,
  pad: ZonePadDef,
  zoneId: BuffetZoneId | null,
  world: GameWorld,
  timeSec: number,
  isHovered: boolean,
  padStatus: 'PURCHASED' | 'BUYABLE' | 'BUILDING' = 'PURCHASED',
  buildingDays: number | null = null
) {
  const isVert = pad.orientation === 'VERTICAL';

  // Empty / Buyable / Under-Construction floor blueprint pad
  if (!zoneId) {
    const isBuyable = padStatus === 'BUYABLE';
    const isBuilding = padStatus === 'BUILDING';

    const outerFill = isBuilding
      ? isHovered
        ? 'rgba(56, 189, 248, 0.28)'
        : 'rgba(18, 46, 58, 0.42)'
      : isBuyable
        ? isHovered
          ? 'rgba(96, 165, 250, 0.24)'
          : 'rgba(20, 30, 44, 0.36)'
        : isHovered
          ? 'rgba(232, 201, 122, 0.28)'
          : 'rgba(26, 20, 15, 0.34)';

    const outerStroke = isBuilding
      ? isHovered
        ? '#7DD3FC'
        : '#38BDF8'
      : isBuyable
        ? isHovered
          ? '#93C5FD'
          : '#60A5FA'
        : isHovered
          ? '#FDE047'
          : '#D6AF66';

    const innerStroke = isBuilding
      ? 'rgba(125, 211, 252, 0.62)'
      : isBuyable
        ? 'rgba(147, 197, 253, 0.55)'
        : 'rgba(232, 201, 122, 0.52)';

    drawQuad(
      ctx,
      pad.x,
      pad.y,
      pad.w,
      pad.h,
      0.8,
      outerFill,
      outerStroke,
      isHovered ? 2.1 : 1.25
    );
    drawQuad(
      ctx,
      pad.x + 8,
      pad.y + 8,
      pad.w - 16,
      pad.h - 16,
      1.0,
      isBuilding
        ? 'rgba(56, 189, 248, 0.14)'
        : isBuyable
          ? 'rgba(96, 165, 250, 0.08)'
          : isHovered
            ? 'rgba(253, 224, 71, 0.14)'
            : 'rgba(214, 175, 102, 0.08)',
      innerStroke,
      0.85
    );

    const p0 = w2i(pad.x + 12, pad.y + 12, 1.2);
    const p1 = w2i(pad.x + pad.w - 12, pad.y + pad.h - 12, 1.2);
    const p2 = w2i(pad.x + pad.w - 12, pad.y + 12, 1.2);
    const p3 = w2i(pad.x + 12, pad.y + pad.h - 12, 1.2);
    ctx.save();
    ctx.strokeStyle = isBuilding
      ? 'rgba(125, 211, 252, 0.6)'
      : isBuyable
        ? 'rgba(147, 197, 253, 0.45)'
        : isHovered
          ? 'rgba(253, 224, 71, 0.72)'
          : 'rgba(232, 201, 122, 0.35)';
    ctx.lineWidth = 0.95;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.moveTo(p2.x, p2.y);
    ctx.lineTo(p3.x, p3.y);
    ctx.stroke();
    ctx.restore();

    // No text label on buildable empty stall pad (clean visual pad only)
    return;
  }

  const zMeta = FRONT_HALL_ZONES[zoneId];
  const slots = world.buffetSlots.filter((s) => {
    const def = SEAFOOD_CATALOG.find((item) => item.id === s.itemId);
    return def?.zone === zoneId;
  });

  const labelPos = w2i(pad.x + pad.w * 0.5, pad.y + pad.h * 0.5, 44);

  const padFoot = {
    topPt: w2i(pad.x, pad.y, 0),
    rightPt: w2i(pad.x + pad.w, pad.y, 0),
    bottomPt: w2i(pad.x + pad.w, pad.y + pad.h, 0),
    leftPt: w2i(pad.x, pad.y + pad.h, 0),
  };

  if (zoneId === 'live_seafood') {
    drawQuad(ctx, pad.x + 3, pad.y + 4, pad.w - 2, pad.h - 2, 0.15, 'rgba(18, 12, 8, 0.2)');
    drawIsoTieredAquarium(ctx, pad.x + 2, pad.y + 2, pad.w - 4, pad.h - 4, timeSec, 2, isHovered);
  } else if (zoneId === 'ice_seafood') {
    const drewIceSprite = drawIsoFurnitureSprite(ctx, 'ICE_BUFFET', {
      ...padFoot,
      flipX: !isVert,
      isHovered,
    });

    if (!drewIceSprite) {
      drawBox(ctx, pad.x, pad.y, pad.w, pad.h, 22, {
        top: '#CEDCE0',
        left: '#6EA39E',
        right: '#4E827E',
        stroke: isHovered ? '#FDE047' : INK,
        lineWidth: isHovered ? 1.85 : 0.95,
      });
    }

    // Animated crystalline crushed-ice sparkles + cool dry-ice chill mist
    for (let k = 0; k < 5; k++) {
      const glint = Math.max(0, Math.sin(timeSec * 3.1 + k * 1.9 + pad.x * 0.02));
      if (glint > 0.35) {
        const gx = pad.x + 14 + ((k * 37) % Math.max(20, pad.w - 28));
        const gy = pad.y + 10 + ((k * 23) % Math.max(16, pad.h - 20));
        const gp = w2i(gx, gy, 24);
        const s = (glint - 0.3) * 3.2;
        ctx.strokeStyle = `rgba(242, 254, 255, ${(glint * 0.92).toFixed(2)})`;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(gp.x - s, gp.y);
        ctx.lineTo(gp.x + s, gp.y);
        ctx.moveTo(gp.x, gp.y - s);
        ctx.lineTo(gp.x, gp.y + s);
        ctx.stroke();
      }
    }
    const chillA = w2i(pad.x + pad.w * 0.32, pad.y + pad.h * 0.5, 24);
    const chillB = w2i(pad.x + pad.w * 0.68, pad.y + pad.h * 0.5, 24);
    drawSteamWisps(ctx, chillA.x, chillA.y, timeSec * 0.65, 2.2, 0.58, '208, 246, 255');
    drawSteamWisps(ctx, chillB.x, chillB.y, timeSec * 0.65 + 2.4, 5.1, 0.52, '208, 246, 255');
    // Low cascading dry-ice chill mist spilling gently off the ice-bed counter edge
    ctx.save();
    for (let m = 0; m < 3; m++) {
      const mt = (timeSec * 0.38 + m * 0.33) % 1;
      const mp = w2i(pad.x + pad.w * (0.24 + m * 0.26), pad.y + pad.h * 0.82, 18 - mt * 6);
      const ma = Math.sin(mt * Math.PI) * 0.24;
      ctx.fillStyle = `rgba(218, 248, 255, ${ma.toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(mp.x + Math.sin(timeSec + m) * 4, mp.y + mt * 4, 11 + mt * 7, 4.5 + mt * 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (zoneId === 'teppan_bbq') {
    const drewTeppanSprite = drawIsoFurnitureSprite(ctx, 'TEPPAN_BBQ', {
      ...padFoot,
      flipX: !isVert,
      isHovered,
    });

    if (!drewTeppanSprite) {
      drawBox(ctx, pad.x, pad.y, pad.w, pad.h, 21, {
        top: '#B57F4E',
        left: '#8A5B34',
        right: '#674122',
        stroke: isHovered ? '#FDE047' : INK,
        lineWidth: isHovered ? 1.85 : 0.95,
      });
    }

    // Live sizzling teppan ember glow, crackling arcing oil sparks & aromatic wok-hei smoke curls
    const emberPulse = 0.72 + Math.sin(timeSec * 4.6 + pad.x * 0.05) * 0.24;
    const glowCenter = w2i(pad.x + pad.w * 0.5, pad.y + pad.h * 0.5, 24);
    const emberGrad = ctx.createRadialGradient(glowCenter.x, glowCenter.y, 3, glowCenter.x, glowCenter.y, 36);
    emberGrad.addColorStop(0, `rgba(255, 132, 36, ${(0.3 * emberPulse).toFixed(2)})`);
    emberGrad.addColorStop(0.55, `rgba(255, 92, 24, ${(0.12 * emberPulse).toFixed(2)})`);
    emberGrad.addColorStop(1, 'rgba(255, 132, 36, 0)');
    ctx.fillStyle = emberGrad;
    ctx.beginPath();
    ctx.ellipse(glowCenter.x, glowCenter.y, 36, 18, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    for (let f = 0; f < 6; f++) {
      const fx = isVert ? pad.x + pad.w * 0.5 : pad.x + 18 + (f * (pad.w - 36)) / 5;
      const fy = isVert ? pad.y + 18 + (f * (pad.h - 36)) / 5 : pad.y + pad.h * 0.5;
      const fp = w2i(fx, fy, 25);
      const sparkT = (timeSec * (1.15 + (f % 3) * 0.25) + f * 0.29) % 1;
      const driftX = Math.sin(timeSec * 4.5 + f * 2.7) * (4.5 + sparkT * 3.5);
      const sx = fp.x + driftX;
      const sy = fp.y - 2 - sparkT * 22 + sparkT * sparkT * 6;
      const spAlpha = Math.sin(sparkT * Math.PI) * 0.96;
      ctx.fillStyle = f % 2 === 0 ? `rgba(254, 215, 120, ${spAlpha.toFixed(2)})` : `rgba(251, 146, 60, ${spAlpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, 1.15 + (1 - sparkT) * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    if (slots.some((s) => s.stock > 0)) {
      const smokeA = w2i(pad.x + pad.w * 0.34, pad.y + pad.h * 0.45, 27);
      const smokeB = w2i(pad.x + pad.w * 0.66, pad.y + pad.h * 0.55, 27);
      drawSteamWisps(ctx, smokeA.x, smokeA.y, timeSec * 1.15, 7.5, 1.12, '248, 236, 218');
      drawSteamWisps(ctx, smokeB.x, smokeB.y, timeSec * 1.15 + 1.8, 7.5, 1.05, '248, 236, 218');
    }
  } else if (zoneId === 'cooked_hot') {
    const drewCookedSprite = drawIsoFurnitureSprite(ctx, 'COOKED_HOT', {
      ...padFoot,
      flipX: !isVert,
      isHovered,
    });

    if (!drewCookedSprite) {
      drawBox(ctx, pad.x, pad.y, pad.w, pad.h, 23, {
        top: isHovered ? '#DCA469' : '#BD8552',
        left: '#8D5C34',
        right: '#694121',
        stroke: isHovered ? '#FDE047' : INK,
        lineWidth: isHovered ? 1.85 : 0.95,
      });
    }

    // Warm golden heat-lamp glow + fragrant steam above brass chafing woks
    const lampGlow = w2i(pad.x + pad.w * 0.5, pad.y + pad.h * 0.5, 25);
    const hlGrad = ctx.createRadialGradient(lampGlow.x, lampGlow.y, 3, lampGlow.x, lampGlow.y, 34);
    hlGrad.addColorStop(0, 'rgba(255, 206, 102, 0.22)');
    hlGrad.addColorStop(1, 'rgba(255, 206, 102, 0)');
    ctx.fillStyle = hlGrad;
    ctx.beginPath();
    ctx.ellipse(lampGlow.x, lampGlow.y, 34, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    if (world.cookedStock > 0) {
      const stP1 = w2i(pad.x + pad.w * 0.36, pad.y + pad.h * 0.5, 27);
      const stP2 = w2i(pad.x + pad.w * 0.66, pad.y + pad.h * 0.5, 27);
      drawSteamWisps(ctx, stP1.x, stP1.y, timeSec, 9.2, 1.0);
      drawSteamWisps(ctx, stP2.x, stP2.y, timeSec + 1.4, 4.7, 0.85);
    }
    return;
  } else if (zoneId === 'sashimi_sushi') {
    const drewSashimiSprite = drawIsoFurnitureSprite(ctx, 'SASHIMI_SUSHI', {
      ...padFoot,
      flipX: !isVert,
      isHovered,
    });

    if (!drewSashimiSprite) {
      drawBox(ctx, pad.x, pad.y, pad.w, pad.h, 22, {
        top: isHovered ? '#EED7B2' : '#DFC398',
        left: '#AC8759',
        right: '#87663E',
        stroke: isHovered ? '#FDE047' : INK,
        lineWidth: isHovered ? 1.85 : 0.95,
      });
    }

    // Delicate chilled dry-ice mist curling gently over hinoki sushi glass showcase
    const smP = w2i(pad.x + pad.w * 0.5, pad.y + pad.h * 0.5, 25);
    drawSteamWisps(ctx, smP.x, smP.y, timeSec * 0.55, 6.2, 0.5, '218, 248, 255');
    ctx.save();
    for (let m = 0; m < 2; m++) {
      const mt = (timeSec * 0.32 + m * 0.5) % 1;
      const mp = w2i(pad.x + pad.w * (0.34 + m * 0.32), pad.y + pad.h * 0.78, 19 - mt * 5);
      ctx.fillStyle = `rgba(222, 248, 255, ${(Math.sin(mt * Math.PI) * 0.22).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(mp.x + Math.cos(timeSec + m) * 3.5, mp.y + mt * 3.5, 10 + mt * 6, 4 + mt * 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (zoneId === 'drinks_dessert') {
    const drewDrinksSprite = drawIsoFurnitureSprite(ctx, 'DRINKS_DESSERT', {
      ...padFoot,
      flipX: !isVert,
      isHovered,
    });

    if (!drewDrinksSprite) {
      drawBox(ctx, pad.x, pad.y, pad.w, pad.h, 22, {
        top: isHovered ? '#F4E8D8' : '#E8DAC6',
        left: '#8D5D4E',
        right: '#694236',
        stroke: isHovered ? '#FDE047' : INK,
        lineWidth: isHovered ? 1.85 : 0.95,
      });
    }

    // Subtle warm fairy-light twinkle sparkles along dessert bar edge
    for (let l = 0; l < 4; l++) {
      const t = (l + 0.5) / 4;
      const lp = isVert
        ? w2i(pad.x + pad.w, pad.y + t * pad.h, 20)
        : w2i(pad.x + t * pad.w, pad.y + pad.h, 20);
      const tw = 0.55 + Math.sin(timeSec * 3.5 + l * 1.4) * 0.4;
      ctx.fillStyle = `rgba(255, 228, 142, ${tw.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(lp.x, lp.y, 1.35, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (zoneId === 'steam_dimsum') {
    const drewDimsumSprite = drawIsoFurnitureSprite(ctx, 'STEAM_DIMSUM', {
      ...padFoot,
      flipX: !isVert,
      isHovered,
    });

    if (!drewDimsumSprite) {
      drawBox(ctx, pad.x, pad.y, pad.w, pad.h, 22, {
        top: isHovered ? '#E6BC82' : '#D2A166',
        left: '#98693C',
        right: '#734B27',
        stroke: isHovered ? '#FDE047' : INK,
        lineWidth: isHovered ? 1.85 : 0.95,
      });
    }

    // Billowing warm dim-sum steam wisps above bamboo steamer stacks
    const st1 = w2i(pad.x + pad.w * 0.34, pad.y + pad.h * 0.48, 29);
    const st2 = w2i(pad.x + pad.w * 0.66, pad.y + pad.h * 0.52, 31);
    drawSteamWisps(ctx, st1.x, st1.y, timeSec, 3.4, 0.95);
    drawSteamWisps(ctx, st2.x, st2.y, timeSec + 1.6, 5.5, 0.9);
  } else if (zoneId === 'raw_marinated') {
    const drewRawSprite = drawIsoFurnitureSprite(ctx, 'RAW_MARINATED', {
      ...padFoot,
      flipX: !isVert,
      isHovered,
    });

    if (!drewRawSprite) {
      drawBox(ctx, pad.x, pad.y, pad.w, pad.h, 21, {
        top: isHovered ? '#9AD3D4' : '#7ABBC0',
        left: '#4A8991',
        right: '#346971',
        stroke: isHovered ? '#FDE047' : INK,
        lineWidth: isHovered ? 1.85 : 0.95,
      });
    }

    // Cool chilled mist & rolling dry-ice cloud above Chaoshan marinated trough
    const rmMist = w2i(pad.x + pad.w * 0.5, pad.y + pad.h * 0.5, 24);
    drawSteamWisps(ctx, rmMist.x, rmMist.y, timeSec * 0.58, 1.6, 0.5, '204, 246, 248');
    ctx.save();
    const rmt = (timeSec * 0.35 + 0.2) % 1;
    const rmp = w2i(pad.x + pad.w * 0.5, pad.y + pad.h * 0.76, 18 - rmt * 5);
    ctx.fillStyle = `rgba(208, 248, 250, ${(Math.sin(rmt * Math.PI) * 0.22).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(rmp.x + Math.sin(timeSec) * 3, rmp.y + rmt * 3, 12 + rmt * 6, 4.5 + rmt * 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (zoneId === 'wagyu_carving') {
    const drewWagyuSprite = drawIsoFurnitureSprite(ctx, 'WAGYU_CARVING', {
      ...padFoot,
      flipX: !isVert,
      isHovered,
    });

    if (!drewWagyuSprite) {
      drawBox(ctx, pad.x, pad.y, pad.w, pad.h, 22, {
        top: isHovered ? '#F2EAE0' : '#E5DBCE',
        left: '#5F322C',
        right: '#45221E',
        stroke: isHovered ? '#FDE047' : INK,
        lineWidth: isHovered ? 1.85 : 0.95,
      });
    }

    // Warm golden brass heat-lamp glow + occasional sear flare & savory steam
    const lampPulse = 0.85 + Math.sin(timeSec * 3.2 + pad.x * 0.02) * 0.15;
    const wp = w2i(pad.x + pad.w * 0.5, pad.y + pad.h * 0.5, 25);
    const wgGrad = ctx.createRadialGradient(wp.x, wp.y, 2, wp.x, wp.y, 32);
    wgGrad.addColorStop(0, `rgba(251, 191, 36, ${(0.25 * lampPulse).toFixed(2)})`);
    wgGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = wgGrad;
    ctx.beginPath();
    ctx.ellipse(wp.x, wp.y, 32, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    drawSteamWisps(ctx, wp.x, wp.y - 3, timeSec * 0.9, 5.4, 0.72, '248, 238, 226');
  } else {
    // 'hotpot_sides' — Carved cedar buffet island with sliced beef, greens, sauce jars & bonsai
    const drewSidesSprite = drawIsoFurnitureSprite(ctx, 'HOTPOT_SIDES', {
      ...padFoot,
      flipX: !isVert,
      isHovered,
    });

    if (!drewSidesSprite) {
      drawBox(ctx, pad.x, pad.y, pad.w, pad.h, 22, {
        top: isHovered ? '#DFB47D' : '#C99862',
        left: '#96663B',
        right: '#734B28',
        stroke: isHovered ? '#FDE047' : INK,
        lineWidth: isHovered ? 1.85 : 0.95,
      });
    }

    const sideMist = w2i(pad.x + pad.w * 0.45, pad.y + pad.h * 0.5, 24);
    drawSteamWisps(ctx, sideMist.x, sideMist.y, timeSec * 0.52, 4.1, 0.4, '220, 248, 255');
  }

  // Per-slot stock bars (clean & unobtrusive, preserving exact game info!)
  if (slots.length > 0) {
    const usableSpan = Math.max(36, (isVert ? pad.h : pad.w) - 24);
    const step = usableSpan / slots.length;
    slots.forEach((slot, idx) => {
      const ratio = slot.stock / Math.max(1, slot.maxStock);
      const sx = isVert ? pad.x + pad.w * 0.5 : pad.x + 12 + idx * step + step * 0.5;
      const sy = isVert ? pad.y + 12 + idx * step + step * 0.5 : pad.y + pad.h * 0.5;
      const sp = w2i(sx, sy, zoneId === 'live_seafood' ? 58 : 27);

      const bw = 22;
      ctx.fillStyle = 'rgba(18, 12, 10, 0.84)';
      ctx.fillRect(sp.x - bw / 2, sp.y - 12, bw, 3.8);
      ctx.fillStyle = ratio <= 0.25 ? '#EF4444' : ratio <= 0.55 ? '#FBBF24' : '#4ADE80';
      ctx.fillRect(sp.x - bw / 2 + 0.5, sp.y - 11.5, (bw - 1) * Math.max(0, Math.min(1, ratio)), 2.8);
    });
  }

  // Keep zone visuals clean — floating stock bar is rendered by isoRenderer (no text plaque)
  void zMeta;
  void labelPos;
}

// ==========================================
// 5. FRONT-HALL TOP 4 KITCHEN STATIONS
// ==========================================

export function drawIsoTopKitchenStation(
  ctx: CanvasRenderingContext2D,
  key: 'SINK' | 'CLEAN_RACK' | 'BROTH_KITCHEN' | 'COLD_PREP',
  world: GameWorld,
  timeSec: number,
  isHovered: boolean
) {
  const st = STATIONS[key];
  const inset = 8;
  const wx = st.x - st.w / 2 + inset;
  const wy = st.y - st.h / 2;
  const sw = st.w - inset * 2;
  const topCenter = w2i(st.x, st.y, 44);

  const topFoot = {
    topPt: w2i(wx, wy, 0),
    rightPt: w2i(wx + sw, wy, 0),
    bottomPt: w2i(wx + sw, wy + st.h, 0),
    leftPt: w2i(wx, wy + st.h, 0),
  };

  if (key === 'SINK') {
    const drewSinkSprite = drawIsoFurnitureSprite(ctx, 'SINK', {
      ...topFoot,
      flipX: true,
      isHovered,
    });

    if (!drewSinkSprite) {
      drawBox(ctx, wx, wy, sw, st.h, 23, {
        top: isHovered ? '#BCE6E1' : '#96CFC9',
        left: '#68AAA4',
        right: '#4C8A85',
        stroke: isHovered ? '#FDE047' : INK,
        lineWidth: isHovered ? 1.85 : 0.95,
      });
    }

    // Animated water ripple & soap foam bubbles over basin
    const wc = w2i(wx + sw * 0.48, wy + st.h * 0.52, 24);
    const rip = (timeSec * 1.1) % 1;
    ctx.strokeStyle = `rgba(218, 248, 252, ${(0.58 * (1 - rip)).toFixed(2)})`;
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.ellipse(wc.x, wc.y, 2.5 + rip * 7.2, 1.3 + rip * 3.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    if (world.dirtyDishes > 0) {
      ctx.fillStyle = 'rgba(245, 252, 255, 0.86)';
      const bob = Math.sin(timeSec * 3.2) * 0.7;
      ctx.beginPath();
      ctx.arc(wc.x - 3.4, wc.y - 0.6 + bob, 1.3, 0, Math.PI * 2);
      ctx.arc(wc.x + 2.2, wc.y - 0.8 - bob, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }

    void topCenter;
  } else if (key === 'CLEAN_RACK') {
    const drewSterilizerSprite = drawIsoFurnitureSprite(ctx, 'CLEAN_RACK', {
      ...topFoot,
      flipX: true,
      isHovered,
    });

    if (!drewSterilizerSprite) {
      drawBox(ctx, wx, wy, sw, st.h, 27, {
        top: isHovered ? '#E5ECEF' : '#CDD8DE',
        left: '#98AAB4',
        right: '#728590',
        stroke: isHovered ? '#FDE047' : INK,
        lineWidth: isHovered ? 1.85 : 0.95,
      });
    }

    // Live pulsing cyan UV sterilization radiance spilling onto counter front
    const uvPulse = 0.58 + Math.sin(timeSec * 2.6) * 0.18;
    const uvGlowP = w2i(wx + sw * 0.5, wy + st.h + 2, 16);
    const uvGrad = ctx.createRadialGradient(uvGlowP.x, uvGlowP.y, 2, uvGlowP.x, uvGlowP.y, 24);
    uvGrad.addColorStop(0, `rgba(103, 232, 249, ${(0.26 * uvPulse).toFixed(2)})`);
    uvGrad.addColorStop(1, 'rgba(103, 232, 249, 0)');
    ctx.fillStyle = uvGrad;
    ctx.beginPath();
    ctx.ellipse(uvGlowP.x, uvGlowP.y, 24, 12, 0, 0, Math.PI * 2);
    ctx.fill();

  } else if (key === 'BROTH_KITCHEN') {
    const drewStoveSprite = drawIsoFurnitureSprite(ctx, 'BROTH_KITCHEN', {
      ...topFoot,
      flipX: true,
      isHovered,
    });

    if (!drewStoveSprite) {
      drawBox(ctx, wx, wy, sw, st.h, 23, {
        top: isHovered ? '#DBA572' : '#BC8654',
        left: '#8C5B33',
        right: '#684121',
        stroke: isHovered ? '#FDE047' : INK,
        lineWidth: isHovered ? 1.85 : 0.95,
      });
    }

    // Live warm hearth glow, tiny rising orange cauldron embers + curling watercolor steam above the 3 copper broth cauldrons
    for (let i = 0; i < 3; i++) {
      const bx = wx + 42 + i * ((sw - 84) / 2);
      const bp = w2i(bx, st.y, 26);
      const flameFlicker = 0.72 + Math.sin(timeSec * 9.2 + i * 2.4) * 0.22;
      const stoveGlow = ctx.createRadialGradient(bp.x, bp.y + 4, 2, bp.x, bp.y + 4, 16);
      stoveGlow.addColorStop(0, `rgba(255, 152, 46, ${(0.26 * flameFlicker).toFixed(2)})`);
      stoveGlow.addColorStop(1, 'rgba(255, 152, 46, 0)');
      ctx.fillStyle = stoveGlow;
      ctx.beginPath();
      ctx.ellipse(bp.x, bp.y + 4, 16, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      drawSteamWisps(ctx, bp.x, bp.y - 5, timeSec, 3.3 + i * 2.1, 0.95);

      const embT = (timeSec * (1.0 + i * 0.18) + i * 0.37) % 1;
      const embA = Math.sin(embT * Math.PI) * 0.9;
      ctx.fillStyle = `rgba(255, 186, 82, ${embA.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(bp.x + Math.sin(timeSec * 5 + i * 2) * 4.5, bp.y - 2 - embT * 18, 1.15, 0, Math.PI * 2);
      ctx.fill();
    }

  } else {
    // COLD_PREP: Unified hand-drawn stainless & cedar seafood prep butcher counter sprite
    const drewColdPrepSprite = drawIsoFurnitureSprite(ctx, 'COLD_PREP', {
      ...topFoot,
      flipX: true,
      isHovered,
    });

    if (!drewColdPrepSprite) {
      drawBox(ctx, wx, wy, sw, st.h, 23, {
        top: isHovered ? '#D9ECEE' : '#BCD9DE',
        left: '#7CA3AD',
        right: '#5B808B',
        stroke: isHovered ? '#FDE047' : INK,
        lineWidth: isHovered ? 1.85 : 0.95,
      });
    }

    // Subtle cool mist & ice glints above chilled seafood prep trays
    const coldP = w2i(wx + sw * 0.56, st.y, 24);
    drawSteamWisps(ctx, coldP.x, coldP.y, timeSec * 0.55, 8.1, 0.45, '212, 246, 255');
    const sparkle = Math.max(0, Math.sin(timeSec * 3.4 + 1.1));
    if (sparkle > 0.4) {
      const sp = w2i(wx + sw * 0.52, st.y - 4, 24);
      const sz = (sparkle - 0.35) * 3.2;
      ctx.strokeStyle = `rgba(244, 255, 255, ${(sparkle * 0.92).toFixed(2)})`;
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(sp.x - sz, sp.y);
      ctx.lineTo(sp.x + sz, sp.y);
      ctx.moveTo(sp.x, sp.y - sz);
      ctx.lineTo(sp.x, sp.y + sz);
      ctx.stroke();
    }

  }
}

// ==========================================
// 6. BACKSTAGE 7 ROOMS ARCHITECTURAL PROPS
// ==========================================

function drawBunkBed(
  ctx: CanvasRenderingContext2D,
  wx: number,
  wy: number,
  w: number,
  d: number,
  quiltColor: string,
  quiltShade: string
) {
  const postWood = { top: '#9B6B3E', left: '#7C512B', right: '#5E3B1D', lineWidth: 0.78 };
  const postH = 44;
  const pW = 3.2;

  // Back 2 vertical corner posts
  drawBox(ctx, wx, wy, pW, pW, postH, postWood, 0);
  drawBox(ctx, wx + w - pW, wy, pW, pW, postH, postWood, 0);

  // Lower bunk wooden platform & mattress
  drawBox(ctx, wx + 2, wy + 2, w - 4, d - 4, 6.5, { top: '#B98756', left: '#8C5C33', right: '#6A4322', lineWidth: 0.8 }, 7);
  drawBox(ctx, wx + 4, wy + 4, w - 8, d - 8, 4.5, { top: '#F5EFE2', left: '#DDD5C5', right: '#C4BBA9', lineWidth: 0.75 }, 13.5);
  // Lower quilt & pillow
  drawBox(ctx, wx + 28, wy + 4, w - 34, d - 8, 2.2, { top: quiltColor, left: quiltShade, right: quiltShade, lineWidth: 0.7 }, 18);
  drawBox(ctx, wx + 7, wy + 8, 16, d - 16, 2.8, { top: '#FFFDF8', left: '#E4DED2', right: '#CCC5B7', lineWidth: 0.65 }, 18);

  // Upper bunk platform, mattress, quilt, pillow & safety rail
  drawBox(ctx, wx + 2, wy + 2, w - 4, d - 4, 5.5, { top: '#B98756', left: '#8C5C33', right: '#6A4322', lineWidth: 0.8 }, 29);
  drawBox(ctx, wx + 4, wy + 4, w - 8, d - 8, 4.2, { top: '#F5EFE2', left: '#DDD5C5', right: '#C4BBA9', lineWidth: 0.75 }, 34.5);
  drawBox(ctx, wx + 28, wy + 4, w - 34, d - 8, 2.2, { top: quiltColor, left: quiltShade, right: quiltShade, lineWidth: 0.7 }, 38.7);
  drawBox(ctx, wx + 7, wy + 8, 16, d - 16, 2.8, { top: '#FFFDF8', left: '#E4DED2', right: '#CCC5B7', lineWidth: 0.65 }, 38.7);
  // Safety rail along front edge of upper bunk
  drawBox(ctx, wx + 18, wy + d - 3.5, w - 34, 2.0, 2.2, postWood, 40.5);

  // Front 2 corner posts
  drawBox(ctx, wx, wy + d - pW, pW, pW, postH, postWood, 0);
  drawBox(ctx, wx + w - pW, wy + d - pW, pW, pW, postH, postWood, 0);

  // Wooden climbing ladder on front-left side
  const ladX = wx + 10;
  for (const rZ of [10, 18, 26, 34]) {
    const a = w2i(ladX, wy + d + 0.5, rZ);
    const b = w2i(ladX + 10, wy + d + 0.5, rZ);
    ctx.strokeStyle = '#6B4221';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
}

export function drawIsoBackstageRoomProps(
  ctx: CanvasRenderingContext2D,
  room: BackstageRoomRect,
  world: GameWorld,
  timeSec: number,
  isCurrentRoom: boolean,
  isHovered: boolean,
  backstageOffsetY: number
) {
  const wy = room.y + backstageOffsetY;
  const { x, w, h } = room;

  const makeFoot = (fx: number, fy: number, fw: number, fd: number) => ({
    topPt: w2i(fx, fy, 0),
    rightPt: w2i(fx + fw, fy, 0),
    bottomPt: w2i(fx + fw, fy + fd, 0),
    leftPt: w2i(fx, fy + fd, 0),
  });

  if (room.id === 'cold_storage') {
    // Tiered live holding aquarium + unified cold-storage insulated crates & produce cluster
    drawIsoTieredAquarium(ctx, x + 16, wy + 18, 140, 56, timeSec, 2);

    const drewColdCrates = drawIsoFurnitureSprite(ctx, 'BACKSTAGE_COLD_CRATES', {
      ...makeFoot(x + 18, wy + 100, 148, 52),
      flipX: true,
    });
    if (!drewColdCrates) {
      drawBox(ctx, x + 20, wy + 106, 46, 34, 21, {
        top: '#B5D6E3',
        left: '#7DA8BA',
        right: '#5B8497',
      });
      drawBox(ctx, x + 76, wy + 100, 44, 34, 27, {
        top: '#D2E7F0',
        left: '#93BCCB',
        right: '#6E98A8',
      });
      drawBox(ctx, x + 130, wy + 114, 34, 28, 16, {
        top: '#C79B67',
        left: '#9A6F3E',
        right: '#77532B',
      });
    }

    // Living Cold-Storage VFX: chilled white mist drifting across crates + turquoise caustic shimmer & ice glints
    ctx.save();
    for (let m = 0; m < 3; m++) {
      const mt = (timeSec * 0.28 + m * 0.34) % 1;
      const mp = w2i(x + 42 + m * 46, wy + 126, 20 - mt * 6);
      ctx.fillStyle = `rgba(216, 246, 255, ${(Math.sin(mt * Math.PI) * 0.24).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(mp.x + Math.sin(timeSec * 1.1 + m) * 5, mp.y + mt * 4, 14 + mt * 8, 5.5 + mt * 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Turquoise holding-tank water light reflection onto floor
    const tankGlow = w2i(x + 86, wy + 78, 1);
    const tgPulse = 0.78 + Math.sin(timeSec * 2.4) * 0.22;
    const tGrad = ctx.createRadialGradient(tankGlow.x, tankGlow.y, 4, tankGlow.x, tankGlow.y, 42);
    tGrad.addColorStop(0, `rgba(94, 234, 212, ${(0.18 * tgPulse).toFixed(2)})`);
    tGrad.addColorStop(1, 'rgba(94, 234, 212, 0)');
    ctx.fillStyle = tGrad;
    ctx.beginPath();
    ctx.ellipse(tankGlow.x, tankGlow.y, 42, 19, 0, 0, Math.PI * 2);
    ctx.fill();
    if (world.rawIngredients > 0) {
      const fg = Math.max(0, Math.sin(timeSec * 3.1 + 0.7));
      if (fg > 0.4) {
        const fp = w2i(x + 96, wy + 114, 26);
        const sz = (fg - 0.35) * 3.2;
        ctx.strokeStyle = `rgba(240, 253, 255, ${(fg * 0.85).toFixed(2)})`;
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.moveTo(fp.x - sz, fp.y);
        ctx.lineTo(fp.x + sz, fp.y);
        ctx.moveTo(fp.x, fp.y - sz);
        ctx.lineTo(fp.x, fp.y + sz);
        ctx.stroke();
      }
    }
    ctx.restore();
  } else if (room.id === 'hot_kitchen') {
    // Backstage Hot Kitchen: unified canonical Stove Range + Cold Prep Butcher Counter sprites
    const drewBackStove = drawIsoFurnitureSprite(ctx, 'BROTH_KITCHEN', {
      ...makeFoot(x + 20, wy + 26, 152, 48),
      flipX: true,
    });
    if (!drewBackStove) {
      drawBox(ctx, x + 20, wy + 26, 152, 48, 24, {
        top: '#C99B68',
        left: '#93643B',
        right: '#6F4826',
      });
    }
    // Living Hot-Kitchen VFX: warm range-hood glow pool + flickering live wok flames + rising orange ember sparks
    ctx.save();
    const hoodPool = w2i(x + 96, wy + 54, 22);
    const hoodFlicker = 0.84 + Math.sin(timeSec * 6.8) * 0.16;
    const hGrad = ctx.createRadialGradient(hoodPool.x, hoodPool.y, 4, hoodPool.x, hoodPool.y, 44);
    hGrad.addColorStop(0, `rgba(255, 168, 62, ${(0.28 * hoodFlicker).toFixed(2)})`);
    hGrad.addColorStop(0.55, `rgba(234, 88, 12, ${(0.12 * hoodFlicker).toFixed(2)})`);
    hGrad.addColorStop(1, 'rgba(234, 88, 12, 0)');
    ctx.fillStyle = hGrad;
    ctx.beginPath();
    ctx.ellipse(hoodPool.x, hoodPool.y, 44, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < 2; i++) {
      const wp = w2i(x + 66 + i * 62, wy + 50, 26);
      drawSteamWisps(ctx, wp.x, wp.y - 4, timeSec, 11.4 + i * 3, 1.02);
      // Flickering wok flame tongue + rising tiny orange ember sparks
      const flH = 4.5 + Math.sin(timeSec * 12 + i * 2.5) * 1.8;
      ctx.fillStyle = 'rgba(251, 146, 60, 0.72)';
      ctx.beginPath();
      ctx.ellipse(wp.x, wp.y + 3, 4.2, flH * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(254, 240, 138, 0.88)';
      ctx.beginPath();
      ctx.ellipse(wp.x, wp.y + 3.5, 2.0, flH * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();

      for (let e = 0; e < 2; e++) {
        const et = (timeSec * (1.2 + e * 0.35) + i * 0.4 + e * 0.52) % 1;
        const ea = Math.sin(et * Math.PI) * 0.92;
        ctx.fillStyle = e === 0 ? `rgba(253, 224, 71, ${ea.toFixed(2)})` : `rgba(249, 115, 22, ${ea.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(wp.x + Math.sin(timeSec * 5 + i + e * 3) * 5, wp.y - 2 - et * 20, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    const drewBackPrep = drawIsoFurnitureSprite(ctx, 'COLD_PREP', {
      ...makeFoot(x + 24, wy + 114, 118, 44),
      flipX: true,
    });
    if (!drewBackPrep) {
      drawBox(ctx, x + 26, wy + 116, 102, 40, 21, {
        top: '#CFD9DE',
        left: '#97A8B1',
        right: '#73858F',
      });
    }
  } else if (room.id === 'dish_washroom') {
    // Backstage Dish Washroom: unified canonical Sink + Sterilizer Cabinet sprites
    const drewBackSink = drawIsoFurnitureSprite(ctx, 'SINK', {
      ...makeFoot(x + 20, wy + 26, 148, 50),
      flipX: true,
    });
    if (!drewBackSink) {
      drawBox(ctx, x + 20, wy + 26, 148, 48, 26, {
        top: '#A5D6D7',
        left: '#6DA7AC',
        right: '#4E8287',
      });
    }
    // Living Dish-Washroom VFX: humid hot-water steam plumes + rising iridescent soap bubbles
    const sinkSteamP = w2i(x + 94, wy + 52, 28);
    drawSteamWisps(ctx, sinkSteamP.x, sinkSteamP.y, timeSec * 0.85, 6.4, 0.92, '232, 248, 255');
    ctx.save();
    for (let b = 0; b < 5; b++) {
      const bt = (timeSec * (0.55 + (b % 3) * 0.16) + b * 0.23) % 1;
      const bp = w2i(x + 60 + b * 17, wy + 52, 24);
      const bx = bp.x + Math.sin(timeSec * 2.5 + b * 1.9) * 4.5;
      const by = bp.y - bt * 22;
      const ba = Math.sin(bt * Math.PI) * 0.78;
      ctx.strokeStyle = `rgba(186, 242, 255, ${ba.toFixed(2)})`;
      ctx.fillStyle = `rgba(240, 252, 255, ${(ba * 0.32).toFixed(2)})`;
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.arc(bx, by, 1.4 + (b % 2) * 0.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    const drewBackClean = drawIsoFurnitureSprite(ctx, 'CLEAN_RACK', {
      ...makeFoot(x + 26, wy + 112, 92, 44),
      flipX: true,
    });
    if (!drewBackClean) {
      drawBox(ctx, x + 26, wy + 114, 86, 36, 22, {
        top: '#DCE5E9',
        left: '#9AAAB3',
        right: '#758791',
      });
      drawPorcelainStack(ctx, x + 46, wy + 130, 22.6, 5, 5.2);
      drawPorcelainStack(ctx, x + 76, wy + 130, 22.6, 4, 5.2);
    }
    // Clean sterilizer cyan UV shimmer & gleaming sparkle
    const uvP = w2i(x + 72, wy + 132, 22);
    const uvG = ctx.createRadialGradient(uvP.x, uvP.y, 2, uvP.x, uvP.y, 24);
    uvG.addColorStop(0, `rgba(125, 244, 255, ${(0.2 + Math.sin(timeSec * 2.6) * 0.06).toFixed(2)})`);
    uvG.addColorStop(1, 'rgba(125, 244, 255, 0)');
    ctx.fillStyle = uvG;
    ctx.beginPath();
    ctx.ellipse(uvP.x, uvP.y, 24, 11, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (room.id === 'office') {
    // Manager Office: unified Mahogany Ledger Bookcase + Executive Desk & Banker's Lamp sprites
    const drewBookcase = drawIsoFurnitureSprite(ctx, 'OFFICE_BOOKCASE', {
      ...makeFoot(x + 18, wy + 16, 168, 36),
      flipX: true,
    });
    if (!drewBookcase) {
      drawBox(ctx, x + 22, wy + 18, 160, 24, 48, {
        top: '#8D5C37',
        left: '#6A4225',
        right: '#4E2F19',
      });
    }

    const drewDesk = drawIsoFurnitureSprite(ctx, 'OFFICE_DESK', {
      ...makeFoot(x + 42, wy + 92, 124, 62),
      flipX: true,
    });
    if (!drewDesk) {
      drawBox(ctx, x + 48, wy + 102, 114, 48, 22, {
        top: '#B57B4A',
        left: '#85532E',
        right: '#623B1E',
      });
      drawCabinetPanels(ctx, x + 48, wy + 102, 114, 48, 1.5, 18, {
        leftFill: '#744726',
        rightFill: '#543219',
        colsX: 2,
        colsY: 1,
        drawHandles: true,
      });
      drawSlattedWoodenChair(ctx, x + 92, wy + 80, 22, 16, 'NORTH');
    }
    // Living Office VFX: warm emerald-brass banker's lamp glow pool cast over ledger desk + floating golden dust motes
    ctx.save();
    const lampP = w2i(x + 104, wy + 122, 26);
    const lPulse = 0.88 + Math.sin(timeSec * 2.1) * 0.12;
    const deskGlow = ctx.createRadialGradient(lampP.x, lampP.y, 3, lampP.x, lampP.y, 44);
    deskGlow.addColorStop(0, `rgba(255, 226, 132, ${(0.32 * lPulse).toFixed(2)})`);
    deskGlow.addColorStop(0.5, `rgba(242, 186, 74, ${(0.13 * lPulse).toFixed(2)})`);
    deskGlow.addColorStop(1, 'rgba(242, 186, 74, 0)');
    ctx.fillStyle = deskGlow;
    ctx.beginPath();
    ctx.ellipse(lampP.x, lampP.y, 44, 21, 0, 0, Math.PI * 2);
    ctx.fill();

    for (let d = 0; d < 4; d++) {
      const dt = (timeSec * 0.24 + d * 0.27) % 1;
      const mx = lampP.x - 16 + d * 11 + Math.sin(timeSec * 1.4 + d * 2) * 3.5;
      const my = lampP.y - 4 - dt * 16;
      const ma = Math.sin(dt * Math.PI) * 0.68;
      ctx.fillStyle = `rgba(255, 238, 168, ${ma.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(mx, my, 1.0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (room.id === 'restroom') {
    // Restroom: unified Celadon-Jade 3-Basin Handwashing Vanity + Twin Celadon Toilet Stalls + Cozy Staff Break Lounge!
    const drewVanity = drawIsoFurnitureSprite(ctx, 'RESTROOM_VANITY', {
      ...makeFoot(x + 18, wy + 18, 190, 48),
      flipX: true,
    });
    if (!drewVanity) {
      drawBox(ctx, x + 18, wy + 20, 184, 40, 23, {
        top: '#E0F3F0',
        left: '#8CC9C2',
        right: '#65A8A0',
      });
    }

    for (const sx of [x + 20, x + 106]) {
      const drewStall = drawIsoFurnitureSprite(ctx, 'RESTROOM_STALL', {
        ...makeFoot(sx, wy + 122, 72, 72),
        flipX: true,
      });
      if (!drewStall) {
        drawBox(ctx, sx, wy + 122, 72, 74, 34, {
          top: '#82C5BB',
          left: '#5AA298',
          right: '#418178',
        });
      }
    }

    // Dedicated Backstage Restroom Staff Break Lounge (2 slatted wooden break chairs + tea break table with steaming teapot)
    drawSlattedWoodenChair(ctx, x + 214, wy + 124, 22, 18, 'NORTH');
    drawBox(ctx, x + 206, wy + 148, 52, 34, 18, {
      top: '#C79362',
      left: '#93623B',
      right: '#6D4527',
      stroke: INK,
      lineWidth: 0.9,
    });
    // Ceramic teapot & two celadon teacups on the break table
    const tp = w2i(x + 232, wy + 165, 19.5);
    ctx.save();
    ctx.fillStyle = '#B8E0D8';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.ellipse(tp.x, tp.y, 5.2, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#E8F7F4';
    ctx.beginPath();
    ctx.arc(tp.x - 8, tp.y + 3, 2.2, 0, Math.PI * 2);
    ctx.arc(tp.x + 8, tp.y + 3, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    drawSteamWisps(ctx, tp.x, tp.y - 3, timeSec * 0.72, 3.8, 0.72, '248, 250, 246');
    drawSlattedWoodenChair(ctx, x + 220, wy + 188, 22, 18, 'SOUTH');

    // Living Restroom VFX: sparkling cleanliness star-glints (>= 65%) OR warning odor haze & wisps (< 55%)
    ctx.save();
    if (world.restroomCleanliness >= 65) {
      for (let k = 0; k < 4; k++) {
        const g = Math.max(0, Math.sin(timeSec * 3.0 + k * 1.7));
        if (g > 0.35) {
          const sp = w2i(x + 48 + k * 42, wy + (k % 2 === 0 ? 40 : 144), 30);
          const sz = (g - 0.3) * 3.8;
          ctx.strokeStyle = `rgba(220, 255, 248, ${(g * 0.92).toFixed(2)})`;
          ctx.lineWidth = 0.95;
          ctx.beginPath();
          ctx.moveTo(sp.x - sz, sp.y);
          ctx.lineTo(sp.x + sz, sp.y);
          ctx.moveTo(sp.x, sp.y - sz);
          ctx.lineTo(sp.x, sp.y + sz);
          ctx.stroke();
        }
      }
    } else if (world.restroomCleanliness < 55) {
      const hazeP = w2i(x + 105, wy + 152, 24);
      const hazeG = ctx.createRadialGradient(hazeP.x, hazeP.y, 4, hazeP.x, hazeP.y, 46);
      hazeG.addColorStop(0, 'rgba(163, 186, 68, 0.24)');
      hazeG.addColorStop(1, 'rgba(163, 186, 68, 0)');
      ctx.fillStyle = hazeG;
      ctx.beginPath();
      ctx.ellipse(hazeP.x, hazeP.y, 46, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      for (let w = 0; w < 3; w++) {
        const wt = (timeSec * 0.55 + w * 0.33) % 1;
        const wp = w2i(x + 62 + w * 44, wy + 150, 28);
        const wa = Math.sin(wt * Math.PI) * 0.65;
        ctx.strokeStyle = `rgba(182, 206, 78, ${wa.toFixed(2)})`;
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.moveTo(wp.x, wp.y - wt * 14);
        ctx.quadraticCurveTo(wp.x + 3.5, wp.y - wt * 14 - 5, wp.x - 1, wp.y - wt * 14 - 10);
        ctx.stroke();
      }
    }
    ctx.restore();
  } else if (room.id === 'equipment_room') {
    // Equipment Room: unified Chiller/Ice-Maker Machinery Unit + Copper Oil-Water Separator Tank!
    const drewChiller = drawIsoFurnitureSprite(ctx, 'EQUIP_CHILLER', {
      ...makeFoot(x + 18, wy + 22, 174, 62),
      flipX: true,
    });
    if (!drewChiller) {
      drawBox(ctx, x + 22, wy + 24, 76, 58, 42, {
        top: '#A4B3BF',
        left: '#728494',
        right: '#526373',
      });
      drawBox(ctx, x + 114, wy + 24, 76, 58, 36, {
        top: '#CBD6DE',
        left: '#8DA0AE',
        right: '#657886',
      });
    }
    // Living Equipment-Room VFX: spinning exhaust fan blades + pulsing dual health gauges + warning sparks
    ctx.save();
    const fanP = w2i(x + 148, wy + 52, 34);
    const fanSpeed = world.equipmentHealth < 45 ? 1.8 : 6.5;
    ctx.strokeStyle = 'rgba(42, 54, 64, 0.72)';
    ctx.fillStyle = 'rgba(32, 42, 50, 0.42)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.ellipse(fanP.x, fanP.y, 7.5, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    for (let b = 0; b < 3; b++) {
      const ang = timeSec * fanSpeed + (b * Math.PI * 2) / 3;
      ctx.strokeStyle = '#DCE6EE';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(fanP.x, fanP.y);
      ctx.lineTo(fanP.x + Math.cos(ang) * 6.2, fanP.y + Math.sin(ang) * 3.3);
      ctx.stroke();
    }

    // Pulsing equipment health LED cluster
    const gp = w2i(x + 86, wy + 82, 32);
    const isWarn = world.equipmentHealth < 55;
    const ledPulse = 0.55 + Math.sin(timeSec * (isWarn ? 7.5 : 2.6)) * 0.45;
    const ledCol = isWarn ? '#EF4444' : world.equipmentHealth < 78 ? '#FBBF24' : '#4ADE80';
    const ledGlow = ctx.createRadialGradient(gp.x, gp.y, 1, gp.x, gp.y, 11);
    ledGlow.addColorStop(0, isWarn ? `rgba(239, 68, 68, ${(0.55 * ledPulse).toFixed(2)})` : `rgba(74, 222, 128, ${(0.36 * ledPulse).toFixed(2)})`);
    ledGlow.addColorStop(1, 'rgba(74, 222, 128, 0)');
    ctx.fillStyle = ledGlow;
    ctx.beginPath();
    ctx.arc(gp.x, gp.y, 11, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = ledCol;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.arc(gp.x, gp.y, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (isWarn) {
      // Crackling malfunction warning sparks when equipment health is low
      for (let sp = 0; sp < 3; sp++) {
        const st = (timeSec * 2.2 + sp * 0.35) % 1;
        if (st < 0.45) {
          const sx = gp.x + (sp - 1) * 6 + Math.sin(timeSec * 14 + sp) * 4;
          const sy = gp.y - st * 14;
          ctx.fillStyle = `rgba(254, 215, 102, ${(1 - st * 2).toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(sx, sy, 1.35, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();

    const drewSeparator = drawIsoFurnitureSprite(ctx, 'EQUIP_SEPARATOR', {
      ...makeFoot(x + 24, wy + 124, 134, 52),
      flipX: true,
    });
    if (!drewSeparator) {
      drawBox(ctx, x + 28, wy + 130, 114, 42, 23, {
        top: '#D48A3B',
        left: '#A86423',
        right: '#7D4717',
      });
    }
    // Rhythmic copper-pipe pressure steam puffs above oil-water separator
    const pipeP = w2i(x + 114, wy + 144, 28);
    if ((timeSec * 0.42) % 1 < 0.6) {
      drawSteamWisps(ctx, pipeP.x, pipeP.y, timeSec * 1.15, 4.2, 0.65, '232, 240, 246');
    }
  } else if (room.id === 'dormitory') {
    // Staff Dormitory: Twin Unified Cedar Double-Decker Bunk Beds + Cantonese Gongfu Tea Table!
    for (const [bx, qTop, qShade] of [
      [x + 18, '#E3BE74', '#B9924A'],
      [x + 144, '#CFA0A8', '#A3747C'],
    ] as const) {
      const drewBunk = drawIsoFurnitureSprite(ctx, 'DORM_BUNK_BED', {
        ...makeFoot(bx, wy + 20, 106, 54),
        flipX: true,
      });
      if (!drewBunk) {
        drawBunkBed(ctx, bx, wy + 22, 102, 50, qTop, qShade);
      }
    }

    const drewTeaTable = drawIsoFurnitureSprite(ctx, 'DORM_TEA_TABLE', {
      ...makeFoot(x + 76, wy + 126, 104, 58),
      flipX: true,
    });
    if (!drewTeaTable) {
      drawBox(ctx, x + 84, wy + 132, 86, 50, 13, {
        top: '#BE8954',
        left: '#8C5C33',
        right: '#694321',
      });
    }
    // Living Dormitory VFX: cozy warm amber tea-lounge glow pool + delicate gongfu oolong tea steam + partner hearts
    ctx.save();
    const teaP = w2i(x + 128, wy + 154, 16);
    const tGlow = ctx.createRadialGradient(teaP.x, teaP.y, 4, teaP.x, teaP.y, 50);
    tGlow.addColorStop(0, 'rgba(255, 206, 126, 0.26)');
    tGlow.addColorStop(0.55, 'rgba(244, 160, 74, 0.10)');
    tGlow.addColorStop(1, 'rgba(244, 160, 74, 0)');
    ctx.fillStyle = tGlow;
    ctx.beginPath();
    ctx.ellipse(teaP.x, teaP.y, 50, 24, 0, 0, Math.PI * 2);
    ctx.fill();
    drawSteamWisps(ctx, teaP.x, teaP.y - 3, timeSec * 0.72, 2.7, 0.56, '255, 244, 224');

    if (world.activePartnerId) {
      for (let hIdx = 0; hIdx < 2; hIdx++) {
        const ht = (timeSec * 0.36 + hIdx * 0.52) % 1;
        const hx = teaP.x + (hIdx === 0 ? -12 : 14) + Math.sin(timeSec * 2 + hIdx) * 3;
        const hy = teaP.y - 10 - ht * 22;
        const ha = Math.sin(ht * Math.PI) * 0.82;
        ctx.fillStyle = `rgba(244, 114, 152, ${ha.toFixed(2)})`;
        ctx.beginPath();
        ctx.moveTo(hx, hy + 2.6);
        ctx.bezierCurveTo(hx - 3.6, hy - 0.6, hx - 2.6, hy - 3.6, hx, hy - 1.4);
        ctx.bezierCurveTo(hx + 2.6, hy - 3.6, hx + 3.6, hy - 0.6, hx, hy + 2.6);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // Special Staff NPC in Cold Storage (林汐) / Hot Kitchen (沈知微) / Office (苏星遥)
  if (room.sideStoryStaffId) {
    const def = getSpecialStaffDef(room.sideStoryStaffId);
    const bond = world.specialStaffBonds[room.sideStoryStaffId];
    if (bond?.recruited || !world.mainStoryCompleted) {
      const npcWy = room.npcY + backstageOffsetY;
      const isShen = room.sideStoryStaffId === 'shen_zhiwei';
      const isSu = room.sideStoryStaffId === 'su_xingyao';
      drawIsoCharacter(ctx, {
        wx: room.npcX,
        wy: npcWy,
        archetype: isShen ? 'CHEF' : isSu ? 'HOST' : 'SERVER',
        specialStaffId: room.sideStoryStaffId,
        bodyColor: isShen ? '#F7F3EA' : isSu ? '#7D3B4C' : '#53948B',
        trimColor: isSu ? '#E6C67A' : '#E8DFC8',
        pantsColor: isShen ? '#33363B' : '#354F4D',
        hairColor: '#1E1612',
        hairStyle: isSu ? 'BUN' : isShen ? 'PARTED' : 'BOB',
        facing: isShen ? 'NE' : isSu ? 'SE' : 'SW',
        animState: isShen ? 'COOK_WOK' : isSu ? 'IDLE' : 'PREP_CHOP',
        animTime: timeSec + (isShen ? 0.5 : isSu ? 1.7 : 1.1),
        highlightRing: world.mainStoryCompleted
          ? undefined
          : bond?.recruited
            ? '#E8C97A'
            : '#38BDF8',
        scale: ISO_CHARACTER_ROLE_SCALE.BACKSTAGE_NPC,
      });

      // Gentle orbiting warm affinity heart spark for close-bond recruited special staff
      if (bond?.recruited && bond.affection >= 60) {
        const ht = (timeSec * 0.45 + room.npcX * 0.01) % 1;
        const hp = w2i(room.npcX + 8, npcWy - 4, 46);
        const ha = Math.sin(ht * Math.PI) * 0.88;
        ctx.save();
        ctx.fillStyle = `rgba(248, 128, 158, ${ha.toFixed(2)})`;
        const hx = hp.x + Math.sin(timeSec * 2.4) * 3;
        const hy = hp.y - ht * 14;
        ctx.beginPath();
        ctx.moveTo(hx, hy + 2.4);
        ctx.bezierCurveTo(hx - 3.2, hy - 0.5, hx - 2.3, hy - 3.2, hx, hy - 1.2);
        ctx.bezierCurveTo(hx + 2.3, hy - 3.2, hx + 3.2, hy - 0.5, hx, hy + 2.4);
        ctx.fill();
        ctx.restore();
      }

      const np = w2i(
        room.npcX,
        npcWy,
        getIsoCharacterHeadAnchorZ(ISO_CHARACTER_ROLE_SCALE.BACKSTAGE_NPC, 9)
      );
      drawIsoTextTag(
        ctx,
        bond?.recruited
          ? world.mainStoryCompleted
            ? def.name
            : `${def.name} ♥${bond.affection}`
          : `★ ${def.name}（可招募）`,
        np.x,
        np.y,
        {
          color: '#FFFBEB',
          bg: 'rgba(30, 18, 12, 0.9)',
          border: def.color,
          fontSize: 10,
        }
      );
    }
  }

  // Keep backstage rooms free of floating room text plaques
  void isCurrentRoom;
  void isHovered;
}

// ==========================================
// 7. MODULAR BACKSTAGE ROOMS, FRONT FIXTURES, SERVICE CARTS & BUILD GHOSTS
// ==========================================

function makeIsoFoot(fx: number, fy: number, fw: number, fd: number) {
  return {
    topPt: w2i(fx, fy, 0),
    rightPt: w2i(fx + fw, fy, 0),
    bottomPt: w2i(fx + fw, fy + fd, 0),
    leftPt: w2i(fx, fy + fd, 0),
  };
}

/**
 * Renders hand-painted isometric furniture & living VFX for all 10 modular backstage room kinds.
 * Fits cleanly inside standard uniform rooms (208×248) as well as any bay size.
 */
export function drawIsoModularBackstageRoomProps(
  ctx: CanvasRenderingContext2D,
  slot: BackstageRoomSlot,
  rect: { x: number; y: number; w: number; h: number },
  world: GameWorld,
  timeSec: number,
  isHovered: boolean,
  backstageOffsetY: number
) {
  if (!slot.roomKind) return;
  const wy = rect.y + backstageOffsetY;
  const { x, w, h } = rect;
  const padX = Math.max(10, Math.min(18, w * 0.08));
  const padY = Math.max(14, Math.min(20, h * 0.08));
  const iw = Math.max(60, w - padX * 2);
  const ih = Math.max(70, h - padY * 2);
  const ix = x + padX;
  const iy = wy + padY;
  const kind = slot.roomKind;
  const powerOut = Boolean(world.build?.powerOutage);
  const waterOut = Boolean(world.build?.waterOutage);

  if (kind === 'warehouse_basic') {
    const drewDry = drawIsoFurnitureSprite(ctx, 'WAREHOUSE_DRY_RACKS', {
      ...makeIsoFoot(ix, iy, iw * 0.96, ih * 0.38),
      flipX: true,
      isHovered,
    });
    if (!drewDry) {
      drawBox(ctx, ix, iy, iw * 0.94, ih * 0.34, 30, {
        top: '#D6B082',
        left: '#9F7448',
        right: '#7C5835',
      });
    }

    const drewCold = drawIsoFurnitureSprite(ctx, 'BACKSTAGE_COLD_CRATES', {
      ...makeIsoFoot(ix + iw * 0.04, iy + ih * 0.50, iw * 0.90, ih * 0.38),
      flipX: true,
      isHovered,
    });
    if (!drewCold) {
      drawBox(ctx, ix + iw * 0.06, iy + ih * 0.52, iw * 0.86, ih * 0.34, 22, {
        top: '#B5D6E3',
        left: '#7DA8BA',
        right: '#5B8497',
      });
    }

    // Living chilled mist over lower insulated crates
    ctx.save();
    for (let m = 0; m < 2; m++) {
      const mt = (timeSec * 0.28 + m * 0.48) % 1;
      const mp = w2i(ix + iw * (0.3 + m * 0.38), iy + ih * 0.68, 19 - mt * 5);
      ctx.fillStyle = `rgba(216, 246, 255, ${(Math.sin(mt * Math.PI) * 0.22).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(mp.x + Math.sin(timeSec + m) * 4, mp.y + mt * 3.5, 13 + mt * 7, 5 + mt * 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (kind === 'warehouse_ambient') {
    const drewTop = drawIsoFurnitureSprite(ctx, 'WAREHOUSE_DRY_RACKS', {
      ...makeIsoFoot(ix, iy, iw * 0.96, ih * 0.40),
      flipX: true,
      isHovered,
    });
    if (!drewTop) {
      drawBox(ctx, ix, iy, iw * 0.94, ih * 0.36, 32, {
        top: '#D6B082',
        left: '#9F7448',
        right: '#7C5835',
      });
    }

    const drewBot = drawIsoFurnitureSprite(ctx, 'WAREHOUSE_DRY_RACKS', {
      ...makeIsoFoot(ix + iw * 0.04, iy + ih * 0.50, iw * 0.92, ih * 0.38),
      flipX: false,
      isHovered,
    });
    if (!drewBot) {
      drawBox(ctx, ix + iw * 0.06, iy + ih * 0.52, iw * 0.88, ih * 0.34, 28, {
        top: '#C89E6E',
        left: '#8F673D',
        right: '#6D4C2B',
      });
    }

    // Warm pantry amber dust motes
    ctx.save();
    const pCenter = w2i(ix + iw * 0.5, iy + ih * 0.48, 28);
    for (let d = 0; d < 3; d++) {
      const dt = (timeSec * 0.22 + d * 0.35) % 1;
      const mx = pCenter.x - 14 + d * 14 + Math.sin(timeSec * 1.3 + d * 2) * 3;
      const my = pCenter.y - dt * 14;
      ctx.fillStyle = `rgba(255, 236, 170, ${(Math.sin(dt * Math.PI) * 0.58).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(mx, my, 1.0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (kind === 'warehouse_live') {
    const drewTank = drawIsoFurnitureSprite(ctx, 'LIVE_AQUARIUM', {
      ...makeIsoFoot(ix, iy, iw * 0.96, ih * 0.42),
      flipX: true,
      isHovered,
    });
    if (!drewTank) {
      drawIsoTieredAquarium(ctx, ix + 4, iy + 2, iw * 0.9, ih * 0.36, timeSec, 2);
    }

    const drewCrates = drawIsoFurnitureSprite(ctx, 'BACKSTAGE_COLD_CRATES', {
      ...makeIsoFoot(ix + iw * 0.04, iy + ih * 0.52, iw * 0.90, ih * 0.38),
      flipX: true,
      isHovered,
    });
    if (!drewCrates) {
      drawBox(ctx, ix + iw * 0.06, iy + ih * 0.54, iw * 0.86, ih * 0.32, 21, {
        top: '#B5D6E3',
        left: '#7DA8BA',
        right: '#5B8497',
      });
    }

    // Turquoise live-tank glow & rising oxygen bubbles (paused during power outage)
    ctx.save();
    if (!powerOut) {
      const tankGlow = w2i(ix + iw * 0.5, iy + ih * 0.28, 12);
      const tgPulse = 0.78 + Math.sin(timeSec * 2.4 + x * 0.02) * 0.22;
      const tGrad = ctx.createRadialGradient(tankGlow.x, tankGlow.y, 4, tankGlow.x, tankGlow.y, 42);
      tGrad.addColorStop(0, `rgba(94, 234, 212, ${(0.24 * tgPulse).toFixed(2)})`);
      tGrad.addColorStop(1, 'rgba(94, 234, 212, 0)');
      ctx.fillStyle = tGrad;
      ctx.beginPath();
      ctx.ellipse(tankGlow.x, tankGlow.y, 42, 19, 0, 0, Math.PI * 2);
      ctx.fill();

      for (let b = 0; b < 4; b++) {
        const bt = (timeSec * (0.75 + (b % 2) * 0.22) + b * 0.29) % 1;
        const bp = w2i(ix + iw * (0.24 + b * 0.17), iy + ih * 0.22, 16 + bt * 20);
        ctx.strokeStyle = `rgba(210, 252, 255, ${(Math.sin(bt * Math.PI) * 0.78).toFixed(2)})`;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.arc(bp.x + Math.sin(timeSec * 3 + b) * 2.2, bp.y, 1.3 + (b % 2) * 0.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  } else if (kind === 'dish_washroom') {
    const isAuto = Boolean(world.build?.logistics.autoDishwasher);
    const drewWasher = drawIsoFurnitureSprite(ctx, isAuto ? 'AUTO_DISHWASHER' : 'SINK', {
      ...makeIsoFoot(ix, iy, iw * 0.94, ih * 0.42),
      flipX: true,
      isHovered,
    });
    if (!drewWasher) {
      drawBox(ctx, ix, iy, iw * 0.92, ih * 0.38, isAuto ? 32 : 24, {
        top: isAuto ? '#A5F3FC' : '#A5D6D7',
        left: isAuto ? '#0284C7' : '#6DA7AC',
        right: isAuto ? '#0369A1' : '#4E8287',
      });
    }

    // Living steam & soap bubbles (or high-temp washer steam) when power/water online
    if (!waterOut && (!isAuto || !powerOut)) {
      const washSteamP = w2i(ix + iw * 0.5, iy + ih * 0.22, isAuto ? 36 : 26);
      drawSteamWisps(ctx, washSteamP.x, washSteamP.y, timeSec * (isAuto ? 1.15 : 0.85), 6.2, isAuto ? 1.05 : 0.85, '232, 248, 255');
      ctx.save();
      if (isAuto) {
        const indP = w2i(ix + iw * 0.64, iy + ih * 0.32, 26);
        const pulse = 0.65 + Math.sin(timeSec * 4.5) * 0.35;
        const ig = ctx.createRadialGradient(indP.x, indP.y, 1, indP.x, indP.y, 14);
        ig.addColorStop(0, `rgba(56, 189, 248, ${(0.45 * pulse).toFixed(2)})`);
        ig.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = ig;
        ctx.beginPath();
        ctx.arc(indP.x, indP.y, 14, 0, Math.PI * 2);
        ctx.fill();
      } else {
        for (let b = 0; b < 4; b++) {
          const bt = (timeSec * (0.55 + (b % 2) * 0.18) + b * 0.27) % 1;
          const bp = w2i(ix + iw * (0.28 + b * 0.15), iy + ih * 0.24, 24);
          const ba = Math.sin(bt * Math.PI) * 0.78;
          ctx.strokeStyle = `rgba(186, 242, 255, ${ba.toFixed(2)})`;
          ctx.lineWidth = 0.75;
          ctx.beginPath();
          ctx.arc(bp.x + Math.sin(timeSec * 2.5 + b) * 3.8, bp.y - bt * 19, 1.4 + (b % 2) * 0.6, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    const drewClean = drawIsoFurnitureSprite(ctx, 'CLEAN_RACK', {
      ...makeIsoFoot(ix + iw * 0.10, iy + ih * 0.54, iw * 0.78, ih * 0.34),
      flipX: true,
      isHovered,
    });
    if (!drewClean) {
      drawBox(ctx, ix + iw * 0.12, iy + ih * 0.56, iw * 0.72, ih * 0.30, 22, {
        top: '#DCE5E9',
        left: '#9AAAB3',
        right: '#758791',
      });
    }
    if (!powerOut) {
      const uvP = w2i(ix + iw * 0.5, iy + ih * 0.72, 20);
      const uvG = ctx.createRadialGradient(uvP.x, uvP.y, 2, uvP.x, uvP.y, 24);
      uvG.addColorStop(0, `rgba(103, 232, 249, ${(0.22 + Math.sin(timeSec * 2.6) * 0.06).toFixed(2)})`);
      uvG.addColorStop(1, 'rgba(103, 232, 249, 0)');
      ctx.fillStyle = uvG;
      ctx.beginPath();
      ctx.ellipse(uvP.x, uvP.y, 24, 11, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'hot_kitchen') {
    const drewStove = drawIsoFurnitureSprite(ctx, 'BROTH_KITCHEN', {
      ...makeIsoFoot(ix, iy, iw * 0.94, ih * 0.40),
      flipX: true,
      isHovered,
    });
    if (!drewStove) {
      drawBox(ctx, ix, iy, iw * 0.92, ih * 0.36, 25, {
        top: '#C99B68',
        left: '#93643B',
        right: '#6F4826',
      });
    }

    // Hearth glow, wok flames, steam & embers
    ctx.save();
    const hoodP = w2i(ix + iw * 0.5, iy + ih * 0.24, 22);
    const flicker = 0.84 + Math.sin(timeSec * 6.8 + x * 0.01) * 0.16;
    const hGrad = ctx.createRadialGradient(hoodP.x, hoodP.y, 4, hoodP.x, hoodP.y, 40);
    hGrad.addColorStop(0, `rgba(255, 168, 62, ${(0.26 * flicker).toFixed(2)})`);
    hGrad.addColorStop(1, 'rgba(234, 88, 12, 0)');
    ctx.fillStyle = hGrad;
    ctx.beginPath();
    ctx.ellipse(hoodP.x, hoodP.y, 40, 18, 0, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < 2; i++) {
      const wp = w2i(ix + iw * (0.34 + i * 0.32), iy + ih * 0.22, 25);
      drawSteamWisps(ctx, wp.x, wp.y - 4, timeSec, 10.4 + i * 3, 0.92);
      const et = (timeSec * (1.2 + i * 0.25) + i * 0.45) % 1;
      ctx.fillStyle = `rgba(253, 210, 72, ${(Math.sin(et * Math.PI) * 0.88).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(wp.x + Math.sin(timeSec * 5 + i * 2) * 4.5, wp.y - 2 - et * 18, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    const drewPrep = drawIsoFurnitureSprite(ctx, 'COLD_PREP', {
      ...makeIsoFoot(ix + iw * 0.06, iy + ih * 0.54, iw * 0.86, ih * 0.34),
      flipX: true,
      isHovered,
    });
    if (!drewPrep) {
      drawBox(ctx, ix + iw * 0.08, iy + ih * 0.56, iw * 0.82, ih * 0.30, 21, {
        top: '#CFD9DE',
        left: '#97A8B1',
        right: '#73858F',
      });
    }
  } else if (kind === 'office') {
    const drewBookcase = drawIsoFurnitureSprite(ctx, 'OFFICE_BOOKCASE', {
      ...makeIsoFoot(ix, iy, iw * 0.94, ih * 0.30),
      flipX: true,
      isHovered,
    });
    if (!drewBookcase) {
      drawBox(ctx, ix, iy, iw * 0.92, ih * 0.24, 44, {
        top: '#8D5C37',
        left: '#6A4225',
        right: '#4E2F19',
      });
    }

    const drewDesk = drawIsoFurnitureSprite(ctx, 'OFFICE_DESK', {
      ...makeIsoFoot(ix + iw * 0.06, iy + ih * 0.42, iw * 0.86, ih * 0.44),
      flipX: true,
      isHovered,
    });
    if (!drewDesk) {
      const deskTop = slot.level >= 3 ? '#F6D379' : slot.level === 2 ? '#B47B47' : '#8E623C';
      drawBox(ctx, ix + iw * 0.1, iy + ih * 0.46, iw * 0.78, ih * 0.36, 22, {
        top: deskTop,
        left: '#6E4526',
        right: '#4E3019',
      });
    }

    // Banker's lamp warm golden light pool (richer at Lv.2/Lv.3)
    ctx.save();
    const lampP = w2i(ix + iw * 0.5, iy + ih * 0.62, 24);
    const lPulse = (0.86 + Math.sin(timeSec * 2.1) * 0.14) * (slot.level >= 3 ? 1.2 : 1.0);
    const deskGlow = ctx.createRadialGradient(lampP.x, lampP.y, 3, lampP.x, lampP.y, 40);
    deskGlow.addColorStop(0, `rgba(255, 226, 132, ${Math.min(0.42, 0.30 * lPulse).toFixed(2)})`);
    deskGlow.addColorStop(1, 'rgba(242, 186, 74, 0)');
    ctx.fillStyle = deskGlow;
    ctx.beginPath();
    ctx.ellipse(lampP.x, lampP.y, 40, 19, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (kind === 'equipment_room') {
    const drewChiller = drawIsoFurnitureSprite(ctx, 'EQUIP_CHILLER', {
      ...makeIsoFoot(ix, iy, iw * 0.94, ih * 0.40),
      flipX: true,
      isHovered,
    });
    if (!drewChiller) {
      drawBox(ctx, ix, iy, iw * 0.92, ih * 0.36, 36, {
        top: '#A4B3BF',
        left: '#728494',
        right: '#526373',
      });
    }

    const drewSep = drawIsoFurnitureSprite(ctx, 'EQUIP_SEPARATOR', {
      ...makeIsoFoot(ix + iw * 0.06, iy + ih * 0.54, iw * 0.86, ih * 0.34),
      flipX: true,
      isHovered,
    });
    if (!drewSep) {
      drawBox(ctx, ix + iw * 0.08, iy + ih * 0.56, iw * 0.82, ih * 0.30, 23, {
        top: '#D48A3B',
        left: '#A86423',
        right: '#7D4717',
      });
    }

    // Spinning exhaust fan, status LED, warning sparks & pressure steam
    ctx.save();
    const fanP = w2i(ix + iw * 0.72, iy + ih * 0.22, 30);
    const fanSpeed = powerOut ? 0 : world.equipmentHealth < 45 ? 1.8 : 6.4;
    ctx.strokeStyle = 'rgba(42, 54, 64, 0.72)';
    ctx.fillStyle = 'rgba(32, 42, 50, 0.42)';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.ellipse(fanP.x, fanP.y, 6.8, 3.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    for (let b = 0; b < 3; b++) {
      const ang = timeSec * fanSpeed + (b * Math.PI * 2) / 3;
      ctx.strokeStyle = '#DCE6EE';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(fanP.x, fanP.y);
      ctx.lineTo(fanP.x + Math.cos(ang) * 5.6, fanP.y + Math.sin(ang) * 3.0);
      ctx.stroke();
    }

    const gp = w2i(ix + iw * 0.42, iy + ih * 0.36, 28);
    const isWarn = powerOut || world.equipmentHealth < 55;
    const ledPulse = 0.55 + Math.sin(timeSec * (isWarn ? 7.5 : 2.6)) * 0.45;
    ctx.fillStyle = isWarn ? '#EF4444' : world.equipmentHealth < 78 ? '#FBBF24' : '#4ADE80';
    ctx.globalAlpha = 0.75 + ledPulse * 0.25;
    ctx.beginPath();
    ctx.arc(gp.x, gp.y, 3.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (!powerOut && (timeSec * 0.42) % 1 < 0.55) {
      const pipeP = w2i(ix + iw * 0.62, iy + ih * 0.66, 26);
      drawSteamWisps(ctx, pipeP.x, pipeP.y, timeSec * 1.15, 4.2, 0.58, '232, 240, 246');
    }
  } else if (kind === 'dormitory') {
    // Twin cedar bunk beds across top half + Cantonese gongfu tea table below
    const bW = iw * 0.47;
    const bH = ih * 0.42;
    const bunks: Array<[number, string, string]> = [
      [ix, '#E3BE74', '#B9924A'],
      [ix + iw * 0.51, '#CFA0A8', '#A3747C'],
    ];
    for (const [bx, qTop, qShade] of bunks) {
      const drewBunk = drawIsoFurnitureSprite(ctx, 'DORM_BUNK_BED', {
        ...makeIsoFoot(bx, iy, bW, bH),
        flipX: true,
        isHovered,
      });
      if (!drewBunk) {
        drawBunkBed(ctx, bx, iy + 2, bW - 2, bH - 4, qTop, qShade);
      }
    }

    const drewTea = drawIsoFurnitureSprite(ctx, 'DORM_TEA_TABLE', {
      ...makeIsoFoot(ix + iw * 0.14, iy + ih * 0.54, iw * 0.72, ih * 0.36),
      flipX: true,
      isHovered,
    });
    if (!drewTea) {
      drawBox(ctx, ix + iw * 0.16, iy + ih * 0.56, iw * 0.68, ih * 0.32, 13, {
        top: '#BE8954',
        left: '#8C5C33',
        right: '#694321',
      });
    }

    // Cozy amber lounge glow + oolong steam + partner hearts
    ctx.save();
    const teaP = w2i(ix + iw * 0.5, iy + ih * 0.70, 15);
    const tGlow = ctx.createRadialGradient(teaP.x, teaP.y, 3, teaP.x, teaP.y, 44);
    tGlow.addColorStop(0, 'rgba(255, 206, 126, 0.24)');
    tGlow.addColorStop(1, 'rgba(244, 160, 74, 0)');
    ctx.fillStyle = tGlow;
    ctx.beginPath();
    ctx.ellipse(teaP.x, teaP.y, 44, 21, 0, 0, Math.PI * 2);
    ctx.fill();
    drawSteamWisps(ctx, teaP.x, teaP.y - 3, timeSec * 0.72, 2.7, 0.52, '255, 244, 224');

    if (world.activePartnerId) {
      const ht = (timeSec * 0.38) % 1;
      const hx = teaP.x + Math.sin(timeSec * 2) * 5;
      const hy = teaP.y - 10 - ht * 20;
      ctx.fillStyle = `rgba(244, 114, 152, ${(Math.sin(ht * Math.PI) * 0.82).toFixed(2)})`;
      ctx.beginPath();
      ctx.moveTo(hx, hy + 2.4);
      ctx.bezierCurveTo(hx - 3.4, hy - 0.5, hx - 2.4, hy - 3.4, hx, hy - 1.3);
      ctx.bezierCurveTo(hx + 2.4, hy - 3.4, hx + 3.4, hy - 0.5, hx, hy + 2.4);
      ctx.fill();
    }
    ctx.restore();
  } else if (kind === 'restroom') {
    const drewVanity = drawIsoFurnitureSprite(ctx, 'RESTROOM_VANITY', {
      ...makeIsoFoot(ix, iy, iw * 0.94, ih * 0.34),
      flipX: true,
      isHovered,
    });
    if (!drewVanity) {
      drawBox(ctx, ix, iy, iw * 0.92, ih * 0.30, 23, {
        top: '#E0F3F0',
        left: '#8CC9C2',
        right: '#65A8A0',
      });
    }

    const sW = iw * 0.45;
    const sH = ih * 0.44;
    for (const sx of [ix + iw * 0.02, ix + iw * 0.52]) {
      const drewStall = drawIsoFurnitureSprite(ctx, 'RESTROOM_STALL', {
        ...makeIsoFoot(sx, iy + ih * 0.46, sW, sH),
        flipX: true,
        isHovered,
      });
      if (!drewStall) {
        drawBox(ctx, sx, iy + ih * 0.48, sW, sH - 4, 32, {
          top: '#82C5BB',
          left: '#5AA298',
          right: '#418178',
        });
      }
    }

    // Sparkling cleanliness glints or odor haze
    ctx.save();
    if (world.restroomCleanliness >= 65 && !waterOut) {
      for (let k = 0; k < 3; k++) {
        const g = Math.max(0, Math.sin(timeSec * 3.0 + k * 2.1));
        if (g > 0.35) {
          const sp = w2i(ix + iw * (0.24 + k * 0.26), iy + ih * (k === 1 ? 0.24 : 0.68), 28);
          const sz = (g - 0.3) * 3.5;
          ctx.strokeStyle = `rgba(220, 255, 248, ${(g * 0.9).toFixed(2)})`;
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.moveTo(sp.x - sz, sp.y);
          ctx.lineTo(sp.x + sz, sp.y);
          ctx.moveTo(sp.x, sp.y - sz);
          ctx.lineTo(sp.x, sp.y + sz);
          ctx.stroke();
        }
      }
    } else if (world.restroomCleanliness < 55) {
      const hazeP = w2i(ix + iw * 0.5, iy + ih * 0.65, 22);
      const hazeG = ctx.createRadialGradient(hazeP.x, hazeP.y, 4, hazeP.x, hazeP.y, 38);
      hazeG.addColorStop(0, 'rgba(163, 186, 68, 0.26)');
      hazeG.addColorStop(1, 'rgba(163, 186, 68, 0)');
      ctx.fillStyle = hazeG;
      ctx.beginPath();
      ctx.ellipse(hazeP.x, hazeP.y, 38, 18, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else {
    // 'shower_room' — Twin celadon-tiled staff shower cubicles + vanity mirror cabinet
    const shW = iw * 0.46;
    const shH = ih * 0.46;
    for (const sx of [ix + iw * 0.01, ix + iw * 0.52]) {
      const drewShower = drawIsoFurnitureSprite(ctx, 'SHOWER_CUBICLE', {
        ...makeIsoFoot(sx, iy, shW, shH),
        flipX: true,
        isHovered,
      });
      if (!drewShower) {
        drawBox(ctx, sx, iy, shW, shH - 4, 34, {
          top: '#BAE6FD',
          left: '#0284C7',
          right: '#0369A1',
        });
      }
    }

    const drewVanity = drawIsoFurnitureSprite(ctx, 'RESTROOM_VANITY', {
      ...makeIsoFoot(ix + iw * 0.12, iy + ih * 0.56, iw * 0.76, ih * 0.32),
      flipX: true,
      isHovered,
    });
    if (!drewVanity) {
      drawBox(ctx, ix + iw * 0.14, iy + ih * 0.58, iw * 0.72, ih * 0.28, 22, {
        top: '#E0F3F0',
        left: '#8CC9C2',
        right: '#65A8A0',
      });
    }

    // Warm bathhouse steam plumes rising softly above the twin shower cubicles
    if (!waterOut) {
      const s1 = w2i(ix + iw * 0.26, iy + ih * 0.24, 34);
      const s2 = w2i(ix + iw * 0.74, iy + ih * 0.24, 34);
      drawSteamWisps(ctx, s1.x, s1.y, timeSec * 0.72, 2.4, 0.78, '232, 248, 255');
      drawSteamWisps(ctx, s2.x, s2.y, timeSec * 0.72 + 1.4, 5.1, 0.72, '232, 248, 255');
    }
  }
}

/**
 * Renders hand-painted isometric front-hall customer fixtures:
 * - STERILIZER (消毒柜) -> CLEAN_RACK sprite + cyan UV shimmer
 * - BROTH_COUNTER (锅底台) -> BROTH_COUNTER sprite + twin cauldron steam & warm glow
 * - SAUCE_BAR (小料台) -> SAUCE_BAR sprite + porcelain condiment glints
 */
export function drawIsoFrontFixture(
  ctx: CanvasRenderingContext2D,
  fx: FrontFixture,
  timeSec: number,
  isHovered: boolean
) {
  if (fx.kind === 'STERILIZER') {
    const fw = 56;
    const fd = 42;
    const drew = drawIsoFurnitureSprite(ctx, 'CLEAN_RACK', {
      ...makeIsoFoot(fx.x - fw * 0.5, fx.y - fd * 0.5, fw, fd),
      flipX: true,
      isHovered,
    });
    if (!drew) {
      drawBox(ctx, fx.x - 24, fx.y - 18, 48, 36, 34, {
        top: isHovered ? '#E5ECEF' : '#CDD8DE',
        left: '#98AAB4',
        right: '#728590',
        stroke: isHovered ? '#FDE047' : INK,
        lineWidth: isHovered ? 1.8 : 0.95,
      });
    }
    const uvPulse = 0.58 + Math.sin(timeSec * 2.6 + fx.x * 0.03) * 0.18;
    const uvP = w2i(fx.x, fx.y + 10, 14);
    const uvGrad = ctx.createRadialGradient(uvP.x, uvP.y, 2, uvP.x, uvP.y, 20);
    uvGrad.addColorStop(0, `rgba(103, 232, 249, ${(0.25 * uvPulse).toFixed(2)})`);
    uvGrad.addColorStop(1, 'rgba(103, 232, 249, 0)');
    ctx.fillStyle = uvGrad;
    ctx.beginPath();
    ctx.ellipse(uvP.x, uvP.y, 20, 10, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (fx.kind === 'BROTH_COUNTER') {
    const fw = 66;
    const fd = 48;
    const drew = drawIsoFurnitureSprite(ctx, 'BROTH_COUNTER', {
      ...makeIsoFoot(fx.x - fw * 0.5, fx.y - fd * 0.5, fw, fd),
      flipX: true,
      isHovered,
    });
    if (!drew) {
      drawBox(ctx, fx.x - 28, fx.y - 19, 56, 38, 28, {
        top: isHovered ? '#E5B47A' : '#C98A50',
        left: '#7C4B28',
        right: '#593319',
        stroke: isHovered ? '#FDE047' : INK,
        lineWidth: isHovered ? 1.8 : 0.95,
      });
    }
    // Twin simmering hotpot broth steam wisps + subtle warm hearth shimmer
    const sLeft = w2i(fx.x - 10, fx.y - 2, 27);
    const sRight = w2i(fx.x + 11, fx.y + 2, 27);
    drawSteamWisps(ctx, sLeft.x, sLeft.y, timeSec * 0.95, 2.2 + fx.x * 0.01, 0.85, '255, 224, 198');
    drawSteamWisps(ctx, sRight.x, sRight.y, timeSec * 0.92 + 1.3, 5.4 + fx.y * 0.01, 0.82, '255, 244, 214');
    const gp = w2i(fx.x, fx.y, 24);
    const glow = 0.72 + Math.sin(timeSec * 5.2 + fx.x * 0.02) * 0.22;
    const gGrad = ctx.createRadialGradient(gp.x, gp.y, 2, gp.x, gp.y, 22);
    gGrad.addColorStop(0, `rgba(255, 160, 62, ${(0.20 * glow).toFixed(2)})`);
    gGrad.addColorStop(1, 'rgba(255, 160, 62, 0)');
    ctx.fillStyle = gGrad;
    ctx.beginPath();
    ctx.ellipse(gp.x, gp.y, 22, 11, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // SAUCE_BAR
    const fw = 62;
    const fd = 44;
    const drew = drawIsoFurnitureSprite(ctx, 'SAUCE_BAR', {
      ...makeIsoFoot(fx.x - fw * 0.5, fx.y - fd * 0.5, fw, fd),
      flipX: true,
      isHovered,
    });
    if (!drew) {
      drawBox(ctx, fx.x - 26, fx.y - 18, 52, 36, 24, {
        top: isHovered ? '#E6BC82' : '#D9A773',
        left: '#9C6B3C',
        right: '#784E27',
        stroke: isHovered ? '#FDE047' : INK,
        lineWidth: isHovered ? 1.8 : 0.95,
      });
    }
    // Subtle porcelain condiment bowl glint
    const glint = Math.max(0, Math.sin(timeSec * 2.8 + fx.x * 0.04));
    if (glint > 0.45) {
      const sp = w2i(fx.x + 6, fx.y - 4, 24);
      const sz = (glint - 0.4) * 3.0;
      ctx.save();
      ctx.strokeStyle = `rgba(255, 250, 232, ${(glint * 0.85).toFixed(2)})`;
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(sp.x - sz, sp.y);
      ctx.lineTo(sp.x + sz, sp.y);
      ctx.moveTo(sp.x, sp.y - sz);
      ctx.lineTo(sp.x, sp.y + sz);
      ctx.stroke();
      ctx.restore();
    }
  }
}

/**
 * Renders hand-painted rolling utility service cart sprite for automated logistics carts.
 */
export function drawIsoServiceCart(
  ctx: CanvasRenderingContext2D,
  cart: LogisticsCartEntity,
  timeSec: number
) {
  const isMoving = cart.phase !== 'IDLE';
  const bob = isMoving ? Math.sin(cart.walkCycle * 6 + timeSec * 2) * 0.75 : 0;
  const flipX = cart.targetX >= cart.x;
  const cw = 42;
  const cd = 32;
  const drew = drawIsoFurnitureSprite(ctx, 'SERVICE_CART', {
    ...makeIsoFoot(cart.x - cw * 0.5, cart.y - cd * 0.5, cw, cd),
    flipX,
    offsetY: 1 + bob,
  });

  if (!drew) {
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
    drawBox(ctx, cart.x - 16, cart.y - 12, 32, 24, 18, {
      top: cTop,
      left: cSide,
      right: '#334155',
    });
  }

  // Subtle role accent medallion & active load indicator dot on top shelf
  const badgeColor =
    cart.kind === 'BUSSING'
      ? '#94A3B8'
      : cart.kind === 'MATERIAL'
        ? '#F59E0B'
        : '#38BDF8';
  const bp = w2i(cart.x, cart.y, 24 - bob);
  ctx.save();
  ctx.fillStyle = badgeColor;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.arc(bp.x, bp.y, 3.0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  if (cart.load > 0) {
    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.arc(bp.x + 5.5, bp.y - 1.5, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

const STALL_GHOST_SPRITE_MAP: Record<BuffetZoneId, FurnitureSpriteKey> = {
  live_seafood: 'LIVE_AQUARIUM',
  ice_seafood: 'ICE_BUFFET',
  hotpot_sides: 'HOTPOT_SIDES',
  cooked_hot: 'COOKED_HOT',
  teppan_bbq: 'TEPPAN_BBQ',
  sashimi_sushi: 'SASHIMI_SUSHI',
  drinks_dessert: 'DRINKS_DESSERT',
  steam_dimsum: 'STEAM_DIMSUM',
  raw_marinated: 'RAW_MARINATED',
  wagyu_carving: 'WAGYU_CARVING',
};

const ROOM_GHOST_SPRITE_MAP: Record<BackstageRoomKind, FurnitureSpriteKey> = {
  warehouse_basic: 'WAREHOUSE_DRY_RACKS',
  warehouse_ambient: 'WAREHOUSE_DRY_RACKS',
  warehouse_live: 'LIVE_AQUARIUM',
  dish_washroom: 'SINK',
  hot_kitchen: 'BROTH_KITCHEN',
  office: 'OFFICE_DESK',
  equipment_room: 'EQUIP_CHILLER',
  dormitory: 'DORM_BUNK_BED',
  restroom: 'RESTROOM_VANITY',
  shower_room: 'SHOWER_CUBICLE',
};

/**
 * Renders a translucent hand-painted furniture/stall/room sprite inside the drag-to-place ghost footprint.
 * Returns true if a sprite was drawn (caller falls back to tinted iso box for DEMOLISH or while loading).
 */
export function drawIsoBuildGhostSprite(
  ctx: CanvasRenderingContext2D,
  preview: {
    category: 'FIXTURE' | 'STALL' | 'BACKSTAGE_ROOM' | 'DEMOLISH';
    fixtureKind?: 'TABLE' | 'STERILIZER' | 'SAUCE_BAR' | 'BROTH_COUNTER';
    stallZoneId?: BuffetZoneId;
    roomKind?: BackstageRoomKind;
    wx: number;
    wy: number;
    w: number;
    d: number;
    valid: boolean;
  }
): boolean {
  if (preview.category === 'DEMOLISH') return false;

  let key: FurnitureSpriteKey | null = null;
  let fw = preview.w;
  let fd = preview.d;

  if (preview.category === 'FIXTURE') {
    if (preview.fixtureKind === 'TABLE') {
      key = 'HOTPOT_TABLE';
      fw = Math.max(preview.w, 64);
      fd = Math.max(preview.d, 56);
    } else if (preview.fixtureKind === 'STERILIZER') {
      key = 'CLEAN_RACK';
      fw = 56;
      fd = 42;
    } else if (preview.fixtureKind === 'BROTH_COUNTER') {
      key = 'BROTH_COUNTER';
      fw = 66;
      fd = 48;
    } else {
      key = 'SAUCE_BAR';
      fw = 62;
      fd = 44;
    }
  } else if (preview.category === 'STALL' && preview.stallZoneId) {
    key = STALL_GHOST_SPRITE_MAP[preview.stallZoneId];
  } else if (preview.category === 'BACKSTAGE_ROOM' && preview.roomKind) {
    key = ROOM_GHOST_SPRITE_MAP[preview.roomKind];
    fw = preview.w * 0.72;
    fd = preview.d * 0.46;
  }

  if (!key) return false;
  const gx = preview.wx - fw * 0.5;
  const gy = preview.wy - fd * 0.5;
  const isVert = preview.category === 'STALL' && preview.d > preview.w;

  ctx.save();
  ctx.globalAlpha = preview.valid ? 0.72 : 0.46;
  const drew = drawIsoFurnitureSprite(ctx, key, {
    ...makeIsoFoot(gx, gy, fw, fd),
    flipX: !isVert,
    isHovered: preview.valid,
  });
  ctx.restore();
  return drew;
}

