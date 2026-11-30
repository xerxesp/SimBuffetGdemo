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
    frontW: 960,
    frontH: 640,
    maxTables: 6,
    maxStalls: 3,
    maxBackstageRooms: 5,
    maxStaff: 6,
    requiredPlayerLevel: 1,
    expandCost: 0,
    closureWeeks: 0,
    summary: '初始空地规模：前场可容纳 6 桌、3 档口、1 消毒柜、1 小料台；后场 5 间基础房位。',
  },
  2: {
    level: 2,
    title: '二级 · 东翼鲜味食肆',
    frontW: 1220,
    frontH: 700,
    maxTables: 20,
    maxStalls: 6,
    maxBackstageRooms: 7,
    maxStaff: 12,
    requiredPlayerLevel: 3,
    expandCost: 850,
    closureWeeks: 1,
    summary: '停业 1 周扩建东翼：前场 20 桌 / 6 档口，后场扩至 7 间房（可增建热厨、卫生间、活鲜库）。',
  },
  3: {
    level: 3,
    title: '三级 · 南庭海宴名馆',
    frontW: 1360,
    frontH: 880,
    maxTables: 45,
    maxStalls: 9,
    maxBackstageRooms: 8,
    maxStaff: 18,
    requiredPlayerLevel: 6,
    expandCost: 2200,
    closureWeeks: 2,
    summary: '停业 2 周扩建南庭：前场 45 桌 / 9 档口，后场扩至 8 间房（可增配男女淋浴与分库仓储）。',
  },
  4: {
    level: 4,
    title: '四级 · 东阁御宴大厅',
    frontW: 1520,
    frontH: 1020,
    maxTables: 72,
    maxStalls: 12,
    maxBackstageRooms: 9,
    maxStaff: 26,
    requiredPlayerLevel: 10,
    expandCost: 4800,
    closureWeeks: 2,
    summary: '停业 2 周扩建东阁：前场 72 桌 / 12 档口，后场扩至 9 间房，支撑全自动化拖车物流。',
  },
  5: {
    level: 5,
    title: '五级 · 传奇百桌沸鼎城',
    frontW: 1680,
    frontH: 1140,
    maxTables: 100,
    maxStalls: 15,
    maxBackstageRooms: 10,
    maxStaff: 36,
    requiredPlayerLevel: 14,
    expandCost: 8800,
    closureWeeks: 3,
    summary: '停业 3 周封顶扩建：前场满编 100 桌 / 15 档口，后场 10 间全功能房！',
  },
};

export function getMapExpansionTier(level: number): MapExpansionTierDef {
  const lv = Math.max(1, Math.min(5, Math.floor(level || 1))) as 1 | 2 | 3 | 4 | 5;
  return MAP_EXPANSION_TIERS[lv];
}

// ==========================================
// 2. BACKSTAGE 10 ROOM SLOTS & DEFINITIONS
// ==========================================

export interface BackstageFootprintRect {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'NORTH_WING' | 'ARCH_BRIDGE' | 'SOUTH_BAY';
}

export function getBackstageCorridorMaxX(shopLevel: number): number {
  return shopLevel >= 5 ? 1136 : 936;
}

export function getBackstageOuterMaxX(shopLevel: number): number {
  return shopLevel >= 5 ? 1156 : 960;
}

/**
 * Returns ONLY the unlocked backstage ground rectangles (in backstage local coords x,y where y in 0..642)
 * so locked plots remain completely hidden until unlocked by shop level upgrades.
 * The 3 south archway bridges (west x=216, center x=480, east x=744) are always unlocked and unobstructed.
 */
export function getBackstageUnlockedFootprints(shopLevel: number): BackstageFootprintRect[] {
  const lv = Math.max(1, Math.min(5, Math.floor(shopLevel || 1)));
  const rects: BackstageFootprintRect[] = [
    // Fixed Lv.1 North Wing (5 starter slots + central corridor) — expands east at Lv.5 for bs_10
    { x: 0, y: 0, w: lv >= 5 ? 1156 : 960, h: 360, kind: 'NORTH_WING' },
    // 3 dedicated unobstructed archway passages connecting central corridor -> Front Hall
    { x: 188, y: 360, w: 56, h: 282, kind: 'ARCH_BRIDGE' },
    { x: 450, y: 360, w: 60, h: 282, kind: 'ARCH_BRIDGE' },
    { x: 714, y: 360, w: 60, h: 282, kind: 'ARCH_BRIDGE' },
  ];
  if (lv >= 2) {
    // Lv.2 unlocks South-West (bs_6) & South-Mid-West (bs_7)
    rects.push(
      { x: 0, y: 360, w: 188, h: 282, kind: 'SOUTH_BAY' },
      { x: 244, y: 360, w: 206, h: 282, kind: 'SOUTH_BAY' }
    );
  }
  if (lv >= 3) {
    // Lv.3 unlocks South-Mid-East (bs_8)
    rects.push({ x: 510, y: 360, w: 204, h: 282, kind: 'SOUTH_BAY' });
  }
  if (lv >= 4) {
    // Lv.4 unlocks South-East (bs_9)
    rects.push({ x: 774, y: 360, w: 186, h: 282, kind: 'SOUTH_BAY' });
  }
  return rects;
}

export function createDefaultBackstageSlots(): BackstageRoomSlot[] {
  // Fixed Lv.1 starter layout: 5 north-row room slots (y=24..274) facing central corridor (y=286..354),
  // leaving all 3 south archway bridges (x=216, 480, 744) 100% open & unobstructed.
  // Lv.2 unlocks bs_6 & bs_7 (south bays), Lv.3 unlocks bs_8, Lv.4 unlocks bs_9, Lv.5 unlocks bs_10 (east north wing).
  const slots: Array<{
    slotId: string;
    label: string;
    minShopLevel: number;
    x: number;
    y: number;
    w: number;
    h: number;
    isTop: boolean;
  }> = [
    // Lv.1 (5 fixed starter slots along North Row)
    { slotId: 'bs_1', label: '后场 1 号位（北一）', minShopLevel: 1, x: 24, y: 24, w: 174, h: 250, isTop: true },
    { slotId: 'bs_2', label: '后场 2 号位（北二）', minShopLevel: 1, x: 208, y: 24, w: 174, h: 250, isTop: true },
    { slotId: 'bs_3', label: '后场 3 号位（北三）', minShopLevel: 1, x: 392, y: 24, w: 174, h: 250, isTop: true },
    { slotId: 'bs_4', label: '后场 4 号位（北四）', minShopLevel: 1, x: 576, y: 24, w: 174, h: 250, isTop: true },
    { slotId: 'bs_5', label: '后场 5 号位（北五）', minShopLevel: 1, x: 760, y: 24, w: 176, h: 250, isTop: true },
    // Lv.2 (+2 = 7 slots, South bays cleanly tucked beside West & Center archways)
    { slotId: 'bs_6', label: '后场 6 号位（南西）', minShopLevel: 2, x: 20, y: 366, w: 162, h: 244, isTop: false },
    { slotId: 'bs_7', label: '后场 7 号位（南偏西）', minShopLevel: 2, x: 250, y: 366, w: 194, h: 244, isTop: false },
    // Lv.3 (+1 = 8 slots, South bay between Center & East archways)
    { slotId: 'bs_8', label: '后场 8 号位（南偏东）', minShopLevel: 3, x: 516, y: 366, w: 192, h: 244, isTop: false },
    // Lv.4 (+1 = 9 slots, South-East bay east of East archway)
    { slotId: 'bs_9', label: '后场 9 号位（南东）', minShopLevel: 4, x: 780, y: 366, w: 158, h: 244, isTop: false },
    // Lv.5 (+1 = 10 slots, North-East expansion bay)
    { slotId: 'bs_10', label: '后场 10 号位（东翼北扩）', minShopLevel: 5, x: 960, y: 24, w: 176, h: 250, isTop: true },
  ];

  return slots.map((s) => ({
    slotId: s.slotId,
    label: s.label,
    minShopLevel: s.minShopLevel,
    x: s.x,
    y: s.y,
    w: s.w,
    h: s.h,
    doorX: s.x + Math.round(s.w * 0.5),
    doorY: s.isTop ? s.y + s.h : s.y,
    roomKind: null,
    level: 1,
  }));
}

export interface BackstageRoomDef {
  kind: BackstageRoomKind;
  name: string;
  shortName: string;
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

export const BACKSTAGE_ROOM_DEFS: Record<BackstageRoomKind, BackstageRoomDef> = {
  warehouse_basic: {
    kind: 'warehouse_basic',
    name: '初级仓库',
    shortName: '初级仓库',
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
// 3. FRONT-HALL 15 FIXED STALL PADS & 10 STALL TYPES
// Lv.1=3 pads, Lv.2=6 pads, Lv.3=9 pads, Lv.4=12 pads, Lv.5=15 pads
// ==========================================

export function createDefaultFrontStalls(): FrontStallSlot[] {
  const defs: Array<{
    padId: string;
    label: string;
    minShopLevel: number;
    x: number;
    y: number;
    w: number;
    h: number;
    orientation: 'HORIZONTAL' | 'VERTICAL';
  }> = [
    // Lv.1 (3 pads along north wall)
    { padId: 'stall_1', label: '1号 · 北厅西档口', minShopLevel: 1, x: 150, y: 120, w: 204, h: 64, orientation: 'HORIZONTAL' },
    { padId: 'stall_2', label: '2号 · 北厅中档口', minShopLevel: 1, x: 386, y: 120, w: 204, h: 64, orientation: 'HORIZONTAL' },
    { padId: 'stall_3', label: '3号 · 北厅东档口', minShopLevel: 1, x: 622, y: 120, w: 204, h: 64, orientation: 'HORIZONTAL' },
    // Lv.2 (+3 = 6 pads, East wing)
    { padId: 'stall_4', label: '4号 · 东翼北档口', minShopLevel: 2, x: 868, y: 120, w: 204, h: 64, orientation: 'HORIZONTAL' },
    { padId: 'stall_5', label: '5号 · 东廊上档口', minShopLevel: 2, x: 1106, y: 210, w: 90, h: 156, orientation: 'VERTICAL' },
    { padId: 'stall_6', label: '6号 · 东廊下档口', minShopLevel: 2, x: 1106, y: 396, w: 90, h: 156, orientation: 'VERTICAL' },
    // Lv.3 (+3 = 9 pads, West & South-East)
    { padId: 'stall_7', label: '7号 · 西廊北档口', minShopLevel: 3, x: 24, y: 220, w: 90, h: 156, orientation: 'VERTICAL' },
    { padId: 'stall_8', label: '8号 · 西廊中档口', minShopLevel: 3, x: 24, y: 406, w: 90, h: 156, orientation: 'VERTICAL' },
    { padId: 'stall_9', label: '9号 · 东廊南档口', minShopLevel: 3, x: 1246, y: 584, w: 90, h: 156, orientation: 'VERTICAL' },
    // Lv.4 (+3 = 12 pads, South wing)
    { padId: 'stall_10', label: '10号 · 东阁旗舰档', minShopLevel: 4, x: 1406, y: 210, w: 90, h: 156, orientation: 'VERTICAL' },
    { padId: 'stall_11', label: '11号 · 东阁南明档', minShopLevel: 4, x: 1406, y: 420, w: 90, h: 156, orientation: 'VERTICAL' },
    { padId: 'stall_12', label: '12号 · 南庭西档口', minShopLevel: 4, x: 260, y: 920, w: 210, h: 64, orientation: 'HORIZONTAL' },
    // Lv.5 (+3 = 15 pads, Grand Citadel)
    { padId: 'stall_13', label: '13号 · 南庭中档口', minShopLevel: 5, x: 520, y: 1036, w: 220, h: 64, orientation: 'HORIZONTAL' },
    { padId: 'stall_14', label: '14号 · 南庭东档口', minShopLevel: 5, x: 790, y: 1036, w: 220, h: 64, orientation: 'HORIZONTAL' },
    { padId: 'stall_15', label: '15号 · 东殿主明档', minShopLevel: 5, x: 1564, y: 620, w: 90, h: 168, orientation: 'VERTICAL' },
  ];

  return defs.map((d) => ({
    ...d,
    zoneId: null,
    level: 1,
    rawBuffer: 0,
    dishConfigs: [],
    assignedStaffIds: [],
  }));
}

export type StallServiceMode = 'CATCH_STAFF' | 'SELF_SERVE' | 'HOT_KITCHEN' | 'CHEF_PRODUCE';

export interface StallTypeDef {
  id: BuffetZoneId;
  name: string;
  shortName: string;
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
  sashimi_sushi: {
    id: 'sashimi_sushi',
    name: '刺身日料档',
    shortName: '刺身日料',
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
  steam_dimsum: {
    id: 'steam_dimsum',
    name: '蒸笼海鲜档',
    shortName: '蒸笼海鲜',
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
  live_seafood: {
    id: 'live_seafood',
    name: '活捞海鲜档',
    shortName: '活捞海鲜',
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
  raw_marinated: {
    id: 'raw_marinated',
    name: '潮汕生腌区',
    shortName: '生腌区',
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
  wagyu_carving: {
    id: 'wagyu_carving',
    name: '现切肉档',
    shortName: '现切档',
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
