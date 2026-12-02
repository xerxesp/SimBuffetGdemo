import {
  BACKSTAGE_BAY_DEFS,
  BACKSTAGE_ROOM_DEFS,
  computeBaySubRect,
  createDefaultBackstageSlots,
  createDefaultFrontStalls,
  DEFAULT_STALL_HEIGHT,
  DEFAULT_STALL_WIDTH,
  DISH_RECIPES,
  findBayPlacementForRoom,
  FRONT_FIXTURE_COSTS,
  getBackstageBayDef,
  getBackstageRoomUnitSpan,
  getBackstageSlotRoomRect,
  getBrothPrepSeconds,
  getDishRecipeMeta,
  getDormitorySatisfactionBonus,
  getFreeSegmentsInBay,
  getMapExpansionTier,
  getRawMaterialSeasonalPrice,
  LOGISTICS_UPGRADE_COSTS,
  MANAGER_MOOD_META,
  RAW_MATERIAL_DEFS,
  RAW_MATERIAL_ORDER,
  STALL_TYPE_DEFS,
  UTILITY_RATE_PER_KW_SEC,
  UTILITY_RATE_PER_WATER_SEC,
} from '../data/buildingConfig';
import {
  getFrontHallBounds,
  getFrontHallEntranceLayout,
  getRequiredTraitForStall,
  SEAFOOD_CATALOG,
  staffHasTrait,
} from '../data/gameConfig';
import { findNearestFrontBackArchway } from '../data/policyAndTechConfig';
import {
  BackstageRoomKind,
  BackstageRoomSlot,
  BuffetZoneId,
  BuildSystemState,
  CustomerParty,
  DiningTable,
  DynamicGuestWalker,
  FacilitySceneId,
  FrontFixture,
  FrontStallSlot,
  GameWorld,
  HiredStaff,
  LogisticsCartEntity,
  ManagerMoodId,
  RawMaterialId,
  SpecialStaffId,
} from '../types/game';
import { sound } from '../utils/sound';

const BACKSTAGE_WORLD_OFFSET_Y = -662;

let buildUid = 1;
function nextBuildId(prefix: string): string {
  buildUid += 1;
  return `${prefix}_${Date.now().toString(36)}_${buildUid}`;
}

function pushBuildAlert(
  world: GameWorld,
  message: string,
  severity: 'info' | 'warning' | 'penalty' | 'success' = 'info'
) {
  world.alerts.unshift({
    id: nextBuildId('alert'),
    timeText: `第${world.day}周`,
    message,
    severity,
  });
  if (world.alerts.length > 18) {
    world.alerts.length = 18;
  }
}

function pushBuildFloat(world: GameWorld, x: number, y: number, text: string, color: string) {
  world.floatingTexts.push({
    id: nextBuildId('ft'),
    x,
    y,
    text,
    color,
    life: 1.5,
    maxLife: 1.5,
    size: 13,
  });
}

export function createStarterResearchedDishes(): string[] {
  return Object.values(DISH_RECIPES)
    .filter((r) => r.starterResearched)
    .map((r) => r.dishId);
}

export function createEmptyBuildState(): BuildSystemState {
  return {
    backstageSlots: createDefaultBackstageSlots(),
    frontStalls: createDefaultFrontStalls(),
    frontFixtures: [],
    rawMaterials: {
      veggie: 0,
      seasoning: 0,
      beverage: 0,
      meat: 0,
      seafood_ice: 0,
      seafood_live: 0,
    },
    researchedDishIds: createStarterResearchedDishes(),
    logistics: {
      bussingCartLevel: 0,
      autoDishwasher: false,
      materialCartLevel: 0,
      tablewareCartLevel: 0,
    },
    powerSupply: 0,
    powerDemand: 0,
    powerOutage: false,
    waterSupply: 0,
    waterDemand: 0,
    waterOutage: false,
    utilityCostToday: 0,
    managerMood: 'CALM',
    managerMoodScore: 60,
    scoldCooldown: 14,
    dishwashOverloaded: false,
    dishwashCapacity: 0,
    restroomOccupied: 0,
    restroomQueueCount: 0,
    restroomCapacity: 0,
    dormitoryBeds: 0,
    unhousedStaffCount: 0,
    warehouseCapacity: 0,
    hasAmbientWarehouse: false,
    hasLiveWarehouse: false,
    closedForConstructionThisWeek: false,
    expansionWeeksRemaining: 0,
    pendingExpansionLevel: null,
    day1TutorialCompleted: false,
    guestWalkers: [],
    autoCarts: [],
    brothPrepOrders: [],
    hotKitchenQueue: [],
  };
}

/**
 * Ensures `world.build` exists (also smoothly migrates legacy saves).
 */
export function ensureBuildState(world: GameWorld): BuildSystemState {
  if (world.build) {
    // Normalize all built backstage rooms to uniform full-size bays (1 room per equal bay, no S/M/L split)
    const usedBayIds = new Set<string>();
    const migratedBackstage: BackstageRoomSlot[] = [];
    for (const slot of world.build.backstageSlots) {
      if (!slot.roomKind) continue;
      const legacyKind = slot.roomKind as string;
      if (legacyKind === 'shower_male' || legacyKind === 'shower_female') {
        slot.roomKind = 'shower_room';
      }
      let targetBay =
        (slot.bayId ? getBackstageBayDef(slot.bayId) : undefined) ??
        getBackstageBayDef(slot.slotId);
      if (!targetBay || usedBayIds.has(targetBay.bayId)) {
        targetBay = BACKSTAGE_BAY_DEFS.find((b) => !usedBayIds.has(b.bayId));
      }
      if (!targetBay) continue;
      usedBayIds.add(targetBay.bayId);
      const span = getBackstageRoomUnitSpan(slot.roomKind);
      const rect = computeBaySubRect(targetBay, 0, span);
      slot.bayId = targetBay.bayId;
      slot.label = targetBay.label;
      slot.bayUnitStart = 0;
      slot.bayUnitSpan = span;
      slot.minShopLevel = targetBay.minShopLevel;
      slot.x = rect.x;
      slot.y = rect.y;
      slot.w = rect.w;
      slot.h = rect.h;
      slot.doorX = rect.doorX;
      slot.doorY = rect.doorY;
      migratedBackstage.push(slot);
    }
    world.build.backstageSlots = migratedBackstage;

    // Strip legacy unbuilt fixed stall pads so only player-placed built stalls remain
    world.build.frontStalls = world.build.frontStalls.filter((s) => s.zoneId !== null);
    return world.build;
  }
  const b = createEmptyBuildState();
  // Legacy save migration: pre-populate starter backstage rooms (1 per uniform bay) + built front stalls
  const hasExistingTables = world.tables.some((t) => t.status !== 'LOCKED');
  if (world.day > 1 || hasExistingTables) {
    const starterRooms: Array<{ bayId: string; kind: BackstageRoomKind }> = [
      { bayId: 'bs_1', kind: 'equipment_room' },
      { bayId: 'bs_2', kind: 'dish_washroom' },
      { bayId: 'bs_3', kind: 'warehouse_basic' },
      { bayId: 'bs_4', kind: 'office' },
      { bayId: 'bs_5', kind: 'dormitory' },
    ];
    if (world.shopLevel >= 2) {
      starterRooms.push(
        { bayId: 'bs_6', kind: 'hot_kitchen' },
        { bayId: 'bs_7', kind: 'restroom' }
      );
    }
    for (const item of starterRooms) {
      const bay = getBackstageBayDef(item.bayId);
      if (!bay) continue;
      const span = getBackstageRoomUnitSpan(item.kind);
      const rect = computeBaySubRect(bay, 0, span);
      b.backstageSlots.push({
        slotId: nextBuildId(bay.bayId),
        label: bay.label,
        minShopLevel: bay.minShopLevel,
        x: rect.x,
        y: rect.y,
        w: rect.w,
        h: rect.h,
        doorX: rect.doorX,
        doorY: rect.doorY,
        roomKind: item.kind,
        level: 1,
        bayId: bay.bayId,
        bayUnitStart: 0,
        bayUnitSpan: span,
      });
    }
    const starterZones: Array<{ zoneId: BuffetZoneId; x: number; y: number }> = [
      { zoneId: 'ice_seafood', x: 210, y: 118 },
      { zoneId: 'hotpot_sides', x: 616, y: 118 },
      { zoneId: 'drinks_dessert', x: 1020, y: 118 },
    ];
    starterZones.forEach((sz, idx) => {
      b.frontStalls.push({
        padId: nextBuildId('stall'),
        label: `${STALL_TYPE_DEFS[sz.zoneId].shortName} #${idx + 1}`,
        minShopLevel: STALL_TYPE_DEFS[sz.zoneId].minShopLevel,
        x: sz.x,
        y: sz.y,
        w: DEFAULT_STALL_WIDTH,
        h: DEFAULT_STALL_HEIGHT,
        orientation: 'HORIZONTAL',
        zoneId: sz.zoneId,
        level: 1,
        rawBuffer: 12,
        dishConfigs: getStarterDishConfigsForZone(sz.zoneId, b.researchedDishIds, 1),
        assignedStaffIds: [],
      });
    });
    b.frontFixtures.push(
      { id: nextBuildId('fix'), kind: 'STERILIZER', x: 220, y: 230, stock: 16, maxStock: 24 },
      { id: nextBuildId('fix'), kind: 'SAUCE_BAR', x: 340, y: 230, stock: 22, maxStock: 30 },
      { id: nextBuildId('fix'), kind: 'BROTH_COUNTER', x: 460, y: 230, stock: 16, maxStock: 20 }
    );
    b.rawMaterials = {
      veggie: 16,
      seasoning: 16,
      beverage: 12,
      meat: 12,
      seafood_ice: 16,
      seafood_live: 0,
    };
    b.day1TutorialCompleted = true;
  }
  world.build = b;
  recomputeBuildMetrics(world);
  return b;
}

export function getStarterDishConfigsForZone(
  zoneId: BuffetZoneId,
  researchedIds: string[],
  level: 1 | 2 | 3
) {
  const maxDishes = STALL_TYPE_DEFS[zoneId].maxDishesByLevel[level - 1];
  const candidates = SEAFOOD_CATALOG.filter(
    (d) => d.zone === zoneId && researchedIds.includes(d.id)
  );
  return candidates.slice(0, maxDishes).map((d) => ({
    dishId: d.id,
    targetStock: 6,
    currentStock: 0,
    prodProgress: 0,
  }));
}

export function getTotalRawMaterialStock(build: BuildSystemState): number {
  return RAW_MATERIAL_ORDER.reduce((sum, id) => sum + (build.rawMaterials[id] ?? 0), 0);
}

export function findBuiltBackstageSlot(
  build: BuildSystemState,
  kind: BackstageRoomKind
): BackstageRoomSlot | undefined {
  return build.backstageSlots.find((s) => s.roomKind === kind);
}

export function findAnyWarehouseSlot(build: BuildSystemState): BackstageRoomSlot | undefined {
  return build.backstageSlots.find(
    (s) =>
      s.roomKind === 'warehouse_live' ||
      s.roomKind === 'warehouse_ambient' ||
      s.roomKind === 'warehouse_basic'
  );
}

export function getActiveTableCount(world: GameWorld): number {
  return world.tables.filter((t) => t.status !== 'LOCKED').length;
}

export function getBuiltStallCount(build: BuildSystemState): number {
  return build.frontStalls.filter((s) => s.zoneId !== null).length;
}

export function getBuiltBackstageCount(build: BuildSystemState): number {
  return build.backstageSlots.filter((s) => s.roomKind !== null).length;
}

export function recomputeBuildMetrics(world: GameWorld): void {
  const build = ensureBuildState(world);

  let powerSupply = 0;
  let powerDemand = 0;
  let waterSupply = 0;
  let waterDemand = 0;
  let warehouseCap = 0;
  let hasAmbient = false;
  let hasLive = false;
  let dishwashCap = 0;
  let dormBeds = 0;
  let restroomCap = 0;

  for (const slot of build.backstageSlots) {
    if (!slot.roomKind) continue;
    const def = BACKSTAGE_ROOM_DEFS[slot.roomKind];
    const lvIdx = Math.max(0, Math.min(2, slot.level - 1));
    const p = def.powerDemandByLevel[lvIdx];
    const w = def.waterDemandByLevel[lvIdx];
    if (p < 0) powerSupply += -p;
    else powerDemand += p;
    if (w < 0) waterSupply += -w;
    else waterDemand += w;

    const cap = def.capacityByLevel[lvIdx];
    if (slot.roomKind === 'warehouse_basic') {
      warehouseCap += cap;
    } else if (slot.roomKind === 'warehouse_ambient') {
      warehouseCap += cap;
      hasAmbient = true;
    } else if (slot.roomKind === 'warehouse_live') {
      warehouseCap += cap;
      hasLive = true;
    } else if (slot.roomKind === 'dish_washroom') {
      dishwashCap += cap;
    } else if (slot.roomKind === 'dormitory') {
      dormBeds += cap;
    } else if (slot.roomKind === 'restroom') {
      restroomCap += cap;
    }
  }

  // Front-hall stalls & fixtures power demand
  const builtZones = new Set<BuffetZoneId>();
  for (const stall of build.frontStalls) {
    if (!stall.zoneId) continue;
    builtZones.add(stall.zoneId);
    const sDef = STALL_TYPE_DEFS[stall.zoneId];
    powerDemand += sDef.powerDemandByLevel[stall.level - 1];
  }
  const activeTables = getActiveTableCount(world);
  powerDemand += Math.ceil(activeTables * 0.5);
  for (const fix of build.frontFixtures) {
    if (fix.kind === 'STERILIZER') powerDemand += 2;
    else if (fix.kind === 'BROTH_COUNTER') powerDemand += 3;
  }
  if (build.logistics.autoDishwasher) {
    powerDemand += 6;
    waterDemand += 4;
  }
  if (build.logistics.bussingCartLevel === 2) powerDemand += 3;
  if (build.logistics.materialCartLevel === 2) powerDemand += 3;
  if (build.logistics.tablewareCartLevel === 2) powerDemand += 3;

  build.powerSupply = powerSupply;
  build.powerDemand = powerDemand;
  build.powerOutage = powerDemand > powerSupply || (powerDemand > 0 && powerSupply === 0);
  build.waterSupply = waterSupply;
  build.waterDemand = waterDemand;
  build.waterOutage = waterDemand > waterSupply || (waterDemand > 0 && waterSupply === 0);

  build.warehouseCapacity = warehouseCap;
  build.hasAmbientWarehouse = hasAmbient;
  build.hasLiveWarehouse = hasLive;
  build.dishwashCapacity = dishwashCap;
  build.dishwashOverloaded = dishwashCap > 0 && world.dirtyDishes > dishwashCap;
  build.dormitoryBeds = dormBeds;
  build.unhousedStaffCount = Math.max(0, world.staff.length - dormBeds);
  build.restroomCapacity = restroomCap;

  // Sync legacy fields so existing UI/save/story hooks stay accurate
  world.unlockedZones = Array.from(builtZones);
  const activeDishes = new Set<string>();
  const newBuffetSlots: GameWorld['buffetSlots'] = [];
  let slotCounter = 0;
  for (const stall of build.frontStalls) {
    if (!stall.zoneId) continue;
    for (const dc of stall.dishConfigs) {
      activeDishes.add(dc.dishId);
      newBuffetSlots.push({
        slotIndex: slotCounter++,
        itemId: dc.dishId,
        stock: dc.currentStock,
        maxStock: Math.max(1, dc.targetStock),
        x: stall.x + stall.w * 0.5,
        y: stall.y + stall.h * 0.5,
        lastGrabFlash: 0,
      });
    }
  }
  world.activeSeafoodIds = Array.from(activeDishes);
  world.buffetSlots = newBuffetSlots;
  world.tableLimit = getMapExpansionTier(world.shopLevel).maxTables;
  world.rawIngredients = getTotalRawMaterialStock(build);
  world.rawIngredientsMax = Math.max(20, warehouseCap);

  // Ensure automated carts exist if unlocked
  syncAutomatedCarts(build);
}

function syncAutomatedCarts(build: BuildSystemState) {
  const wanted: Array<{ kind: LogisticsCartEntity['kind']; maxLoad: number }> = [];
  if (build.logistics.bussingCartLevel === 2) wanted.push({ kind: 'BUSSING', maxLoad: 6 });
  if (build.logistics.materialCartLevel === 2) wanted.push({ kind: 'MATERIAL', maxLoad: 12 });
  if (build.logistics.tablewareCartLevel === 2) wanted.push({ kind: 'TABLEWARE', maxLoad: 8 });

  for (const w of wanted) {
    if (!build.autoCarts.some((c) => c.kind === w.kind)) {
      build.autoCarts.push({
        id: nextBuildId(`cart_${w.kind}`),
        kind: w.kind,
        auto: true,
        x: 420,
        y: 90,
        targetX: 420,
        targetY: 90,
        load: 0,
        maxLoad: w.maxLoad,
        phase: 'IDLE',
        walkCycle: 0,
        facing: Math.PI / 2,
      });
    }
  }
}

export function rollDailyManagerMood(world: GameWorld): void {
  const build = ensureBuildState(world);
  const office = findBuiltBackstageSlot(build, 'office');
  const lv = office ? office.level : 0;
  const r = Math.random();
  let mood: ManagerMoodId = 'CALM';
  if (lv <= 1) {
    // Starter office: higher chance of irritable/furious
    if (r < 0.22) mood = 'FURIOUS';
    else if (r < 0.55) mood = 'IRRITABLE';
    else if (r < 0.86) mood = 'CALM';
    else mood = 'GOOD';
  } else if (lv === 2) {
    if (r < 0.12) mood = 'IRRITABLE';
    else if (r < 0.42) mood = 'CALM';
    else if (r < 0.82) mood = 'GOOD';
    else mood = 'ECSTATIC';
  } else {
    if (r < 0.15) mood = 'CALM';
    else if (r < 0.55) mood = 'GOOD';
    else mood = 'ECSTATIC';
  }
  build.managerMood = mood;
  build.managerMoodScore =
    mood === 'ECSTATIC' ? 95 : mood === 'GOOD' ? 78 : mood === 'CALM' ? 60 : mood === 'IRRITABLE' ? 35 : 15;
  build.scoldCooldown = 12 + Math.random() * 10;
}

function markConstructionClosureIfNeeded(world: GameWorld, actionDesc: string) {
  const build = ensureBuildState(world);
  if (world.day > 1 || build.day1TutorialCompleted) {
    if (!build.closedForConstructionThisWeek) {
      build.closedForConstructionThisWeek = true;
      pushBuildAlert(
        world,
        `${actionDesc}：本周已进入停业施工状态，完成规划后点击「结束本周施工」进入次周营业。`,
        'warning'
      );
    }
  }
}

// ==========================================
// DAY-1 GUIDED CONSTRUCTION CHECKLIST
// ==========================================

export interface Day1GuideStep {
  id: string;
  area: 'BACKSTAGE' | 'FRONT' | 'OFFICE';
  title: string;
  purpose: string;
  done: boolean;
}

export function getDay1GuideChecklist(world: GameWorld): Day1GuideStep[] {
  const build = ensureBuildState(world);
  const hasEquip = Boolean(findBuiltBackstageSlot(build, 'equipment_room'));
  const hasWarehouse = Boolean(findAnyWarehouseSlot(build));
  const hasDishwash = Boolean(findBuiltBackstageSlot(build, 'dish_washroom'));
  const hasOffice = Boolean(findBuiltBackstageSlot(build, 'office'));
  const hasDorm = Boolean(findBuiltBackstageSlot(build, 'dormitory'));
  const stallCount = getBuiltStallCount(build);
  const hasSterilizer = build.frontFixtures.some((f) => f.kind === 'STERILIZER');
  const hasSauceBar = build.frontFixtures.some((f) => f.kind === 'SAUCE_BAR');
  const hasBrothCounter = build.frontFixtures.some((f) => f.kind === 'BROTH_COUNTER');
  const tableCount = getActiveTableCount(world);
  const totalRaw = getTotalRawMaterialStock(build);

  return [
    {
      id: 'equip',
      area: 'BACKSTAGE',
      title: '后场：建造「初级设备间」',
      purpose: '提供电力与水力。断电全场停工，断水洗消与卫生间无法使用，费用按实时用量结算。',
      done: hasEquip,
    },
    {
      id: 'warehouse',
      area: 'BACKSTAGE',
      title: '后场：建造「初级仓库」',
      purpose: '贮备基础食材原材（满容无法继续采购）；后续可升级为常温库或活鲜冷链库。',
      done: hasWarehouse,
    },
    {
      id: 'dishwash',
      area: 'BACKSTAGE',
      title: '后场：建造「初级洗消间」',
      purpose: '接收前场收来的脏餐具并清洗；超过承载上限会超载榨干洗碗工体力。',
      done: hasDishwash,
    },
    {
      id: 'office',
      area: 'BACKSTAGE',
      title: '后场：建造「初始办公室」',
      purpose: '按季节行情采买原材；越豪华店长心情越好，心情差会训斥员工降低满意度。',
      done: hasOffice,
    },
    {
      id: 'dorm',
      area: 'BACKSTAGE',
      title: '后场：建造「初级员工宿舍」',
      purpose: '提供员工住宿（住满无床位会大幅降满意度并跑路；越高级床位越少但越满意）。',
      done: hasDorm,
    },
    {
      id: 'stalls',
      area: 'FRONT',
      title: `前场：在固定档口位建造档口 (${stallCount}/1+)`,
      purpose: '推荐先建配菜/饮品/海鲜档（最多可建 3 个），顾客将自行前往档口取餐。',
      done: stallCount >= 1,
    },
    {
      id: 'sterilizer',
      area: 'FRONT',
      title: '前场：自由摆放「消毒柜」',
      purpose: '为顾客提供干净餐具（餐具由洗消间运送补入），缺盘将导致顾客无法取餐。',
      done: hasSterilizer,
    },
    {
      id: 'sauce',
      area: 'FRONT',
      title: '前场：自由摆放「小料台」',
      purpose: '顾客入座后自主前往调配蘸料（消耗调料，需服务员从仓库补充）。',
      done: hasSauceBar,
    },
    {
      id: 'broth',
      area: 'FRONT',
      title: '前场：自由摆放「锅底台」',
      purpose: '锅底仅能从锅底台配制，消耗锅底调料，由服务员配制并端上餐桌。',
      done: hasBrothCounter,
    },
    {
      id: 'tables',
      area: 'FRONT',
      title: `前场：自由摆放「餐桌」(${tableCount}/2+)`,
      purpose: '初始大厅最多容纳 6 张餐桌，顾客入桌后需员工记录锅底、先配锅再上锅。',
      done: tableCount >= 2,
    },
    {
      id: 'raw',
      area: 'OFFICE',
      title: `办公室：采购首批食材原材 (${totalRaw}/15+)`,
      purpose: '在办公室按当季行情进货，供配锅底与各档口消耗产出菜品。',
      done: totalRaw >= 15,
    },
  ];
}

export function canOpenShopWithBuildings(world: GameWorld): { ok: boolean; reason?: string } {
  const build = ensureBuildState(world);
  recomputeBuildMetrics(world);

  if (build.expansionWeeksRemaining > 0) {
    return {
      ok: false,
      reason: `店铺正在扩建停业中（还需 ${build.expansionWeeksRemaining} 周竣工），请点击「推进扩建周」。`,
    };
  }
  if (build.closedForConstructionThisWeek) {
    return {
      ok: false,
      reason: '本周已安排建筑施工，按规停业一周，请点击「结束本周施工」进入次周营业！',
    };
  }
  if (!findBuiltBackstageSlot(build, 'equipment_room')) {
    return { ok: false, reason: '请先在后场建造「初级设备间」以提供电力与水力！' };
  }
  if (!findAnyWarehouseSlot(build)) {
    return { ok: false, reason: '请先在后场建造「初级仓库」以存放食材原材！' };
  }
  if (!findBuiltBackstageSlot(build, 'dish_washroom')) {
    return { ok: false, reason: '请先在后场建造「初级洗消间」以清洗脏餐具！' };
  }
  if (!findBuiltBackstageSlot(build, 'office')) {
    return { ok: false, reason: '请先在后场建造「初始办公室」！' };
  }
  if (!findBuiltBackstageSlot(build, 'dormitory')) {
    return { ok: false, reason: '请先在后场建造「初级员工宿舍」！' };
  }
  if (getBuiltStallCount(build) < 1) {
    return { ok: false, reason: '请先在前场至少建造 1 个经营档口！' };
  }
  if (!build.frontFixtures.some((f) => f.kind === 'STERILIZER')) {
    return { ok: false, reason: '请先在前场自由摆放至少 1 座「消毒柜」提供餐具！' };
  }
  if (!build.frontFixtures.some((f) => f.kind === 'SAUCE_BAR')) {
    return { ok: false, reason: '请先在前场自由摆放至少 1 座「小料台」！' };
  }
  if (!build.frontFixtures.some((f) => f.kind === 'BROTH_COUNTER')) {
    return { ok: false, reason: '请先在前场自由摆放至少 1 座「锅底台」（锅底仅能从锅底台配制）！' };
  }
  if (getActiveTableCount(world) < 1) {
    return { ok: false, reason: '请先在前场自由摆放至少 1 张「餐桌」！' };
  }
  if (build.powerOutage) {
    return {
      ok: false,
      reason: `电力不足（需求 ${build.powerDemand}kW > 供应 ${build.powerSupply}kW），请先升级或加建设备间！`,
    };
  }
  return { ok: true };
}

// ==========================================
// BACKSTAGE ROOM BUILD / UPGRADE / DEMOLISH
// ==========================================

export function buildBackstageRoom(
  world: GameWorld,
  bayId: string,
  kind: BackstageRoomKind,
  preferredUnitStart?: number
): boolean {
  if (world.phase !== 'PREP') {
    pushBuildAlert(world, '仅限每周筹备阶段进行建筑建造！', 'warning');
    return false;
  }
  const build = ensureBuildState(world);
  const bay = getBackstageBayDef(bayId);
  if (!bay) return false;
  if (bay.minShopLevel > world.shopLevel) {
    pushBuildAlert(world, `该后场区域需店铺扩建至 Lv.${bay.minShopLevel} 解锁！`, 'warning');
    return false;
  }
  const def = BACKSTAGE_ROOM_DEFS[kind];
  if (def.unique && build.backstageSlots.some((s) => s.roomKind === kind)) {
    pushBuildAlert(world, `「${def.name}」全场仅限建造 1 间，请直接升级现有房间。`, 'warning');
    return false;
  }
  const unitSpan = getBackstageRoomUnitSpan(kind);
  const freeSegs = getFreeSegmentsInBay(build.backstageSlots, bay.bayId);
  let chosenStart: number | null = null;
  if (typeof preferredUnitStart === 'number') {
    const seg = freeSegs.find(
      (s) => preferredUnitStart >= s.unitStart && preferredUnitStart + unitSpan <= s.unitStart + s.unitSpan
    );
    if (seg) chosenStart = preferredUnitStart;
  }
  if (chosenStart === null) {
    const seg = freeSegs.find((s) => s.unitSpan >= unitSpan);
    if (seg) chosenStart = seg.unitStart;
  }
  if (chosenStart === null) {
    pushBuildAlert(world, `该后场房位剩余空间不足以容纳「${def.name}」（${def.sizeLabel}）。`, 'warning');
    return false;
  }
  if (world.cash < def.buildCost) {
    pushBuildAlert(world, `资金不足！建造「${def.name}」需 ¥${def.buildCost}。`, 'warning');
    return false;
  }
  world.cash -= def.buildCost;
  const rect = computeBaySubRect(bay, chosenStart, unitSpan);
  build.backstageSlots.push({
    slotId: nextBuildId(bay.bayId),
    label: bay.label,
    minShopLevel: bay.minShopLevel,
    x: rect.x,
    y: rect.y,
    w: rect.w,
    h: rect.h,
    doorX: rect.doorX,
    doorY: rect.doorY,
    roomKind: kind,
    level: 1,
    bayId: bay.bayId,
    bayUnitStart: chosenStart,
    bayUnitSpan: unitSpan,
  });
  if (kind === 'dish_washroom' && world.cleanDishes < 14) {
    world.cleanDishes = 14;
    world.dishwareMax = Math.max(world.dishwareMax, 24);
  }
  if (kind === 'office') {
    rollDailyManagerMood(world);
  }
  recomputeBuildMetrics(world);
  markConstructionClosureIfNeeded(world, `建造「${def.name}」`);
  pushBuildAlert(world, `已建成后场「${def.name}」（${def.sizeLabel}，-¥${def.buildCost}）。`, 'success');
  sound.playUpgrade();
  return true;
}

export function upgradeBackstageRoom(
  world: GameWorld,
  slotId: string,
  warehouseBranch?: 'warehouse_ambient' | 'warehouse_live'
): boolean {
  if (world.phase !== 'PREP') {
    pushBuildAlert(world, '仅限筹备阶段升级房间！', 'warning');
    return false;
  }
  const build = ensureBuildState(world);
  const slot = build.backstageSlots.find((s) => s.slotId === slotId);
  if (!slot || !slot.roomKind) return false;

  // Special branch upgrade for warehouse_basic -> warehouse_ambient OR warehouse_live
  if (slot.roomKind === 'warehouse_basic' && warehouseBranch) {
    const targetDef = BACKSTAGE_ROOM_DEFS[warehouseBranch];
    const cost = 360;
    if (world.cash < cost) {
      pushBuildAlert(world, `资金不足！升级为「${targetDef.name}」需 ¥${cost}。`, 'warning');
      return false;
    }
    world.cash -= cost;
    slot.roomKind = warehouseBranch;
    slot.level = 1;
    recomputeBuildMetrics(world);
    markConstructionClosureIfNeeded(world, `升级为「${targetDef.name}」`);
    pushBuildAlert(world, `初级仓库已升级改造为「${targetDef.name}」（-¥${cost}）！`, 'success');
    sound.playUpgrade();
    return true;
  }

  if (slot.level >= 3) {
    pushBuildAlert(world, '该房间已达最高 Lv.3 等级！', 'info');
    return false;
  }
  const def = BACKSTAGE_ROOM_DEFS[slot.roomKind];
  const cost = def.upgradeCosts[slot.level - 1];
  if (world.cash < cost) {
    pushBuildAlert(world, `资金不足！升级「${def.name}」至 Lv.${slot.level + 1} 需 ¥${cost}。`, 'warning');
    return false;
  }
  world.cash -= cost;
  slot.level = (slot.level + 1) as 1 | 2 | 3;
  if (slot.roomKind === 'office') {
    rollDailyManagerMood(world);
  }
  recomputeBuildMetrics(world);
  markConstructionClosureIfNeeded(world, `升级「${def.name} Lv.${slot.level}」`);
  pushBuildAlert(world, `「${def.name}」已升级至 Lv.${slot.level}（-¥${cost}）！`, 'success');
  sound.playUpgrade();
  return true;
}

export function demolishBackstageRoom(world: GameWorld, slotId: string): boolean {
  if (world.phase !== 'PREP') {
    pushBuildAlert(world, '仅限筹备阶段拆除房间！', 'warning');
    return false;
  }
  const build = ensureBuildState(world);
  const idx = build.backstageSlots.findIndex((s) => s.slotId === slotId);
  if (idx < 0) return false;
  const slot = build.backstageSlots[idx];
  if (!slot || !slot.roomKind) return false;
  const def = BACKSTAGE_ROOM_DEFS[slot.roomKind];
  const refund = Math.round(def.buildCost * 0.45);
  world.cash += refund;
  build.backstageSlots.splice(idx, 1);
  recomputeBuildMetrics(world);
  markConstructionClosureIfNeeded(world, `拆除「${def.name}」`);
  pushBuildAlert(world, `已拆除「${def.name}」，释放房位并回收残值 +¥${refund}。`, 'info');
  sound.playClick();
  return true;
}

// ==========================================
// FRONT-HALL STALL BUILD / UPGRADE / CONFIG / DEMOLISH
// ==========================================

/**
 * Returns the exact service position BEHIND a stall where chefs/catchers & substituting managers stand.
 */
export function getStallChefStandPoint(
  stall: FrontStallSlot,
  shopLevel: number
): { x: number; y: number } {
  const bounds = getFrontHallBounds(shopLevel);
  if (stall.orientation === 'VERTICAL') {
    const standX = stall.x < 160 ? Math.max(22, stall.x - 16) : Math.min(bounds.width - 22, stall.x + stall.w + 16);
    return {
      x: standX,
      y: stall.y + stall.h * 0.5,
    };
  }
  // Horizontal stalls: chef stands BEHIND on the north side (stall.y - 18) unless tucked right against south wall
  const nearSouthWall = stall.y > bounds.height - 96;
  const standY = nearSouthWall
    ? Math.min(bounds.height - 20, stall.y + stall.h + 18)
    : Math.max(36, stall.y - 18);
  return {
    x: stall.x + stall.w * 0.5,
    y: standY,
  };
}

/**
 * Returns the customer-facing pickup position IN FRONT of a stall.
 */
export function getStallGuestStandPoint(stall: FrontStallSlot, shopLevel = 1): { x: number; y: number } {
  const bounds = getFrontHallBounds(shopLevel);
  if (stall.orientation === 'VERTICAL') {
    const standX = stall.x < 160 ? stall.x + stall.w + 16 : stall.x - 16;
    return {
      x: standX,
      y: stall.y + stall.h * 0.5,
    };
  }
  const nearSouthWall = stall.y > bounds.height - 96;
  const standY = nearSouthWall ? stall.y - 16 : stall.y + stall.h + 16;
  return {
    x: stall.x + stall.w * 0.5,
    y: standY,
  };
}

export function buildFrontStall(
  world: GameWorld,
  zoneId: BuffetZoneId,
  wx: number,
  wy: number
): boolean {
  if (world.phase !== 'PREP') {
    pushBuildAlert(world, '仅限筹备阶段建造前场档口！', 'warning');
    return false;
  }
  const build = ensureBuildState(world);
  const check = validateStallPlacement(world, zoneId, wx, wy);
  if (!check.ok) {
    pushBuildAlert(world, check.reason ?? '该位置无法建造档口', 'warning');
    return false;
  }
  const def = STALL_TYPE_DEFS[zoneId];
  const existingCount = getBuiltStallCount(build);
  world.cash -= def.buildCost;
  const dishConfigs = getStarterDishConfigsForZone(zoneId, build.researchedDishIds, 1);
  for (const dc of dishConfigs) {
    dc.currentStock = 4;
  }
  const newStall: FrontStallSlot = {
    padId: nextBuildId('stall'),
    label: `${def.shortName} #${existingCount + 1}`,
    minShopLevel: def.minShopLevel,
    x: Math.round(check.wx - check.w * 0.5),
    y: Math.round(check.wy - check.h * 0.5),
    w: check.w,
    h: check.h,
    orientation: 'HORIZONTAL',
    zoneId,
    level: 1,
    rawBuffer: 0,
    dishConfigs,
    assignedStaffIds: [],
  };
  build.frontStalls.push(newStall);
  recomputeBuildMetrics(world);
  markConstructionClosureIfNeeded(world, `建造前场「${def.name}」`);
  pushBuildAlert(
    world,
    `已在前场建成「${def.name}」（当前 ${existingCount + 1}/${getMapExpansionTier(world.shopLevel).maxStalls} 档，-¥${def.buildCost}）！`,
    'success'
  );
  sound.playUpgrade();
  return true;
}

export function upgradeFrontStall(world: GameWorld, padId: string): boolean {
  if (world.phase !== 'PREP') {
    pushBuildAlert(world, '仅限筹备阶段升级档口！', 'warning');
    return false;
  }
  const build = ensureBuildState(world);
  const stall = build.frontStalls.find((s) => s.padId === padId);
  if (!stall || !stall.zoneId) return false;
  if (stall.level >= 3) {
    pushBuildAlert(world, '该档口已达最高 Lv.3！', 'info');
    return false;
  }
  const def = STALL_TYPE_DEFS[stall.zoneId];
  const cost = def.upgradeCosts[stall.level - 1];
  if (world.cash < cost) {
    pushBuildAlert(world, `资金不足！升级「${def.name}」需 ¥${cost}。`, 'warning');
    return false;
  }
  world.cash -= cost;
  stall.level = (stall.level + 1) as 1 | 2 | 3;
  recomputeBuildMetrics(world);
  markConstructionClosureIfNeeded(world, `升级「${def.name} Lv.${stall.level}」`);
  pushBuildAlert(
    world,
    `「${def.name}」升至 Lv.${stall.level}：菜品槽 ${def.maxDishesByLevel[stall.level - 1]} 个，厨师/员工位 ${def.maxStaffByLevel[stall.level - 1]} 个！`,
    'success'
  );
  sound.playUpgrade();
  return true;
}

export function demolishFrontStall(world: GameWorld, padId: string): boolean {
  if (world.phase !== 'PREP') {
    pushBuildAlert(world, '仅限筹备阶段拆除档口！', 'warning');
    return false;
  }
  const build = ensureBuildState(world);
  const idx = build.frontStalls.findIndex((s) => s.padId === padId);
  if (idx < 0) return false;
  const stall = build.frontStalls[idx];
  if (!stall || !stall.zoneId) return false;
  const def = STALL_TYPE_DEFS[stall.zoneId];
  const refund = Math.round(def.buildCost * 0.45);
  world.cash += refund;
  for (const s of world.staff) {
    if (s.assignedStallPadId === padId) s.assignedStallPadId = null;
  }
  if (world.player.substitutingStallPadId === padId) {
    world.player.substitutingStallPadId = null;
  }
  build.frontStalls.splice(idx, 1);
  recomputeBuildMetrics(world);
  markConstructionClosureIfNeeded(world, `拆除「${def.name}」`);
  pushBuildAlert(world, `已拆除「${def.name}」，返还残值 +¥${refund}。`, 'info');
  sound.playClick();
  return true;
}

export function toggleStallDish(world: GameWorld, padId: string, dishId: string): boolean {
  const build = ensureBuildState(world);
  const stall = build.frontStalls.find((s) => s.padId === padId);
  if (!stall || !stall.zoneId) return false;
  const existingIdx = stall.dishConfigs.findIndex((d) => d.dishId === dishId);
  if (existingIdx >= 0) {
    stall.dishConfigs.splice(existingIdx, 1);
    recomputeBuildMetrics(world);
    sound.playClick();
    return true;
  }
  if (!build.researchedDishIds.includes(dishId)) {
    pushBuildAlert(world, '该菜品尚未开发，请先在研发区开发解锁！', 'warning');
    return false;
  }
  const def = STALL_TYPE_DEFS[stall.zoneId];
  const maxDishes = def.maxDishesByLevel[stall.level - 1];
  if (stall.dishConfigs.length >= maxDishes) {
    pushBuildAlert(
      world,
      `「${def.name} Lv.${stall.level}」最多配置 ${maxDishes} 种菜品，请升级档口提高上限！`,
      'warning'
    );
    return false;
  }
  stall.dishConfigs.push({
    dishId,
    targetStock: 6,
    currentStock: 2,
    prodProgress: 0,
  });
  recomputeBuildMetrics(world);
  sound.playClick();
  return true;
}

export function setStallDishTargetStock(
  world: GameWorld,
  padId: string,
  dishId: string,
  targetStock: number
): boolean {
  const build = ensureBuildState(world);
  const stall = build.frontStalls.find((s) => s.padId === padId);
  if (!stall) return false;
  const dc = stall.dishConfigs.find((d) => d.dishId === dishId);
  if (!dc) return false;
  const cap = stall.level === 1 ? 8 : stall.level === 2 ? 14 : 22;
  dc.targetStock = Math.max(2, Math.min(cap, Math.round(targetStock)));
  recomputeBuildMetrics(world);
  return true;
}

export function toggleAssignStaffToStall(
  world: GameWorld,
  padId: string,
  staffId: string
): boolean {
  const build = ensureBuildState(world);
  const stall = build.frontStalls.find((s) => s.padId === padId);
  const staff = world.staff.find((s) => s.id === staffId);
  if (!stall || !stall.zoneId || !staff) return false;

  if (stall.assignedStaffIds.includes(staffId)) {
    stall.assignedStaffIds = stall.assignedStaffIds.filter((id) => id !== staffId);
    staff.assignedStallPadId = null;
    sound.playClick();
    return true;
  }
  const def = STALL_TYPE_DEFS[stall.zoneId];
  const maxStaff = def.maxStaffByLevel[stall.level - 1];
  if (maxStaff <= 0) {
    pushBuildAlert(world, `「${def.name} Lv.${stall.level}」当前无需常驻厨师，升至 Lv.2 可增设驻场理货员。`, 'info');
    return false;
  }
  if (stall.assignedStaffIds.length >= maxStaff) {
    pushBuildAlert(
      world,
      `「${def.name} Lv.${stall.level}」最多安排 ${maxStaff} 名驻场员工，升级档口可扩展人数！`,
      'warning'
    );
    return false;
  }
  // Remove from previous stall if any
  for (const other of build.frontStalls) {
    other.assignedStaffIds = other.assignedStaffIds.filter((id) => id !== staffId);
  }
  stall.assignedStaffIds.push(staffId);
  staff.assignedStallPadId = padId;
  // Release any table reservations held by this staff
  for (const t of world.tables) {
    if (t.reservedByStaffId === staff.id) {
      t.reservedByStaffId = null;
    }
  }
  // Immediately cancel non-stall duties & walk directly to the assigned stall
  staff.isResting = false;
  staff.restSeatIndex = undefined;
  if (staff.carrying === 'CLEAN_TABLEWARE' && staff.carryAmount > 0) {
    world.cleanDishes = Math.min(Math.max(world.dishwareMax, 40), world.cleanDishes + staff.carryAmount);
  }
  staff.carrying = 'NONE';
  staff.carryAmount = 0;
  staff.carryBrothId = null;
  const chefStand = getStallChefStandPoint(stall, world.shopLevel);
  staff.homeX = chefStand.x;
  staff.homeY = chefStand.y;
  staff.taskQueue = [
    {
      type: 'WALK_TO',
      targetX: chefStand.x,
      targetY: chefStand.y,
      duration: 0.05,
    },
  ];
  staff.activeTaskLabel = `前往驻守·${def.shortName}`;
  pushBuildAlert(world, `已指派 ${staff.name} 专属驻守「${def.name}」后方操作位。`, 'success');
  sound.playClick();
  return true;
}

export interface StallAssignedStaffInfo {
  staff: HiredStaff;
  isPreferredRole: boolean;
  effectiveMultiplier: number;
  specialistBonusPct: number;
  traitTitle: string;
  traitDetail: string;
}

export interface StallStaffingSummary {
  padId: string;
  zoneId: BuffetZoneId;
  level: 1 | 2 | 3;
  minRequiredStaff: number;
  maxStaff: number;
  maxStaffByLevel: [number, number, number];
  assigned: StallAssignedStaffInfo[];
  idleCandidates: Array<{
    staff: HiredStaff;
    isPreferredRole: boolean;
    effectiveMultiplier: number;
  }>;
  totalEffectiveRate: number;
  isUnderstaffed: boolean;
  openSlots: number;
}

export function computeStaffStallEfficiency(staff: HiredStaff, zoneId: BuffetZoneId): {
  isPreferredRole: boolean;
  specialistBonusPct: number;
  effectiveMultiplier: number;
} {
  const def = STALL_TYPE_DEFS[zoneId];
  const reqTrait = getRequiredTraitForStall(zoneId);
  const isPreferredRole =
    def.preferredRoles.includes(staff.role) || staffHasTrait(staff, reqTrait);
  const specialistBonusPct = isPreferredRole ? 25 : 0;
  const tierBonus = (staff.tier - 1) * 0.12;
  const moraleFactor = staff.morale >= 80 ? 1.08 : staff.morale < 40 ? 0.85 : 1.0;
  const baseSpeed = Math.max(0.75, staff.workSpeed || 1);
  const effectiveMultiplier =
    baseSpeed * (1 + specialistBonusPct / 100 + tierBonus) * moraleFactor;
  return {
    isPreferredRole,
    specialistBonusPct,
    effectiveMultiplier: Math.round(effectiveMultiplier * 100) / 100,
  };
}

export function getStallStaffingSummary(
  world: GameWorld,
  padId: string
): StallStaffingSummary | null {
  const build = ensureBuildState(world);
  const stall = build.frontStalls.find((s) => s.padId === padId);
  if (!stall || !stall.zoneId) return null;
  const def = STALL_TYPE_DEFS[stall.zoneId];
  const maxStaff = def.maxStaffByLevel[stall.level - 1];
  const minRequiredStaff =
    def.serviceMode === 'CHEF_PRODUCE' || def.serviceMode === 'CATCH_STAFF' ? 1 : 0;

  const assigned: StallAssignedStaffInfo[] = [];
  let activeRateSum = 0;
  for (const id of stall.assignedStaffIds) {
    const st = world.staff.find((m) => m.id === id);
    if (!st) continue;
    const eff = computeStaffStallEfficiency(st, stall.zoneId);
    if (!st.isResting) {
      activeRateSum += eff.effectiveMultiplier;
    }
    assigned.push({
      staff: st,
      isPreferredRole: eff.isPreferredRole,
      effectiveMultiplier: eff.effectiveMultiplier,
      specialistBonusPct: eff.specialistBonusPct,
      traitTitle: st.bonusTitle,
      traitDetail: st.bonusDetail,
    });
  }

  const idleCandidates = world.staff
    .filter((s) => !s.assignedStallPadId)
    .map((staff) => {
      const eff = computeStaffStallEfficiency(staff, stall.zoneId!);
      return {
        staff,
        isPreferredRole: eff.isPreferredRole,
        effectiveMultiplier: eff.effectiveMultiplier,
      };
    })
    .sort((a, b) => {
      if (a.isPreferredRole !== b.isPreferredRole) return a.isPreferredRole ? -1 : 1;
      if (a.staff.tier !== b.staff.tier) return b.staff.tier - a.staff.tier;
      return b.effectiveMultiplier - a.effectiveMultiplier;
    });

  const levelFactor = 0.9 + stall.level * 0.25;
  const totalEffectiveRate =
    activeRateSum > 0 ? Math.round(activeRateSum * levelFactor * 100) / 100 : 0;

  return {
    padId: stall.padId,
    zoneId: stall.zoneId,
    level: stall.level,
    minRequiredStaff,
    maxStaff,
    maxStaffByLevel: def.maxStaffByLevel,
    assigned,
    idleCandidates,
    totalEffectiveRate,
    isUnderstaffed: minRequiredStaff > 0 && assigned.length < minRequiredStaff,
    openSlots: Math.max(0, maxStaff - assigned.length),
  };
}

export function quickAssignIdleStaffToStall(
  world: GameWorld,
  padId: string
): number {
  const summary = getStallStaffingSummary(world, padId);
  if (!summary) return 0;
  if (summary.openSlots <= 0) {
    pushBuildAlert(
      world,
      `「${STALL_TYPE_DEFS[summary.zoneId].name} Lv.${summary.level}」驻守编制已满（${summary.assigned.length}/${summary.maxStaff}）。`,
      'info'
    );
    return 0;
  }
  if (summary.idleCandidates.length === 0) {
    pushBuildAlert(world, '当前没有可调配的闲置员工，请先前往「员工宿舍」招募！', 'warning');
    return 0;
  }
  const toAssign = summary.idleCandidates.slice(0, summary.openSlots);
  let count = 0;
  for (const item of toAssign) {
    if (toggleAssignStaffToStall(world, padId, item.staff.id)) {
      count += 1;
    }
  }
  if (count > 0) {
    const names = toAssign
      .slice(0, count)
      .map((x) => x.staff.name)
      .join('、');
    pushBuildAlert(
      world,
      `已一键调配 ${names} 进驻「${STALL_TYPE_DEFS[summary.zoneId].name}」！`,
      'success'
    );
  }
  return count;
}

// ==========================================
// MODULAR BACKSTAGE ROOM <-> FACILITY SCENE MAPPING
// ==========================================

export function backstageRoomKindToSceneId(kind: BackstageRoomKind): FacilitySceneId {
  switch (kind) {
    case 'warehouse_basic':
    case 'warehouse_ambient':
    case 'warehouse_live':
      return 'cold_storage';
    case 'hot_kitchen':
      return 'hot_kitchen';
    case 'dish_washroom':
      return 'dish_washroom';
    case 'office':
      return 'office';
    case 'equipment_room':
      return 'equipment_room';
    case 'dormitory':
      return 'dormitory';
    case 'restroom':
      return 'restroom';
    case 'shower_room':
      return 'shower_room';
  }
}

export function getBackstageSlotSpecialNpcId(kind: BackstageRoomKind): SpecialStaffId | null {
  if (kind === 'warehouse_live' || kind === 'warehouse_basic') return 'lin_xi';
  if (kind === 'hot_kitchen') return 'shen_zhiwei';
  if (kind === 'office') return 'su_xingyao';
  return null;
}

export function getBuiltBackstageSlotAt(
  world: GameWorld,
  x: number,
  localY: number
): BackstageRoomSlot | null {
  if (!world.build) return null;
  for (const slot of world.build.backstageSlots) {
    if (slot.minShopLevel > world.shopLevel || !slot.roomKind) continue;
    const r = getBackstageSlotRoomRect(slot);
    if (x >= r.x + 2 && x <= r.x + r.w - 2 && localY >= r.y + 2 && localY <= r.y + r.h - 2) {
      return slot;
    }
  }
  return null;
}

export function getBuiltBackstageSlotByScene(
  world: GameWorld,
  sceneId: FacilitySceneId
): BackstageRoomSlot | null {
  if (!world.build) return null;
  return (
    world.build.backstageSlots.find(
      (s) =>
        s.minShopLevel <= world.shopLevel &&
        s.roomKind !== null &&
        backstageRoomKindToSceneId(s.roomKind) === sceneId
    ) ?? null
  );
}

export function validateStallPlacement(
  world: GameWorld,
  zoneId: BuffetZoneId,
  wx: number,
  wy: number
): {
  ok: boolean;
  wx: number;
  wy: number;
  w: number;
  h: number;
  reason?: string;
} {
  const build = ensureBuildState(world);
  const def = STALL_TYPE_DEFS[zoneId];
  const tier = getMapExpansionTier(world.shopLevel);
  const bounds = getFrontHallBounds(world.shopLevel);
  const entrance = getFrontHallEntranceLayout(world.shopLevel);

  const w = DEFAULT_STALL_WIDTH;
  const h = DEFAULT_STALL_HEIGHT;
  // Smooth free placement with zero fixed-pad or coarse-grid snapping
  const snappedX = Math.round(wx);
  const snappedY = Math.round(wy);
  const left = snappedX - w * 0.5;
  const right = snappedX + w * 0.5;
  const top = snappedY - h * 0.5;
  const bottom = snappedY + h * 0.5;

  if (def.minShopLevel > world.shopLevel) {
    return {
      ok: false,
      wx: snappedX,
      wy: snappedY,
      w,
      h,
      reason: `需店铺升至 Lv.${def.minShopLevel} 才可建造「${def.name}」`,
    };
  }
  if (getBuiltStallCount(build) >= tier.maxStalls) {
    return {
      ok: false,
      wx: snappedX,
      wy: snappedY,
      w,
      h,
      reason: `当前 Lv.${world.shopLevel} 最多建造 ${tier.maxStalls} 个档口，请扩建店铺提高上限`,
    };
  }
  if (left < 44 || right > bounds.width - 44 || top < 74 || bottom > bounds.height - 64) {
    return {
      ok: false,
      wx: snappedX,
      wy: snappedY,
      w,
      h,
      reason: '超出前场可建造范围（需保留外墙间距与档口后方厨师站位）',
    };
  }
  if (
    right > entrance.reception.x - 86 &&
    left < entrance.reception.x + 86 &&
    bottom > entrance.reception.y - 82 &&
    top < entrance.reception.y + 82
  ) {
    return {
      ok: false,
      wx: snappedX,
      wy: snappedY,
      w,
      h,
      reason: '不能阻挡迎宾台与正门入口通道',
    };
  }
  for (const s of build.frontStalls) {
    if (!s.zoneId) continue;
    if (
      right + 14 > s.x &&
      left - 14 < s.x + s.w &&
      bottom + 26 > s.y &&
      top - 26 < s.y + s.h
    ) {
      return {
        ok: false,
        wx: snappedX,
        wy: snappedY,
        w,
        h,
        reason: '与现有档口过近，请保留厨师通行空间',
      };
    }
  }
  for (const t of world.tables) {
    if (t.status === 'LOCKED') continue;
    if (
      t.x > left - 36 &&
      t.x < right + 36 &&
      t.y > top - 34 &&
      t.y < bottom + 34
    ) {
      return {
        ok: false,
        wx: snappedX,
        wy: snappedY,
        w,
        h,
        reason: '与现有餐桌重叠或过近',
      };
    }
  }
  for (const f of build.frontFixtures) {
    if (
      f.x > left - 16 &&
      f.x < right + 16 &&
      f.y > top - 14 &&
      f.y < bottom + 14
    ) {
      return {
        ok: false,
        wx: snappedX,
        wy: snappedY,
        w,
        h,
        reason: '与现有前场设施重叠',
      };
    }
  }
  if (world.cash < def.buildCost) {
    return {
      ok: false,
      wx: snappedX,
      wy: snappedY,
      w,
      h,
      reason: `资金不足，需 ¥${def.buildCost}`,
    };
  }
  return {
    ok: true,
    wx: snappedX,
    wy: snappedY,
    w,
    h,
  };
}

export function validateBackstagePlacement(
  world: GameWorld,
  roomKind: BackstageRoomKind,
  wx: number,
  localY: number
): {
  ok: boolean;
  bayId?: string;
  unitStart?: number;
  unitSpan?: number;
  wx: number;
  wy: number;
  w: number;
  h: number;
  reason?: string;
} {
  const build = ensureBuildState(world);
  const def = BACKSTAGE_ROOM_DEFS[roomKind];
  const res = findBayPlacementForRoom(build.backstageSlots, world.shopLevel, roomKind, wx, localY);
  const centerX = res.x + res.w * 0.5;
  const centerY = res.y + res.h * 0.5 + BACKSTAGE_WORLD_OFFSET_Y;
  if (!res.ok) {
    return {
      ok: false,
      bayId: res.bayId,
      wx: centerX,
      wy: centerY,
      w: res.w,
      h: res.h,
      reason: res.reason ?? '请拖至后场可用房位区域内',
    };
  }
  if (def.unique && build.backstageSlots.some((s) => s.roomKind === roomKind)) {
    return {
      ok: false,
      bayId: res.bayId,
      unitStart: res.unitStart,
      unitSpan: res.unitSpan,
      wx: centerX,
      wy: centerY,
      w: res.w,
      h: res.h,
      reason: `「${def.name}」全场仅限建造 1 间`,
    };
  }
  if (world.cash < def.buildCost) {
    return {
      ok: false,
      bayId: res.bayId,
      unitStart: res.unitStart,
      unitSpan: res.unitSpan,
      wx: centerX,
      wy: centerY,
      w: res.w,
      h: res.h,
      reason: `资金不足，需 ¥${def.buildCost}`,
    };
  }
  return {
    ok: true,
    bayId: res.bayId,
    unitStart: res.unitStart,
    unitSpan: res.unitSpan,
    wx: centerX,
    wy: centerY,
    w: res.w,
    h: res.h,
  };
}

export function validateDemolishAtPoint(
  world: GameWorld,
  wx: number,
  wy: number
): {
  ok: boolean;
  targetType?: 'FIXTURE' | 'TABLE' | 'STALL' | 'BACKSTAGE_ROOM';
  targetId?: string;
  wx: number;
  wy: number;
  w: number;
  h: number;
  label?: string;
} {
  const build = ensureBuildState(world);
  if (wy < -12) {
    const localY = wy - BACKSTAGE_WORLD_OFFSET_Y;
    const slot = build.backstageSlots.find((s) => {
      if (s.minShopLevel > world.shopLevel || s.roomKind === null) return false;
      const r = getBackstageSlotRoomRect(s);
      return wx >= r.x && wx <= r.x + r.w && localY >= r.y && localY <= r.y + r.h;
    });
    if (slot && slot.roomKind) {
      const r = getBackstageSlotRoomRect(slot);
      return {
        ok: true,
        targetType: 'BACKSTAGE_ROOM',
        targetId: slot.slotId,
        wx: r.x + r.w * 0.5,
        wy: r.y + r.h * 0.5 + BACKSTAGE_WORLD_OFFSET_Y,
        w: r.w,
        h: r.h,
        label: BACKSTAGE_ROOM_DEFS[slot.roomKind].name,
      };
    }
    return { ok: false, wx, wy, w: 64, h: 52 };
  }

  const fix = build.frontFixtures.find((f) => Math.hypot(f.x - wx, f.y - wy) <= 44);
  if (fix) {
    return {
      ok: true,
      targetType: 'FIXTURE',
      targetId: fix.id,
      wx: fix.x,
      wy: fix.y,
      w: 54,
      h: 42,
      label:
        fix.kind === 'STERILIZER'
          ? '消毒柜'
          : fix.kind === 'BROTH_COUNTER'
            ? '锅底台'
            : '小料台',
    };
  }
  const table = world.tables.find(
    (t) => t.status !== 'LOCKED' && Math.hypot(t.x - wx, t.y - wy) <= 52
  );
  if (table) {
    return {
      ok: true,
      targetType: 'TABLE',
      targetId: String(table.id),
      wx: table.x,
      wy: table.y,
      w: 88,
      h: 76,
      label: `${table.id + 1}号餐桌`,
    };
  }
  const stall = build.frontStalls.find(
    (s) =>
      s.minShopLevel <= world.shopLevel &&
      s.zoneId !== null &&
      wx >= s.x &&
      wx <= s.x + s.w &&
      wy >= s.y &&
      wy <= s.y + s.h
  );
  if (stall && stall.zoneId) {
    return {
      ok: true,
      targetType: 'STALL',
      targetId: stall.padId,
      wx: stall.x + stall.w * 0.5,
      wy: stall.y + stall.h * 0.5,
      w: stall.w,
      h: stall.h,
      label: STALL_TYPE_DEFS[stall.zoneId].name,
    };
  }
  return { ok: false, wx, wy, w: 64, h: 52 };
}

// ==========================================
// FREE-PLACED FRONT-HALL FIXTURES (TABLE / STERILIZER / SAUCE_BAR / BROTH_COUNTER)
// ==========================================

export function validateFrontPlacement(
  world: GameWorld,
  kind: 'TABLE' | 'STERILIZER' | 'SAUCE_BAR' | 'BROTH_COUNTER',
  wx: number,
  wy: number
): { ok: boolean; snappedX: number; snappedY: number; reason?: string } {
  const build = ensureBuildState(world);
  const bounds = getFrontHallBounds(world.shopLevel);
  const entrance = getFrontHallEntranceLayout(world.shopLevel);
  const snappedX = Math.round(wx / 24) * 24;
  const snappedY = Math.round(wy / 24) * 24;

  // Req 2: Non-table fixtures (STERILIZER, SAUCE_BAR, BROTH_COUNTER) can be placed right next to stalls!
  const isTable = kind === 'TABLE';
  const minX = isTable ? 120 : 68;
  const maxX = isTable ? bounds.width - 88 : bounds.width - 64;
  const minY = isTable ? 192 : 108;
  const maxY = isTable ? bounds.height - 74 : bounds.height - 62;
  if (snappedX < minX || snappedX > maxX || snappedY < minY || snappedY > maxY) {
    return { ok: false, snappedX, snappedY, reason: '超出前场可建造区域（请避开外墙与北侧后厨通道）' };
  }
  // Keep reception & front door entrance clear
  if (
    Math.abs(snappedX - entrance.reception.x) < 92 &&
    Math.abs(snappedY - entrance.reception.y) < 92
  ) {
    return { ok: false, snappedX, snappedY, reason: '不能阻挡迎宾台与正门入口通道' };
  }
  // Check built stalls collision (non-table fixtures only require small non-overlapping buffer so they can sit right next to stalls!)
  const stallPadX = isTable ? 32 : 14;
  const stallPadY = isTable ? 28 : 12;
  for (const stall of build.frontStalls) {
    if (!stall.zoneId) continue;
    if (
      snappedX > stall.x - stallPadX &&
      snappedX < stall.x + stall.w + stallPadX &&
      snappedY > stall.y - stallPadY &&
      snappedY < stall.y + stall.h + stallPadY
    ) {
      return { ok: false, snappedX, snappedY, reason: '与前场档口主体重叠' };
    }
  }
  // Check existing tables
  const minDistTable = isTable ? 88 : 64;
  for (const t of world.tables) {
    if (t.status === 'LOCKED') continue;
    if (Math.hypot(t.x - snappedX, t.y - snappedY) < minDistTable) {
      return { ok: false, snappedX, snappedY, reason: '距离现有餐桌过近，需保留通行过道' };
    }
  }
  // Check existing fixtures
  const minDistFix = isTable ? 64 : 52;
  for (const f of build.frontFixtures) {
    if (Math.hypot(f.x - snappedX, f.y - snappedY) < minDistFix) {
      return { ok: false, snappedX, snappedY, reason: '距离现有前场设施过近' };
    }
  }
  return { ok: true, snappedX, snappedY };
}

export function placeFrontFixture(
  world: GameWorld,
  kind: 'TABLE' | 'STERILIZER' | 'SAUCE_BAR' | 'BROTH_COUNTER',
  wx: number,
  wy: number
): boolean {
  if (world.phase !== 'PREP') {
    pushBuildAlert(world, '仅限筹备阶段在前场摆放设施！', 'warning');
    return false;
  }
  const build = ensureBuildState(world);
  const check = validateFrontPlacement(world, kind, wx, wy);
  if (!check.ok) {
    pushBuildAlert(world, check.reason ?? '该位置无法放置', 'warning');
    return false;
  }

  const cost = FRONT_FIXTURE_COSTS[kind];
  if (world.cash < cost) {
    pushBuildAlert(world, `资金不足！建造需要 ¥${cost}。`, 'warning');
    return false;
  }

  if (kind === 'TABLE') {
    const tier = getMapExpansionTier(world.shopLevel);
    const activeCount = getActiveTableCount(world);
    if (activeCount >= tier.maxTables) {
      pushBuildAlert(
        world,
        `当前 Lv.${world.shopLevel} 场景最多摆放 ${tier.maxTables} 张餐桌，请扩建店铺提高上限！`,
        'warning'
      );
      return false;
    }
    let slot = world.tables.find((t) => t.status === 'LOCKED');
    if (!slot) {
      slot = {
        id: world.tables.length,
        x: check.snappedX,
        y: check.snappedY,
        status: 'READY',
        customer: null,
        dirtyTime: 0,
        reservedByStaffId: null,
        setterBonus: 0,
        brothBonus: 0,
        boilPhase: Math.random() * Math.PI * 2,
      };
      world.tables.push(slot);
    } else {
      slot.x = check.snappedX;
      slot.y = check.snappedY;
      slot.status = 'READY';
      slot.customer = null;
      slot.dirtyTime = 0;
      slot.reservedByStaffId = null;
    }
    world.cash -= cost;
    recomputeBuildMetrics(world);
    markConstructionClosureIfNeeded(world, '前场增设餐桌');
    pushBuildAlert(world, `已摆放新餐桌（当前 ${activeCount + 1}/${tier.maxTables} 桌，-¥${cost}）。`, 'success');
    sound.playUpgrade();
    return true;
  }

  world.cash -= cost;
  const fixtureLabel =
    kind === 'STERILIZER' ? '消毒柜' : kind === 'BROTH_COUNTER' ? '锅底台' : '小料台';
  const fixture: FrontFixture = {
    id: nextBuildId(
      kind === 'STERILIZER' ? 'ster' : kind === 'BROTH_COUNTER' ? 'broth' : 'sauce'
    ),
    kind,
    x: check.snappedX,
    y: check.snappedY,
    stock: kind === 'STERILIZER' ? 14 : kind === 'BROTH_COUNTER' ? 16 : 24,
    maxStock: kind === 'STERILIZER' ? 24 : kind === 'BROTH_COUNTER' ? 20 : 30,
  };
  build.frontFixtures.push(fixture);
  recomputeBuildMetrics(world);
  markConstructionClosureIfNeeded(world, `前场摆放${fixtureLabel}`);
  pushBuildAlert(world, `已在前场建成「${fixtureLabel}」（-¥${cost}）。`, 'success');
  sound.playUpgrade();
  return true;
}

export function demolishFrontAtPoint(world: GameWorld, wx: number, wy: number): boolean {
  if (world.phase !== 'PREP') {
    pushBuildAlert(world, '仅限筹备阶段拆除前场设施！', 'warning');
    return false;
  }
  const build = ensureBuildState(world);
  // Check fixtures first
  const fixIdx = build.frontFixtures.findIndex(
    (f) => Math.hypot(f.x - wx, f.y - wy) <= 44
  );
  if (fixIdx >= 0) {
    const f = build.frontFixtures[fixIdx];
    const refund = Math.round(FRONT_FIXTURE_COSTS[f.kind] * 0.5);
    build.frontFixtures.splice(fixIdx, 1);
    world.cash += refund;
    recomputeBuildMetrics(world);
    const fixtureLabel =
      f.kind === 'STERILIZER' ? '消毒柜' : f.kind === 'BROTH_COUNTER' ? '锅底台' : '小料台';
    markConstructionClosureIfNeeded(world, `拆除${fixtureLabel}`);
    pushBuildAlert(world, `已拆除前场${fixtureLabel}，返还 +¥${refund}。`, 'info');
    sound.playClick();
    return true;
  }
  // Check tables
  const table = world.tables.find(
    (t) => t.status !== 'LOCKED' && Math.hypot(t.x - wx, t.y - wy) <= 44
  );
  if (table) {
    table.status = 'LOCKED';
    table.customer = null;
    const refund = Math.round(FRONT_FIXTURE_COSTS.TABLE * 0.5);
    world.cash += refund;
    recomputeBuildMetrics(world);
    markConstructionClosureIfNeeded(world, '拆除餐桌');
    pushBuildAlert(world, `已拆除 #${table.id + 1} 号餐桌，返还 +¥${refund}。`, 'info');
    sound.playClick();
    return true;
  }
  // Check stalls
  const stall = build.frontStalls.find(
    (s) =>
      s.zoneId !== null &&
      wx >= s.x &&
      wx <= s.x + s.w &&
      wy >= s.y &&
      wy <= s.y + s.h
  );
  if (stall) {
    return demolishFrontStall(world, stall.padId);
  }
  return false;
}

export function autoPlaceFrontFixture(
  world: GameWorld,
  kind: 'TABLE' | 'STERILIZER' | 'SAUCE_BAR' | 'BROTH_COUNTER'
): boolean {
  const bounds = getFrontHallBounds(world.shopLevel);
  const startY = kind === 'TABLE' ? 288 : 228;
  for (let y = startY; y <= bounds.height - 84; y += 24) {
    for (let x = 168; x <= bounds.width - 110; x += 24) {
      const check = validateFrontPlacement(world, kind, x, y);
      if (check.ok) {
        return placeFrontFixture(world, kind, check.snappedX, check.snappedY);
      }
    }
  }
  pushBuildAlert(world, '前场当前空位不足，请先扩建店铺或拆除部分设施！', 'warning');
  return false;
}

// ==========================================
// OFFICE SEASONAL RAW MATERIAL PURCHASE & DISH R&D
// ==========================================

export function purchaseRawMaterialInOffice(
  world: GameWorld,
  materialId: RawMaterialId,
  qty = 10
): boolean {
  const build = ensureBuildState(world);
  recomputeBuildMetrics(world);
  if (!findBuiltBackstageSlot(build, 'office')) {
    pushBuildAlert(world, '需先在后场建造「办公室」才能下单采购原材！', 'warning');
    return false;
  }
  if (build.warehouseCapacity <= 0) {
    pushBuildAlert(world, '需先在后场建造「仓库」才能储存原材！', 'warning');
    return false;
  }
  const def = RAW_MATERIAL_DEFS[materialId];
  if (def.requiredStorage === 'LIVE') {
    if (!build.hasLiveWarehouse) {
      pushBuildAlert(world, `采购「${def.name}」必须先将仓库升级或新建为「活鲜冷链仓库」！`, 'warning');
      return false;
    }
    if (build.powerOutage) {
      pushBuildAlert(world, '当前电力不足导致活鲜冷链库停机，暂无法采购活鲜珍品！', 'warning');
      return false;
    }
  }
  const currentTotal = getTotalRawMaterialStock(build);
  const availableSpace = Math.max(0, build.warehouseCapacity - currentTotal);
  if (availableSpace <= 0) {
    pushBuildAlert(world, `仓库已达承载上限（${currentTotal}/${build.warehouseCapacity}），无法继续采购！`, 'warning');
    return false;
  }
  const buyQty = Math.min(qty, availableSpace);
  const unitPrice = getRawMaterialSeasonalPrice(materialId, world.season);
  const totalCost = unitPrice * buyQty;
  if (world.cash < totalCost) {
    pushBuildAlert(world, `资金不足！采购 ${buyQty} 份「${def.shortName}」需 ¥${totalCost}。`, 'warning');
    return false;
  }
  world.cash -= totalCost;
  world.todayStats.ingredientCost += totalCost;
  build.rawMaterials[materialId] = (build.rawMaterials[materialId] ?? 0) + buyQty;
  recomputeBuildMetrics(world);
  pushBuildAlert(
    world,
    `办公室按当季行情采购 ${buyQty} 份「${def.shortName}」（¥${unitPrice}/份，共 -¥${totalCost}）。`,
    'success'
  );
  sound.playCoin();
  return true;
}

export function getDishResearchStatus(world: GameWorld, dishId: string) {
  const build = ensureBuildState(world);
  const def = SEAFOOD_CATALOG.find((d) => d.id === dishId);
  const recipe = getDishRecipeMeta(dishId);
  const already = build.researchedDishIds.includes(dishId);

  const shopOk = world.shopLevel >= recipe.minShopLevel;
  const matchingStall = build.frontStalls.find(
    (s) => s.zoneId === def?.zone && s.level >= recipe.minStallLevel
  );
  const stallOk = Boolean(matchingStall);
  const chefOk =
    recipe.requiredChefTier <= 1
      ? world.staff.some((s) =>
          ['CHEF', 'SUSHI_CHEF', 'LIVE_MASTER', 'STOCKER'].includes(s.role)
        ) || world.playerLevel >= 1
      : world.staff.some(
          (s) =>
            ['CHEF', 'SUSHI_CHEF', 'LIVE_MASTER'].includes(s.role) &&
            s.tier >= recipe.requiredChefTier
        );
  const rawHave = build.rawMaterials[recipe.rawMaterialId] ?? 0;
  const rawOk = rawHave >= recipe.researchRawCost;
  const cashOk = world.cash >= recipe.researchCashCost;

  return {
    already,
    canResearch: !already && shopOk && stallOk && chefOk && rawOk && cashOk,
    shopOk,
    stallOk,
    chefOk,
    rawOk,
    cashOk,
    rawHave,
    recipe,
    def,
  };
}

export function researchNewDish(world: GameWorld, dishId: string): boolean {
  const build = ensureBuildState(world);
  const st = getDishResearchStatus(world, dishId);
  if (st.already) return false;
  if (!st.canResearch) {
    pushBuildAlert(world, '研发条件未全部满足（请检查店铺等级/档口等级、厨师星级、原材与资金）。', 'warning');
    return false;
  }
  build.rawMaterials[st.recipe.rawMaterialId] -= st.recipe.researchRawCost;
  world.cash -= st.recipe.researchCashCost;
  build.researchedDishIds.push(dishId);
  if (!world.unlockedSeafoodIds.includes(dishId)) {
    world.unlockedSeafoodIds.push(dishId);
  }
  recomputeBuildMetrics(world);
  pushBuildAlert(
    world,
    `新菜开发成功！「${st.def?.name ?? dishId}」已加入菜谱库，可前往对应档口配置上架！`,
    'success'
  );
  sound.playUpgrade();
  return true;
}

// ==========================================
// LOGISTICS & AUTOMATION UPGRADES
// ==========================================

export type LogisticsUpgradeKey =
  | 'BUSSING_MANUAL'
  | 'BUSSING_AUTO'
  | 'AUTO_DISHWASHER'
  | 'MATERIAL_MANUAL'
  | 'MATERIAL_AUTO'
  | 'TABLEWARE_MANUAL'
  | 'TABLEWARE_AUTO';

export function purchaseLogisticsUpgrade(world: GameWorld, key: LogisticsUpgradeKey): boolean {
  if (world.phase !== 'PREP') {
    pushBuildAlert(world, '仅限筹备阶段采购后勤设备与拖车！', 'warning');
    return false;
  }
  const build = ensureBuildState(world);
  let cost = 0;
  let label = '';

  switch (key) {
    case 'BUSSING_MANUAL':
      if (build.logistics.bussingCartLevel >= 1) return false;
      if (!findBuiltBackstageSlot(build, 'dish_washroom')) {
        pushBuildAlert(world, '请先建造洗消间！', 'warning');
        return false;
      }
      cost = LOGISTICS_UPGRADE_COSTS.BUSSING_CART_MANUAL;
      label = '手推收餐车（一次收 4 桌）';
      break;
    case 'BUSSING_AUTO':
      if (build.logistics.bussingCartLevel < 1 || build.logistics.bussingCartLevel >= 2) return false;
      cost = LOGISTICS_UPGRADE_COSTS.BUSSING_CART_AUTO;
      label = '自动巡航收餐车（无人一次收 6 桌）';
      break;
    case 'AUTO_DISHWASHER':
      if (build.logistics.autoDishwasher) return false;
      if (!findBuiltBackstageSlot(build, 'dish_washroom')) {
        pushBuildAlert(world, '请先建造洗消间！', 'warning');
        return false;
      }
      cost = LOGISTICS_UPGRADE_COSTS.AUTO_DISHWASHER;
      label = '商用自动洗碗机';
      break;
    case 'MATERIAL_MANUAL':
      if (build.logistics.materialCartLevel >= 1) return false;
      cost = LOGISTICS_UPGRADE_COSTS.MATERIAL_CART_MANUAL;
      label = '原材平板拖车（一次运 10 份）';
      break;
    case 'MATERIAL_AUTO':
      if (build.logistics.materialCartLevel < 1 || build.logistics.materialCartLevel >= 2) return false;
      cost = LOGISTICS_UPGRADE_COSTS.MATERIAL_CART_AUTO;
      label = '自动原材平板拖车';
      break;
    case 'TABLEWARE_MANUAL':
      if (build.logistics.tablewareCartLevel >= 1) return false;
      cost = LOGISTICS_UPGRADE_COSTS.TABLEWARE_CART_MANUAL;
      label = '餐具平板拖车（一次运 6 套）';
      break;
    case 'TABLEWARE_AUTO':
      if (build.logistics.tablewareCartLevel < 1 || build.logistics.tablewareCartLevel >= 2) return false;
      cost = LOGISTICS_UPGRADE_COSTS.TABLEWARE_CART_AUTO;
      label = '自动餐具平板拖车';
      break;
  }

  if (world.cash < cost) {
    pushBuildAlert(world, `资金不足！购置「${label}」需 ¥${cost}。`, 'warning');
    return false;
  }
  world.cash -= cost;
  if (key === 'BUSSING_MANUAL') build.logistics.bussingCartLevel = 1;
  if (key === 'BUSSING_AUTO') build.logistics.bussingCartLevel = 2;
  if (key === 'AUTO_DISHWASHER') build.logistics.autoDishwasher = true;
  if (key === 'MATERIAL_MANUAL') build.logistics.materialCartLevel = 1;
  if (key === 'MATERIAL_AUTO') build.logistics.materialCartLevel = 2;
  if (key === 'TABLEWARE_MANUAL') build.logistics.tablewareCartLevel = 1;
  if (key === 'TABLEWARE_AUTO') build.logistics.tablewareCartLevel = 2;

  recomputeBuildMetrics(world);
  markConstructionClosureIfNeeded(world, `装配「${label}」`);
  pushBuildAlert(world, `已装配「${label}」（-¥${cost}）！`, 'success');
  sound.playUpgrade();
  return true;
}

// ==========================================
// 5-LEVEL SHOP EXPANSION (CLOSURE SKIP WEEKS)
// ==========================================

export function startShopScaleExpansion(world: GameWorld): boolean {
  if (world.phase !== 'PREP') {
    pushBuildAlert(world, '仅限筹备阶段申请店铺扩建！', 'warning');
    return false;
  }
  const build = ensureBuildState(world);
  if (build.expansionWeeksRemaining > 0) {
    pushBuildAlert(world, '店铺正在扩建施工中！', 'info');
    return false;
  }
  if (world.shopLevel >= 5) {
    pushBuildAlert(world, '店铺已达五级传奇满编规模（100 桌 / 15 档口 / 10 房）！', 'info');
    return false;
  }
  const nextLv = (world.shopLevel + 1) as 2 | 3 | 4 | 5;
  const tier = getMapExpansionTier(nextLv);
  if (world.playerLevel < tier.requiredPlayerLevel) {
    pushBuildAlert(
      world,
      `扩建至「${tier.title}」需店长等级达到 Lv.${tier.requiredPlayerLevel}（当前 Lv.${world.playerLevel}）。`,
      'warning'
    );
    return false;
  }
  if (world.cash < tier.expandCost) {
    pushBuildAlert(world, `资金不足！扩建「${tier.title}」需 ¥${tier.expandCost}。`, 'warning');
    return false;
  }
  world.cash -= tier.expandCost;
  build.pendingExpansionLevel = nextLv;
  build.expansionWeeksRemaining = tier.closureWeeks;
  build.closedForConstructionThisWeek = true;
  pushBuildAlert(
    world,
    `已启动「${tier.title}」扩建工程（-¥${tier.expandCost}），需停业施工 ${tier.closureWeeks} 周，竣工后地图全面扩容！`,
    'success'
  );
  sound.playUpgrade();
  return true;
}

// ==========================================
// REAL-TIME SIMULATION TICK (UTILITIES, MOOD, OVERLOAD, PRODUCTION, WALKERS, CARTS)
// ==========================================

function moveEntityToward(
  ent: { x: number; y: number; facing: number; walkCycle: number },
  tx: number,
  ty: number,
  speed: number,
  dt: number
): boolean {
  // Smoothly cross through the nearest open front-back archway when moving between dining hall (y >= 0) and backstage (y < 0)
  let nextX = tx;
  let nextY = ty;
  if ((ent.y >= 0 && ty < 0) || (ent.y < 0 && ty >= 0)) {
    const arch = findNearestFrontBackArchway((ent.x + tx) * 0.5);
    if (Math.abs(ent.x - arch.x) > 22) {
      nextX = arch.x;
      nextY = ent.y >= 0 ? 20 : -322;
    } else if (ent.y >= 0 && ent.y > 24) {
      nextX = arch.x;
      nextY = 20;
    } else if (ent.y < 0 && ent.y < -332) {
      nextX = arch.x;
      nextY = -322;
    }
  }

  const dx = nextX - ent.x;
  const dy = nextY - ent.y;
  const dist = Math.hypot(dx, dy);
  if (dist <= 6) {
    ent.x = nextX;
    ent.y = nextY;
    return Math.hypot(tx - ent.x, ty - ent.y) <= 12;
  }
  const step = Math.min(dist, speed * dt);
  ent.x += (dx / dist) * step;
  ent.y += (dy / dist) * step;
  ent.facing = Math.atan2(dy, dx);
  ent.walkCycle += dt * 7.2;
  return false;
}

export function tickBuildingSystem(world: GameWorld, dt: number): void {
  const build = ensureBuildState(world);
  recomputeBuildMetrics(world);

  const isService = world.phase === 'PLAYING' || world.phase === 'CLOSING';
  if (!isService) return;

  // 1. Real-Time Power & Water Usage Settlement (Req 8)
  const activeKw = build.powerOutage ? 0 : build.powerDemand;
  const activeWater = build.waterOutage ? 0 : build.waterDemand;
  const tickUtilityCost =
    (activeKw * UTILITY_RATE_PER_KW_SEC + activeWater * UTILITY_RATE_PER_WATER_SEC) * dt;
  if (tickUtilityCost > 0) {
    world.cash -= tickUtilityCost;
    build.utilityCostToday += tickUtilityCost;
    world.todayStats.utilityCost = (world.todayStats.utilityCost ?? 0) + tickUtilityCost;
  }

  // 2. Manager Daily Bad Mood Scolding (Req 1c)
  const moodMeta = MANAGER_MOOD_META[build.managerMood];
  if (moodMeta.scoldChance > 0 && world.staff.length > 0 && world.phase === 'PLAYING') {
    build.scoldCooldown -= dt;
    if (build.scoldCooldown <= 0) {
      build.scoldCooldown = 18 + Math.random() * 14;
      if (Math.random() < moodMeta.scoldChance) {
        const victim = world.staff[Math.floor(Math.random() * world.staff.length)];
        const penalty = build.managerMood === 'FURIOUS' ? 11 : 6;
        victim.morale = Math.max(5, victim.morale - penalty);
        pushBuildFloat(world, victim.x, victim.y - 26, `被心情差的店长训斥 -${penalty}士气`, '#F87171');
        pushBuildAlert(
          world,
          `店长今日心情「${moodMeta.label}」，训斥了 ${victim.name}（满意度 -${penalty}）！升级办公室可改善心情。`,
          'warning'
        );
      }
    }
  }

  // 3. Dishwashroom Overload Stamina Drain & Auto Dishwasher (Req 1b)
  if (build.dishwashOverloaded) {
    for (const s of world.staff) {
      if (s.role === 'DISHWASHER' && !s.isResting) {
        s.fatigue = Math.min(100, s.fatigue + dt * 7.5);
        if (s.fatigue >= 84) {
          s.isResting = true;
          s.restTimer = 11;
          s.taskQueue = [];
          s.activeTaskLabel = '洗消超载·强制休息';
          pushBuildFloat(world, s.x, s.y - 24, '洗消间超载! 强制休息', '#FCA5A5');
          pushBuildAlert(
            world,
            `洗消间超载（脏盘 ${world.dirtyDishes}/${build.dishwashCapacity}），洗碗工 ${s.name} 体力透支被迫休息！`,
            'warning'
          );
        }
      }
    }
  }

  // Auto Dishwasher Machine
  if (
    build.logistics.autoDishwasher &&
    !build.powerOutage &&
    !build.waterOutage &&
    world.dirtyDishes > 0
  ) {
    const washRate = dt * 1.4;
    if (Math.random() < washRate) {
      world.dirtyDishes = Math.max(0, world.dirtyDishes - 1);
      world.cleanDishes = Math.min(world.dishwareMax + 40, world.cleanDishes + 1);
    }
  }

  // 4. Broth Prep Queue: STRICTLY requires a built front-hall BROTH_COUNTER operated by servers/manager!
  // (No passive/hot-kitchen auto-completion: servers execute PREP_BROTH_BASE at BROTH_COUNTER, consuming broth seasoning.)

  // 5. Hot Kitchen Cooked Dish Production (ONLY during active PLAYING service per Req 1c!)
  const hotKitchen = findBuiltBackstageSlot(build, 'hot_kitchen');
  if (world.phase === 'PLAYING' && hotKitchen && !build.powerOutage && !build.waterOutage) {
    const wokSlots = BACKSTAGE_ROOM_DEFS.hot_kitchen.capacityByLevel[hotKitchen.level - 1];
    const yieldPerCook = wokSlots; // Lv.1: 2, Lv.2: 4, Lv.3: 6
    const cookedStalls = build.frontStalls.filter((s) => s.zoneId === 'cooked_hot');
    for (const stall of cookedStalls) {
      let supportedCount = 0;
      for (const dc of stall.dishConfigs) {
        supportedCount += 1;
        if (supportedCount > wokSlots) break; // Higher hot kitchen supports more cooked dishes!
        if (dc.currentStock >= dc.targetStock) continue;
        const recipe = getDishRecipeMeta(dc.dishId);
        if ((build.rawMaterials[recipe.rawMaterialId] ?? 0) < recipe.rawCostPerBatch) continue;
        dc.prodProgress += dt * (0.6 + hotKitchen.level * 0.25);
        if (dc.prodProgress >= recipe.prodSeconds) {
          dc.prodProgress = 0;
          build.rawMaterials[recipe.rawMaterialId] -= recipe.rawCostPerBatch;
          dc.currentStock = Math.min(dc.targetStock, dc.currentStock + yieldPerCook);
          world.cookedStock = Math.min(world.cookedMaxStock, world.cookedStock + yieldPerCook);
          pushBuildFloat(world, stall.x + stall.w * 0.5, stall.y - 10, `热厨出锅 +${yieldPerCook}`, '#FB923C');
        }
      }
    }
  }

  // 6. Stall Chef Production (CHEF_PRODUCE consumes stall.rawBuffer hauled from warehouse by servers!)
  // Also supports Manager substituting (代班) behind the stall if Manager holds the required trait!
  if (world.phase === 'PLAYING' && !build.powerOutage) {
    for (const stall of build.frontStalls) {
      if (!stall.zoneId) continue;
      const sDef = STALL_TYPE_DEFS[stall.zoneId];
      if (sDef.serviceMode !== 'CHEF_PRODUCE') continue;
      const activeAssignedStaff = stall.assignedStaffIds
        .map((id) => world.staff.find((m) => m.id === id))
        .filter((st): st is HiredStaff => Boolean(st && !st.isResting));
      const managerSubHere =
        world.activeScene === 'DINING_HALL' &&
        world.player.substitutingStallPadId === stall.padId;
      if (activeAssignedStaff.length <= 0 && !managerSubHere) continue;
      const staffEffSum =
        activeAssignedStaff.reduce(
          (sum, st) => sum + computeStaffStallEfficiency(st, stall.zoneId!).effectiveMultiplier,
          0
        ) + (managerSubHere ? 1.3 : 0);
      for (const dc of stall.dishConfigs) {
        if (dc.currentStock >= dc.targetStock) continue;
        const recipe = getDishRecipeMeta(dc.dishId);
        if (stall.rawBuffer < recipe.rawCostPerBatch) continue;
        dc.prodProgress += dt * staffEffSum * (0.9 + stall.level * 0.25);
        if (dc.prodProgress >= recipe.prodSeconds) {
          dc.prodProgress = 0;
          stall.rawBuffer -= recipe.rawCostPerBatch;
          dc.currentStock = Math.min(dc.targetStock, dc.currentStock + recipe.batchYield);
          pushBuildFloat(
            world,
            stall.x + stall.w * 0.5,
            stall.y - 10,
            `${managerSubHere ? '店长代班现做' : '现做'} +${recipe.batchYield}`,
            sDef.accentColor
          );
        }
      }
    }
  }

  // Keep legacy world.buffetSlots mirror continuously synchronized with real frontStalls dish stock
  syncBuffetSlotsFromStalls(world);

  // 7. Dynamic Customer Walkers (Table -> Sterilizer [plate] -> Sauce [seasoning] -> Stall [food with plate] -> Return + Restroom!)
  tickGuestWalkers(world, build, dt);

  // 8. Automated Logistics Carts (Auto Bussing / Auto Material / Auto Tableware)
  tickAutomatedCarts(world, build, dt);
}

export function syncBuffetSlotsFromStalls(world: GameWorld): void {
  const build = world.build;
  if (!build) return;
  const newBuffetSlots: GameWorld['buffetSlots'] = [];
  let slotCounter = 0;
  for (const stall of build.frontStalls) {
    if (!stall.zoneId) continue;
    for (const dc of stall.dishConfigs) {
      newBuffetSlots.push({
        slotIndex: slotCounter++,
        itemId: dc.dishId,
        stock: dc.currentStock,
        maxStock: Math.max(1, dc.targetStock),
        x: stall.x + stall.w * 0.5,
        y: stall.y + stall.h * 0.5,
        lastGrabFlash: 0,
      });
    }
  }
  world.buffetSlots = newBuffetSlots;
}

function pickBestStallForWalker(build: BuildSystemState): { stall: FrontStallSlot; dishId: string } | null {
  const candidates: Array<{ stall: FrontStallSlot; dishId: string }> = [];
  for (const stall of build.frontStalls) {
    if (!stall.zoneId) continue;
    for (const dc of stall.dishConfigs) {
      if (dc.currentStock > 0) {
        candidates.push({ stall, dishId: dc.dishId });
      }
    }
  }
  if (candidates.length === 0) return null;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export function spawnEnteringGuestWalker(
  world: GameWorld,
  table: DiningTable,
  party: CustomerParty
): void {
  const build = ensureBuildState(world);
  const entrance = getFrontHallEntranceLayout(world.shopLevel);
  build.guestWalkers.push({
    id: nextBuildId('gw_in'),
    tableId: table.id,
    partyId: party.id,
    x: entrance.reception.x,
    y: entrance.reception.y - 16,
    targetX: table.x + 12,
    targetY: table.y + 12,
    state: 'ENTERING_TO_TABLE',
    carryingPlate: false,
    hasSauce: false,
    hasFood: false,
    pendingParty: party,
    waitTimer: 0,
    walkCycle: 0,
    facing: -Math.PI / 2,
    isVip: party.isVip,
    color: party.color,
  });
}

export function spawnExitingGuestWalker(
  world: GameWorld,
  table: DiningTable,
  party: CustomerParty,
  review?: { text: string; color: string; repDelta?: number }
): void {
  const build = ensureBuildState(world);
  const entrance = getFrontHallEntranceLayout(world.shopLevel);
  build.guestWalkers.push({
    id: nextBuildId('gw_out'),
    tableId: table.id,
    partyId: party.id,
    x: table.x + 12,
    y: table.y + 12,
    targetX: entrance.reception.x,
    targetY: entrance.gateY + 18,
    state: 'EXITING_TO_RECEPTION',
    carryingPlate: false,
    hasSauce: false,
    hasFood: false,
    waitTimer: 0,
    walkCycle: 0,
    facing: Math.PI / 2,
    isVip: party.isVip,
    color: party.color,
    reviewText: review?.text,
    reviewColor: review?.color,
    reviewTimer: review ? 5.6 : 0,
    repDelta: review?.repDelta,
  });
}

function tickGuestWalkers(world: GameWorld, build: BuildSystemState, dt: number) {
  // Spawn self-serve & restroom walkers for dining tables that don't currently have an active walker
  if (world.phase === 'PLAYING' && !build.powerOutage) {
    for (const table of world.tables) {
      if (table.status !== 'DINING' || !table.customer) continue;
      const activeForTable = build.guestWalkers.some(
        (w) =>
          w.tableId === table.id &&
          w.state !== 'ENTERING_TO_TABLE' &&
          w.state !== 'EXITING_TO_RECEPTION'
      );
      if (activeForTable) continue;
      if (Math.random() < dt * 0.56) {
        // 38% chance customer decides to visit backstage restroom if restroom is built!
        const restroom = findBuiltBackstageSlot(build, 'restroom');
        const activeRestroomGuests = build.guestWalkers.filter(
          (gw) =>
            gw.state === 'TO_RESTROOM' ||
            gw.state === 'IN_RESTROOM' ||
            gw.state === 'RESTROOM_QUEUE'
        ).length;
        if (restroom && activeRestroomGuests < Math.max(3, build.restroomCapacity + 2) && Math.random() < 0.38) {
          const rr = getBackstageSlotRoomRect(restroom);
          const stallOffset = (activeRestroomGuests % 2 === 0 ? -24 : 24);
          build.guestWalkers.push({
            id: nextBuildId('gw'),
            tableId: table.id,
            partyId: table.customer.id,
            x: table.x + 18,
            y: table.y + 10,
            targetX: Math.max(rr.x + 24, Math.min(rr.x + rr.w - 24, rr.doorX + stallOffset)),
            targetY: rr.y + rr.h * 0.55 + BACKSTAGE_WORLD_OFFSET_Y,
            state: 'TO_RESTROOM',
            carryingPlate: false,
            hasSauce: false,
            hasFood: false,
            waitTimer: 0,
            walkCycle: 0,
            facing: -Math.PI / 2,
            isVip: table.customer.isVip,
            color: table.customer.color,
          });
          continue;
        }
        // Self-serve loop ALWAYS starts at a front-hall Sterilizer to grab a plate before taking food/sauce!
        const sterilizers = build.frontFixtures.filter((f) => f.kind === 'STERILIZER');
        const bestSter = sterilizers.sort((a, b) => b.stock - a.stock)[0] ?? null;
        if (bestSter) {
          build.guestWalkers.push({
            id: nextBuildId('gw'),
            tableId: table.id,
            partyId: table.customer.id,
            x: table.x + 16,
            y: table.y + 12,
            targetX: bestSter.x,
            targetY: bestSter.y + 22,
            state: 'TO_STERILIZER',
            carryingPlate: false,
            hasSauce: false,
            hasFood: false,
            targetFixtureId: bestSter.id,
            waitTimer: 0,
            walkCycle: 0,
            facing: -Math.PI / 2,
            isVip: table.customer.isVip,
            color: table.customer.color,
          });
        }
      }
    }
  }

  let occupiedRestroom = 0;
  let queuedRestroom = 0;
  const remaining: DynamicGuestWalker[] = [];

  for (const w of build.guestWalkers) {
    // Req 18 + Review Bubble: Departing guests walk from table -> reception -> exit door showing dining review overhead
    if (w.state === 'EXITING_TO_RECEPTION') {
      if (w.reviewTimer && w.reviewTimer > 0) {
        w.reviewTimer = Math.max(0, w.reviewTimer - dt);
      }
      const arrivedExit = moveEntityToward(w, w.targetX, w.targetY, 102, dt);
      if (!arrivedExit) {
        remaining.push(w);
      }
      continue;
    }

    const table = world.tables.find((t) => t.id === w.tableId);

    // Req 18: Arriving guests walk from reception -> assigned table, then take their seat to order broth!
    if (w.state === 'ENTERING_TO_TABLE') {
      if (!table || table.status === 'LOCKED') continue;
      const arrivedSeat = moveEntityToward(w, table.x + 12, table.y + 12, 128, dt);
      if (!arrivedSeat) {
        remaining.push(w);
      } else {
        if (w.pendingParty && !table.customer) {
          table.customer = w.pendingParty;
          table.status = 'ORDERING_BROTH';
          table.reservedByStaffId = null;
        }
      }
      continue;
    }

    if (!table || table.status !== 'DINING' || !table.customer) {
      // If guest was mid-visit in backstage restroom when their party finished dining, walk them gracefully out!
      if (w.state === 'TO_RESTROOM' || w.state === 'IN_RESTROOM' || w.state === 'RESTROOM_QUEUE' || w.y < 0) {
        const entrance = getFrontHallEntranceLayout(world.shopLevel);
        w.state = 'EXITING_TO_RECEPTION';
        w.targetX = entrance.reception.x;
        w.targetY = entrance.gateY + 18;
        remaining.push(w);
      }
      continue;
    }

    if (w.state === 'IN_RESTROOM') {
      occupiedRestroom += 1;
      w.waitTimer -= dt;
      table.customer.dineProgress = Math.max(0, table.customer.dineProgress - dt * 0.015);
      if (w.waitTimer <= 0) {
        world.restroomCleanliness = Math.max(10, world.restroomCleanliness - 1.4);
        if (world.restroomCleanliness >= 65) {
          table.customer.satisfaction = Math.min(100, table.customer.satisfaction + 4);
        } else if (world.restroomCleanliness < 40) {
          table.customer.satisfaction = Math.max(10, table.customer.satisfaction - 6);
          pushBuildFloat(world, w.x, w.y - 22, '卫生间偏脏!', '#FBBF24');
        }
        w.state = 'RETURN_TABLE';
        w.targetX = table.x + 14;
        w.targetY = table.y + 12;
      }
      remaining.push(w);
      continue;
    }

    if (w.state === 'RESTROOM_QUEUE') {
      queuedRestroom += 1;
      table.customer.dineProgress = Math.max(0, table.customer.dineProgress - dt * 0.028);
      table.customer.patience = Math.max(8, table.customer.patience - dt * 1.4);
      if (!build.waterOutage && occupiedRestroom < build.restroomCapacity) {
        occupiedRestroom += 1;
        w.state = 'IN_RESTROOM';
        w.waitTimer = 4.2 + Math.random() * 2.2;
      }
      remaining.push(w);
      continue;
    }

    const arrived = moveEntityToward(w, w.targetX, w.targetY, 112, dt);
    if (!arrived) {
      remaining.push(w);
      continue;
    }

    if (w.state === 'TO_RESTROOM') {
      if (build.waterOutage) {
        pushBuildFloat(world, w.x, w.y - 20, '卫生间停水!', '#F87171');
        table.customer.satisfaction = Math.max(10, table.customer.satisfaction - 14);
        w.state = 'RETURN_TABLE';
        w.targetX = table.x + 14;
        w.targetY = table.y + 12;
      } else if (occupiedRestroom < build.restroomCapacity) {
        occupiedRestroom += 1;
        w.state = 'IN_RESTROOM';
        w.waitTimer = 4.2 + Math.random() * 2.2;
      } else {
        queuedRestroom += 1;
        w.state = 'RESTROOM_QUEUE';
        pushBuildFloat(world, w.x, w.y - 20, '卫生间排队中...', '#FBBF24');
      }
      remaining.push(w);
    } else if (w.state === 'TO_STERILIZER') {
      const ster = build.frontFixtures.find((f) => f.id === w.targetFixtureId && f.kind === 'STERILIZER');
      if (ster && ster.stock > 0) {
        ster.stock -= 1;
        w.carryingPlate = true;
      } else {
        table.customer.satisfaction = Math.max(10, table.customer.satisfaction - 10);
        pushBuildFloat(world, w.x, w.y - 22, '消毒柜缺餐具·无法取餐!', '#F87171');
        w.state = 'RETURN_TABLE';
        w.targetX = table.x + 14;
        w.targetY = table.y + 12;
        remaining.push(w);
        continue;
      }
      const sauce = build.frontFixtures
        .filter((f) => f.kind === 'SAUCE_BAR')
        .sort((a, b) => b.stock - a.stock)[0];
      if (sauce && Math.random() < 0.65) {
        w.state = 'TO_SAUCE';
        w.targetFixtureId = sauce.id;
        w.targetX = sauce.x;
        w.targetY = sauce.y + 22;
      } else {
        const pick = pickBestStallForWalker(build);
        if (pick) {
          const gp = getStallGuestStandPoint(pick.stall);
          w.state = 'TO_STALL';
          w.targetStallPadId = pick.stall.padId;
          w.targetDishId = pick.dishId;
          w.targetX = gp.x;
          w.targetY = gp.y;
        } else {
          w.state = 'RETURN_TABLE';
          w.targetX = table.x + 14;
          w.targetY = table.y + 12;
        }
      }
      remaining.push(w);
    } else if (w.state === 'TO_SAUCE') {
      const sauce = build.frontFixtures.find((f) => f.id === w.targetFixtureId && f.kind === 'SAUCE_BAR');
      if (sauce && sauce.stock > 0) {
        sauce.stock -= 1;
        w.hasSauce = true;
      } else {
        table.customer.satisfaction = Math.max(10, table.customer.satisfaction - 6);
        pushBuildFloat(world, w.x, w.y - 22, '小料台缺调料!', '#FBBF24');
      }
      const pick = pickBestStallForWalker(build);
      if (pick) {
        const gp = getStallGuestStandPoint(pick.stall);
        w.state = 'TO_STALL';
        w.targetStallPadId = pick.stall.padId;
        w.targetDishId = pick.dishId;
        w.targetX = gp.x;
        w.targetY = gp.y;
      } else {
        w.state = 'RETURN_TABLE';
        w.targetX = table.x + 14;
        w.targetY = table.y + 12;
      }
      remaining.push(w);
    } else if (w.state === 'TO_STALL') {
      const stall = build.frontStalls.find((s) => s.padId === w.targetStallPadId);
      const dc = stall?.dishConfigs.find((d) => d.dishId === w.targetDishId);
      if (w.carryingPlate && stall && stall.zoneId && dc && dc.currentStock > 0) {
        const sDef = STALL_TYPE_DEFS[stall.zoneId];
        const managerSubHere =
          world.activeScene === 'DINING_HALL' &&
          world.player.substitutingStallPadId === stall.padId;
        const hasCatcher =
          sDef.serviceMode !== 'CATCH_STAFF' ||
          managerSubHere ||
          stall.assignedStaffIds.some((id) => {
            const st = world.staff.find((m) => m.id === id);
            return Boolean(st && !st.isResting);
          });
        if (!hasCatcher) {
          pushBuildFloat(world, w.x, w.y - 22, '海鲜档缺员工捕捞!', '#FBBF24');
          table.customer.satisfaction = Math.max(10, table.customer.satisfaction - 10);
        } else {
          dc.currentStock = Math.max(0, dc.currentStock - 1);
          w.hasFood = true;
          world.dishConsumptionCounts[dc.dishId] = (world.dishConsumptionCounts[dc.dishId] ?? 0) + 1;
        }
      } else {
        table.customer.stockoutHits += 1;
        table.customer.satisfaction = Math.max(10, table.customer.satisfaction - 8);
      }
      w.state = 'RETURN_TABLE';
      w.targetX = table.x + 14;
      w.targetY = table.y + 12;
      remaining.push(w);
    } else if (w.state === 'RETURN_TABLE') {
      if (w.hasFood && w.carryingPlate) {
        table.customer.satisfaction = Math.min(100, table.customer.satisfaction + 4);
      }
    }
  }

  build.guestWalkers = remaining;
  build.restroomOccupied = occupiedRestroom;
  build.restroomQueueCount = queuedRestroom;
}

function tickAutomatedCarts(world: GameWorld, build: BuildSystemState, dt: number) {
  if (build.powerOutage) return;
  const washroom = findBuiltBackstageSlot(build, 'dish_washroom');
  const warehouse = findAnyWarehouseSlot(build);
  const washRect = washroom ? getBackstageSlotRoomRect(washroom) : null;
  const whRect = warehouse ? getBackstageSlotRoomRect(warehouse) : null;

  for (const cart of build.autoCarts) {
    if (cart.kind === 'BUSSING') {
      if (cart.phase === 'IDLE' || cart.phase === 'COLLECTING') {
        const dirty = world.tables.find((t) => t.status === 'DIRTY');
        if (dirty && cart.load < cart.maxLoad) {
          cart.phase = 'COLLECTING';
          cart.targetX = dirty.x + 28;
          cart.targetY = dirty.y + 16;
          if (moveEntityToward(cart, cart.targetX, cart.targetY, 138, dt)) {
            dirty.status = 'NEEDS_TABLEWARE';
            dirty.dirtyTime = 0;
            cart.load += 1;
            pushBuildFloat(world, dirty.x, dirty.y - 20, `自动收餐车 (${cart.load}/${cart.maxLoad})`, '#67E8F9');
          }
        } else if (cart.load > 0 && washRect) {
          cart.phase = 'RETURNING';
          cart.targetX = washRect.doorX;
          cart.targetY = washRect.y + washRect.h * 0.5 + BACKSTAGE_WORLD_OFFSET_Y;
        } else {
          cart.phase = 'IDLE';
        }
      } else if (cart.phase === 'RETURNING') {
        if (moveEntityToward(cart, cart.targetX, cart.targetY, 152, dt)) {
          world.dirtyDishes += cart.load;
          pushBuildFloat(world, cart.x, cart.y - 20, `送入洗消间 +${cart.load}盘`, '#A5F3FC');
          cart.load = 0;
          cart.phase = 'IDLE';
        }
      }
    } else if (cart.kind === 'MATERIAL') {
      const lowStall = build.frontStalls.find(
        (s) =>
          s.zoneId !== null &&
          s.rawBuffer < 8 &&
          (build.rawMaterials[STALL_TYPE_DEFS[s.zoneId].rawMaterialId] ?? 0) > 0
      );
      if (cart.phase === 'IDLE' && lowStall && whRect) {
        cart.phase = 'COLLECTING';
        cart.targetId = lowStall.padId;
        cart.targetX = whRect.doorX;
        cart.targetY = whRect.y + whRect.h * 0.5 + BACKSTAGE_WORLD_OFFSET_Y;
      } else if (cart.phase === 'COLLECTING') {
        if (moveEntityToward(cart, cart.targetX, cart.targetY, 148, dt)) {
          const st = build.frontStalls.find((s) => s.padId === cart.targetId);
          if (st && st.zoneId) {
            const rawId = STALL_TYPE_DEFS[st.zoneId].rawMaterialId;
            const take = Math.min(cart.maxLoad, build.rawMaterials[rawId] ?? 0);
            if (take > 0) {
              build.rawMaterials[rawId] -= take;
              cart.load = take;
              const gp = getStallGuestStandPoint(st);
              cart.phase = 'DELIVERING';
              cart.targetX = gp.x;
              cart.targetY = gp.y;
            } else {
              cart.phase = 'IDLE';
            }
          } else {
            cart.phase = 'IDLE';
          }
        }
      } else if (cart.phase === 'DELIVERING') {
        if (moveEntityToward(cart, cart.targetX, cart.targetY, 148, dt)) {
          const st = build.frontStalls.find((s) => s.padId === cart.targetId);
          if (st && cart.load > 0) {
            st.rawBuffer += cart.load;
            pushBuildFloat(world, cart.x, cart.y - 18, `自动拖车补料 +${cart.load}`, '#38BDF8');
          }
          cart.load = 0;
          cart.phase = 'IDLE';
        }
      }
    } else if (cart.kind === 'TABLEWARE') {
      const lowSter = build.frontFixtures.find(
        (f) => f.kind === 'STERILIZER' && f.stock < f.maxStock - 3
      );
      if (cart.phase === 'IDLE' && lowSter && world.cleanDishes > 0 && washRect) {
        cart.phase = 'COLLECTING';
        cart.targetId = lowSter.id;
        cart.targetX = washRect.doorX;
        cart.targetY = washRect.y + washRect.h * 0.5 + BACKSTAGE_WORLD_OFFSET_Y;
      } else if (cart.phase === 'COLLECTING') {
        if (moveEntityToward(cart, cart.targetX, cart.targetY, 148, dt)) {
          const take = Math.min(cart.maxLoad, world.cleanDishes);
          if (take > 0) {
            world.cleanDishes -= take;
            cart.load = take;
            const ster = build.frontFixtures.find((f) => f.id === cart.targetId);
            cart.phase = 'DELIVERING';
            cart.targetX = ster ? ster.x : 220;
            cart.targetY = ster ? ster.y + 20 : 230;
          } else {
            cart.phase = 'IDLE';
          }
        }
      } else if (cart.phase === 'DELIVERING') {
        if (moveEntityToward(cart, cart.targetX, cart.targetY, 148, dt)) {
          const ster = build.frontFixtures.find((f) => f.id === cart.targetId);
          if (ster && cart.load > 0) {
            ster.stock = Math.min(ster.maxStock, ster.stock + cart.load);
            pushBuildFloat(world, cart.x, cart.y - 18, `自动餐具拖车 +${cart.load}盘`, '#67E8F9');
          }
          cart.load = 0;
          cart.phase = 'IDLE';
        }
      }
    }
  }
}

// ==========================================
// END-OF-WEEK SETTLEMENT (DORMITORY HOUSING, SHOWERS, EXPANSION, MOOD)
// ==========================================

export function settleEndOfWeekBuildings(world: GameWorld): string[] {
  const build = ensureBuildState(world);
  recomputeBuildMetrics(world);
  const notes: string[] = [];

  // 1. Dormitory Housing & Satisfaction + Quitting if unhoused! (Req 1a & 1b)
  const dorms = build.backstageSlots
    .filter((s) => s.roomKind === 'dormitory')
    .sort((a, b) => b.level - a.level); // Highest luxury dorms fill first
  const bedBonuses: number[] = [];
  for (const d of dorms) {
    const beds = BACKSTAGE_ROOM_DEFS.dormitory.capacityByLevel[d.level - 1];
    const bonus = getDormitorySatisfactionBonus(d.level);
    for (let i = 0; i < beds; i++) bedBonuses.push(bonus);
  }

  const hasShowerRoom = Boolean(findBuiltBackstageSlot(build, 'shower_room')) && !build.waterOutage;

  const quitNames: string[] = [];
  const keptStaff = [];
  for (let i = 0; i < world.staff.length; i++) {
    const st = world.staff[i];
    if (!st.gender) st.gender = i % 2 === 0 ? 'M' : 'F';
    if (i < bedBonuses.length) {
      let gain = bedBonuses[i];
      if (hasShowerRoom) gain += 6;
      st.morale = Math.min(100, st.morale + gain);
      st.fatigue = Math.max(0, st.fatigue - 45);
      keptStaff.push(st);
    } else {
      // Unhoused staff! Severe satisfaction drop -> may quit!
      st.morale = Math.max(0, st.morale - 28);
      if (st.morale <= 18 && !st.isSpecial) {
        quitNames.push(st.name);
        // Unassign from stalls
        for (const stall of build.frontStalls) {
          stall.assignedStaffIds = stall.assignedStaffIds.filter((id) => id !== st.id);
        }
      } else {
        keptStaff.push(st);
      }
    }
  }
  world.staff = keptStaff;

  if (build.unhousedStaffCount > 0) {
    notes.push(
      `宿舍床位不足（在岗 ${world.staff.length + quitNames.length} 人 / 床位 ${build.dormitoryBeds} 个），无宿员工满意度大跌${
        quitNames.length > 0 ? `，${quitNames.join('、')} 已离职跑路！` : '！'
      }`
    );
  }
  if (hasShowerRoom) {
    notes.push('员工使用热水淋浴间洗去疲惫，全体团队满意度与体力显著恢复。');
  }

  // 2. Advance Shop Scale Expansion closure weeks (Req 16)
  if (build.expansionWeeksRemaining > 0) {
    build.expansionWeeksRemaining -= 1;
    if (build.expansionWeeksRemaining <= 0 && build.pendingExpansionLevel) {
      const targetLv = build.pendingExpansionLevel;
      world.shopLevel = targetLv;
      build.pendingExpansionLevel = null;
      const tier = getMapExpansionTier(targetLv);
      world.tableLimit = tier.maxTables;
      notes.push(`扩建竣工！「${tier.title}」已启用：前场上限 ${tier.maxTables} 桌 / ${tier.maxStalls} 档口，后场开放 ${tier.maxBackstageRooms} 间房位！`);
    } else {
      notes.push(`店铺扩建施工中：还需停业 ${build.expansionWeeksRemaining} 周竣工。`);
    }
  }

  // 3. Reset weekly flags & roll new Manager Daily Mood
  build.closedForConstructionThisWeek = build.expansionWeeksRemaining > 0;
  build.utilityCostToday = 0;
  build.guestWalkers = [];
  build.brothPrepOrders = [];
  rollDailyManagerMood(world);
  const moodMeta = MANAGER_MOOD_META[build.managerMood];
  notes.push(`本周店长心情：「${moodMeta.label}」——${moodMeta.note}`);

  recomputeBuildMetrics(world);
  return notes;
}
