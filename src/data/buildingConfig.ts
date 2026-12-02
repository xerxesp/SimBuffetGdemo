import {
  BackstageRoomKind,
  BackstageRoomSlot,
  BuffetZoneId,
  FrontStallSlot,
  ManagerMoodId,
  RawMaterialId,
  SeasonId,
  StaffRole,
} from '../types/game';

// ==========================================
// 1. FIVE-LEVEL MAP EXPANSION TIERS
// Ultimate cap: 100 Front Tables, 15 Front Stalls, 10 Backstage Rooms
// ==========================================

export interface MapExpansionTierDef {
  level: 1 | 2 | 3 | 4 | 5;
  title: string;
  frontW: number;
  frontH: number;
  maxTables: number;
  maxStalls: number;
  maxBackstageRooms: number;
  maxStaff: number;
  requiredPlayerLevel: number;
  expandCost: number;
  closureWeeks: number;
  summary: string;
}

export const MAP_EXPANSION_TIERS: Record<1 | 2 | 3 | 4 | 5, MapExpansionTierDef> = {
  1: {
    level: 1,
    title: '一级 · 临港初建小馆',
    frontW: 1360,
    frontH: 900,
    maxTables: 8,
    maxStalls: 3,
    maxBackstageRooms: 6,
    maxStaff: 8,
    requiredPlayerLevel: 1,
    expandCost: 0,
    closureWeeks: 0,
    summary: '初始核心场馆：前场 8 桌 / 3 档口（自由选位），后场 6 间等大标准房位。',
  },
  2: {
    level: 2,
    title: '二级 · 东翼鲜味食肆',
    frontW: 1680,
    frontH: 900,
    maxTables: 22,
    maxStalls: 6,
    maxBackstageRooms: 8,
    maxStaff: 14,
    requiredPlayerLevel: 3,
    expandCost: 950,
    closureWeeks: 1,
    summary: '停业 1 周向东扩展新翼：新增东翼鲜味厅（22 桌 / 6 档口），后场扩至 8 间等大房。',
  },
  3: {
    level: 3,
    title: '三级 · 南庭海宴名馆',
    frontW: 1680,
    frontH: 1180,
    maxTables: 45,
    maxStalls: 9,
    maxBackstageRooms: 9,
    maxStaff: 20,
    requiredPlayerLevel: 6,
    expandCost: 2200,
    closureWeeks: 2,
    summary: '停业 2 周向南扩展新翼：新增南庭海宴厅（45 桌 / 9 档口），后场扩至 9 间等大房。',
  },
  4: {
    level: 4,
    title: '四级 · 东阁御宴大厅',
    frontW: 2000,
    frontH: 1180,
    maxTables: 72,
    maxStalls: 12,
    maxBackstageRooms: 10,
    maxStaff: 28,
    requiredPlayerLevel: 10,
    expandCost: 4800,
    closureWeeks: 2,
    summary: '停业 2 周向东扩展东阁：前场 72 桌 / 12 档口，解锁生腌与活捞海鲜，后场 10 间全开。',
  },
  5: {
    level: 5,
    title: '五级 · 传奇百桌沸鼎城',
    frontW: 2000,
    frontH: 1440,
    maxTables: 100,
    maxStalls: 15,
    maxBackstageRooms: 10,
    maxStaff: 36,
    requiredPlayerLevel: 14,
    expandCost: 8800,
    closureWeeks: 3,
    summary: '停业 3 周向南扩展大宴厅：满编 100 桌 / 15 档口（解锁现切肉档），后场 10 间全功能房！',
  },
};

export function getMapExpansionTier(level: number): MapExpansionTierDef {
  const lv = Math.max(1, Math.min(5, Math.floor(level || 1))) as 1 | 2 | 3 | 4 | 5;
  return MAP_EXPANSION_TIERS[lv];
}

// ==========================================
// 2. BACKSTAGE 10 ROOM SLOTS & DEFINITIONS (3-Tier Room Sizes)
// ==========================================

export type BackstageRoomSizeTier = 'SMALL' | 'MEDIUM' | 'LARGE';

export interface BackstageFootprintRect {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'NORTH_WING' | 'ARCH_BRIDGE' | 'SOUTH_BAY';
}

export function getBackstageCorridorMaxX(shopLevel: number): number {
  return shopLevel >= 4 ? 1536 : 1336;
}

export function getBackstageOuterMaxX(shopLevel: number): number {
  return shopLevel >= 4 ? 1560 : 1360;
}

/**
 * Returns ONLY the unlocked backstage ground rectangles (in backstage local coords x,y where y in 0..642)
 * so locked plots remain completely hidden until unlocked by shop level upgrades.
 * The 3 south archway bridges (west x=280, center x=680, east x=1080) are always unlocked and unobstructed.
 */
export function getBackstageUnlockedFootprints(shopLevel: number): BackstageFootprintRect[] {
  const lv = Math.max(1, Math.min(5, Math.floor(shopLevel || 1)));
  const rects: BackstageFootprintRect[] = [
    // Fixed Lv.1 North Wing (6 starter slots + central corridor) — expands east at Lv.4 for bs_10
    { x: 0, y: 0, w: lv >= 4 ? 1560 : 1360, h: 360, kind: 'NORTH_WING' },
    // 3 dedicated unobstructed archway passages connecting central corridor -> Front Hall
    { x: 244, y: 360, w: 72, h: 282, kind: 'ARCH_BRIDGE' },
    { x: 644, y: 360, w: 72, h: 282, kind: 'ARCH_BRIDGE' },
    { x: 1044, y: 360, w: 72, h: 282, kind: 'ARCH_BRIDGE' },
  ];
  if (lv >= 2) {
    // Lv.2 unlocks South-West (bs_7) & South-Mid-West (bs_8)
    rects.push(
      { x: 0, y: 360, w: 244, h: 282, kind: 'SOUTH_BAY' },
      { x: 316, y: 360, w: 328, h: 282, kind: 'SOUTH_BAY' }
    );
  }
  if (lv >= 3) {
    // Lv.3 unlocks South-Mid-East (bs_9)
    rects.push({ x: 716, y: 360, w: 328, h: 282, kind: 'SOUTH_BAY' });
  }
  if (lv >= 4) {
    // Lv.4 unlocks South-East (bs_10)
    rects.push({ x: 1116, y: 360, w: 244, h: 282, kind: 'SOUTH_BAY' });
  }
  return rects;
}

export const BACKSTAGE_BAY_UNITS = 6;

export interface BackstageBayDef {
  bayId: string;
  label: string;
  minShopLevel: number;
  x: number;
  y: number;
  w: number;
  h: number;
  isTop: boolean;
}

export const BACKSTAGE_BAY_DEFS: BackstageBayDef[] = [
  // Uniform equal-size backstage rooms (all 10 rooms are identical 208×248 standard rooms!)
  // Lv.1 (6 starter rooms along North Row across 1360px width)
  { bayId: 'bs_1', label: '后场 1 号房（北一）', minShopLevel: 1, x: 28, y: 24, w: 208, h: 248, isTop: true },
  { bayId: 'bs_2', label: '后场 2 号房（北二）', minShopLevel: 1, x: 248, y: 24, w: 208, h: 248, isTop: true },
  { bayId: 'bs_3', label: '后场 3 号房（北三）', minShopLevel: 1, x: 468, y: 24, w: 208, h: 248, isTop: true },
  { bayId: 'bs_4', label: '后场 4 号房（北四）', minShopLevel: 1, x: 688, y: 24, w: 208, h: 248, isTop: true },
  { bayId: 'bs_5', label: '后场 5 号房（北五）', minShopLevel: 1, x: 908, y: 24, w: 208, h: 248, isTop: true },
  { bayId: 'bs_6', label: '后场 6 号房（北六）', minShopLevel: 1, x: 1128, y: 24, w: 208, h: 248, isTop: true },
  // Lv.2 (+2 = 8 rooms, uniform 208×248 south rooms beside West & Center archways)
  { bayId: 'bs_7', label: '后场 7 号房（南西）', minShopLevel: 2, x: 28, y: 366, w: 208, h: 248, isTop: false },
  { bayId: 'bs_8', label: '后场 8 号房（南偏西）', minShopLevel: 2, x: 376, y: 366, w: 208, h: 248, isTop: false },
  // Lv.3 (+1 = 9 rooms, uniform 208×248 south room between Center & East archways)
  { bayId: 'bs_9', label: '后场 9 号房（南偏东）', minShopLevel: 3, x: 776, y: 366, w: 208, h: 248, isTop: false },
  // Lv.4 (+1 = 10 rooms, uniform 208×248 south-east room east of East archway)
  { bayId: 'bs_10', label: '后场 10 号房（南东）', minShopLevel: 4, x: 1128, y: 366, w: 208, h: 248, isTop: false },
];

export function getBackstageBayDef(bayId: string): BackstageBayDef | undefined {
  return BACKSTAGE_BAY_DEFS.find((b) => b.bayId === bayId);
}

export function getBackstageRoomUnitSpan(_kind: BackstageRoomKind): number {
  // All backstage rooms share one uniform standard size (1 full room slot, no small/medium/large split)
  return BACKSTAGE_BAY_UNITS;
}

export function computeBaySubRect(
  bay: BackstageBayDef,
  unitStart: number,
  unitSpan: number
): {
  x: number;
  y: number;
  w: number;
  h: number;
  doorX: number;
  doorY: number;
  isTop: boolean;
} {
  const clampedStart = Math.max(0, Math.min(BACKSTAGE_BAY_UNITS - 1, Math.floor(unitStart)));
  const clampedEnd = Math.max(clampedStart + 1, Math.min(BACKSTAGE_BAY_UNITS, clampedStart + Math.floor(unitSpan)));
  const rawX1 = bay.x + Math.round((bay.w * clampedStart) / BACKSTAGE_BAY_UNITS);
  const rawX2 = bay.x + Math.round((bay.w * clampedEnd) / BACKSTAGE_BAY_UNITS);
  const leftInset = clampedStart > 0 ? 2 : 0;
  const rightInset = clampedEnd < BACKSTAGE_BAY_UNITS ? 2 : 0;
  const x = rawX1 + leftInset;
  const w = Math.max(44, rawX2 - rightInset - x);
  const y = bay.y;
  const h = bay.h;
  const doorX = Math.round(x + w * 0.5);
  const doorY = bay.isTop ? y + h : y;
  return { x, y, w, h, doorX, doorY, isTop: bay.isTop };
}

export interface BackstageFreeSegment {
  bayId: string;
  bayLabel: string;
  minShopLevel: number;
  unitStart: number;
  unitSpan: number;
  x: number;
  y: number;
  w: number;
  h: number;
  doorX: number;
  doorY: number;
  isTop: boolean;
}

export function getFreeSegmentsInBay(slots: BackstageRoomSlot[], bayId: string): BackstageFreeSegment[] {
  const bay = getBackstageBayDef(bayId);
  if (!bay) return [];
  const occupied = new Array<boolean>(BACKSTAGE_BAY_UNITS).fill(false);
  for (const s of slots) {
    if (!s.roomKind) continue;
    const sBayId = s.bayId ?? s.slotId;
    if (sBayId !== bayId) continue;
    const start = Math.max(0, Math.min(BACKSTAGE_BAY_UNITS - 1, s.bayUnitStart ?? 0));
    const span = s.bayUnitSpan ?? getBackstageRoomUnitSpan(s.roomKind);
    for (let u = start; u < Math.min(BACKSTAGE_BAY_UNITS, start + span); u++) {
      occupied[u] = true;
    }
  }
  const segments: BackstageFreeSegment[] = [];
  let u = 0;
  while (u < BACKSTAGE_BAY_UNITS) {
    if (occupied[u]) {
      u++;
      continue;
    }
    const segStart = u;
    while (u < BACKSTAGE_BAY_UNITS && !occupied[u]) u++;
    const segSpan = u - segStart;
    // Ignore 1-unit leftover slivers (< 2 units cannot fit even a small room)
    if (segSpan < 2) continue;
    const rect = computeBaySubRect(bay, segStart, segSpan);
    segments.push({
      bayId: bay.bayId,
      bayLabel: bay.label,
      minShopLevel: bay.minShopLevel,
      unitStart: segStart,
      unitSpan: segSpan,
      ...rect,
    });
  }
  return segments;
}

export function findBayPlacementForRoom(
  slots: BackstageRoomSlot[],
  shopLevel: number,
  kind: BackstageRoomKind,
  wx: number,
  localY: number
): {
  ok: boolean;
  bayId?: string;
  unitStart?: number;
  unitSpan?: number;
  x: number;
  y: number;
  w: number;
  h: number;
  reason?: string;
} {
  const unitSpan = getBackstageRoomUnitSpan(kind);
  const bay = BACKSTAGE_BAY_DEFS.find(
    (b) => wx >= b.x - 10 && wx <= b.x + b.w + 10 && localY >= b.y - 12 && localY <= b.y + b.h + 12
  );
  if (!bay) {
    return { ok: false, x: wx - 60, y: localY - 90, w: 120, h: 180, reason: '请移动到后场可用房位区域内' };
  }
  if (bay.minShopLevel > shopLevel) {
    return {
      ok: false,
      bayId: bay.bayId,
      x: bay.x,
      y: bay.y,
      w: bay.w,
      h: bay.h,
      reason: `该后场房位需扩建至 Lv.${bay.minShopLevel} 解锁`,
    };
  }
  const freeSegs = getFreeSegmentsInBay(slots, bay.bayId);
  const fittingSegs = freeSegs.filter((seg) => seg.unitSpan >= unitSpan);
  if (fittingSegs.length === 0) {
    const def = BACKSTAGE_ROOM_DEFS[kind];
    return {
      ok: false,
      bayId: bay.bayId,
      x: bay.x,
      y: bay.y,
      w: bay.w,
      h: bay.h,
      reason: `该房位剩余空间不足以容纳 ${def.shortName}（${def.sizeLabel}）`,
    };
  }

  // Generate clean aligned start candidates inside fitting segments so rooms pack cleanly without stranding slivers
  const candidates: number[] = [];
  for (const seg of fittingSegs) {
    const segEnd = seg.unitStart + seg.unitSpan;
    if (seg.unitSpan === BACKSTAGE_BAY_UNITS) {
      for (let s = 0; s + unitSpan <= BACKSTAGE_BAY_UNITS; s += unitSpan) {
        candidates.push(s);
      }
    } else if (seg.unitSpan >= unitSpan * 2) {
      candidates.push(seg.unitStart, segEnd - unitSpan);
    } else {
      // Pack flush to the existing partition edge (segStart if touching left room, or segEnd-unitSpan if touching right room)
      candidates.push(seg.unitStart);
      if (segEnd - unitSpan !== seg.unitStart && segEnd === BACKSTAGE_BAY_UNITS) {
        candidates.push(segEnd - unitSpan);
      }
    }
  }

  let bestStart = candidates[0];
  let bestDist = Infinity;
  for (const cand of candidates) {
    const rect = computeBaySubRect(bay, cand, unitSpan);
    const center = rect.x + rect.w * 0.5;
    const dist = Math.abs(wx - center);
    if (dist < bestDist) {
      bestDist = dist;
      bestStart = cand;
    }
  }

  const rect = computeBaySubRect(bay, bestStart, unitSpan);
  return {
    ok: true,
    bayId: bay.bayId,
    unitStart: bestStart,
    unitSpan,
    x: rect.x,
    y: rect.y,
    w: rect.w,
    h: rect.h,
  };
}

export function canFitBackstageRoomAnywhere(
  slots: BackstageRoomSlot[],
  shopLevel: number,
  kind: BackstageRoomKind
): boolean {
  const unitSpan = getBackstageRoomUnitSpan(kind);
  for (const bay of BACKSTAGE_BAY_DEFS) {
    if (bay.minShopLevel > shopLevel) continue;
    const segs = getFreeSegmentsInBay(slots, bay.bayId);
    if (segs.some((seg) => seg.unitSpan >= unitSpan)) return true;
  }
  return false;
}

export function getFreeBackstageUnitSummary(
  slots: BackstageRoomSlot[],
  shopLevel: number
): { unlockedBays: number; freeUnits: number; totalUnits: number; builtRooms: number } {
  const unlocked = BACKSTAGE_BAY_DEFS.filter((b) => b.minShopLevel <= shopLevel);
  let freeUnits = 0;
  for (const bay of unlocked) {
    const segs = getFreeSegmentsInBay(slots, bay.bayId);
    for (const seg of segs) freeUnits += seg.unitSpan;
  }
  const builtRooms = slots.filter((s) => s.roomKind !== null).length;
  return {
    unlockedBays: unlocked.length,
    freeUnits,
    totalUnits: unlocked.length * BACKSTAGE_BAY_UNITS,
    builtRooms,
  };
}

export function createDefaultBackstageSlots(): BackstageRoomSlot[] {
  // Backstage starts empty; built rooms are dynamically partitioned inside unlocked BACKSTAGE_BAY_DEFS
  return [];
}

export interface BackstageRoomDef {
  kind: BackstageRoomKind;
  name: string;
  shortName: string;
  sizeTier: BackstageRoomSizeTier;
  sizeScale: number; // 1/3 for SMALL, 1/2 for MEDIUM, 1/1 for LARGE
  sizeLabel: string;
  accentColor: string;
  floorColor: string;
  buildCost: number;
  upgradeCosts: [number, number]; // Lv.1->2, Lv.2->3
  powerDemandByLevel: [number, number, number]; // kW needed (negative = generates power!)
  waterDemandByLevel: [number, number, number]; // water needed (negative = generates water!)
  capacityByLevel: [number, number, number]; // meaning depends on room (stock / dirty dishes / beds / toilets / woks)
  starterBuildable: boolean;
  unique?: boolean;
  description: string;
  upgradeHint: string;
}

/**
 * Returns the exact visual & walkable rectangle for a built backstage room slot.
 * Shared-bay rooms store their exact partitioned sub-rect (w = 1/3, 1/2, or 1/1 of the bay width,
 * h = full bay height, flush against the central corridor doorway).
 */
export function getBackstageSlotRoomRect(slot: BackstageRoomSlot): {
  x: number;
  y: number;
  w: number;
  h: number;
  doorX: number;
  doorY: number;
  isTop: boolean;
} {
  const isTop = slot.y < 300;
  if (slot.bayId || !slot.roomKind) {
    return {
      x: slot.x,
      y: slot.y,
      w: slot.w,
      h: slot.h,
      doorX: slot.doorX,
      doorY: slot.doorY,
      isTop,
    };
  }
  // Legacy fallback if an un-migrated slot is read directly
  const bay = getBackstageBayDef(slot.slotId);
  if (bay) {
    return computeBaySubRect(bay, 0, getBackstageRoomUnitSpan(slot.roomKind));
  }
  return {
    x: slot.x,
    y: slot.y,
    w: slot.w,
    h: slot.h,
    doorX: slot.doorX,
    doorY: slot.doorY,
    isTop,
  };
}

export const BACKSTAGE_ROOM_DEFS: Record<BackstageRoomKind, BackstageRoomDef> = {
  warehouse_basic: {
    kind: 'warehouse_basic',
    name: '初级仓库',
    shortName: '初级仓库',
    sizeTier: 'LARGE',
    sizeScale: 1.0,
    sizeLabel: '标准房位',
    accentColor: '#94A3B8',
    floorColor: '#293545',
    buildCost: 160,
    upgradeCosts: [340, 680],
    powerDemandByLevel: [2, 2, 2],
    waterDemandByLevel: [0, 0, 0],
    capacityByLevel: [48, 72, 96],
    starterBuildable: true,
    description: '初始仓储间，仅可保存基础时蔬、调料、饮品与少量冰鲜；可升级转型为「常温仓库」或「活鲜冷链库」。',
    upgradeHint: '升级分支：常温仓库（大容量存干货/肉类/时蔬）或 活鲜冷链库（解锁活鲜与刺身珍品保存，需电力）。',
  },
  warehouse_ambient: {
    kind: 'warehouse_ambient',
    name: '常温干货仓库',
    shortName: '常温库',
    sizeTier: 'LARGE',
    sizeScale: 1.0,
    sizeLabel: '标准房位',
    accentColor: '#D97706',
    floorColor: '#3D2E1E',
    buildCost: 380,
    upgradeCosts: [520, 960],
    powerDemandByLevel: [3, 4, 6],
    waterDemandByLevel: [0, 0, 0],
    capacityByLevel: [110, 180, 280],
    starterBuildable: false,
    description: '专业恒温干货与肉蔬库，大幅提升时蔬、调料、饮品与肉类的承载上限。',
    upgradeHint: '升至 Lv.3 容量高达 280 份，彻底避免大客流周采购爆仓。',
  },
  warehouse_live: {
    kind: 'warehouse_live',
    name: '活鲜冷链仓库',
    shortName: '活鲜库',
    sizeTier: 'LARGE',
    sizeScale: 1.0,
    sizeLabel: '标准房位',
    accentColor: '#38BDF8',
    floorColor: '#1E3A52',
    buildCost: 480,
    upgradeCosts: [680, 1280],
    powerDemandByLevel: [8, 12, 18],
    waterDemandByLevel: [4, 6, 8],
    capacityByLevel: [95, 160, 250],
    starterBuildable: false,
    description: '配备海水循环与深冷机组的活鲜库！解锁采购「活鲜与刺身珍品」原材；断电时全库停摆无法取料！',
    upgradeHint: '升级扩大活鲜吞吐容量，并配合平板拖车/自动拖车高速补给前场档口。',
  },
  office: {
    kind: 'office',
    name: '店长办公室',
    shortName: '办公室',
    sizeTier: 'LARGE',
    sizeScale: 1.0,
    sizeLabel: '标准房位',
    accentColor: '#E8C97A',
    floorColor: '#3D2A20',
    buildCost: 180,
    upgradeCosts: [420, 980],
    powerDemandByLevel: [2, 4, 7],
    waterDemandByLevel: [0, 0, 0],
    capacityByLevel: [1, 2, 3],
    starterBuildable: true,
    unique: true,
    description: '采购中心与店长办公处：按季节行情进购原材。越高级布置越豪华，店长每日心情越好；心情差时会训斥员工降低满意度！',
    upgradeHint: 'Lv.1 简陋办公桌（易烦躁）→ Lv.2 雅致主管室（平稳愉悦）→ Lv.3 豪华海景总控室（常保极佳心情）。',
  },
  dish_washroom: {
    kind: 'dish_washroom',
    name: '餐具洗消间',
    shortName: '洗消间',
    sizeTier: 'LARGE',
    sizeScale: 1.0,
    sizeLabel: '标准房位',
    accentColor: '#67E8F9',
    floorColor: '#254552',
    buildCost: 200,
    upgradeCosts: [480, 1050],
    powerDemandByLevel: [4, 8, 14],
    waterDemandByLevel: [6, 11, 18],
    capacityByLevel: [18, 42, 85],
    starterBuildable: true,
    description: '集中回收与清洗前场脏餐具（需水电）。脏盘超过承载上限将触发超载，洗碗工体力消耗暴增并强制休息！',
    upgradeHint: '升级提高承载上限，并可加装「自动洗碗机」与「收餐车/餐具拖车」。',
  },
  equipment_room: {
    kind: 'equipment_room',
    name: '水电设备间',
    shortName: '设备间',
    sizeTier: 'LARGE',
    sizeScale: 1.0,
    sizeLabel: '标准房位',
    accentColor: '#FBBF24',
    floorColor: '#2E3440',
    buildCost: 220,
    upgradeCosts: [520, 1180],
    powerDemandByLevel: [-32, -75, -160], // negative = supply!
    waterDemandByLevel: [-28, -68, -145], // negative = supply!
    capacityByLevel: [32, 75, 160],
    starterBuildable: true,
    description: '全场动力心脏，提供电力与水力（按实时使用量结算水电维护费）。缺电全场停工，缺水洗消/卫生间/淋浴瘫痪！',
    upgradeHint: 'Lv.1 (32电/28水) → Lv.2 (75电/68水) → Lv.3 (160电/145水)，后期也可加建多间设备间。',
  },
  dormitory: {
    kind: 'dormitory',
    name: '员工宿舍',
    shortName: '员工宿舍',
    sizeTier: 'LARGE',
    sizeScale: 1.0,
    sizeLabel: '标准房位',
    accentColor: '#F472B6',
    floorColor: '#462D38',
    buildCost: 180,
    upgradeCosts: [380, 820],
    powerDemandByLevel: [3, 5, 8],
    waterDemandByLevel: [3, 4, 6],
    // Rule 1a: Higher level dorm houses FEWER staff, but gives MUCH HIGHER satisfaction!
    capacityByLevel: [6, 4, 2],
    starterBuildable: true,
    description: '为员工提供收尾后住宿。越高级床位越少（6→4→2人）但员工越满意；住满导致员工无床位将大幅降满意度甚至跑路！',
    upgradeHint: 'Lv.1 集体通铺(6床/+2士气) → Lv.2 舒适双人间(4床/+12士气) → Lv.3 精品单人套房(2床/+25士气)。',
  },
  hot_kitchen: {
    kind: 'hot_kitchen',
    name: '热厨出品间',
    shortName: '热厨间',
    sizeTier: 'LARGE',
    sizeScale: 1.0,
    sizeLabel: '标准房位',
    accentColor: '#FB923C',
    floorColor: '#4B2A1F',
    buildCost: 340,
    upgradeCosts: [620, 1260],
    powerDemandByLevel: [7, 12, 20],
    waterDemandByLevel: [5, 8, 12],
    capacityByLevel: [2, 4, 6], // simultaneous woks & supported cooked dishes!
    starterBuildable: true,
    description: '在营业过程中消耗原材现场烹饪熟食菜品。等级越高灶口越多、支持熟食种类与单次产出量越高！',
    upgradeHint: 'Lv.1 双灶(2种熟食/×2产出) → Lv.2 四灶(4种熟食/×4产出) → Lv.3 六灶御厨(6种熟食/×6产出)。',
  },
  restroom: {
    kind: 'restroom',
    name: '顾客卫生间',
    shortName: '卫生间',
    sizeTier: 'LARGE',
    sizeScale: 1.0,
    sizeLabel: '标准房位',
    accentColor: '#2DD4BF',
    floorColor: '#264642',
    buildCost: 240,
    upgradeCosts: [460, 920],
    powerDemandByLevel: [2, 3, 5],
    waterDemandByLevel: [6, 11, 18],
    capacityByLevel: [2, 4, 7], // simultaneous toilet stalls
    starterBuildable: true,
    description: '供就餐顾客如厕洗手（需水力）。达到承载上限后开始排队，排队会直接延长顾客就餐时间并影响口碑！',
    upgradeHint: 'Lv.1 (2位) → Lv.2 (4位) → Lv.3 (7位)，高客流期建议升级或增建。',
  },
  shower_room: {
    kind: 'shower_room',
    name: '员工淋浴间',
    shortName: '淋浴间',
    sizeTier: 'LARGE',
    sizeScale: 1.0,
    sizeLabel: '标准房位',
    accentColor: '#38BDF8',
    floorColor: '#243B55',
    buildCost: 220,
    upgradeCosts: [400, 760],
    powerDemandByLevel: [3, 5, 7],
    waterDemandByLevel: [5, 8, 12],
    capacityByLevel: [4, 8, 12],
    starterBuildable: false,
    description: '员工热水淋浴间（需水力，暂不分男女），闭店后显著恢复全体员工体力与满意度，降低海鲜油烟疲惫感。',
    upgradeHint: '升级增加淋浴隔间承载人数并进一步提升闭店恢复效率。',
  },
};

export function getDormitorySatisfactionBonus(level: 1 | 2 | 3): number {
  if (level === 1) return 2;
  if (level === 2) return 12;
  return 25;
}

// ==========================================
// 3. FRONT-HALL FREE-PLACEMENT STALLS & 10 STALL TYPES
// Lv.1=3 max, Lv.2=6 max, Lv.3=9 max, Lv.4=12 max, Lv.5=15 max
// ==========================================

export const DEFAULT_STALL_WIDTH = 128;
export const DEFAULT_STALL_HEIGHT = 42;

export function createDefaultFrontStalls(): FrontStallSlot[] {
  // Stalls are freely placed in the front hall during PREP (no fixed pads!)
  return [];
}

export type StallServiceMode = 'CATCH_STAFF' | 'SELF_SERVE' | 'HOT_KITCHEN' | 'CHEF_PRODUCE';

export interface StallTypeDef {
  id: BuffetZoneId;
  name: string;
  shortName: string;
  minShopLevel: 1 | 2 | 3 | 4 | 5;
  serviceMode: StallServiceMode;
  serviceModeLabel: string;
  preferredRoles: StaffRole[];
  buildCost: number;
  upgradeCosts: [number, number];
  powerDemandByLevel: [number, number, number];
  maxDishesByLevel: [number, number, number];
  maxStaffByLevel: [number, number, number];
  rawMaterialId: RawMaterialId;
  accentColor: string;
  description: string;
}

export const STALL_TYPE_DEFS: Record<BuffetZoneId, StallTypeDef> = {
  ice_seafood: {
    id: 'ice_seafood',
    name: '海鲜档',
    shortName: '海鲜档',
    minShopLevel: 1,
    serviceMode: 'CATCH_STAFF',
    serviceModeLabel: '需固定员工帮忙捕捞海鲜',
    preferredRoles: ['LIVE_MASTER', 'STOCKER'],
    buildCost: 220,
    upgradeCosts: [420, 860],
    powerDemandByLevel: [4, 7, 11],
    maxDishesByLevel: [2, 4, 6],
    maxStaffByLevel: [1, 2, 3],
    rawMaterialId: 'seafood_ice',
    accentColor: '#38BDF8',
    description: '冰鲜虾蟹贝类主打档口，需要安排固定员工驻场帮忙捕捞装盘。',
  },
  hotpot_sides: {
    id: 'hotpot_sides',
    name: '配菜档',
    shortName: '配菜档',
    minShopLevel: 1,
    serviceMode: 'SELF_SERVE',
    serviceModeLabel: '顾客自取消耗 · 员工正常补货',
    preferredRoles: ['STOCKER'],
    buildCost: 140,
    upgradeCosts: [280, 560],
    powerDemandByLevel: [2, 3, 5],
    maxDishesByLevel: [3, 5, 7],
    maxStaffByLevel: [0, 1, 2],
    rawMaterialId: 'veggie',
    accentColor: '#4ADE80',
    description: '时蔬菌菇、丸滑与精选肉卷自选台，顾客直接自取，员工负责从仓库补货。',
  },
  drinks_dessert: {
    id: 'drinks_dessert',
    name: '饮品/水果档',
    shortName: '饮品水果',
    minShopLevel: 1,
    serviceMode: 'SELF_SERVE',
    serviceModeLabel: '顾客自取消耗 · 员工正常补货',
    preferredRoles: ['STOCKER'],
    buildCost: 180,
    upgradeCosts: [340, 680],
    powerDemandByLevel: [3, 5, 8],
    maxDishesByLevel: [3, 5, 7],
    maxStaffByLevel: [0, 1, 2],
    rawMaterialId: 'beverage',
    accentColor: '#F472B6',
    description: '鲜榨果饮、精酿冰啤与当季榴莲水果甜品台，顾客自取并提升满意度。',
  },
  cooked_hot: {
    id: 'cooked_hot',
    name: '熟食热菜档',
    shortName: '熟食档',
    minShopLevel: 2,
    serviceMode: 'HOT_KITCHEN',
    serviceModeLabel: '由后场热厨在营业中现烹供应',
    preferredRoles: ['CHEF'],
    buildCost: 240,
    upgradeCosts: [460, 900],
    powerDemandByLevel: [4, 6, 9],
    maxDishesByLevel: [2, 4, 6],
    maxStaffByLevel: [1, 2, 3],
    rawMaterialId: 'seafood_ice',
    accentColor: '#F97316',
    description: '展示保温热菜熟食，必须先在后场建造「热厨出品间」并在营业期实时烹制产出。',
  },
  steam_dimsum: {
    id: 'steam_dimsum',
    name: '蒸笼海鲜档',
    shortName: '蒸笼海鲜',
    minShopLevel: 2,
    serviceMode: 'CHEF_PRODUCE',
    serviceModeLabel: '需固定厨师按时间消耗原材生产',
    preferredRoles: ['CHEF'],
    buildCost: 340,
    upgradeCosts: [560, 1080],
    powerDemandByLevel: [5, 8, 12],
    maxDishesByLevel: [2, 3, 5],
    maxStaffByLevel: [1, 2, 3],
    rawMaterialId: 'seafood_ice',
    accentColor: '#F59E0B',
    description: '现蒸水晶虾饺皇与清蒸多宝鱼明档，需驻场厨师定时上笼蒸制。',
  },
  teppan_bbq: {
    id: 'teppan_bbq',
    name: '铁板烧烤档',
    shortName: '铁板烧烤',
    minShopLevel: 3,
    serviceMode: 'CHEF_PRODUCE',
    serviceModeLabel: '需固定厨师按时间消耗原材生产',
    preferredRoles: ['CHEF'],
    buildCost: 380,
    upgradeCosts: [640, 1220],
    powerDemandByLevel: [6, 10, 15],
    maxDishesByLevel: [2, 3, 5],
    maxStaffByLevel: [1, 2, 3],
    rawMaterialId: 'meat',
    accentColor: '#EF4444',
    description: '铁板法式羊排、炭烤海鲜串与黑松露鹅肝，需驻场厨师现煎现烤产出。',
  },
  sashimi_sushi: {
    id: 'sashimi_sushi',
    name: '刺身日料档',
    shortName: '刺身日料',
    minShopLevel: 3,
    serviceMode: 'CHEF_PRODUCE',
    serviceModeLabel: '需固定厨师按时间消耗原材生产',
    preferredRoles: ['SUSHI_CHEF', 'CHEF'],
    buildCost: 420,
    upgradeCosts: [680, 1280],
    powerDemandByLevel: [5, 8, 12],
    maxDishesByLevel: [2, 3, 5],
    maxStaffByLevel: [1, 2, 3],
    rawMaterialId: 'seafood_live',
    accentColor: '#FB7185',
    description: '厚切三文鱼、蓝鳍大腹与手卷寿司明档，需驻场厨师按时间现切产出。',
  },
  raw_marinated: {
    id: 'raw_marinated',
    name: '潮汕生腌区',
    shortName: '生腌区',
    minShopLevel: 4,
    serviceMode: 'CHEF_PRODUCE',
    serviceModeLabel: '需固定厨师按时间消耗原材生产',
    preferredRoles: ['SUSHI_CHEF', 'CHEF'],
    buildCost: 460,
    upgradeCosts: [740, 1380],
    powerDemandByLevel: [5, 8, 12],
    maxDishesByLevel: [2, 3, 4],
    maxStaffByLevel: [1, 2, 3],
    rawMaterialId: 'seafood_live',
    accentColor: '#06B6D4',
    description: '冰浸生腌膏蟹与花雕熟醉罗氏虾，需驻场厨师按时间消耗原材腌制出品。',
  },
  live_seafood: {
    id: 'live_seafood',
    name: '活捞海鲜档',
    shortName: '活捞海鲜',
    minShopLevel: 4,
    serviceMode: 'CATCH_STAFF',
    serviceModeLabel: '需固定员工帮忙捕捞活鲜',
    preferredRoles: ['LIVE_MASTER'],
    buildCost: 560,
    upgradeCosts: [880, 1620],
    powerDemandByLevel: [7, 11, 16],
    maxDishesByLevel: [2, 3, 4],
    maxStaffByLevel: [1, 2, 3],
    rawMaterialId: 'seafood_live',
    accentColor: '#2DD4BF',
    description: '透明海水暂养缸，供应波士顿龙虾、鲜活大鲍鱼与帝王蟹，需固定水产员捕捞。',
  },
  wagyu_carving: {
    id: 'wagyu_carving',
    name: '现切肉档',
    shortName: '现切档',
    minShopLevel: 5,
    serviceMode: 'CHEF_PRODUCE',
    serviceModeLabel: '需固定厨师按时间消耗原材生产',
    preferredRoles: ['CHEF'],
    buildCost: 620,
    upgradeCosts: [960, 1780],
    powerDemandByLevel: [6, 9, 14],
    maxDishesByLevel: [1, 2, 4],
    maxStaffByLevel: [1, 2, 3],
    rawMaterialId: 'meat',
    accentColor: '#E11D48',
    description: '主厨现场原切大理石雪花和牛与低温战斧牛排，需固定厨师持续片切产出。',
  },
};

export const FRONT_FIXTURE_COSTS = {
  TABLE: 110,
  STERILIZER: 160,
  SAUCE_BAR: 130,
  BROTH_COUNTER: 180,
} as const;

// ==========================================
// 4. RAW MATERIALS (6 CATEGORIES) & SEASONAL PRICING
// ==========================================

export interface RawMaterialDef {
  id: RawMaterialId;
  name: string;
  shortName: string;
  baseUnitCost: number;
  requiredStorage: 'BASIC' | 'AMBIENT' | 'LIVE';
  storageHint: string;
  accentColor: string;
  seasonMultipliers: Record<SeasonId, number>;
}

export const RAW_MATERIAL_DEFS: Record<RawMaterialId, RawMaterialDef> = {
  veggie: {
    id: 'veggie',
    name: '时蔬菌菇原材',
    shortName: '时蔬菌菇',
    baseUnitCost: 5,
    requiredStorage: 'BASIC',
    storageHint: '初级仓库 / 常温库可存',
    accentColor: '#4ADE80',
    seasonMultipliers: { SPRING: 0.85, SUMMER: 0.95, AUTUMN: 0.9, WINTER: 1.2 },
  },
  seasoning: {
    id: 'seasoning',
    name: '锅底蘸料原材',
    shortName: '锅底蘸料',
    baseUnitCost: 6,
    requiredStorage: 'BASIC',
    storageHint: '初级仓库 / 常温库可存',
    accentColor: '#F59E0B',
    seasonMultipliers: { SPRING: 1.0, SUMMER: 1.0, AUTUMN: 0.95, WINTER: 1.1 },
  },
  beverage: {
    id: 'beverage',
    name: '饮品水果原材',
    shortName: '饮品水果',
    baseUnitCost: 7,
    requiredStorage: 'BASIC',
    storageHint: '初级仓库 / 常温库可存',
    accentColor: '#F472B6',
    seasonMultipliers: { SPRING: 0.95, SUMMER: 0.82, AUTUMN: 0.9, WINTER: 1.25 },
  },
  meat: {
    id: 'meat',
    name: '精品肉类和牛原材',
    shortName: '精品肉类',
    baseUnitCost: 12,
    requiredStorage: 'BASIC',
    storageHint: '初级仓库可少量存 · 常温/冷链库大容量存',
    accentColor: '#EF4444',
    seasonMultipliers: { SPRING: 1.0, SUMMER: 1.08, AUTUMN: 0.96, WINTER: 1.18 },
  },
  seafood_ice: {
    id: 'seafood_ice',
    name: '冰鲜海产原材',
    shortName: '冰鲜海产',
    baseUnitCost: 10,
    requiredStorage: 'BASIC',
    storageHint: '初级仓库 / 活鲜库可存',
    accentColor: '#38BDF8',
    seasonMultipliers: { SPRING: 0.92, SUMMER: 1.22, AUTUMN: 0.78, WINTER: 1.16 },
  },
  seafood_live: {
    id: 'seafood_live',
    name: '活鲜刺身珍品原材',
    shortName: '活鲜珍品',
    baseUnitCost: 18,
    requiredStorage: 'LIVE',
    storageHint: '必须建造「活鲜冷链仓库」且有电力才可采买保存',
    accentColor: '#2DD4BF',
    seasonMultipliers: { SPRING: 0.95, SUMMER: 1.28, AUTUMN: 0.76, WINTER: 1.24 },
  },
};

export const RAW_MATERIAL_ORDER: RawMaterialId[] = [
  'veggie',
  'seasoning',
  'beverage',
  'meat',
  'seafood_ice',
  'seafood_live',
];

export function getRawMaterialSeasonalPrice(id: RawMaterialId, season: SeasonId): number {
  const def = RAW_MATERIAL_DEFS[id];
  return Math.max(3, Math.round(def.baseUnitCost * def.seasonMultipliers[season]));
}

// ==========================================
// 5. DISH RESEARCH & PRODUCTION RECIPES
// ==========================================

export interface DishRecipeMeta {
  dishId: string;
  rawMaterialId: RawMaterialId;
  rawCostPerBatch: number;
  batchYield: number;
  prodSeconds: number;
  starterResearched: boolean;
  minShopLevel: number;
  minStallLevel: 1 | 2 | 3;
  requiredChefTier: 1 | 2 | 3;
  researchRawCost: number;
  researchCashCost: number;
}

export const DISH_RECIPES: Record<string, DishRecipeMeta> = {
  prawns: {
    dishId: 'prawns',
    rawMaterialId: 'seafood_ice',
    rawCostPerBatch: 2,
    batchYield: 4,
    prodSeconds: 2.6,
    starterResearched: true,
    minShopLevel: 1,
    minStallLevel: 1,
    requiredChefTier: 1,
    researchRawCost: 0,
    researchCashCost: 0,
  },
  beef_rolls: {
    dishId: 'beef_rolls',
    rawMaterialId: 'meat',
    rawCostPerBatch: 2,
    batchYield: 5,
    prodSeconds: 2.0,
    starterResearched: true,
    minShopLevel: 1,
    minStallLevel: 1,
    requiredChefTier: 1,
    researchRawCost: 0,
    researchCashCost: 0,
  },
  veggies_balls: {
    dishId: 'veggies_balls',
    rawMaterialId: 'veggie',
    rawCostPerBatch: 2,
    batchYield: 6,
    prodSeconds: 1.8,
    starterResearched: true,
    minShopLevel: 1,
    minStallLevel: 1,
    requiredChefTier: 1,
    researchRawCost: 0,
    researchCashCost: 0,
  },
  garlic_scallops: {
    dishId: 'garlic_scallops',
    rawMaterialId: 'seafood_ice',
    rawCostPerBatch: 2,
    batchYield: 4,
    prodSeconds: 3.4,
    starterResearched: true,
    minShopLevel: 1,
    minStallLevel: 1,
    requiredChefTier: 1,
    researchRawCost: 0,
    researchCashCost: 0,
  },
  oysters: {
    dishId: 'oysters',
    rawMaterialId: 'seafood_ice',
    rawCostPerBatch: 3,
    batchYield: 4,
    prodSeconds: 3.0,
    starterResearched: false,
    minShopLevel: 1,
    minStallLevel: 1,
    requiredChefTier: 1,
    researchRawCost: 6,
    researchCashCost: 140,
  },
  durian_craft: {
    dishId: 'durian_craft',
    rawMaterialId: 'beverage',
    rawCostPerBatch: 2,
    batchYield: 5,
    prodSeconds: 2.2,
    starterResearched: true,
    minShopLevel: 1,
    minStallLevel: 1,
    requiredChefTier: 1,
    researchRawCost: 4,
    researchCashCost: 120,
  },
  bbq_garlic_oyster: {
    dishId: 'bbq_garlic_oyster',
    rawMaterialId: 'seafood_ice',
    rawCostPerBatch: 2,
    batchYield: 4,
    prodSeconds: 3.5,
    starterResearched: false,
    minShopLevel: 1,
    minStallLevel: 1,
    requiredChefTier: 1,
    researchRawCost: 6,
    researchCashCost: 180,
  },
  teppan_lamb: {
    dishId: 'teppan_lamb',
    rawMaterialId: 'meat',
    rawCostPerBatch: 3,
    batchYield: 4,
    prodSeconds: 3.8,
    starterResearched: false,
    minShopLevel: 2,
    minStallLevel: 2,
    requiredChefTier: 1,
    researchRawCost: 8,
    researchCashCost: 260,
  },
  teppan_foie_gras: {
    dishId: 'teppan_foie_gras',
    rawMaterialId: 'meat',
    rawCostPerBatch: 4,
    batchYield: 3,
    prodSeconds: 4.5,
    starterResearched: false,
    minShopLevel: 3,
    minStallLevel: 2,
    requiredChefTier: 2,
    researchRawCost: 10,
    researchCashCost: 420,
  },
  salmon: {
    dishId: 'salmon',
    rawMaterialId: 'seafood_live',
    rawCostPerBatch: 2,
    batchYield: 4,
    prodSeconds: 3.4,
    starterResearched: false,
    minShopLevel: 2,
    minStallLevel: 1,
    requiredChefTier: 1,
    researchRawCost: 6,
    researchCashCost: 240,
  },
  sweet_shrimp_sushi: {
    dishId: 'sweet_shrimp_sushi',
    rawMaterialId: 'seafood_live',
    rawCostPerBatch: 3,
    batchYield: 4,
    prodSeconds: 3.8,
    starterResearched: false,
    minShopLevel: 2,
    minStallLevel: 2,
    requiredChefTier: 2,
    researchRawCost: 8,
    researchCashCost: 340,
  },
  typhoon_crab: {
    dishId: 'typhoon_crab',
    rawMaterialId: 'seafood_ice',
    rawCostPerBatch: 3,
    batchYield: 4,
    prodSeconds: 4.0,
    starterResearched: false,
    minShopLevel: 2,
    minStallLevel: 2,
    requiredChefTier: 1,
    researchRawCost: 8,
    researchCashCost: 320,
  },
  wagyu: {
    dishId: 'wagyu',
    rawMaterialId: 'meat',
    rawCostPerBatch: 3,
    batchYield: 4,
    prodSeconds: 3.2,
    starterResearched: false,
    minShopLevel: 2,
    minStallLevel: 2,
    requiredChefTier: 2,
    researchRawCost: 8,
    researchCashCost: 380,
  },
  abalone_live: {
    dishId: 'abalone_live',
    rawMaterialId: 'seafood_live',
    rawCostPerBatch: 3,
    batchYield: 3,
    prodSeconds: 3.5,
    starterResearched: false,
    minShopLevel: 2,
    minStallLevel: 1,
    requiredChefTier: 1,
    researchRawCost: 8,
    researchCashCost: 420,
  },
  lobster: {
    dishId: 'lobster',
    rawMaterialId: 'seafood_live',
    rawCostPerBatch: 4,
    batchYield: 3,
    prodSeconds: 4.0,
    starterResearched: false,
    minShopLevel: 3,
    minStallLevel: 2,
    requiredChefTier: 2,
    researchRawCost: 12,
    researchCashCost: 640,
  },
  king_crab: {
    dishId: 'king_crab',
    rawMaterialId: 'seafood_live',
    rawCostPerBatch: 5,
    batchYield: 3,
    prodSeconds: 4.6,
    starterResearched: false,
    minShopLevel: 4,
    minStallLevel: 3,
    requiredChefTier: 3,
    researchRawCost: 16,
    researchCashCost: 980,
  },
  bluefin_toro: {
    dishId: 'bluefin_toro',
    rawMaterialId: 'seafood_live',
    rawCostPerBatch: 4,
    batchYield: 3,
    prodSeconds: 4.4,
    starterResearched: false,
    minShopLevel: 4,
    minStallLevel: 3,
    requiredChefTier: 3,
    researchRawCost: 14,
    researchCashCost: 860,
  },
  dimsum_shrimp: {
    dishId: 'dimsum_shrimp',
    rawMaterialId: 'seafood_ice',
    rawCostPerBatch: 2,
    batchYield: 5,
    prodSeconds: 3.2,
    starterResearched: false,
    minShopLevel: 1,
    minStallLevel: 1,
    requiredChefTier: 1,
    researchRawCost: 6,
    researchCashCost: 180,
  },
  steamed_turbot: {
    dishId: 'steamed_turbot',
    rawMaterialId: 'seafood_ice',
    rawCostPerBatch: 3,
    batchYield: 4,
    prodSeconds: 4.0,
    starterResearched: false,
    minShopLevel: 2,
    minStallLevel: 2,
    requiredChefTier: 2,
    researchRawCost: 9,
    researchCashCost: 360,
  },
  marinated_crab: {
    dishId: 'marinated_crab',
    rawMaterialId: 'seafood_live',
    rawCostPerBatch: 3,
    batchYield: 4,
    prodSeconds: 3.8,
    starterResearched: false,
    minShopLevel: 2,
    minStallLevel: 1,
    requiredChefTier: 1,
    researchRawCost: 8,
    researchCashCost: 340,
  },
  drunken_shrimp: {
    dishId: 'drunken_shrimp',
    rawMaterialId: 'seafood_live',
    rawCostPerBatch: 3,
    batchYield: 4,
    prodSeconds: 3.6,
    starterResearched: false,
    minShopLevel: 3,
    minStallLevel: 2,
    requiredChefTier: 2,
    researchRawCost: 10,
    researchCashCost: 480,
  },
  carved_ribeye: {
    dishId: 'carved_ribeye',
    rawMaterialId: 'meat',
    rawCostPerBatch: 3,
    batchYield: 4,
    prodSeconds: 3.8,
    starterResearched: false,
    minShopLevel: 2,
    minStallLevel: 1,
    requiredChefTier: 1,
    researchRawCost: 8,
    researchCashCost: 360,
  },
  tomahawk_steak: {
    dishId: 'tomahawk_steak',
    rawMaterialId: 'meat',
    rawCostPerBatch: 5,
    batchYield: 3,
    prodSeconds: 4.6,
    starterResearched: false,
    minShopLevel: 4,
    minStallLevel: 2,
    requiredChefTier: 3,
    researchRawCost: 14,
    researchCashCost: 780,
  },
};

export function getDishRecipeMeta(dishId: string): DishRecipeMeta {
  return (
    DISH_RECIPES[dishId] ?? {
      dishId,
      rawMaterialId: 'seafood_ice',
      rawCostPerBatch: 2,
      batchYield: 4,
      prodSeconds: 3.0,
      starterResearched: false,
      minShopLevel: 1,
      minStallLevel: 1,
      requiredChefTier: 1,
      researchRawCost: 6,
      researchCashCost: 220,
    }
  );
}

// ==========================================
// 6. BROTH PREP TIMES, LOGISTICS UPGRADES & MANAGER MOOD
// ==========================================

export const BROTH_PREP_SECONDS: Record<string, number> = {
  clear_kelp: 1.6,
  tomato_seafood: 2.0,
  spicy_tallow: 2.6,
  mushroom_bamboo: 2.4,
  tomyum_royal: 3.0,
  golden_fishmaw: 3.6,
  herbal_tonic: 3.4,
};

export function getBrothPrepSeconds(brothId: string): number {
  return BROTH_PREP_SECONDS[brothId] ?? 2.2;
}

export const LOGISTICS_UPGRADE_COSTS = {
  BUSSING_CART_MANUAL: 360, // 手推收餐车：一次收 4 桌脏餐具
  BUSSING_CART_AUTO: 980, // 自动收餐车：无人巡航自动收 6 桌脏餐具
  AUTO_DISHWASHER: 780, // 自动洗碗机：洗消间高速全自动洗盘
  MATERIAL_CART_MANUAL: 340, // 原料平板拖车：一次运 10 份原料至档口
  MATERIAL_CART_AUTO: 920, // 自动原料拖车：无人巡航自动向缺料档口运原材
  TABLEWARE_CART_MANUAL: 320, // 餐具平板拖车：一次运 6 套干净餐具至消毒柜
  TABLEWARE_CART_AUTO: 880, // 自动餐具拖车：无人巡航自动补满前场消毒柜
} as const;

export const MANAGER_MOOD_META: Record<
  ManagerMoodId,
  { label: string; color: string; scoldChance: number; moraleDelta: number; note: string }
> = {
  ECSTATIC: {
    label: '神采飞扬',
    color: '#4ADE80',
    scoldChance: 0,
    moraleDelta: 6,
    note: '豪华办公室令店长心情极佳，团队士气稳步提升。',
  },
  GOOD: {
    label: '心情愉悦',
    color: '#86EFAC',
    scoldChance: 0,
    moraleDelta: 3,
    note: '店长干劲十足，与员工沟通顺畅。',
  },
  CALM: {
    label: '状态平稳',
    color: '#E8C97A',
    scoldChance: 0.08,
    moraleDelta: 0,
    note: '情绪平稳，正常运营。',
  },
  IRRITABLE: {
    label: '略显烦躁',
    color: '#FB923C',
    scoldChance: 0.35,
    moraleDelta: -6,
    note: '办公环境简陋令店长容易烦躁，营业中可能训斥员工降低满意度！',
  },
  FURIOUS: {
    label: '焦头烂额',
    color: '#F87171',
    scoldChance: 0.65,
    moraleDelta: -12,
    note: '店长今日心情极差，会频繁训斥员工大幅降低满意度！建议尽快升级办公室。',
  },
};

// Utility billing rates per second of active service (real-time settlement!)
export const UTILITY_RATE_PER_KW_SEC = 0.028;
export const UTILITY_RATE_PER_WATER_SEC = 0.022;
