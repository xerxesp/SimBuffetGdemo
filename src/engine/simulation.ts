import {
  applyAdaptiveFrontHallLayout,
  BROTH_CATALOG,
  BUFFET_CAPACITY_TIERS,
  BUFFET_ZONES_CONFIG,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  createDefaultZonePadAssignments,
  createStaffCandidate,
  DAY_DURATION_SECONDS,
  DAYS_PER_SEASON,
  DISHWARE_UPGRADE_TIERS,
  generateCandidatePool,
  getAdaptiveTablePositions,
  getBuffetZoneDef,
  getDefaultTraitsForRole,
  getFrontHallBounds,
  getFrontHallEntranceLayout,
  getPadStandPoint,
  getRequiredTraitForStall,
  getSeasonDef,
  getShopConfig,
  getStaffCategory,
  isAvailableInSeason,
  FRONT_HALL_ZONE_PADS,
  SEAFOOD_CATALOG,
  SEASON_ORDER,
  SHOP_LEVEL_CONFIG,
  STAFF_ROLE_META,
  STAFF_SKILL_TRAIT_META,
  staffHasTrait,
  STARTER_PURCHASED_PAD_IDS,
  STATIONS,
  TABLE_EXPANSION_TIERS,
  TABLE_UNLOCK_ORDER,
} from '../data/gameConfig';
import {
  createSpecialStaffTemplate,
  evaluateChapterObjectives,
  getCharacterDef,
  getSpecialStaffDef,
  getSpecialStoryDef,
  MAIN_CHAPTER_SCRIPTS,
  MAIN_CHAPTERS,
  SPECIAL_STORIES,
} from '../data/storyConfig';
import {
  AlertLogEntry,
  BackstageRoomKind,
  BuffetSlot,
  BuffetZoneId,
  CharacterId,
  CustomerParty,
  DailyStats,
  DiningTable,
  GameWorld,
  HiredStaff,
  PendingOrder,
  RegimeId,
  SeasonalVisualParticle,
  SeasonalVisualState,
  SeasonId,
  SpecialCustomerId,
  StaffCandidate,
  StaffRole,
  StaffSkillTrait,
  StaffTier,
  TaskStep,
  WeatherId,
} from '../types/game';
import { sound } from '../utils/sound';
import {
  findNearestFrontBackArchway,
  FRONT_BACK_ARCHWAYS,
  TECH_TREE_NODES,
} from '../data/policyAndTechConfig';
import {
  applyCompletedRegimePurchase,
  applyCompletedTechNode,
  createInitialPolicySlots,
  evaluatePolicyBonuses,
  handleBackstageCanvasClick,
  syncActiveMenuFromPolicySlots,
} from './policyAndTech';
import {
  autoPlaceNewlyUnlockedZone,
  deliverArrivedWarehouseOrders,
  ensureZonePadAssignments,
  getEffectiveTicketPrice,
  getPadForBuffetZone,
  getTicketFilterPreview,
  getUnlockedZonePads,
  getVisibleFrontHallPads,
  isBuffetZoneUnlocked,
  rebuildActiveBuffetSlots,
  runInventoryClerkAutoOrders,
  talkToStaffMember,
} from './storyAndFacilities';
import {
  INSPECTION_INTERVAL_DAYS,
  pickCustomerSpeech,
  runHalfMonthInspection,
} from '../data/staffDialogueConfig';
import {
  advanceDailyTycoonEvents,
  evaluateTycoonModifiers,
  saveGameToSlot,
  syncWorldToEncyclopedia,
} from './tycoonSystems';
import { getFestivalStoryEvent } from '../data/tycoonSystemsConfig';
import { awardPlayerXpFromCash } from './playerProgression';
import { pickServiceIncident } from '../data/serviceIncidentsConfig';
import {
  canOpenShopWithBuildings,
  createEmptyBuildState,
  ensureBuildState,
  getStallChefStandPoint,
  recomputeBuildMetrics,
  settleEndOfWeekBuildings,
  spawnEnteringGuestWalker,
  spawnExitingGuestWalker,
  syncBuffetSlotsFromStalls,
  tickBuildingSystem,
} from './buildingSystem';
import {
  getBackstageSlotRoomRect,
  getBrothPrepSeconds,
  getDishRecipeMeta,
  STALL_TYPE_DEFS,
} from '../data/buildingConfig';

const BACKSTAGE_WORLD_OFFSET_Y = -662;

export function getBackstageRoomWorldPoint(
  world: GameWorld,
  kinds: BackstageRoomKind[],
  fallbackX = 680,
  fallbackY = -120
): { x: number; y: number; doorX: number; built: boolean } {
  const build = ensureBuildState(world);
  const slot = build.backstageSlots.find(
    (s) => s.minShopLevel <= world.shopLevel && s.roomKind !== null && kinds.includes(s.roomKind)
  );
  if (slot && slot.roomKind) {
    const r = getBackstageSlotRoomRect(slot);
    return {
      x: r.x + r.w * 0.5,
      y: r.y + r.h * 0.55 + BACKSTAGE_WORLD_OFFSET_Y,
      doorX: r.doorX,
      built: true,
    };
  }
  return { x: fallbackX, y: fallbackY, doorX: fallbackX, built: false };
}

function buildCrossSceneSteps(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  finalStep: TaskStep,
  destDoorX?: number
): TaskStep[] {
  const corridorY = -342;
  // Front Hall -> Backstage Room
  if (fromY >= 0 && toY < 0) {
    const doorX = destDoorX ?? toX;
    const arch = findNearestFrontBackArchway((fromX + doorX) * 0.5);
    const steps: TaskStep[] = [
      { type: 'WALK_TO', targetX: arch.x, targetY: 22 },
      { type: 'WALK_TO', targetX: arch.x, targetY: corridorY },
    ];
    if (Math.abs(doorX - arch.x) > 16) {
      steps.push({ type: 'WALK_TO', targetX: doorX, targetY: corridorY });
    }
    steps.push(finalStep);
    return steps;
  }
  // Backstage Room -> Front Hall
  if (fromY < 0 && toY >= 0) {
    const arch = findNearestFrontBackArchway((fromX + toX) * 0.5);
    const steps: TaskStep[] = [];
    if (Math.abs(fromY - corridorY) > 22) {
      steps.push({ type: 'WALK_TO', targetX: fromX, targetY: corridorY });
    }
    if (Math.abs(fromX - arch.x) > 16) {
      steps.push({ type: 'WALK_TO', targetX: arch.x, targetY: corridorY });
    }
    steps.push({ type: 'WALK_TO', targetX: arch.x, targetY: 22 });
    steps.push(finalStep);
    return steps;
  }
  // Backstage Room A -> Backstage Room B (route cleanly via central corridor to avoid clipping partition walls)
  if (fromY < 0 && toY < 0 && Math.abs(fromX - toX) > 36) {
    const doorX = destDoorX ?? toX;
    const steps: TaskStep[] = [];
    if (Math.abs(fromY - corridorY) > 22) {
      steps.push({ type: 'WALK_TO', targetX: fromX, targetY: corridorY });
    }
    if (Math.abs(fromX - doorX) > 16) {
      steps.push({ type: 'WALK_TO', targetX: doorX, targetY: corridorY });
    }
    steps.push(finalStep);
    return steps;
  }
  return [finalStep];
}

function isTableReservedForEnteringGuest(world: GameWorld, tableId: number): boolean {
  const build = world.build;
  if (!build) return false;
  return build.guestWalkers.some(
    (w) => w.state === 'ENTERING_TO_TABLE' && w.tableId === tableId
  );
}

let uidCounter = 1;
function nextUid(prefix: string): string {
  uidCounter += 1;
  return `${prefix}_${uidCounter}`;
}

export function isActivePlayPhase(phase: GameWorld['phase']): boolean {
  return phase === 'PREP' || phase === 'PLAYING' || phase === 'CLOSING';
}

export function getClosingProgress(world: GameWorld) {
  const seatedGuests = world.tables.filter(
    (t) =>
      t.status === 'ORDERING_BROTH' ||
      t.status === 'PREPPING_BROTH' ||
      t.status === 'WAITING_BROTH' ||
      t.status === 'DINING'
  ).length;
  const dirtyTables = world.tables.filter((t) => t.status === 'DIRTY').length;
  const dirtyDishes =
    world.dirtyDishes +
    (world.player.carrying === 'DIRTY_DISHES' ? world.player.carryAmount : 0) +
    world.staff.reduce(
      (sum, s) => sum + (s.carrying === 'DIRTY_DISHES' ? s.carryAmount : 0),
      0
    );
  return {
    seatedGuests,
    dirtyTables,
    dirtyDishes,
    canFinishEarly: seatedGuests === 0,
    allClean: seatedGuests === 0 && dirtyTables === 0 && dirtyDishes === 0,
  };
}

export function formatClock(dayTime: number, dayDuration: number, phase?: GameWorld['phase']): string {
  if (phase === 'PREP') return '10:00';
  if (phase === 'CLOSING') return '22:00';
  const ratio = Math.min(1, Math.max(0, dayTime / dayDuration));
  const totalMinutes = Math.floor(11 * 60 + ratio * 11 * 60);
  const hh = Math.floor(totalMinutes / 60);
  const mm = totalMinutes % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function calculateTicketPrice(world: GameWorld): number {
  const mods = evaluateTycoonModifiers(world);
  return Math.max(68, getEffectiveTicketPrice(world) + mods.ticketDelta);
}

export function buildBuffetSlots(
  unlockedSeafoodIds: string[],
  capacityBonus: number,
  existingSlots?: BuffetSlot[]
): BuffetSlot[] {
  const count = unlockedSeafoodIds.length;
  const barLeft = STATIONS.BUFFET_BAR.x - STATIONS.BUFFET_BAR.w / 2 + 18;
  const barUsableWidth = STATIONS.BUFFET_BAR.w - 36;
  const slotStep = barUsableWidth / Math.max(count, 1);

  return unlockedSeafoodIds.map((itemId, idx) => {
    const def = SEAFOOD_CATALOG.find((s) => s.id === itemId)!;
    const prev = existingSlots?.find((s) => s.itemId === itemId);
    const maxStock = def.maxStock + capacityBonus;
    return {
      slotIndex: idx,
      itemId,
      stock: prev ? Math.min(maxStock, prev.stock) : Math.max(3, Math.floor(maxStock * 0.85)),
      maxStock,
      x: barLeft + slotStep * (idx + 0.5),
      y: STATIONS.BUFFET_BAR.y,
      lastGrabFlash: prev ? prev.lastGrabFlash : 0,
    };
  });
}

function createEmptyDailyStats(day: number, shopLevel: number): DailyStats {
  return {
    day,
    guestsServed: 0,
    vipServed: 0,
    walkouts: 0,
    ticketRevenue: 0,
    tipRevenue: 0,
    ingredientCost: 0,
    staffWages: 0,
    rentCost: getShopConfig(shopLevel).baseRent,
    penaltyFines: 0,
    healthInspectionsFailed: 0,
    reputationChange: 0,
    cookedDishesServed: 0,
    xpEarned: 0,
    levelsGained: 0,
    utilityCost: 0,
  };
}

function addSpecialStaffToWorld(world: GameWorld, tpl: StaffCandidate) {
  const meta = STAFF_ROLE_META[tpl.role];
  const sameRoleCount = world.staff.filter((s) => s.role === tpl.role).length;
  const offset = sameRoleCount * 22;

  const hired: HiredStaff = {
    ...tpl,
    staffCategory: tpl.staffCategory ?? getStaffCategory(tpl.role),
    skillTraits: tpl.skillTraits ? [...tpl.skillTraits] : getDefaultTraitsForRole(tpl.role, tpl.tier),
    id: nextUid('special_staff'),
    x: meta.homeX + offset,
    y: meta.homeY,
    homeX: meta.homeX + offset,
    homeY: meta.homeY,
    carrying: 'NONE',
    carryAmount: 0,
    carryBrothId: null,
    taskQueue: [],
    activeTaskLabel: '特聘宗师就位',
    idleTimer: 0,
    walkCycle: 0,
    tasksCompleted: 0,
    fatigue: 0,
    morale: 95,
  };
  world.staff.push(hired);
  spawnParticles(world, hired.x, hired.y, 'SPARKLE', 14);
  addFloatingText(world, hired.x, hired.y - 28, `特聘名匠 ${hired.name} 入队！`, '#F7D060', 15);
}

export function resolveCalendarFromDay(day: number): {
  day: number;
  year: number;
  season: SeasonId;
  dayInSeason: number;
} {
  const safeDay = Math.max(1, Math.floor(day));
  const zeroBased = safeDay - 1;
  const seasonSpan = Math.max(1, DAYS_PER_SEASON);
  const totalSeasonsElapsed = Math.floor(zeroBased / seasonSpan);
  const season = SEASON_ORDER[totalSeasonsElapsed % SEASON_ORDER.length];
  const year = Math.floor(totalSeasonsElapsed / SEASON_ORDER.length) + 1;
  const dayInSeason = (zeroBased % seasonSpan) + 1;
  return { day: safeDay, year, season, dayInSeason };
}

function buildSeasonalParticles(
  season: SeasonId,
  weather: WeatherId
): SeasonalVisualParticle[] {
  const particles: SeasonalVisualParticle[] = [];
  if (season === 'SPRING') {
    const colors = ['#FBCFE8', '#F9A8D4', '#FCE7F3', '#F472B6'];
    for (let i = 0; i < 44; i++) {
      const depth = (i % 3) as 0 | 1 | 2;
      particles.push({
        kind: 'SAKURA_PETAL',
        x: Math.random(),
        y: Math.random(),
        vx: 0.024 + depth * 0.014 + Math.random() * 0.012,
        vy: 0.032 + depth * 0.018 + Math.random() * 0.016,
        size: 3.1 + depth * 1.45 + Math.random() * 0.8,
        rotation: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() > 0.5 ? 1 : -1) * (1.1 + depth * 0.5 + Math.random() * 0.7),
        swayPhase: Math.random() * Math.PI * 2,
        swayAmp: 0.014 + depth * 0.008,
        depth,
        color: colors[i % colors.length],
        alpha: 0.5 + depth * 0.16,
      });
    }
  } else if (season === 'SUMMER' || weather === 'HEATWAVE') {
    const isHeat = weather === 'HEATWAVE';
    const count = isHeat ? 32 : 20;
    for (let i = 0; i < count; i++) {
      const depth = (i % 3) as 0 | 1 | 2;
      particles.push({
        kind: 'HEAT_RIPPLE',
        x: Math.random(),
        y: Math.random(),
        vx: (Math.random() - 0.5) * 0.012,
        vy: -(0.022 + depth * 0.012 + Math.random() * 0.015),
        size: (isHeat ? 18 : 13) + depth * 8 + Math.random() * 6,
        rotation: 0,
        rotSpeed: 2.2 + Math.random() * 1.8,
        swayPhase: Math.random() * Math.PI * 2,
        swayAmp: 0.018 + depth * 0.008,
        depth,
        color: i % 2 === 0 ? '#FEF08A' : '#FDBA74',
        alpha: (isHeat ? 0.34 : 0.2) + depth * 0.08,
      });
    }
  } else if (season === 'AUTUMN') {
    const colors = ['#DC2626', '#EA580C', '#F59E0B', '#EAB308', '#B45309'];
    for (let i = 0; i < 40; i++) {
      const depth = (i % 3) as 0 | 1 | 2;
      particles.push({
        kind: 'AUTUMN_LEAF',
        x: Math.random(),
        y: Math.random(),
        vx: 0.036 + depth * 0.018 + Math.random() * 0.02,
        vy: 0.038 + depth * 0.02 + Math.random() * 0.02,
        size: 3.8 + depth * 1.7 + Math.random() * 1.1,
        rotation: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() > 0.5 ? 1 : -1) * (1.4 + depth * 0.65 + Math.random() * 1.1),
        swayPhase: Math.random() * Math.PI * 2,
        swayAmp: 0.02 + depth * 0.01,
        depth,
        color: colors[i % colors.length],
        alpha: 0.58 + depth * 0.14,
      });
    }
  } else {
    // WINTER / SNOWY
    const isBlizzard = weather === 'SNOWY';
    const count = isBlizzard ? 86 : 42;
    for (let i = 0; i < count; i++) {
      const depth = (i % 3) as 0 | 1 | 2;
      particles.push({
        kind: 'SNOWFLAKE',
        x: Math.random(),
        y: Math.random(),
        vx: (isBlizzard ? 0.038 : 0.01) + depth * (isBlizzard ? 0.016 : 0.006),
        vy: (isBlizzard ? 0.085 : 0.042) + depth * 0.024 + Math.random() * 0.016,
        size: (isBlizzard ? 2.1 : 1.55) + depth * 1.15,
        rotation: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 1.4,
        swayPhase: Math.random() * Math.PI * 2,
        swayAmp: 0.014 + depth * 0.008,
        depth,
        color: i % 4 === 0 ? '#E0F2FE' : '#F8FDFF',
        alpha: (isBlizzard ? 0.58 : 0.44) + depth * 0.16,
      });
    }
  }
  return particles;
}

export function createSeasonalVisualState(
  season: SeasonId,
  weather: WeatherId = 'SUNNY'
): SeasonalVisualState {
  const isSnowy = weather === 'SNOWY';
  const isHeatwave = weather === 'HEATWAVE';
  return {
    activeSeason: season,
    previousSeason: null,
    transitionTimer: 0,
    transitionDuration: 2.8,
    snowCoverage: isSnowy ? 0.92 : season === 'WINTER' ? 0.72 : 0,
    heatDistortionIntensity: isHeatwave ? 1.0 : season === 'SUMMER' ? 0.62 : 0,
    sakuraDensity: season === 'SPRING' ? 1.0 : 0,
    autumnLeafDensity: season === 'AUTUMN' ? 1.0 : 0,
    particles: buildSeasonalParticles(season, weather),
  };
}

export function syncSeasonalVisualState(world: GameWorld, triggerTransition = false): void {
  const prev = world.seasonalVisual;
  if (!prev) {
    world.seasonalVisual = createSeasonalVisualState(world.season, world.weather);
    return;
  }
  const seasonChanged = prev.activeSeason !== world.season;
  const prevSeason = seasonChanged ? prev.activeSeason : prev.previousSeason;
  const needsRebuild =
    seasonChanged ||
    prev.particles.length === 0 ||
    (world.weather === 'SNOWY' && prev.particles[0]?.kind !== 'SNOWFLAKE') ||
    (world.weather === 'HEATWAVE' && prev.particles[0]?.kind !== 'HEAT_RIPPLE');

  if (needsRebuild) {
    prev.particles = buildSeasonalParticles(world.season, world.weather);
  }
  prev.activeSeason = world.season;
  if (seasonChanged || triggerTransition) {
    prev.previousSeason = prevSeason;
    prev.transitionDuration = 2.8;
    prev.transitionTimer = 2.8;
  }
}

export function updateSeasonalVisuals(world: GameWorld, dt: number): void {
  if (dt <= 0) return;
  if (!world.seasonalVisual || world.seasonalVisual.activeSeason !== world.season) {
    syncSeasonalVisualState(world, Boolean(world.seasonalVisual));
  }
  const sv = world.seasonalVisual!;
  if (sv.transitionTimer > 0) {
    sv.transitionTimer = Math.max(0, sv.transitionTimer - dt);
  }

  // Smoothly interpolate seasonal layer coverages & intensities
  const targetSnow = world.weather === 'SNOWY' ? 0.96 : world.season === 'WINTER' ? 0.76 : 0;
  const targetHeat = world.weather === 'HEATWAVE' ? 1.0 : world.season === 'SUMMER' ? 0.65 : 0;
  const targetSakura = world.season === 'SPRING' ? 1.0 : 0;
  const targetAutumn = world.season === 'AUTUMN' ? 1.0 : 0;
  const blend = Math.min(1, dt * 1.4);

  sv.snowCoverage += (targetSnow - sv.snowCoverage) * blend;
  sv.heatDistortionIntensity += (targetHeat - sv.heatDistortionIntensity) * blend;
  sv.sakuraDensity += (targetSakura - sv.sakuraDensity) * blend;
  sv.autumnLeafDensity += (targetAutumn - sv.autumnLeafDensity) * blend;

  const isStormWind = world.weather === 'TYPHOON' ? 2.1 : world.weather === 'RAINY' ? 1.35 : 1.0;

  for (const p of sv.particles) {
    p.swayPhase += dt * (p.kind === 'HEAT_RIPPLE' ? 2.4 : 1.55 + p.depth * 0.35);
    p.rotation += p.rotSpeed * dt * (p.kind === 'AUTUMN_LEAF' ? isStormWind : 1);

    const swayDx = Math.cos(p.swayPhase) * p.swayAmp * dt * 1.6;
    p.x += p.vx * isStormWind * dt + swayDx;
    p.y += p.vy * dt;

    // Seamless toroidal wrap within normalized 0..1 canvas space
    if (p.x > 1.06) p.x -= 1.12;
    if (p.x < -0.06) p.x += 1.12;
    if (p.y > 1.06) {
      p.y -= 1.12;
      p.x = Math.random();
    } else if (p.y < -0.06) {
      p.y += 1.12;
      p.x = Math.random();
    }
  }
}

export function createInitialWorld(
  phase: GameWorld['phase'] = 'MAIN_MENU',
  characterId: CharacterId = 'harbor_heir',
  initialDay = 1
): GameWorld {
  const calendar = resolveCalendarFromDay(initialDay);
  const initialSeasonDef = getSeasonDef(calendar.season);
  const charDef = getCharacterDef(characterId);
  const unlockedZones: BuffetZoneId[] = ['ice_seafood', 'cooked_hot', 'hotpot_sides'];
  const unlockedSeafoodIds = ['prawns', 'beef_rolls', 'veggies_balls', 'garlic_scallops'];
  if (charDef.bonuses.freeSeafoodId && !unlockedSeafoodIds.includes(charDef.bonuses.freeSeafoodId)) {
    unlockedSeafoodIds.push(charDef.bonuses.freeSeafoodId);
  }

  const unlockedBrothIds = ['spicy_tallow', 'seafood_clear'];
  if (charDef.bonuses.freeBrothId && !unlockedBrothIds.includes(charDef.bonuses.freeBrothId)) {
    unlockedBrothIds.push(charDef.bonuses.freeBrothId);
  }

  const tableLimit = 6;
  const initialTablePositions = getAdaptiveTablePositions(1, tableLimit);

  // Day 1 starts completely empty: all tables are LOCKED until built by player in PREP!
  const tables: DiningTable[] = initialTablePositions.map((pos, idx) => ({
    id: idx,
    x: pos.x,
    y: pos.y,
    status: 'LOCKED',
    customer: null,
    dirtyTime: 0,
    reservedByStaffId: null,
    setterBonus: 0,
    brothBonus: 0,
    boilPhase: Math.random() * Math.PI * 2,
  }));

  const initialBuffetBonus = charDef.bonuses.buffetCapacityExtra;
  const initialStaff: HiredStaff[] = [];

  if (charDef.bonuses.freeStarterHost) {
    const starterHost = createStaffCandidate('HOST', 1, 0);
    const meta = STAFF_ROLE_META.HOST;
    initialStaff.push({
      ...starterHost,
      id: nextUid('staff'),
      name: '林安(随行礼宾)',
      dailyWage: 25,
      x: meta.homeX,
      y: meta.homeY,
      homeX: meta.homeX,
      homeY: meta.homeY,
      carrying: 'NONE',
      carryAmount: 0,
      carryBrothId: null,
      taskQueue: [],
      activeTaskLabel: '随行迎宾待命',
      idleTimer: 0,
      walkCycle: 0,
      tasksCompleted: 0,
      fatigue: 0,
      morale: 95,
    });
  }

  const world: GameWorld = {
    phase,
    pausedFromPhase: phase === 'PLAYING' || phase === 'CLOSING' ? phase : 'PREP',
    day: calendar.day,
    year: calendar.year,
    season: calendar.season,
    dayInSeason: calendar.dayInSeason,
    dayTime: 0,
    dayDuration: DAY_DURATION_SECONDS,
    speedMultiplier: 1,
    pendingOrders: [],
    morningReport: [],
    closingCleanBonusAwarded: false,

    characterId,
    mainChapter: 1,
    mainStoryCompleted: false,
    storyPhilosophy: { CRAFT: 0, EMPIRE: 0, WARMTH: 0 },
    storyFlags: {},
    endingReport: null,
    showEndingModal: false,

    specialStories: {
      critic_shen: { id: 'critic_shen', discovered: false, stage: 0, completed: false },
      master_zhou: { id: 'master_zhou', discovered: false, stage: 0, completed: false },
      heiress_gu: { id: 'heiress_gu', discovered: false, stage: 0, completed: false },
      inspector_cheng: { id: 'inspector_cheng', discovered: false, stage: 0, completed: false },
    },
    specialStaffBonds: {
      lin_xi: {
        id: 'lin_xi',
        recruitmentStage: 0,
        recruited: false,
        storyStage: 0,
        affection: 0,
        relationship: 'COLLEAGUE',
        partnerBond: 80,
        daysSinceDate: 0,
        currentWish: null,
        wishFulfilledToday: false,
        lastQuestDay: 0,
        storyPathChoice: 'DEVOTION',
      },
      shen_zhiwei: {
        id: 'shen_zhiwei',
        recruitmentStage: 0,
        recruited: false,
        storyStage: 0,
        affection: 0,
        relationship: 'COLLEAGUE',
        partnerBond: 80,
        daysSinceDate: 0,
        currentWish: null,
        wishFulfilledToday: false,
        lastQuestDay: 0,
        storyPathChoice: 'DEVOTION',
      },
      su_xingyao: {
        id: 'su_xingyao',
        recruitmentStage: 0,
        recruited: false,
        storyStage: 0,
        affection: 0,
        relationship: 'COLLEAGUE',
        partnerBond: 80,
        daysSinceDate: 0,
        currentWish: null,
        wishFulfilledToday: false,
        lastQuestDay: 0,
        storyPathChoice: 'DEVOTION',
      },
    },
    activePartnerId: null,

    superCustomerUnlocked: false,
    hygieneDecayPerk: 0,
    finaleTipBonus: 0,
    pendingStoryModal: null,
    specialVisitCooldown: 15,

    cash: Math.max(charDef.startingCash, 4500),
    reputation: charDef.startingReputation,
    hygiene: 96,
    playerLevel: 1,
    playerXp: 0,
    upgradePoints: 0,
    totalUpgradePointsEarned: 0,

    rawIngredients: 34,
    rawIngredientsMax: 65,
    warehouseStock: Object.fromEntries(
      SEAFOOD_CATALOG.map((item) => [
        item.id,
        unlockedSeafoodIds.includes(item.id) ? 24 : 0,
      ])
    ),
    pendingDeliveries: [],
    cookedStock: 4,
    cookedMaxStock: 8,
    restroomCleanliness: 96,
    equipmentHealth: 98,
    coldChainTemp: -2,
    oxygenLevel: 98,
    facilityEventsDoneToday: [],
    staffChattedTodayIds: [],
    triggeredSpecialEventIds: [],
    lastInspectionDay: 0,
    attendanceCheckedToday: false,
    dormFeastDoneToday: false,

    activeScene: 'DINING_HALL',
    backstagePlayer: {
      x: 680,
      y: 320,
      targetX: null,
      targetY: null,
      walkCycle: 0,
      facing: 1,
      pendingInteractScene: null,
      pendingInteractType: null,
    },

    activeRegimeId: 'street_stall',
    unlockedRegimeIds: ['street_stall'],
    purchasedRegimeIds: ['street_stall'],
    regimeSwitchCooldown: 0,
    policySlots: createInitialPolicySlots('street_stall', characterId),
    unlockedOpsCardIds: [],
    discoveredSynergyIds: [],
    activeSynergyIds: [],
    unlockedTechNodeIds: TECH_TREE_NODES.filter((n) => n.starterUnlocked).map((n) => n.id),

    shopLevel: 1,
    tableLimit,
    dishwareMax: 14,
    cleanDishes: 10,
    dirtyDishes: 1,
    buffetCapacityBonus: initialBuffetBonus,

    unlockedZones,
    purchasedPadIds: [...STARTER_PURCHASED_PAD_IDS],
    zonePadAssignments: createDefaultZonePadAssignments(),
    unlockedSeafoodIds,
    activeSeafoodIds: [...unlockedSeafoodIds],
    unlockedBrothIds,
    activeBrothIds: [...unlockedBrothIds],
    customTicketPrice: null,

    tables,
    buffetSlots: [],
    queue: [],
    player: {
      x: 680,
      y: 440,
      speed: Math.round(235 * charDef.bonuses.playerMoveSpeedMult),
      carrying: 'NONE',
      carryAmount: 0,
      carryBrothId: null,
      taskQueue: [],
      activeTaskLabel: '第1周筹备：请使用左下角「建筑建造」建设后场与前场设施',
      facing: 0,
      walkCycle: 0,
      traits: [...(charDef.startingTraits ?? ['STOCKER', 'RUNNER', 'LIVE_SEAFOOD'])],
      substitutingStallPadId: null,
    },
    staff: initialStaff,
    candidates: generateCandidatePool(1, unlockedZones),

    spawnTimer: 2.0,
    hygieneInspectionCooldown: 18,
    rushHourActive: false,

    floatingTexts: [],
    particles: [],
    alerts: [
      {
        id: nextUid('alert'),
        timeText: '10:00',
        message: `${charDef.name}（${charDef.title}）已入驻！当前为第${calendar.year}年${initialSeasonDef.shortName}季第1周：前场与后场初始为空，请按指引先建造后场5大基础房与前场档口、消毒柜、小料台和餐桌！`,
        severity: 'info',
      },
    ],
    todayStats: createEmptyDailyStats(calendar.day, 1),
    penaltyStrikes: 0,
    maxPenaltyStrikes: 5,
    totalWalkouts: 0,
    totalStockoutComplaints: 0,
    totalPenaltyFines: 0,
    gameOverTitle: null,
    gameOverReason: null,
    totalDaysSurvived: 0,
    totalCashEarned: 0,
    totalGuestsServed: 0,

    // Tycoon systems: weather, holiday, rivals, marketing, loan, analytics, decor & onboarding
    weather: 'SUNNY',
    holiday: 'NONE',
    seasonalVisual: createSeasonalVisualState(calendar.season, 'SUNNY'),
    activeRivalEvent: null,
    activeMarketing: null,
    loan: {
      remainingPrincipal: 0,
      dailyInstallment: 0,
      daysRemaining: 0,
      totalLoansTaken: 0,
    },
    dailyHistory: [],
    dishConsumptionCounts: {},
    activeDecorThemeId: 'harbor_warm',
    unlockedDecorThemeIds: ['harbor_warm'],
    onboardingStep: 0,

    incidentCooldown: 30,
    incidentsTriggeredToday: 0,
    recentIncidentIds: [],
    build: createEmptyBuildState(),
    hasSeenOpeningPrologue: false,
  };

  syncActiveMenuFromPolicySlots(world, false);
  recomputeBuildMetrics(world);
  return world;
}

export function addFloatingText(
  world: GameWorld,
  x: number,
  y: number,
  text: string,
  color: string,
  size = 14
) {
  if (world.floatingTexts.length >= 24) {
    world.floatingTexts.shift();
  }
  world.floatingTexts.push({
    id: nextUid('ft'),
    x,
    y,
    text,
    color,
    life: 1.55,
    maxLife: 1.55,
    size,
  });
}

export function addAlert(
  world: GameWorld,
  message: string,
  severity: AlertLogEntry['severity'] = 'info'
) {
  world.alerts.unshift({
    id: nextUid('al'),
    timeText: formatClock(world.dayTime, world.dayDuration, world.phase),
    message,
    severity,
  });
  if (world.alerts.length > 26) {
    world.alerts.length = 26;
  }
}

function spawnParticles(
  world: GameWorld,
  x: number,
  y: number,
  kind: GameWorld['particles'][number]['kind'],
  count = 4
) {
  const maxParticles = 90;
  for (let i = 0; i < count; i++) {
    if (world.particles.length >= maxParticles) {
      world.particles.shift();
    }
    const angle = Math.random() * Math.PI * 2;
    const speed = kind === 'STEAM' ? 10 + Math.random() * 14 : 24 + Math.random() * 34;
    world.particles.push({
      x: x + (Math.random() - 0.5) * 18,
      y: y + (Math.random() - 0.5) * 12,
      vx: kind === 'STEAM' ? (Math.random() - 0.5) * 8 : Math.cos(angle) * speed,
      vy: kind === 'STEAM' ? -18 - Math.random() * 16 : Math.sin(angle) * speed - 10,
      life: kind === 'STEAM' ? 0.9 + Math.random() * 0.5 : 0.65 + Math.random() * 0.35,
      maxLife: 1.1,
      radius: kind === 'STEAM' ? 4 + Math.random() * 4 : kind === 'FLY' ? 2.2 : 3.2,
      color:
        kind === 'STEAM'
          ? 'rgba(255,248,236,0.55)'
          : kind === 'FLY'
          ? '#6EE755'
          : kind === 'SPARKLE'
          ? '#F7D060'
          : kind === 'SPLASH'
          ? '#7DD3FC'
          : '#EF4444',
      kind,
    });
  }
}

function getBestStaffBonus(world: GameWorld, role: StaffRole): number {
  let sum = 0;
  for (const s of world.staff) {
    if (s.role === role) {
      sum += s.bonusValue;
    }
  }
  return sum;
}

function getMaxStaffTierForRole(world: GameWorld, role: StaffRole): number {
  let maxT = 0;
  for (const s of world.staff) {
    if (s.role === role && s.tier > maxT) maxT = s.tier;
  }
  return maxT;
}

function hasActiveSpecialCustomer(world: GameWorld): boolean {
  if (world.queue.some((q) => Boolean(q.party.specialStoryId))) return true;
  if (world.tables.some((t) => Boolean(t.customer?.specialStoryId))) return true;
  return false;
}

function pickEligibleSpecialStory(world: GameWorld): SpecialCustomerId | null {
  const effectiveTicket = calculateTicketPrice(world);
  const candidates = SPECIAL_STORIES.filter((def) => {
    const prog = world.specialStories[def.id];
    if (prog.completed) return false;
    if (world.shopLevel < def.minShopLevel || world.mainChapter < def.minChapter) return false;
    // Ticket price filter! E.g. >= ¥400 blocks Master Zhou (maxTicketPrice: 399)
    if (effectiveTicket < def.minTicketPrice || effectiveTicket > def.maxTicketPrice) return false;
    if (def.id === 'master_zhou' && prog.stage === 1 && world.shopLevel < 2) return false;
    return true;
  });
  if (candidates.length === 0) return null;

  // Weight probability by price affinity (e.g. high ticket strongly boosts Heiress Gu)
  const weighted: SpecialCustomerId[] = [];
  for (const def of candidates) {
    let weight = 2;
    if (def.id === 'heiress_gu' && effectiveTicket >= 300) weight = 5;
    if (def.id === 'critic_shen' && effectiveTicket >= 200 && effectiveTicket <= 420) weight = 4;
    if (def.id === 'master_zhou' && effectiveTicket <= 280) weight = 4;
    for (let i = 0; i < weight; i++) weighted.push(def.id);
  }
  return weighted[Math.floor(Math.random() * weighted.length)];
}

function pickActiveSeasonalBroth(world: GameWorld): string {
  const valid = world.activeBrothIds.filter((id) => {
    const b = BROTH_CATALOG.find((item) => item.id === id);
    return b && isAvailableInSeason(b.seasons, world.season);
  });
  const pool = valid.length > 0 ? valid : ['spicy_tallow', 'seafood_clear'];
  return pool[Math.floor(Math.random() * pool.length)];
}

function createSpecialCustomerParty(world: GameWorld, storyId: SpecialCustomerId): CustomerParty {
  const def = getSpecialStoryDef(storyId);
  const charDef = getCharacterDef(world.characterId);
  const brothId = pickActiveSeasonalBroth(world);
  const brothDef = BROTH_CATALOG.find((b) => b.id === brothId)!;
  const brothFee = Math.round(brothDef.priceBonus * charDef.bonuses.brothPriceMult);
  const baseTicket = calculateTicketPrice(world) + brothFee;

  return {
    id: nextUid('spec_cust'),
    isVip: true,
    specialStoryId: storyId,
    displayName: def.customerName,
    specialTag: def.tagLabel,
    size: 2,
    color: def.color,
    patience: 100,
    maxPatience: 100,
    brothId,
    dineProgress: 0,
    eatCyclesLeft: 3,
    nextGrabTimer: 3.4,
    satisfaction: 84,
    stockoutHits: 0,
    ticketPrice: Math.round(baseTicket * 1.6),
    bonusTip: 35,
    prefersCooked: Math.random() < 0.45,
  };
}

function createCustomerParty(world: GameWorld): CustomerParty {
  const shopCfg = getShopConfig(world.shopLevel);
  const charDef = getCharacterDef(world.characterId);
  const filterPreview = getTicketFilterPreview(world);
  const hostTier = getMaxStaffTierForRole(world, 'HOST');
  const sushiTier = getMaxStaffTierForRole(world, 'SUSHI_CHEF');
  const zoneVipBonus = world.unlockedZones.reduce((sum, zid) => {
    const z = BUFFET_ZONES_CONFIG.find((item) => item.id === zid);
    return sum + (z ? z.vipBonus : 0);
  }, 0);
  const vipBonusFromHost = hostTier >= 3 ? hostTier * 0.05 : 0;
  const vipBonusFromSushi = sushiTier * 0.04;

  const superChance = world.superCustomerUnlocked
    ? filterPreview.effectivePrice >= 360
      ? 0.34
      : 0.22
    : 0;
  const isSuperCustomer = superChance > 0 && Math.random() < superChance;
  const tycoonMods = evaluateTycoonModifiers(world);
  const isVip =
    isSuperCustomer ||
    Math.random() <
      Math.min(
        0.82,
        shopCfg.vipChance +
          vipBonusFromHost +
          vipBonusFromSushi +
          zoneVipBonus +
          filterPreview.vipChanceBonus +
          tycoonMods.vipBonus
      );

  const brothId = pickActiveSeasonalBroth(world);
  const brothDef = BROTH_CATALOG.find((b) => b.id === brothId)!;
  const brothFee = Math.round(brothDef.priceBonus * charDef.bonuses.brothPriceMult);

  const baseTicket = calculateTicketPrice(world) + brothFee;
  const ticketPrice = isSuperCustomer
    ? Math.round(baseTicket * 2.5)
    : isVip
      ? Math.round(baseTicket * 1.45)
      : baseTicket;

  const guestColors = isSuperCustomer
    ? ['#FACC15']
    : isVip
      ? ['#E5A93B', '#F2C94C', '#D98E2B']
      : ['#5C9CE6', '#E87A90', '#58B986', '#B388EB', '#E89B5C'];

  return {
    id: nextUid('cust'),
    isVip,
    isSuperCustomer,
    displayName: isSuperCustomer ? '船王超VIP' : undefined,
    specialTag: isSuperCustomer ? '超级顾客' : undefined,
    size: isSuperCustomer ? 4 : isVip ? 3 : Math.random() < 0.5 ? 2 : 4,
    color: guestColors[Math.floor(Math.random() * guestColors.length)],
    patience: 100,
    maxPatience: 100,
    brothId,
    dineProgress: 0,
    eatCyclesLeft: isSuperCustomer ? 4 : 3 + (isVip ? 1 : 0),
    nextGrabTimer: 3.2 + Math.random() * 2,
    satisfaction:
      80 +
      hostTier * 4 +
      (world.unlockedSeafoodIds.includes('bluefin_toro') ? 6 : 0) +
      (world.unlockedZones.includes('drinks_dessert') ? 4 : 0),
    stockoutHits: 0,
    ticketPrice,
    bonusTip: isSuperCustomer ? 120 : 0,
    prefersCooked: Math.random() < 0.38,
  };
}

function repositionQueue(world: GameWorld) {
  const entrance = getFrontHallEntranceLayout(world.shopLevel);
  world.queue.forEach((q, idx) => {
    const pos = entrance.getQueueSlotPos(idx);
    q.x = pos.x;
    q.y = pos.y;
  });
}

function changeReputation(world: GameWorld, delta: number) {
  const prev = world.reputation;
  world.reputation = Math.max(0, Math.min(100, world.reputation + delta));
  world.todayStats.reputationChange += world.reputation - prev;
}

function addPenaltyStrike(world: GameWorld, amount: number, reason: string) {
  world.penaltyStrikes = Math.min(world.maxPenaltyStrikes, world.penaltyStrikes + amount);
  addFloatingText(
    world,
    CANVAS_WIDTH / 2,
    136,
    `违规处罚 +${amount}（当前 ${world.penaltyStrikes}/${world.maxPenaltyStrikes}）`,
    '#EF4444',
    16
  );
  addAlert(
    world,
    `【违规处罚 +${amount}】${reason}（当前违规 ${world.penaltyStrikes}/${world.maxPenaltyStrikes}，记满即停业失败！）`,
    'penalty'
  );
  checkGameOver(world);
}

function checkGameOver(world: GameWorld) {
  if (world.phase === 'GAME_OVER') return;
  if (world.penaltyStrikes >= world.maxPenaltyStrikes) {
    world.phase = 'GAME_OVER';
    world.gameOverTitle = '吊销执照 · 违规处罚记满';
    world.gameOverReason = `门店累计违规处罚已达 ${world.penaltyStrikes}/${world.maxPenaltyStrikes} 次（食安隐患、断菜投诉或大量客诉逃单），被市场监管部门责令永久停业，本次经营失败！`;
    sound.playGameOver();
  } else if (world.reputation <= 0) {
    world.phase = 'GAME_OVER';
    world.gameOverTitle = '口碑崩盘 · 无人问津';
    world.gameOverReason =
      '门店差评失控，口碑跌至 0 分，客流彻底断绝被迫关门停业，本次经营失败！';
    sound.playGameOver();
  } else if (world.cash < -600) {
    world.phase = 'GAME_OVER';
    world.gameOverTitle = '资金断裂 · 宣告破产';
    world.gameOverReason =
      '门店资金严重透支（低于 -¥600），无力支付租金、货款与员工薪资，宣告破产，本次经营失败！';
    sound.playGameOver();
  }
}

function handleSpecialCustomerFinished(world: GameWorld, cust: CustomerParty) {
  if (world.mainStoryCompleted) return;
  if (!cust.specialStoryId) return;
  const storyId = cust.specialStoryId;
  const def = getSpecialStoryDef(storyId);
  const prog = world.specialStories[storyId];
  prog.discovered = true;
  if (prog.completed) return;

  // Check service quality requirements
  if (cust.stockoutHits > 0 || cust.satisfaction < 66) {
    addAlert(
      world,
      `奇遇食客「${def.customerName}」对本次体验略有遗憾（出现断菜或满意度不足），约定下次再来考察！`,
      'warning'
    );
    return;
  }

  if (prog.stage === 0) {
    // Stage 1 check
    if (storyId === 'inspector_cheng' && world.hygiene < 80) {
      addAlert(
        world,
        `「程明镜」指出卫生未达 80（当前 ${Math.round(world.hygiene)}），下次来访需更洁净才能推进奇遇！`,
        'warning'
      );
      return;
    }

    prog.stage = 1;
    world.cash += 120;
    changeReputation(world, 4);
    sound.playStoryFanfare();

    world.pendingStoryModal = {
      id: nextUid('story_modal'),
      category: 'SPECIAL_CUSTOMER',
      badge: '江湖奇遇 · 线索推进',
      speakerName: def.customerName,
      speakerTitle: def.roleTitle,
      accentColor: def.color,
      headline: `获得「${def.customerName}」初步认可！`,
      body: def.stage1Dialogue,
      rewardHighlight: `赏金 +¥120 · 口碑 +4 · 已记录后续线索：${def.stage2Goal}`,
    };
    addAlert(world, `推进了奇遇「${def.customerName}」（1/2）！获得赏金 ¥120，后续线索已记入见闻录。`, 'success');
    return;
  }

  if (prog.stage === 1) {
    // Stage 2 specific requirements
    if (storyId === 'critic_shen' && world.hygiene < 75) {
      addAlert(
        world,
        `食评家「沈墨白」复查时发现卫生低于 75，暂缓了专栏推荐，请保持整洁等待下次到访！`,
        'warning'
      );
      return;
    }
    if (storyId === 'master_zhou' && world.shopLevel < 2) {
      addAlert(
        world,
        `「周老灶」期待你的门店升至 Lv.2 后再正式出山相助！`,
        'warning'
      );
      return;
    }
    if (storyId === 'heiress_gu') {
      const stockedVarieties = world.buffetSlots.filter((s) => s.stock > 0).length;
      if (stockedVarieties < 4) {
        addAlert(
          world,
          `「顾清欢」希望冰台至少有 4 种海鲜有货（当前 ${stockedVarieties} 种），下次备齐即可签约！`,
          'warning'
        );
        return;
      }
    }
    if (storyId === 'inspector_cheng' && world.hygiene < 85) {
      addAlert(
        world,
        `品控官「程明镜」终检要求卫生 ≥ 85（当前 ${Math.round(world.hygiene)}），请继续保持！`,
        'warning'
      );
      return;
    }

    // Complete Stage 2 & Grant Unique Special Reward!
    prog.stage = 2;
    prog.completed = true;
    changeReputation(world, 8);
    sound.playStoryFanfare();

    if (storyId === 'critic_shen') {
      if (!world.unlockedSeafoodIds.includes('bluefin_toro')) {
        world.unlockedSeafoodIds.push('bluefin_toro');
        world.warehouseStock['bluefin_toro'] = Math.max(
          world.warehouseStock['bluefin_toro'] ?? 0,
          18
        );
        // Do NOT auto-unlock sashimi_sushi zone; player must unlock it via the Tech Tree first!
        if (
          isBuffetZoneUnlocked(world, 'sashimi_sushi') &&
          !world.activeSeafoodIds.includes('bluefin_toro')
        ) {
          world.activeSeafoodIds.push('bluefin_toro');
          rebuildActiveBuffetSlots(world);
        }
      }
    } else if (storyId === 'master_zhou') {
      addSpecialStaffToWorld(world, createSpecialStaffTemplate('ZHOU'));
    } else if (storyId === 'heiress_gu') {
      world.superCustomerUnlocked = true;
    } else if (storyId === 'inspector_cheng') {
      addSpecialStaffToWorld(world, createSpecialStaffTemplate('AJING'));
      world.hygieneDecayPerk = Math.min(0.45, world.hygieneDecayPerk + 0.25);
    }

    world.pendingStoryModal = {
      id: nextUid('story_modal'),
      category: 'SPECIAL_CUSTOMER',
      badge: '特殊顾客剧情完结 · 专属奖励解锁',
      speakerName: def.customerName,
      speakerTitle: def.roleTitle,
      accentColor: def.color,
      headline: `达成羁绊：${def.rewardTitle}`,
      body: def.stage2Dialogue,
      rewardHighlight: `${def.rewardTitle} — ${def.rewardDescription}`,
    };
    addAlert(world, `完成「${def.customerName}」剧情线！解锁奖励：${def.rewardTitle}！`, 'success');
  }
}

function completeTaskStep(
  world: GameWorld,
  actor: {
    isPlayer: boolean;
    staff?: HiredStaff;
    x: number;
    y: number;
    carrying: GameWorld['player']['carrying'];
    carryAmount: number;
    carryBrothId: string | null;
  },
  step: TaskStep
): boolean {
  const staff = actor.staff;
  const tier = staff ? staff.tier : 2;
  const charDef = getCharacterDef(world.characterId);

  switch (step.type) {
    case 'WALK_TO':
      return true;

    case 'ENTER_BACKSTAGE': {
      world.activeScene = 'BACKSTAGE';
      world.backstagePlayer.x = world.player.x;
      world.backstagePlayer.y = Math.max(
        642,
        Math.min(654, Math.round(world.player.y - BACKSTAGE_WORLD_OFFSET_Y))
      );
      world.backstagePlayer.targetX = null;
      world.backstagePlayer.targetY = null;
      world.backstagePlayer.pendingInteractScene = null;
      world.backstagePlayer.pendingInteractType = null;
      world.backstagePlayer.pendingFrontHallTarget = null;
      world.player.taskQueue = [];
      if (world.phase === 'CLOSING' && world.onboardingStep === 7) {
        world.onboardingStep = 8;
      }
      if (
        typeof step.backstageTargetX === 'number' &&
        typeof step.backstageTargetY === 'number'
      ) {
        handleBackstageCanvasClick(world, step.backstageTargetX, step.backstageTargetY);
      }
      return true;
    }

    case 'WELCOME_GUEST': {
      if (world.queue.length === 0) return true;
      let targetTable =
        typeof step.targetId === 'number'
          ? world.tables.find(
              (t) =>
                t.id === step.targetId &&
                t.status === 'READY' &&
                !isTableReservedForEnteringGuest(world, t.id)
            )
          : undefined;
      if (!targetTable) {
        targetTable = world.tables.find(
          (t) => t.status === 'READY' && !isTableReservedForEnteringGuest(world, t.id)
        );
      }
      if (!targetTable) {
        if (actor.isPlayer) {
          addFloatingText(world, actor.x, actor.y - 24, '没有已摆台的空桌！', '#F59E0B');
        }
        return false;
      }
      const queued = world.queue.shift()!;
      repositionQueue(world);
      const party = queued.party;

      const setterPatienceBoost = targetTable.setterBonus;
      party.patience = Math.min(100, 88 + setterPatienceBoost * 0.5);
      party.maxPatience = 100;
      if (staff && staff.role === 'HOST') {
        party.satisfaction = Math.min(100, party.satisfaction + staff.tier * 4);
        party.bonusTip += staff.tier * 5;
        staff.tasksCompleted += 1;
      }

      targetTable.reservedByStaffId = 'ENTERING_GUEST';
      spawnEnteringGuestWalker(world, targetTable, party);

      sound.playBell();
      spawnParticles(world, targetTable.x, targetTable.y, 'SPARKLE', 5);
      const entrance = getFrontHallEntranceLayout(world.shopLevel);
      addFloatingText(
        world,
        entrance.reception.x,
        entrance.reception.y - 26,
        party.displayName ? `迎宾引客：${party.displayName}前往${targetTable.id + 1}号桌` : party.isVip ? `贵宾前往${targetTable.id + 1}号桌` : `欢迎光临，请入座${targetTable.id + 1}号桌`,
        '#E5A93B'
      );
      return true;
    }

    case 'TAKE_BROTH_ORDER': {
      const table =
        typeof step.targetId === 'number'
          ? world.tables.find((t) => t.id === step.targetId && t.status === 'ORDERING_BROTH')
          : world.tables.find((t) => t.status === 'ORDERING_BROTH');
      if (!table || !table.customer) return true;

      const build = ensureBuildState(world);
      const brothId = table.customer.brothId;
      const brothDef = BROTH_CATALOG.find((b) => b.id === brothId);
      const prepSecs = getBrothPrepSeconds(brothId);
      const hasBrothCounter = build.frontFixtures.some((f) => f.kind === 'BROTH_COUNTER');

      table.status = 'PREPPING_BROTH';
      table.reservedByStaffId = null;
      table.customer.patience = Math.min(100, table.customer.patience + 12);

      // Avoid duplicate orders for same table
      build.brothPrepOrders = build.brothPrepOrders.filter((o) => o.tableId !== table.id);
      build.brothPrepOrders.push({
        tableId: table.id,
        brothId,
        prepRemaining: prepSecs,
        prepTotal: prepSecs,
        ready: false,
      });

      if (staff) staff.tasksCompleted += 1;
      sound.playClick();
      addFloatingText(
        world,
        table.x,
        table.y - 28,
        hasBrothCounter
          ? `已记单：${brothDef?.name ?? '特色锅底'}（待锅底台配制）`
          : '前场缺少锅底台，无法配制锅底！',
        hasBrothCounter ? '#FBBF24' : '#F87171',
        12
      );
      return true;
    }

    case 'PREP_BROTH_BASE': {
      const build = ensureBuildState(world);
      if (build.powerOutage) {
        if (actor.isPlayer) {
          addFloatingText(world, actor.x, actor.y - 24, '前场停电，锅底台无法加热配制！', '#F87171', 12);
        }
        return false;
      }
      const counter = build.frontFixtures
        .filter((f) => f.kind === 'BROTH_COUNTER')
        .sort((a, b) => b.stock - a.stock)[0];
      if (!counter) {
        if (actor.isPlayer) {
          addFloatingText(world, actor.x, actor.y - 24, '前场未建锅底台，无法配制锅底！', '#F87171', 12);
        }
        return false;
      }
      if (counter.stock <= 0) {
        if (actor.isPlayer) {
          addFloatingText(world, counter.x, counter.y - 24, '锅底台锅底调料耗尽，请从仓库补料！', '#F87171', 12);
        }
        return false;
      }
      const order =
        typeof step.targetId === 'number'
          ? build.brothPrepOrders.find((o) => o.tableId === step.targetId && !o.ready)
          : build.brothPrepOrders.find((o) => !o.ready);
      if (!order) return true;

      counter.stock = Math.max(0, counter.stock - 1);
      order.prepRemaining = 0;
      order.ready = true;
      const tbl = world.tables.find((t) => t.id === order.tableId);
      if (tbl && tbl.status === 'PREPPING_BROTH') {
        tbl.status = 'WAITING_BROTH';
      }
      if (staff) staff.tasksCompleted += 1;
      sound.playSizzle();
      spawnParticles(world, counter.x, counter.y - 10, 'STEAM', 6);
      addFloatingText(world, counter.x, counter.y - 26, '锅底台配锅完成 (-1底料)', '#FDBA74', 12);
      return true;
    }

    case 'LOAD_RAW_FROM_WAREHOUSE': {
      if (actor.carrying !== 'NONE' && actor.carrying !== 'RAW_MATERIAL') return false;
      const build = ensureBuildState(world);
      const cartBonus = build.logistics.materialCartLevel >= 1 ? 6 : 0;
      actor.carrying = 'RAW_MATERIAL';
      actor.carryAmount = (staff ? staff.carryCapacity * 2 : 4) + cartBonus;
      sound.playClick();
      return true;
    }

    case 'DELIVER_RAW_TO_STALL': {
      if (actor.carrying !== 'RAW_MATERIAL') return false;
      const build = ensureBuildState(world);
      const targetStall =
        typeof step.targetId === 'string'
          ? build.frontStalls.find((st) => st.padId === step.targetId && st.zoneId !== null)
          : build.frontStalls.find(
              (st) =>
                st.zoneId !== null &&
                (st.dishConfigs.some((dc) => dc.currentStock < dc.targetStock) || st.rawBuffer < 6)
            );
      actor.carrying = 'NONE';
      actor.carryAmount = 0;
      if (!targetStall || !targetStall.zoneId) return true;

      const sDef = STALL_TYPE_DEFS[targetStall.zoneId];
      const rawId = sDef.rawMaterialId;
      const rawAvail = build.rawMaterials[rawId] ?? 0;
      if (rawAvail <= 0) {
        if (actor.isPlayer) {
          addFloatingText(world, targetStall.x + targetStall.w * 0.5, targetStall.y - 14, '仓库原材不足，请先去办公室采购！', '#F87171', 12);
        }
        return true;
      }

      if (sDef.serviceMode === 'CHEF_PRODUCE') {
        const pull = Math.min(rawAvail, Math.max(2, build.logistics.materialCartLevel >= 1 ? 8 : 4));
        build.rawMaterials[rawId] = Math.max(0, rawAvail - pull);
        targetStall.rawBuffer += pull;
        if (staff) staff.tasksCompleted += 1;
        sound.playIceRestock();
        spawnParticles(world, targetStall.x + targetStall.w * 0.5, targetStall.y + 10, 'SPARKLE', 5);
        addFloatingText(
          world,
          targetStall.x + targetStall.w * 0.5,
          targetStall.y - 14,
          `${sDef.shortName}补原材 +${pull}`,
          '#7DD3FC',
          12
        );
      } else {
        // Replenish depleted dish slots on this front-hall stall directly!
        let remainingRaw = rawAvail;
        let totalAdded = 0;
        const maxPullUnits = build.logistics.materialCartLevel >= 1 ? 6 : 3;
        let pulledUnits = 0;
        for (const dc of targetStall.dishConfigs) {
          if (pulledUnits >= maxPullUnits || remainingRaw <= 0) break;
          const missing = dc.targetStock - dc.currentStock;
          if (missing <= 0) continue;
          const unitsNeed = Math.min(remainingRaw, maxPullUnits - pulledUnits, Math.ceil(missing / 3));
          if (unitsNeed <= 0) continue;
          remainingRaw -= unitsNeed;
          pulledUnits += unitsNeed;
          const addPortions = Math.min(missing, unitsNeed * 3);
          dc.currentStock += addPortions;
          totalAdded += addPortions;
        }
        build.rawMaterials[rawId] = remainingRaw;
        syncBuffetSlotsFromStalls(world);
        if (totalAdded > 0) {
          if (staff) staff.tasksCompleted += 1;
          sound.playIceRestock();
          spawnParticles(world, targetStall.x + targetStall.w * 0.5, targetStall.y + 10, 'SPARKLE', 5);
          addFloatingText(
            world,
            targetStall.x + targetStall.w * 0.5,
            targetStall.y - 14,
            `${sDef.shortName}补菜 +${totalAdded}`,
            '#34D399',
            12
          );
        }
      }
      return true;
    }

    case 'REFILL_SEASONING_FIXTURE': {
      if (actor.carrying !== 'RAW_MATERIAL') return false;
      const build = ensureBuildState(world);
      const targetFix =
        typeof step.targetId === 'string'
          ? build.frontFixtures.find(
              (f) => f.id === step.targetId && (f.kind === 'BROTH_COUNTER' || f.kind === 'SAUCE_BAR')
            )
          : build.frontFixtures
              .filter((f) => (f.kind === 'BROTH_COUNTER' || f.kind === 'SAUCE_BAR') && f.stock < f.maxStock)
              .sort((a, b) => a.stock - b.stock)[0];
      actor.carrying = 'NONE';
      actor.carryAmount = 0;
      if (!targetFix) return true;

      const rawAvail = build.rawMaterials.seasoning ?? 0;
      if (rawAvail <= 0) {
        if (actor.isPlayer) {
          addFloatingText(world, targetFix.x, targetFix.y - 24, '仓库缺少锅底蘸料原材！', '#F87171', 12);
        }
        return true;
      }
      const perUnit = targetFix.kind === 'BROTH_COUNTER' ? 4 : 5;
      const take = Math.min(rawAvail, Math.max(1, Math.ceil((targetFix.maxStock - targetFix.stock) / perUnit)));
      build.rawMaterials.seasoning = Math.max(0, rawAvail - take);
      const added = Math.min(targetFix.maxStock - targetFix.stock, take * perUnit);
      targetFix.stock += added;
      if (staff) staff.tasksCompleted += 1;
      sound.playClick();
      spawnParticles(world, targetFix.x, targetFix.y, 'SPARKLE', 5);
      addFloatingText(
        world,
        targetFix.x,
        targetFix.y - 26,
        targetFix.kind === 'BROTH_COUNTER' ? `锅底台补底料 +${added}` : `小料台补调料 +${added}`,
        '#FDBA74',
        12
      );
      return true;
    }

    case 'PICKUP_SEAFOOD': {
      if (actor.carrying !== 'NONE' && actor.carrying !== 'SEAFOOD_TRAY') return false;
      actor.carrying = 'SEAFOOD_TRAY';
      actor.carryAmount = staff ? 3 * staff.carryCapacity : 4;
      sound.playClick();
      return true;
    }

    case 'RESTOCK_BUFFET': {
      if (actor.carrying !== 'SEAFOOD_TRAY') return false;
      let slot =
        typeof step.targetId === 'number'
          ? world.buffetSlots.find((s) => s.slotIndex === step.targetId)
          : undefined;
      if (!slot || slot.stock >= slot.maxStock) {
        slot = [...world.buffetSlots]
          .filter((s) => s.stock < s.maxStock && (world.warehouseStock[s.itemId] ?? 0) > 0)
          .sort((a, b) => a.stock / a.maxStock - b.stock / b.maxStock)[0];
      }
      if (!slot) {
        actor.carrying = 'NONE';
        actor.carryAmount = 0;
        return true;
      }
      const def = SEAFOOD_CATALOG.find((d) => d.id === slot!.itemId)!;
      const needed = slot.maxStock - slot.stock;
      if (needed <= 0) {
        actor.carrying = 'NONE';
        actor.carryAmount = 0;
        return true;
      }

      const warehouseAvail = world.warehouseStock[slot.itemId] ?? 0;
      if (warehouseAvail <= 0) {
        actor.carrying = 'NONE';
        actor.carryAmount = 0;
        if (actor.isPlayer) {
          sound.playPenalty();
          addFloatingText(
            world,
            slot.x,
            slot.y - 26,
            `后场「${def.shortName}」库存告罄！闭店后补购`,
            '#F87171',
            12
          );
          addAlert(
            world,
            `后场冷库「${def.name}」库存为 0，无法补台！请在闭店后前往冷链库/办公室采购（或雇佣库存采购员自动补货）。`,
            'warning'
          );
        }
        return true;
      }

      const added = Math.min(needed, Math.max(actor.carryAmount, 3), warehouseAvail);
      world.warehouseStock[slot.itemId] = Math.max(0, warehouseAvail - added);

      slot.stock = Math.min(slot.maxStock, slot.stock + added);
      slot.lastGrabFlash = 0.6;
      actor.carrying = 'NONE';
      actor.carryAmount = 0;
      if (staff) staff.tasksCompleted += 1;

      if (def.zone === 'live_seafood') {
        sound.playTankBubbles();
      } else if (def.zone === 'teppan_bbq') {
        sound.playTeppanSizzle();
      } else if (
        def.zone === 'sashimi_sushi' ||
        def.zone === 'raw_marinated' ||
        def.zone === 'wagyu_carving'
      ) {
        sound.playSashimiSlice();
      } else if (def.zone === 'steam_dimsum' || def.zone === 'cooked_hot') {
        sound.playDishServed();
      } else {
        sound.playIceRestock();
      }
      spawnParticles(world, slot.x, slot.y - 8, 'SPARKLE', 5);
      addFloatingText(
        world,
        slot.x,
        slot.y - 26,
        `后场补齐${def.shortName} +${added} (仓余${world.warehouseStock[slot.itemId]})`,
        world.warehouseStock[slot.itemId] <= 4 ? '#FBBF24' : '#34D399',
        12
      );
      return true;
    }

    case 'PICKUP_BROTH': {
      if (actor.carrying !== 'NONE') return false;
      actor.carrying = 'BROTH_POT';
      actor.carryAmount = 1;
      actor.carryBrothId = step.brothId || world.unlockedBrothIds[0] || 'spicy_tallow';
      sound.playPotPickup();
      spawnParticles(world, actor.x, actor.y - 12, 'STEAM', 5);
      return true;
    }

    case 'SERVE_BROTH': {
      if (actor.carrying !== 'BROTH_POT') return false;
      let table =
        typeof step.targetId === 'number'
          ? world.tables.find((t) => t.id === step.targetId && t.status === 'WAITING_BROTH')
          : undefined;
      if (!table) {
        table = world.tables.find((t) => t.status === 'WAITING_BROTH');
      }
      actor.carrying = 'NONE';
      actor.carryAmount = 0;
      actor.carryBrothId = null;

      if (!table || !table.customer) return true;

      table.status = 'DINING';
      table.reservedByStaffId = null;
      table.customer.patience = 100;
      if (staff && staff.role === 'RUNNER') {
        table.brothBonus = staff.bonusValue;
        table.customer.satisfaction = Math.min(
          100,
          table.customer.satisfaction + (staff.isSpecial ? 18 : staff.tier * 5)
        );
        table.customer.bonusTip += Math.round(table.customer.ticketPrice * staff.bonusValue * 0.35);
        staff.tasksCompleted += 1;
      } else {
        table.brothBonus = 0.08 + charDef.bonuses.dineSpeedBonus;
      }

      sound.playSizzle();
      spawnParticles(world, table.x, table.y - 6, 'STEAM', 7);
      addFloatingText(world, table.x, table.y - 30, '锅底已上！开涮', '#F28B30');
      return true;
    }

    case 'CLEAR_TABLE': {
      const table =
        typeof step.targetId === 'number'
          ? world.tables.find((t) => t.id === step.targetId && t.status === 'DIRTY')
          : world.tables.find((t) => t.status === 'DIRTY');
      if (!table) return true;

      const build = ensureBuildState(world);
      // Cleared table requires a server to pick clean tableware from the front Sterilizer and set the table!
      table.status = 'NEEDS_TABLEWARE';
      table.dirtyTime = 0;
      table.reservedByStaffId = null;
      table.setterBonus = 0;
      table.brothBonus = 0;

      const maxDirtyCarry = build.logistics.bussingCartLevel >= 1 ? 4 : 2;
      actor.carrying = 'DIRTY_DISHES';
      actor.carryAmount = Math.min(maxDirtyCarry, actor.carryAmount + 1);

      const hygieneGain = staff && staff.role === 'BUSSER' ? staff.bonusValue : 2.2;
      world.hygiene = Math.min(100, world.hygiene + hygieneGain);
      if (staff) staff.tasksCompleted += 1;

      sound.playClink();
      spawnParticles(world, table.x, table.y, 'SPARKLE', 5);
      addFloatingText(
        world,
        table.x,
        table.y - 26,
        build.logistics.bussingCartLevel >= 1 ? `收餐车收桌 (${actor.carryAmount}/${maxDirtyCarry})` : '餐桌已清净',
        '#7DD3FC',
        12
      );
      return true;
    }

    case 'CLEAR_DINING_PLATES': {
      const table =
        typeof step.targetId === 'number'
          ? world.tables.find((t) => t.id === step.targetId && t.status === 'DINING' && t.customer)
          : world.tables.find((t) => t.status === 'DINING' && t.customer);
      if (!table || !table.customer) return true;
      const build = ensureBuildState(world);
      const maxDirtyCarry = build.logistics.bussingCartLevel >= 1 ? 4 : 2;
      actor.carrying = 'DIRTY_DISHES';
      actor.carryAmount = Math.min(maxDirtyCarry, actor.carryAmount + 1);
      table.reservedByStaffId = null;
      table.customer.satisfaction = Math.min(100, table.customer.satisfaction + 4);
      world.hygiene = Math.min(100, world.hygiene + 1.5);
      if (staff) staff.tasksCompleted += 1;
      sound.playClink();
      spawnParticles(world, table.x, table.y - 6, 'SPARKLE', 4);
      addFloatingText(world, table.x, table.y - 26, '巡台收空盘 (+满意)', '#7DD3FC', 11);
      return true;
    }

    case 'INSPECT_EQUIPMENT': {
      const gain = staff ? 14 + staff.tier * 4 : 18;
      world.equipmentHealth = Math.min(100, world.equipmentHealth + gain);
      world.oxygenLevel = Math.min(100, world.oxygenLevel + 12);
      if (staff) staff.tasksCompleted += 1;
      sound.playClick();
      spawnParticles(world, actor.x, actor.y - 10, 'SPARKLE', 6);
      addFloatingText(world, actor.x, actor.y - 24, '设备间水电机组巡检完成', '#7DD3FC', 12);
      return true;
    }

    case 'CLEAN_RESTROOM': {
      const gain = staff ? 18 + staff.tier * 5 : 22;
      world.restroomCleanliness = Math.min(100, world.restroomCleanliness + gain);
      world.hygiene = Math.min(100, world.hygiene + 2.2);
      if (staff) staff.tasksCompleted += 1;
      sound.playSplash();
      spawnParticles(world, actor.x, actor.y - 10, 'SPLASH', 6);
      addFloatingText(world, actor.x, actor.y - 24, '卫生间保洁维护完成', '#6EE7B7', 12);
      return true;
    }

    case 'SUBSTITUTE_STALL': {
      const padId = typeof step.targetId === 'string' ? step.targetId : null;
      if (actor.isPlayer && padId) {
        const build = ensureBuildState(world);
        const stall = build.frontStalls.find((st) => st.padId === padId && st.zoneId !== null);
        if (stall && stall.zoneId) {
          world.player.substitutingStallPadId = padId;
          world.player.activeTaskLabel = `档口代班中 · ${STALL_TYPE_DEFS[stall.zoneId].shortName}`;
          sound.playClick();
          spawnParticles(world, actor.x, actor.y - 10, 'SPARKLE', 6);
          addFloatingText(
            world,
            stall.x + stall.w * 0.5,
            stall.y - 16,
            `店长代班：${STALL_TYPE_DEFS[stall.zoneId].shortName}`,
            '#FDE047',
            13
          );
        }
      }
      return true;
    }

    case 'DROP_DIRTY': {
      if (actor.carrying === 'DIRTY_DISHES') {
        const build = ensureBuildState(world);
        // Allow exceeding dishwashCapacity so overload triggers properly!
        const hardCap = Math.max(world.dishwareMax, build.dishwashCapacity * 2 + 12);
        world.dirtyDishes = Math.min(hardCap, world.dirtyDishes + Math.max(1, actor.carryAmount));
        actor.carrying = 'NONE';
        actor.carryAmount = 0;
        sound.playSplash();
        addFloatingText(world, actor.x, actor.y - 24, '脏餐具送入后场洗消间', '#7DD3FC', 11);
      }
      return true;
    }

    case 'WASH_DISHES': {
      if (world.dirtyDishes <= 0) return true;
      const build = ensureBuildState(world);
      if (build.powerOutage || build.waterOutage) {
        if (actor.isPlayer) {
          addFloatingText(
            world,
            actor.x,
            actor.y - 24,
            build.powerOutage ? '电力不足！洗消间停机' : '水力不足！洗消间无法清洗',
            '#F87171',
            12
          );
        }
        return true;
      }
      const batch = staff && staff.role === 'DISHWASHER' ? Math.round(staff.bonusValue) : 2;
      const washed = Math.min(world.dirtyDishes, batch);
      world.dirtyDishes -= washed;
      world.cleanDishes = Math.min(Math.max(world.dishwareMax, 40), world.cleanDishes + washed);

      if (staff && staff.role === 'DISHWASHER') {
        world.hygiene = Math.min(100, world.hygiene + (staff.isSpecial ? 6 : staff.tier * 1.2));
        staff.tasksCompleted += 1;
      } else {
        world.hygiene = Math.min(100, world.hygiene + 1.0);
      }

      sound.playSplash();
      spawnParticles(world, actor.x, actor.y - 12, 'SPLASH', 6);
      addFloatingText(
        world,
        actor.x,
        actor.y - 24,
        `洗消间洗净餐具 +${washed}`,
        '#7DD3FC',
        12
      );
      return true;
    }

    case 'PICKUP_CLEAN_DISH': {
      if (world.cleanDishes <= 0) {
        if (actor.isPlayer) {
          addFloatingText(world, actor.x, actor.y - 24, '洗消间暂无干净餐具，请先洗碗！', '#F59E0B');
        }
        return false;
      }
      const build = ensureBuildState(world);
      const cartBonus = build.logistics.tablewareCartLevel >= 1 ? 6 : 0;
      const maxCap = (staff ? staff.carryCapacity : 3) + cartBonus;
      const take = Math.min(world.cleanDishes, maxCap);
      world.cleanDishes -= take;
      actor.carrying = 'CLEAN_TABLEWARE';
      actor.carryAmount = take;
      sound.playClink();
      return true;
    }

    case 'REFILL_STERILIZER': {
      if (actor.carrying !== 'CLEAN_TABLEWARE' || actor.carryAmount <= 0) return false;
      const build = ensureBuildState(world);
      let targetFix =
        typeof step.targetId === 'string'
          ? build.frontFixtures.find((f) => f.id === step.targetId && f.kind === 'STERILIZER')
          : undefined;
      if (!targetFix) {
        targetFix = [...build.frontFixtures]
          .filter((f) => f.kind === 'STERILIZER' && f.stock < f.maxStock)
          .sort((a, b) => a.stock - b.stock)[0];
      }
      if (targetFix) {
        const add = Math.min(targetFix.maxStock - targetFix.stock, actor.carryAmount);
        targetFix.stock += add;
        actor.carryAmount -= add;
        if (actor.carryAmount > 0) {
          world.cleanDishes += actor.carryAmount;
        }
        actor.carrying = 'NONE';
        actor.carryAmount = 0;
        if (staff) staff.tasksCompleted += 1;
        sound.playClink();
        spawnParticles(world, targetFix.x, targetFix.y, 'SPARKLE', 5);
        addFloatingText(world, targetFix.x, targetFix.y - 26, `消毒柜补餐具 +${add}`, '#86EFAC', 12);
      } else {
        world.cleanDishes += actor.carryAmount;
        actor.carrying = 'NONE';
        actor.carryAmount = 0;
      }
      return true;
    }

    case 'PICKUP_STERILIZER_DISH': {
      const build = ensureBuildState(world);
      const ster =
        typeof step.targetId === 'string'
          ? build.frontFixtures.find((f) => f.id === step.targetId && f.kind === 'STERILIZER')
          : build.frontFixtures
              .filter((f) => f.kind === 'STERILIZER' && f.stock > 0)
              .sort((a, b) => b.stock - a.stock)[0];
      if (!ster || ster.stock <= 0) {
        if (actor.isPlayer) {
          addFloatingText(world, actor.x, actor.y - 24, '消毒柜暂无净餐具，请先从洗消间补盘！', '#F59E0B', 12);
        }
        return false;
      }
      const needyCount = Math.max(
        1,
        world.tables.filter((t) => t.status === 'NEEDS_TABLEWARE').length
      );
      const maxCap = staff ? staff.carryCapacity : 3;
      const take = Math.min(ster.stock, maxCap, needyCount);
      ster.stock -= take;
      actor.carrying = 'CLEAN_TABLEWARE';
      actor.carryAmount = take;
      sound.playClink();
      return true;
    }

    case 'SET_TABLEWARE': {
      if (actor.carrying !== 'CLEAN_TABLEWARE' || actor.carryAmount <= 0) return false;
      let table =
        typeof step.targetId === 'number'
          ? world.tables.find((t) => t.id === step.targetId && t.status === 'NEEDS_TABLEWARE')
          : undefined;
      if (!table) {
        table = world.tables.find((t) => t.status === 'NEEDS_TABLEWARE');
      }
      if (!table) {
        world.cleanDishes = Math.min(Math.max(world.dishwareMax, 40), world.cleanDishes + actor.carryAmount);
        actor.carrying = 'NONE';
        actor.carryAmount = 0;
        return true;
      }

      table.status = 'READY';
      table.reservedByStaffId = null;
      table.setterBonus = staff && staff.role === 'SETTER' ? staff.bonusValue : 8;

      actor.carryAmount -= 1;
      if (actor.carryAmount <= 0) {
        actor.carrying = 'NONE';
        actor.carryAmount = 0;
      }
      if (staff) staff.tasksCompleted += 1;

      sound.playClink();
      spawnParticles(world, table.x, table.y, 'SPARKLE', 5);
      addFloatingText(
        world,
        table.x,
        table.y - 26,
        tier >= 3 && staff ? '星级摆台完成' : '餐具已摆好',
        '#73C96E',
        12
      );
      return true;
    }

    case 'COOK_FOOD': {
      if (actor.carrying !== 'NONE' && actor.carrying !== 'COOKED_PLATTER') return false;
      const neededRaw = 2;
      if (world.rawIngredients >= neededRaw) {
        world.rawIngredients -= neededRaw;
      } else {
        const tycoonCostMult = evaluateTycoonModifiers(world).costMultiplier;
        const emergencyCost = Math.round(14 * getSeasonDef(world.season).costMultiplier * tycoonCostMult);
        world.cash -= emergencyCost;
        world.todayStats.ingredientCost += emergencyCost;
        addFloatingText(world, STATIONS.COLD_PREP.x, STATIONS.COLD_PREP.y - 24, `现采原料 -¥${emergencyCost}`, '#FBBF24', 11);
      }
      const cookBonuses = evaluatePolicyBonuses(world);
      actor.carrying = 'COOKED_PLATTER';
      actor.carryAmount =
        (staff && staff.role === 'CHEF' ? Math.max(2, Math.round(staff.bonusValue)) : 3) +
        cookBonuses.extraCookedYield;
      sound.playTeppanSizzle();
      spawnParticles(world, actor.x, actor.y - 12, 'STEAM', 6);
      return true;
    }

    case 'DELIVER_COOKED': {
      if (actor.carrying !== 'COOKED_PLATTER') return false;
      const add = Math.min(world.cookedMaxStock - world.cookedStock, Math.max(1, actor.carryAmount));
      world.cookedStock = Math.min(world.cookedMaxStock, world.cookedStock + add);
      actor.carrying = 'NONE';
      actor.carryAmount = 0;
      if (staff) staff.tasksCompleted += 1;

      sound.playDishServed();
      const cookedPad = getPadForBuffetZone(world, 'cooked_hot');
      const cx = cookedPad ? cookedPad.x + cookedPad.w * 0.5 : STATIONS.COOKED_COUNTER.x;
      const cy = cookedPad ? cookedPad.y + cookedPad.h * 0.5 : STATIONS.COOKED_COUNTER.y;
      spawnParticles(world, cx, cy - 8, 'STEAM', 6);
      addFloatingText(world, cx, cy - 28, `熟食热菜出锅 +${add}`, '#FB923C', 12);
      return true;
    }

    case 'REST_BREAK':
      return true;
    default:
      return true;
  }
}

// ==========================================
// FRONT HALL SOLID COLLISION VOLUMES (Tables, Occupied Zone Pads, Stations)
// ==========================================

export interface SolidCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export function getBrothPassAnchor(world: GameWorld): { x: number; y: number } {
  const frontCounter = world.build?.frontFixtures
    .filter((f) => f.kind === 'BROTH_COUNTER')
    .sort((a, b) => b.stock - a.stock)[0];
  if (frontCounter) {
    return { x: frontCounter.x, y: frontCounter.y + 30 };
  }
  const arch = FRONT_BACK_ARCHWAYS[1];
  return { x: arch.x, y: 28 };
}

export function getFrontHallColliders(world: GameWorld): SolidCollider[] {
  const colliders: SolidCollider[] = [];

  // 1. Front hall starts completely clear of fixed top kitchen counters (Broth / Wash / Cold Prep are backstage)

  // 2. Adaptive Front-Entrance Reception Desk (moves cleanly with shopLevel Lv.1..Lv.5)
  const entranceRec = getFrontHallEntranceLayout(world.shopLevel).reception;
  colliders.push({
    minX: entranceRec.x - entranceRec.w * 0.5,
    maxX: entranceRec.x + entranceRec.w * 0.5,
    minY: entranceRec.y - entranceRec.h * 0.5,
    maxY: entranceRec.y + entranceRec.h * 0.5,
  });

  // 3. All unlocked Dining Tables (table + surrounding chairs footprint)
  for (const t of world.tables) {
    if (t.status === 'LOCKED') continue;
    colliders.push({
      minX: t.x - 34,
      maxX: t.x + 34,
      minY: t.y - 27,
      maxY: t.y + 27,
    });
  }

  // 4. All built Front-Hall Stalls & Customer Fixtures (Sterilizer / Sauce Bar)
  if (world.build) {
    for (const stall of world.build.frontStalls) {
      if (!stall.zoneId) continue;
      colliders.push({
        minX: stall.x,
        maxX: stall.x + stall.w,
        minY: stall.y,
        maxY: stall.y + stall.h,
      });
    }
    for (const fix of world.build.frontFixtures) {
      colliders.push({
        minX: fix.x - 24,
        maxX: fix.x + 24,
        minY: fix.y - 18,
        maxY: fix.y + 18,
      });
    }
  } else {
    for (const { pad, zoneId } of getUnlockedZonePads(world)) {
      if (!zoneId) continue;
      colliders.push({
        minX: pad.x,
        maxX: pad.x + pad.w,
        minY: pad.y,
        maxY: pad.y + pad.h,
      });
    }
  }

  return colliders;
}

function overlapsCollider(x: number, y: number, c: SolidCollider, r: number): boolean {
  return x > c.minX - r && x < c.maxX + r && y > c.minY - r && y < c.maxY + r;
}

function hitsAnyCollider(x: number, y: number, colliders: SolidCollider[], r: number): boolean {
  for (const c of colliders) {
    if (overlapsCollider(x, y, c, r)) return true;
  }
  return false;
}

const FRONT_HALL_MIN_X = 26;

export function pushOutsideColliders(
  world: GameWorld,
  x: number,
  y: number,
  r = 11
): { x: number; y: number } {
  const bounds = getFrontHallBounds(world.shopLevel);
  let cx = Math.max(FRONT_HALL_MIN_X, Math.min(bounds.width - 24, x));
  let cy = Math.max(26, Math.min(bounds.height - 24, y));
  const colliders = getFrontHallColliders(world);

  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const c of colliders) {
      if (overlapsCollider(cx, cy, c, r)) {
        const dLeft = Math.abs(cx - (c.minX - r));
        const dRight = Math.abs(c.maxX + r - cx);
        const dTop = Math.abs(cy - (c.minY - r));
        const dBottom = Math.abs(c.maxY + r - cy);
        const minD = Math.min(dLeft, dRight, dTop, dBottom);
        if (minD === dLeft) cx = c.minX - r - 1;
        else if (minD === dRight) cx = c.maxX + r + 1;
        else if (minD === dTop) cy = c.minY - r - 1;
        else cy = c.maxY + r + 1;
        moved = true;
      }
    }
    cx = Math.max(FRONT_HALL_MIN_X, Math.min(bounds.width - 24, cx));
    cy = Math.max(26, Math.min(bounds.height - 24, cy));
    if (!moved) break;
  }
  return { x: cx, y: cy };
}

const PATH_GRID_CELL = 12;
const PATH_CLEARANCE_RADIUS = 11;
const PLAYER_STEP_RADIUS = 10;
const STATION_TWO_GRID_RANGE = PATH_GRID_CELL * 2; // 2-grid perimeter around target station
const GHOST_STUCK_TRIGGER_SECONDS = 2.0; // Trigger temporary ghost mode after being stuck > 2s
const GHOST_MODE_DURATION_SECONDS = 1.6; // Brief collision-ignoring window to exit overlap cleanly
const GHOST_MODE_MIN_ACTIVE_SECONDS = 0.35; // Minimum active time before early exit once clear

interface ColliderPenetrationResult {
  penetrating: boolean;
  depth: number;
  collider: SolidCollider | null;
}

function detectColliderPenetration(
  x: number,
  y: number,
  colliders: SolidCollider[],
  r = PLAYER_STEP_RADIUS
): ColliderPenetrationResult {
  let maxDepth = 0;
  let hitCollider: SolidCollider | null = null;
  for (const c of colliders) {
    const left = x - (c.minX - r);
    const right = c.maxX + r - x;
    const top = y - (c.minY - r);
    const bottom = c.maxY + r - y;
    if (left > 0 && right > 0 && top > 0 && bottom > 0) {
      const depth = Math.min(left, right, top, bottom);
      if (depth > maxDepth) {
        maxDepth = depth;
        hitCollider = c;
      }
    }
  }
  return {
    penetrating: hitCollider !== null,
    depth: maxDepth,
    collider: hitCollider,
  };
}

function isWithinTwoGridOfStationCollider(
  x: number,
  y: number,
  colliders: SolidCollider[],
  range = STATION_TWO_GRID_RANGE
): boolean {
  for (const c of colliders) {
    const clampedX = Math.max(c.minX, Math.min(c.maxX, x));
    const clampedY = Math.max(c.minY, Math.min(c.maxY, y));
    if (Math.hypot(x - clampedX, y - clampedY) <= range + PLAYER_STEP_RADIUS) {
      return true;
    }
  }
  return false;
}

function triggerPlayerGhostMode(world: GameWorld) {
  world.player.ghostModeTimer = GHOST_MODE_DURATION_SECONDS;
  world.player.stationStuckTime = 0;
  const activeStep = world.player.taskQueue[0];
  if (activeStep) {
    activeStep.stationStuckTime = 0;
    activeStep.stuckTime = 0;
    activeStep.waypoints = [{ x: activeStep.targetX, y: activeStep.targetY }];
  }
}

function updatePlayerGhostMode(world: GameWorld, dt: number) {
  const timer = world.player.ghostModeTimer ?? 0;
  if (timer <= 0) return;

  const nextTimer = Math.max(0, timer - dt);
  world.player.ghostModeTimer = nextTimer;

  if (nextTimer <= 0) return;

  // Exit temporary ghost mode early once the manager has walked completely outside overlapping colliders
  if (nextTimer <= GHOST_MODE_DURATION_SECONDS - GHOST_MODE_MIN_ACTIVE_SECONDS) {
    const colliders = getFrontHallColliders(world);
    const pen = detectColliderPenetration(world.player.x, world.player.y, colliders, PLAYER_STEP_RADIUS);
    if (!pen.penetrating) {
      world.player.ghostModeTimer = 0;
    }
  }
}

function findNearestWalkableIn3x3(
  world: GameWorld,
  centerX: number,
  centerY: number,
  colliders: SolidCollider[],
  stepSize = PATH_GRID_CELL,
  r = PATH_CLEARANCE_RADIUS,
  preferX?: number,
  preferY?: number,
  allowArchwayNorth = false
): { x: number; y: number; found: boolean } {
  const bounds = getFrontHallBounds(world.shopLevel);
  const minX = FRONT_HALL_MIN_X;
  const maxX = bounds.width - 24;
  const minY = allowArchwayNorth ? -8 : 26;
  const maxY = bounds.height - 24;

  const clampedCx = Math.max(minX, Math.min(maxX, centerX));
  const clampedCy = Math.max(minY, Math.min(maxY, centerY));

  const tryGrid3x3 = (stride: number): { x: number; y: number; found: boolean } | null => {
    let bestX = clampedCx;
    let bestY = clampedCy;
    let bestScore = Infinity;
    let found = false;

    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = Math.max(minX, Math.min(maxX, clampedCx + dx * stride));
        const ny = Math.max(minY, Math.min(maxY, clampedCy + dy * stride));
        if (hitsAnyCollider(nx, ny, colliders, r)) continue;

        const distFromCenter = Math.hypot(nx - centerX, ny - centerY);
        const preferBias =
          preferX !== undefined && preferY !== undefined
            ? Math.hypot(nx - preferX, ny - preferY) * 0.32
            : 0;
        const score = distFromCenter + preferBias;
        if (score < bestScore) {
          bestScore = score;
          bestX = nx;
          bestY = ny;
          found = true;
        }
      }
    }

    return found ? { x: bestX, y: bestY, found: true } : null;
  };

  // Primary 3x3 grid probe around the blocked position / target station
  const ring1 = tryGrid3x3(stepSize);
  if (ring1) return ring1;

  // Secondary wider 3x3 grid probe when pressed against a wide table/buffet corner
  const ring2 = tryGrid3x3(stepSize * 2);
  if (ring2) return ring2;

  const pushed = pushOutsideColliders(world, clampedCx, clampedCy, r);
  const clearAfterPush = !hitsAnyCollider(pushed.x, pushed.y, colliders, r);
  return { x: pushed.x, y: pushed.y, found: clearAfterPush };
}

function resolveFrontHallStep(
  world: GameWorld,
  curX: number,
  curY: number,
  wantX: number,
  wantY: number,
  allowArchwayNorth: boolean,
  r = PLAYER_STEP_RADIUS,
  ignoreColliders = false
): { x: number; y: number; blocked: boolean; penetrating: boolean } {
  const bounds = getFrontHallBounds(world.shopLevel);
  const minY = allowArchwayNorth ? -14 : 26;
  const tx = Math.max(FRONT_HALL_MIN_X, Math.min(bounds.width - 24, wantX));
  const ty = Math.max(minY, Math.min(bounds.height - 24, wantY));
  const stepDist = Math.hypot(tx - curX, ty - curY);

  const colliders = getFrontHallColliders(world);

  // Temporary ghost mode: ignore interior collision volumes while still respecting outer room walls
  if (ignoreColliders) {
    const postPen = detectColliderPenetration(tx, ty, colliders, r);
    return { x: tx, y: ty, blocked: false, penetrating: postPen.penetrating };
  }

  // Collider penetration detection: if currently overlapping a solid collider, attempt 3x3 escape first
  const curPen = detectColliderPenetration(curX, curY, colliders, r - 0.5);
  if (curPen.penetrating) {
    const escaped = findNearestWalkableIn3x3(
      world,
      curX,
      curY,
      colliders,
      PATH_GRID_CELL,
      r,
      tx,
      ty,
      allowArchwayNorth
    );
    const afterPen = detectColliderPenetration(escaped.x, escaped.y, colliders, r - 0.5);
    return {
      x: escaped.x,
      y: escaped.y,
      blocked: afterPen.penetrating,
      penetrating: afterPen.penetrating,
    };
  }

  if (!hitsAnyCollider(tx, ty, colliders, r)) {
    return { x: tx, y: ty, blocked: false, penetrating: false };
  }

  const canSlideX = Math.abs(tx - curX) > 0.05 && !hitsAnyCollider(tx, curY, colliders, r);
  const canSlideY = Math.abs(ty - curY) > 0.05 && !hitsAnyCollider(curX, ty, colliders, r);
  if (canSlideX && canSlideY) {
    const distX = Math.hypot(tx - tx, curY - ty);
    const distY = Math.hypot(curX - tx, ty - ty);
    return distX <= distY
      ? { x: tx, y: curY, blocked: true, penetrating: false }
      : { x: curX, y: ty, blocked: true, penetrating: false };
  }
  if (canSlideX) {
    return { x: tx, y: curY, blocked: true, penetrating: false };
  }
  if (canSlideY) {
    return { x: curX, y: ty, blocked: true, penetrating: false };
  }

  // Both axes blocked (corner snag): attempt 3x3 local unstuck nudge toward the nearest clear cell
  const probeStride = Math.max(10, Math.min(PATH_GRID_CELL, stepDist + 6));
  const unstuck = findNearestWalkableIn3x3(
    world,
    curX,
    curY,
    colliders,
    probeStride,
    r,
    tx,
    ty,
    allowArchwayNorth
  );
  if (unstuck.found) {
    const udx = unstuck.x - curX;
    const udy = unstuck.y - curY;
    const udist = Math.hypot(udx, udy);
    if (udist > 0.5) {
      const moveAmt = Math.min(udist, Math.max(stepDist, 3.5));
      const nx = curX + (udx / udist) * moveAmt;
      const ny = curY + (udy / udist) * moveAmt;
      if (!hitsAnyCollider(nx, ny, colliders, r)) {
        return { x: nx, y: ny, blocked: true, penetrating: false };
      }
    }
  }

  const finalPen = detectColliderPenetration(curX, curY, colliders, r);
  return { x: curX, y: curY, blocked: true, penetrating: finalPen.penetrating };
}

function hasClearFrontHallSegment(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  colliders: SolidCollider[],
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  r = PATH_CLEARANCE_RADIUS
): boolean {
  const dist = Math.hypot(bx - ax, by - ay);
  if (dist < 1) return true;
  const steps = Math.max(2, Math.ceil(dist / 4));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = ax + (bx - ax) * t;
    const y = ay + (by - ay) * t;
    if (x < minX || x > maxX || y < minY || y > maxY) return false;
    if (hitsAnyCollider(x, y, colliders, r)) return false;
  }
  return true;
}

function findFrontHallPath(
  world: GameWorld,
  startX: number,
  startY: number,
  rawGoalX: number,
  rawGoalY: number
): Array<{ x: number; y: number }> {
  const bounds = getFrontHallBounds(world.shopLevel);
  const minX = FRONT_HALL_MIN_X;
  const maxX = bounds.width - 24;
  const minY = 26;
  const maxY = bounds.height - 24;
  const colliders = getFrontHallColliders(world);

  // If the start or target station point touches an obstacle, probe the 3x3 grid for the nearest walkable cell
  const clampedStartX = Math.max(minX, Math.min(maxX, startX));
  const clampedStartY = Math.max(minY, Math.min(maxY, startY));
  const safeStart = hitsAnyCollider(clampedStartX, clampedStartY, colliders, PATH_CLEARANCE_RADIUS)
    ? findNearestWalkableIn3x3(
        world,
        clampedStartX,
        clampedStartY,
        colliders,
        PATH_GRID_CELL,
        PATH_CLEARANCE_RADIUS,
        rawGoalX,
        rawGoalY
      )
    : { x: clampedStartX, y: clampedStartY, found: true };

  const clampedGoalX = Math.max(minX, Math.min(maxX, rawGoalX));
  const clampedGoalY = Math.max(minY, Math.min(maxY, rawGoalY));
  const safeGoal = hitsAnyCollider(clampedGoalX, clampedGoalY, colliders, PATH_CLEARANCE_RADIUS)
    ? findNearestWalkableIn3x3(
        world,
        clampedGoalX,
        clampedGoalY,
        colliders,
        PATH_GRID_CELL,
        PATH_CLEARANCE_RADIUS,
        safeStart.x,
        safeStart.y
      )
    : { x: clampedGoalX, y: clampedGoalY, found: true };

  const goalX = Math.max(minX, Math.min(maxX, safeGoal.x));
  const goalY = Math.max(minY, Math.min(maxY, safeGoal.y));

  // Fast path: straight line is completely clear
  if (
    hasClearFrontHallSegment(
      safeStart.x,
      safeStart.y,
      goalX,
      goalY,
      colliders,
      minX,
      maxX,
      minY,
      maxY,
      PATH_CLEARANCE_RADIUS
    )
  ) {
    const startOffset = Math.hypot(safeStart.x - startX, safeStart.y - startY);
    if (startOffset > 2.5 && Math.hypot(goalX - safeStart.x, goalY - safeStart.y) > 6) {
      return [
        { x: safeStart.x, y: safeStart.y },
        { x: goalX, y: goalY },
      ];
    }
    return [{ x: goalX, y: goalY }];
  }

  const cell = PATH_GRID_CELL;
  const cols = Math.ceil((maxX - minX) / cell) + 1;
  const rows = Math.ceil((maxY - minY) / cell) + 1;
  const total = cols * rows;

  const toGx = (x: number) => Math.max(0, Math.min(cols - 1, Math.round((x - minX) / cell)));
  const toGy = (y: number) => Math.max(0, Math.min(rows - 1, Math.round((y - minY) / cell)));
  const toWx = (gx: number) => Math.min(maxX, minX + gx * cell);
  const toWy = (gy: number) => Math.min(maxY, minY + gy * cell);

  const walkable = new Uint8Array(total);
  for (let gy = 0; gy < rows; gy++) {
    const wy = toWy(gy);
    for (let gx = 0; gx < cols; gx++) {
      const wx = toWx(gx);
      if (!hitsAnyCollider(wx, wy, colliders, PATH_CLEARANCE_RADIUS)) {
        walkable[gy * cols + gx] = 1;
      }
    }
  }

  // Prefer the nearest clear cell in the immediate 3x3 neighborhood before expanding outward
  const findNearestWalkableCell = (
    gx0: number,
    gy0: number,
    preferWx: number,
    preferWy: number
  ): number => {
    const idx0 = gy0 * cols + gx0;
    if (walkable[idx0]) return idx0;
    let bestIdx = -1;
    let bestScore = Infinity;
    for (let radius = 1; radius <= 6; radius++) {
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (Math.abs(dx) !== radius && Math.abs(dy) !== radius) continue;
          const nx = gx0 + dx;
          const ny = gy0 + dy;
          if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
          const idx = ny * cols + nx;
          if (walkable[idx]) {
            const wx = toWx(nx);
            const wy = toWy(ny);
            const score =
              Math.hypot(dx, dy) * cell + Math.hypot(wx - preferWx, wy - preferWy) * 0.2;
            if (score < bestScore) {
              bestScore = score;
              bestIdx = idx;
            }
          }
        }
      }
      if (bestIdx !== -1) return bestIdx;
    }
    return idx0;
  };

  const startIdx = findNearestWalkableCell(
    toGx(safeStart.x),
    toGy(safeStart.y),
    goalX,
    goalY
  );
  const goalIdx = findNearestWalkableCell(
    toGx(goalX),
    toGy(goalY),
    safeStart.x,
    safeStart.y
  );

  if (startIdx === goalIdx) {
    const cellPt = { x: toWx(goalIdx % cols), y: toWy(Math.floor(goalIdx / cols)) };
    if (!hitsAnyCollider(goalX, goalY, colliders, PATH_CLEARANCE_RADIUS)) {
      return [{ x: goalX, y: goalY }];
    }
    return [cellPt];
  }

  const goalGx = goalIdx % cols;
  const goalGy = Math.floor(goalIdx / cols);

  const gScore = new Float32Array(total);
  gScore.fill(Infinity);
  const fScore = new Float32Array(total);
  fScore.fill(Infinity);
  const cameFrom = new Int32Array(total);
  cameFrom.fill(-1);
  const closed = new Uint8Array(total);

  const heap: number[] = [];
  const heapPush = (node: number) => {
    heap.push(node);
    let i = heap.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (fScore[heap[parent]] <= fScore[heap[i]]) break;
      const tmp = heap[parent];
      heap[parent] = heap[i];
      heap[i] = tmp;
      i = parent;
    }
  };
  const heapPop = (): number => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let i = 0;
      const n = heap.length;
      while (true) {
        let smallest = i;
        const l = (i << 1) + 1;
        const r = l + 1;
        if (l < n && fScore[heap[l]] < fScore[heap[smallest]]) smallest = l;
        if (r < n && fScore[heap[r]] < fScore[heap[smallest]]) smallest = r;
        if (smallest === i) break;
        const tmp = heap[i];
        heap[i] = heap[smallest];
        heap[smallest] = tmp;
        i = smallest;
      }
    }
    return top;
  };

  const heuristic = (gx: number, gy: number) => {
    const dx = Math.abs(gx - goalGx);
    const dy = Math.abs(gy - goalGy);
    return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
  };

  const startGx = startIdx % cols;
  const startGy = Math.floor(startIdx / cols);
  gScore[startIdx] = 0;
  fScore[startIdx] = heuristic(startGx, startGy);
  heapPush(startIdx);

  const DIRS: ReadonlyArray<[number, number, number]> = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, Math.SQRT2],
    [1, -1, Math.SQRT2],
    [-1, 1, Math.SQRT2],
    [-1, -1, Math.SQRT2],
  ];

  let found = false;
  let closestIdx = startIdx;
  let closestH = heuristic(startGx, startGy);

  while (heap.length > 0) {
    const cur = heapPop();
    if (closed[cur]) continue;
    closed[cur] = 1;

    if (cur === goalIdx) {
      found = true;
      break;
    }

    const cx = cur % cols;
    const cy = Math.floor(cur / cols);
    const curH = heuristic(cx, cy);
    if (curH < closestH) {
      closestH = curH;
      closestIdx = cur;
    }

    for (let d = 0; d < DIRS.length; d++) {
      const [dx, dy, cost] = DIRS[d];
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
      const nIdx = ny * cols + nx;
      if (closed[nIdx] || !walkable[nIdx]) continue;

      // Prevent diagonal corner cutting across table/buffet corners
      if (dx !== 0 && dy !== 0) {
        if (!walkable[cy * cols + nx] || !walkable[ny * cols + cx]) continue;
      }

      const tentativeG = gScore[cur] + cost;
      if (tentativeG < gScore[nIdx]) {
        cameFrom[nIdx] = cur;
        gScore[nIdx] = tentativeG;
        fScore[nIdx] = tentativeG + heuristic(nx, ny);
        heapPush(nIdx);
      }
    }
  }

  const endIdx = found ? goalIdx : closestIdx;
  const rawPts: Array<{ x: number; y: number }> = [];
  let trace = endIdx;
  while (trace !== -1 && trace !== startIdx) {
    const gx = trace % cols;
    const gy = Math.floor(trace / cols);
    rawPts.push({ x: toWx(gx), y: toWy(gy) });
    trace = cameFrom[trace];
  }
  rawPts.reverse();

  // Append exact goal only if collision-free and reachable from the final A* cell without clipping a corner
  const goalIsClear = !hitsAnyCollider(goalX, goalY, colliders, PATH_CLEARANCE_RADIUS);
  if (goalIsClear) {
    const lastPt = rawPts.length > 0 ? rawPts[rawPts.length - 1] : { x: safeStart.x, y: safeStart.y };
    if (
      Math.hypot(lastPt.x - goalX, lastPt.y - goalY) > 4 &&
      hasClearFrontHallSegment(
        lastPt.x,
        lastPt.y,
        goalX,
        goalY,
        colliders,
        minX,
        maxX,
        minY,
        maxY,
        PATH_CLEARANCE_RADIUS
      )
    ) {
      rawPts.push({ x: goalX, y: goalY });
    }
  }

  if (rawPts.length === 0) {
    rawPts.push({
      x: toWx(endIdx % cols),
      y: toWy(Math.floor(endIdx / cols)),
    });
  }

  // String-pulling (line-of-sight smoothing) anchored from safeStart for direct, snag-free gliding around furniture
  const smoothed: Array<{ x: number; y: number }> = [];
  if (Math.hypot(safeStart.x - startX, safeStart.y - startY) > 2.5) {
    smoothed.push({ x: safeStart.x, y: safeStart.y });
  }
  let anchorX = safeStart.x;
  let anchorY = safeStart.y;
  let i = 0;
  while (i < rawPts.length) {
    let farthest = i;
    for (let j = rawPts.length - 1; j > i; j--) {
      if (
        hasClearFrontHallSegment(
          anchorX,
          anchorY,
          rawPts[j].x,
          rawPts[j].y,
          colliders,
          minX,
          maxX,
          minY,
          maxY,
          PATH_CLEARANCE_RADIUS
        )
      ) {
        farthest = j;
        break;
      }
    }
    const chosen = rawPts[farthest];
    smoothed.push(chosen);
    anchorX = chosen.x;
    anchorY = chosen.y;
    i = farthest + 1;
  }

  return smoothed.length > 0 ? smoothed : [{ x: goalX, y: goalY }];
}

function advanceActorTasks(
  world: GameWorld,
  dt: number,
  actor: {
    isPlayer: boolean;
    staff?: HiredStaff;
    x: number;
    y: number;
    speed: number;
    workSpeed: number;
    carrying: GameWorld['player']['carrying'];
    carryAmount: number;
    carryBrothId: string | null;
    taskQueue: TaskStep[];
    activeTaskLabel: string;
    walkCycle: number;
    facing?: number;
  }
) {
  if (actor.taskQueue.length === 0) return;

  const step = actor.taskQueue[0];
  const isInteractiveTask = step.type !== 'WALK_TO' && step.type !== 'ENTER_BACKSTAGE';
  const arriveDist = actor.isPlayer && isInteractiveTask ? 16 : 6;
  step.repathCooldown = Math.max(0, (step.repathCooldown ?? 0) - dt);

  if (actor.isPlayer && step.type !== 'ENTER_BACKSTAGE' && actor.y >= 6 && step.targetY >= 6) {
    const distToGoal = Math.hypot(step.targetX - actor.x, step.targetY - actor.y);
    if (distToGoal > arriveDist) {
      if (!step.waypoints || step.waypoints.length === 0) {
        // Proactive 3x3 clearance check near the target station before computing initial path
        const colliders = getFrontHallColliders(world);
        let planGoalX = step.targetX;
        let planGoalY = step.targetY;
        if (hitsAnyCollider(planGoalX, planGoalY, colliders, PATH_CLEARANCE_RADIUS)) {
          const goalUnstuck = findNearestWalkableIn3x3(
            world,
            planGoalX,
            planGoalY,
            colliders,
            PATH_GRID_CELL,
            PATH_CLEARANCE_RADIUS,
            actor.x,
            actor.y
          );
          if (goalUnstuck.found) {
            planGoalX = goalUnstuck.x;
            planGoalY = goalUnstuck.y;
          }
        }
        step.waypoints = findFrontHallPath(world, actor.x, actor.y, planGoalX, planGoalY);
      }

      // Pop any intermediate waypoints we are already standing on
      while (
        step.waypoints.length > 1 &&
        Math.hypot(step.waypoints[0].x - actor.x, step.waypoints[0].y - actor.y) <= 8
      ) {
        step.waypoints.shift();
      }

      const wp = step.waypoints[0];
      const wdx = wp.x - actor.x;
      const wdy = wp.y - actor.y;
      const wdist = Math.hypot(wdx, wdy);
      const isFinalWp = step.waypoints.length === 1;
      const wpThreshold = isFinalWp ? arriveDist : 8;

      if (wdist > wpThreshold) {
        const moveDist = actor.speed * dt;
        const rawNextX = moveDist >= wdist ? wp.x : actor.x + (wdx / wdist) * moveDist;
        const rawNextY = moveDist >= wdist ? wp.y : actor.y + (wdy / wdist) * moveDist;

        const ghostActive = (world.player.ghostModeTimer ?? 0) > 0;
        const colliders = getFrontHallColliders(world);
        const prePen = detectColliderPenetration(actor.x, actor.y, colliders, PLAYER_STEP_RADIUS);

        let res = resolveFrontHallStep(
          world,
          actor.x,
          actor.y,
          rawNextX,
          rawNextY,
          true,
          PLAYER_STEP_RADIUS,
          ghostActive
        );
        let moved = Math.hypot(res.x - actor.x, res.y - actor.y);

        // Penetration & 2-grid target-station deadlock detection:
        // If stalled > 2s within 2 grid cells of target station (or penetrating a collider), trigger temporary ghost mode
        const inTwoGridOfStation =
          distToGoal <= STATION_TWO_GRID_RANGE + PLAYER_STEP_RADIUS ||
          prePen.penetrating ||
          res.penetrating;
        if (!ghostActive && inTwoGridOfStation && (res.blocked || res.penetrating || prePen.penetrating) && moved < moveDist * 0.4) {
          step.stationStuckTime = (step.stationStuckTime ?? 0) + dt;
          world.player.stationStuckTime = step.stationStuckTime;
          if (step.stationStuckTime >= GHOST_STUCK_TRIGGER_SECONDS) {
            triggerPlayerGhostMode(world);
            res = resolveFrontHallStep(
              world,
              actor.x,
              actor.y,
              rawNextX,
              rawNextY,
              true,
              PLAYER_STEP_RADIUS,
              true
            );
            moved = Math.hypot(res.x - actor.x, res.y - actor.y);
          }
        } else if (!res.blocked && !res.penetrating && !prePen.penetrating && moved >= moveDist * 0.5) {
          step.stationStuckTime = Math.max(0, (step.stationStuckTime ?? 0) - dt * 2);
          world.player.stationStuckTime = step.stationStuckTime;
        }

        if ((world.player.ghostModeTimer ?? 0) > 0) {
          const mvx = res.x - actor.x;
          const mvy = res.y - actor.y;
          if (Math.hypot(mvx, mvy) > 0.25) actor.facing = Math.atan2(mvy, mvx);
          actor.x = res.x;
          actor.y = res.y;
          actor.walkCycle += dt * 10;
          step.stuckTime = 0;
          if (Math.hypot(step.targetX - actor.x, step.targetY - actor.y) > arriveDist) {
            return;
          }
        } else if (isInteractiveTask && res.blocked && distToGoal <= 34 && !res.penetrating) {
          // Right against the target station/table/buffet edge without overlap: arrive smoothly and execute immediately
          actor.x = res.x;
          actor.y = res.y;
          step.stuckTime = 0;
        } else if ((res.blocked || res.penetrating) && moved < moveDist * 0.3) {
          step.stuckTime = (step.stuckTime ?? 0) + dt;

          // Immediate 3x3 grid unstuck & replan when blocked near target station or mid-corridor (throttled)
          if (step.repathCooldown <= 0) {
            let redirectX = step.targetX;
            let redirectY = step.targetY;
            if (distToGoal <= 84) {
              const stationProbe = findNearestWalkableIn3x3(
                world,
                step.targetX,
                step.targetY,
                colliders,
                PATH_GRID_CELL,
                PATH_CLEARANCE_RADIUS,
                actor.x,
                actor.y
              );
              if (stationProbe.found) {
                redirectX = stationProbe.x;
                redirectY = stationProbe.y;
              }
            }

            const localProbe = findNearestWalkableIn3x3(
              world,
              actor.x,
              actor.y,
              colliders,
              PATH_GRID_CELL,
              PATH_CLEARANCE_RADIUS,
              redirectX,
              redirectY
            );
            const replanStartX = localProbe.found ? localProbe.x : actor.x;
            const replanStartY = localProbe.found ? localProbe.y : actor.y;
            const freshPath = findFrontHallPath(
              world,
              replanStartX,
              replanStartY,
              redirectX,
              redirectY
            );
            if (
              localProbe.found &&
              Math.hypot(localProbe.x - actor.x, localProbe.y - actor.y) > 2.5
            ) {
              step.waypoints = [{ x: localProbe.x, y: localProbe.y }, ...freshPath];
            } else {
              step.waypoints = freshPath;
            }
            step.repathCooldown = 0.22;
          }

          if (step.stuckTime >= 0.38) {
            if (isInteractiveTask && distToGoal <= 64 && !res.penetrating) {
              // Within practical reach of target station/table: execute without stalling
              step.stuckTime = 0;
            } else {
              // Attempt 3x3 escape step toward goal (preserves stationStuckTime so ghost mode activates if still trapped > 2s)
              const escape = findNearestWalkableIn3x3(
                world,
                actor.x,
                actor.y,
                colliders,
                PATH_GRID_CELL,
                PLAYER_STEP_RADIUS,
                wp.x,
                wp.y
              );
              if (escape.found && Math.hypot(escape.x - actor.x, escape.y - actor.y) > 2) {
                actor.x = escape.x;
                actor.y = escape.y;
              } else {
                actor.x = res.x;
                actor.y = res.y;
              }
              actor.walkCycle += dt * 10;
              step.stuckTime = 0;
              step.waypoints = findFrontHallPath(world, actor.x, actor.y, step.targetX, step.targetY);
              return;
            }
          } else {
            actor.x = res.x;
            actor.y = res.y;
            actor.walkCycle += dt * 10;
            return;
          }
        } else {
          const mvx = res.x - actor.x;
          const mvy = res.y - actor.y;
          if (Math.hypot(mvx, mvy) > 0.25) actor.facing = Math.atan2(mvy, mvx);
          actor.x = res.x;
          actor.y = res.y;
          actor.walkCycle += dt * 10;
          step.stuckTime = 0;

          // Consume waypoint immediately if reached on this step
          if (
            step.waypoints.length > 1 &&
            Math.hypot(wp.x - actor.x, wp.y - actor.y) <= 8
          ) {
            step.waypoints.shift();
          }
          if (!isFinalWp) {
            return;
          }
          // For final waypoint (which may be a 3x3-adjusted station stand point), arrive once reached!
          const distToFinalWp = Math.hypot(wp.x - actor.x, wp.y - actor.y);
          const curDistToGoal = Math.hypot(step.targetX - actor.x, step.targetY - actor.y);
          if (curDistToGoal > arriveDist && !(isInteractiveTask && distToFinalWp <= 6 && curDistToGoal <= 36)) {
            return;
          }
        }
      } else if (!isFinalWp) {
        step.waypoints.shift();
        return;
      }
    }
  } else {
    const dx = step.targetX - actor.x;
    const dy = step.targetY - actor.y;
    const dist = Math.hypot(dx, dy);
    if (dist > arriveDist) {
      const moveDist = actor.speed * dt;
      if (dist > 0.5) actor.facing = Math.atan2(dy, dx);
      actor.x = moveDist >= dist ? step.targetX : actor.x + (dx / dist) * moveDist;
      actor.y = moveDist >= dist ? step.targetY : actor.y + (dy / dist) * moveDist;
      actor.walkCycle += dt * 10;
      return;
    }
  }

  // Face directly toward interactive station/table while performing timed action
  const fdx = step.targetX - actor.x;
  const fdy = step.targetY - actor.y;
  if (Math.hypot(fdx, fdy) > 1.5) {
    actor.facing = Math.atan2(fdy, fdx);
  }

  const baseDur = step.duration ?? 0;
  if (baseDur > 0) {
    const effectiveDur = baseDur / actor.workSpeed;
    step.progress = (step.progress ?? 0) + dt / effectiveDur;
    if (step.progress < 1) {
      return;
    }
  }

  const ok = completeTaskStep(world, actor, step);
  actor.taskQueue.shift();
  if (!ok) {
    actor.taskQueue = [];
  }
}

function getRestroomVisitTarget(
  world: GameWorld,
  seatIdx: number
): { x: number; y: number } | null {
  const build = ensureBuildState(world);
  const restroomSlot = build.backstageSlots.find(
    (sl) => sl.minShopLevel <= world.shopLevel && sl.roomKind === 'restroom'
  );
  if (!restroomSlot) return null;
  const r = getBackstageSlotRoomRect(restroomSlot);
  const col = seatIdx % 2;
  const row = Math.floor(seatIdx / 2) % 2;
  return {
    x: r.x + 36 + col * 58,
    y: r.y + 44 + row * 48 + BACKSTAGE_WORLD_OFFSET_Y,
  };
}

function getDormitoryRestTarget(
  world: GameWorld,
  seatIdx: number
): { x: number; y: number } | null {
  const build = ensureBuildState(world);
  const dormSlot = build.backstageSlots.find(
    (sl) => sl.minShopLevel <= world.shopLevel && sl.roomKind === 'dormitory'
  );
  if (!dormSlot) return null;
  const r = getBackstageSlotRoomRect(dormSlot);
  const cols = Math.max(2, Math.floor((r.w - 36) / 48));
  const col = seatIdx % cols;
  const row = Math.floor(seatIdx / cols) % 3;
  return {
    x: r.x + 28 + col * 48,
    y: r.y + 38 + row * 44 + BACKSTAGE_WORLD_OFFSET_Y,
  };
}

function getTableRestTarget(
  table: DiningTable,
  seatIdx: number
): { x: number; y: number } {
  const side = seatIdx % 2 === 0 ? -34 : 34;
  return { x: table.x + side, y: table.y + 6 };
}

function stepStaffTowardPoint(
  s: HiredStaff,
  targetX: number,
  targetY: number,
  speed: number,
  dt: number
): boolean {
  // Smoothly cross archway if moving between front hall (y >= 0) and backstage (y < 0)
  let nextX = targetX;
  let nextY = targetY;
  if ((s.y >= 0 && targetY < 0) || (s.y < 0 && targetY >= 0)) {
    const arch = findNearestFrontBackArchway((s.x + targetX) * 0.5);
    if (Math.abs(s.x - arch.x) > 22) {
      nextX = arch.x;
      nextY = s.y >= 0 ? 22 : -342;
    } else if (s.y >= 0 && s.y > 26) {
      nextX = arch.x;
      nextY = 22;
    } else if (s.y < 0 && s.y < -350) {
      nextX = arch.x;
      nextY = -342;
    }
  }
  const dx = nextX - s.x;
  const dy = nextY - s.y;
  const dist = Math.hypot(dx, dy);
  if (dist <= 6) {
    s.x = nextX;
    s.y = nextY;
    return Math.hypot(targetX - s.x, targetY - s.y) <= 14;
  }
  const step = Math.min(dist, speed * dt);
  s.x += (dx / dist) * step;
  s.y += (dy / dist) * step;
  s.facing = Math.atan2(dy, dx);
  s.walkCycle += dt * 9;
  return false;
}

function updateStaffRestingBehavior(world: GameWorld, dt: number) {
  const build = ensureBuildState(world);
  const dormBuilt = build.backstageSlots.some(
    (sl) => sl.minShopLevel <= world.shopLevel && sl.roomKind === 'dormitory'
  );
  const restroomBuilt =
    !build.waterOutage &&
    build.backstageSlots.some(
      (sl) => sl.minShopLevel <= world.shopLevel && sl.roomKind === 'restroom'
    );
  const usedDormSeats = new Set<number>();
  const usedTableIds = new Set<number>();
  const usedRestroomSeats = new Set<number>();

  for (const s of world.staff) {
    if (s.isResting) {
      if (s.restRoomId === 'dormitory' && typeof s.restSeatIndex === 'number') {
        usedDormSeats.add(s.restSeatIndex);
      } else if (s.restRoomId === 'restroom' && typeof s.restSeatIndex === 'number') {
        usedRestroomSeats.add(s.restSeatIndex);
      } else if (s.restRoomId === 'table' && typeof s.restTableId === 'number') {
        usedTableIds.add(s.restTableId);
      }
    }
  }

  const maxDormSeats = Math.max(4, build.dormitoryBeds);
  const maxRestroomStaff = Math.max(2, Math.min(4, build.restroomCapacity || 2));
  const maxResting = Math.min(
    Math.max(4, maxDormSeats),
    Math.max(1, Math.floor((world.staff.length + 1) / 2))
  );
  let restingCount = usedDormSeats.size + usedTableIds.size;
  const isBreakFriendlyPhase = world.phase === 'PREP' || world.phase === 'CLOSING';
  const isClosing = world.phase === 'CLOSING';

  for (const s of world.staff) {
    const isOffDutyChef = isClosing && getStaffCategory(s.role) === 'CHEF';

    // During CLOSING, all chefs clock off immediately and head to dormitory or an empty dining table
    if (isOffDutyChef && !s.isResting) {
      s.taskQueue = [];
      if (s.carrying === 'RAW_MATERIAL' || s.carrying === 'COOKED_PLATTER' || s.carrying === 'SEAFOOD_TRAY') {
        s.carrying = 'NONE';
        s.carryAmount = 0;
      }
      if (dormBuilt) {
        let seatIdx = 0;
        while (usedDormSeats.has(seatIdx)) seatIdx++;
        usedDormSeats.add(seatIdx);
        s.isResting = true;
        s.restTimer = 0;
        s.restSeatIndex = seatIdx;
        s.restRoomId = 'dormitory';
        s.restTableId = null;
        s.activeTaskLabel = '厨师已下班 · 回宿舍休息';
      } else {
        const emptyTable = world.tables.find(
          (t) =>
            (t.status === 'READY' || t.status === 'NEEDS_TABLEWARE') &&
            !t.customer &&
            !isTableReservedForEnteringGuest(world, t.id) &&
            !usedTableIds.has(t.id)
        );
        if (emptyTable) {
          usedTableIds.add(emptyTable.id);
          s.isResting = true;
          s.restTimer = 0;
          s.restSeatIndex = emptyTable.id;
          s.restRoomId = 'table';
          s.restTableId = emptyTable.id;
          s.activeTaskLabel = '厨师已下班 · 餐桌歇息';
        }
      }
    }

    if (s.isResting) {
      // Dedicated quick backstage restroom trip for staff
      if (s.restRoomId === 'restroom') {
        const rrPt = restroomBuilt ? getRestroomVisitTarget(world, s.restSeatIndex ?? 0) : null;
        if (!rrPt) {
          if (typeof s.restSeatIndex === 'number') usedRestroomSeats.delete(s.restSeatIndex);
          s.isResting = false;
          s.restTimer = 0;
          s.restSeatIndex = undefined;
          s.restRoomId = undefined;
          s.restTableId = null;
          continue;
        }
        const arrivedRr = stepStaffTowardPoint(s, rrPt.x, rrPt.y, s.moveSpeed * 1.05, dt);
        if (!arrivedRr) {
          s.activeTaskLabel = '前往卫生间';
          continue;
        }
        s.restTimer = (s.restTimer ?? 0) + dt;
        s.activeTaskLabel = '使用卫生间中';
        s.morale = Math.min(100, s.morale + 3.5 * dt);
        s.fatigue = Math.max(0, s.fatigue - 5.5 * dt);
        if ((s.restTimer ?? 0) >= 3.8) {
          if (typeof s.restSeatIndex === 'number') usedRestroomSeats.delete(s.restSeatIndex);
          world.restroomCleanliness = Math.max(10, world.restroomCleanliness - 1.0);
          s.isResting = false;
          s.restTimer = 0;
          s.restSeatIndex = undefined;
          s.restRoomId = undefined;
          s.restTableId = null;
          s.activeTaskLabel = '如厕完毕 · 返回岗位';
        }
        continue;
      }

      let targetPt: { x: number; y: number } | null = null;
      if (s.restRoomId === 'dormitory' && dormBuilt) {
        targetPt = getDormitoryRestTarget(world, s.restSeatIndex ?? 0);
      } else if (s.restRoomId === 'table' && typeof s.restTableId === 'number') {
        const tbl = world.tables.find((t) => t.id === s.restTableId);
        const tableFree =
          tbl &&
          (tbl.status === 'READY' || tbl.status === 'NEEDS_TABLEWARE') &&
          !tbl.customer &&
          !isTableReservedForEnteringGuest(world, tbl.id);
        if (tableFree && tbl) {
          targetPt = getTableRestTarget(tbl, s.restSeatIndex ?? 0);
        } else {
          // Table was taken by a customer — stand up immediately!
          usedTableIds.delete(s.restTableId);
          s.isResting = false;
          s.restTimer = 0;
          s.restSeatIndex = undefined;
          s.restRoomId = undefined;
          s.restTableId = null;
          s.activeTaskLabel = '让座给顾客 · 返回岗位';
          restingCount = Math.max(0, restingCount - 1);
          continue;
        }
      } else {
        // Fallback: dormitory demolished while resting
        s.isResting = false;
        s.restTimer = 0;
        s.restSeatIndex = undefined;
        s.restRoomId = undefined;
        s.restTableId = null;
        restingCount = Math.max(0, restingCount - 1);
        continue;
      }

      if (targetPt) {
        const arrived = stepStaffTowardPoint(s, targetPt.x, targetPt.y, s.moveSpeed, dt);
        if (!arrived) {
          s.activeTaskLabel = isOffDutyChef
            ? s.restRoomId === 'dormitory'
              ? '厨师下班 · 前往宿舍'
              : '厨师下班 · 前往餐桌歇息'
            : s.restRoomId === 'dormitory'
              ? '前往员工宿舍休息'
              : '前往空餐桌小憩';
          continue;
        }
      }

      s.restTimer = (s.restTimer ?? 0) + dt;
      const loungeBonus = s.restRoomId === 'dormitory' ? 1.25 : 0.92;
      s.morale = Math.min(100, s.morale + 5.8 * loungeBonus * dt);
      s.fatigue = Math.max(0, s.fatigue - 8.5 * loungeBonus * dt);
      s.activeTaskLabel = isOffDutyChef
        ? s.restRoomId === 'dormitory'
          ? '厨师已下班 · 宿舍休整中'
          : '厨师已下班 · 餐桌歇息中'
        : s.restRoomId === 'dormitory'
          ? '员工宿舍休整 · 恢复精力'
          : '前场餐桌小憩 · 恢复体力';

      if (isOffDutyChef) {
        continue; // Chefs stay off-duty for the rest of CLOSING
      }

      const recoveredEnough =
        (s.morale >= 92 && s.fatigue <= 18 && (s.restTimer ?? 0) >= 3.5) ||
        (world.rushHourActive && s.morale >= 72 && s.fatigue <= 34 && (s.restTimer ?? 0) >= 2.5);
      if (recoveredEnough) {
        if (s.restRoomId === 'dormitory' && typeof s.restSeatIndex === 'number') {
          usedDormSeats.delete(s.restSeatIndex);
        } else if (s.restRoomId === 'table' && typeof s.restTableId === 'number') {
          usedTableIds.delete(s.restTableId);
        }
        s.isResting = false;
        s.restTimer = 0;
        s.restSeatIndex = undefined;
        s.restRoomId = undefined;
        s.restTableId = null;
        s.activeTaskLabel = '休整完毕 · 返回岗位';
        restingCount = Math.max(0, restingCount - 1);
      }
      continue;
    }

    // Periodic staff restroom visit when backstage restroom is built (natural quick break!)
    const isOnDutyChefOrStall =
      world.phase === 'PLAYING' &&
      (Boolean(s.assignedStallPadId) || getStaffCategory(s.role) === 'CHEF');
    if (
      restroomBuilt &&
      !isOnDutyChefOrStall &&
      usedRestroomSeats.size < maxRestroomStaff &&
      s.carrying === 'NONE' &&
      s.taskQueue.length === 0 &&
      Math.random() < dt * (s.fatigue >= 18 ? 0.085 : 0.042)
    ) {
      let rrIdx = 0;
      while (usedRestroomSeats.has(rrIdx)) rrIdx++;
      usedRestroomSeats.add(rrIdx);
      s.isResting = true;
      s.restTimer = 0;
      s.restSeatIndex = rrIdx;
      s.restRoomId = 'restroom';
      s.restTableId = null;
      s.activeTaskLabel = '前往卫生间';
      continue;
    }

    // Enter resting break when low morale or high fatigue (only in built dormitory OR empty dining table!)
    // During active PLAYING service, keep assigned stall staff & chefs on duty unless severely exhausted
    const needsBreak = isBreakFriendlyPhase
      ? s.morale < 86 || s.fatigue >= 28
      : isOnDutyChefOrStall
        ? s.fatigue >= 86
        : s.morale < 64 || s.fatigue >= 52;
    if (
      needsBreak &&
      restingCount < maxResting &&
      s.carrying === 'NONE' &&
      s.taskQueue.length === 0
    ) {
      if (dormBuilt && usedDormSeats.size < maxDormSeats) {
        let seatIdx = 0;
        while (usedDormSeats.has(seatIdx)) seatIdx++;
        usedDormSeats.add(seatIdx);
        restingCount++;
        s.isResting = true;
        s.restTimer = 0;
        s.restSeatIndex = seatIdx;
        s.restRoomId = 'dormitory';
        s.restTableId = null;
        s.activeTaskLabel = '前往员工宿舍休息';
      } else {
        const emptyTable = world.tables.find(
          (t) =>
            (t.status === 'READY' || t.status === 'NEEDS_TABLEWARE') &&
            !t.customer &&
            !isTableReservedForEnteringGuest(world, t.id) &&
            !usedTableIds.has(t.id)
        );
        if (emptyTable) {
          usedTableIds.add(emptyTable.id);
          restingCount++;
          s.isResting = true;
          s.restTimer = 0;
          s.restSeatIndex = emptyTable.id;
          s.restRoomId = 'table';
          s.restTableId = emptyTable.id;
          s.activeTaskLabel = '前往空餐桌小憩';
        }
      }
    }
  }
}

function assignStaffTasks(world: GameWorld, dt: number) {
  const build = ensureBuildState(world);
  const washroomPt = getBackstageRoomWorldPoint(
    world,
    ['dish_washroom'],
    FRONT_BACK_ARCHWAYS[0].x,
    -120
  );
  const warehousePt = getBackstageRoomWorldPoint(
    world,
    ['warehouse_live', 'warehouse_basic'],
    FRONT_BACK_ARCHWAYS[2].x,
    -120
  );
  const equipPt = getBackstageRoomWorldPoint(
    world,
    ['equipment_room'],
    FRONT_BACK_ARCHWAYS[1].x,
    -120
  );
  const restroomPt = getBackstageRoomWorldPoint(
    world,
    ['restroom'],
    FRONT_BACK_ARCHWAYS[0].x,
    -480
  );
  const isPrep = world.phase === 'PREP';
  const isClosing = world.phase === 'CLOSING';

  const findStallNeedingRestock = () =>
    build.frontStalls
      .filter((st) => {
        if (!st.zoneId) return false;
        const def = STALL_TYPE_DEFS[st.zoneId];
        if ((build.rawMaterials[def.rawMaterialId] ?? 0) <= 0) return false;
        if (def.serviceMode === 'CHEF_PRODUCE') return st.rawBuffer < 6;
        return st.dishConfigs.some((dc) => dc.currentStock < dc.targetStock * 0.85);
      })
      .sort((a, b) => {
        const aMin = Math.min(...a.dishConfigs.map((d) => d.currentStock / Math.max(1, d.targetStock)), 1);
        const bMin = Math.min(...b.dishConfigs.map((d) => d.currentStock / Math.max(1, d.targetStock)), 1);
        return aMin - bMin;
      })[0];

  const findSeasoningFixtureNeedingRefill = (urgentOnly = false) =>
    (build.rawMaterials.seasoning ?? 0) > 0
      ? build.frontFixtures
          .filter(
            (f) =>
              (f.kind === 'BROTH_COUNTER' || f.kind === 'SAUCE_BAR') &&
              f.stock < f.maxStock * (urgentOnly ? 0.45 : 0.72)
          )
          .sort((a, b) => a.stock / a.maxStock - b.stock / b.maxStock)[0]
      : undefined;

  const pushWalkToBackstagePoint = (
    s: HiredStaff,
    fromX: number,
    fromY: number,
    destX: number,
    destY: number,
    finalStep: TaskStep
  ) => {
    const steps = buildCrossSceneSteps(fromX, fromY, destX, destY, finalStep);
    s.taskQueue.push(...steps);
  };

  for (const s of world.staff) {
    if (s.isResting) continue;
    if (s.taskQueue.length > 0) continue;

    // During CLOSING, chefs are off-duty (handled in updateStaffRestingBehavior)
    if (isClosing && getStaffCategory(s.role) === 'CHEF') {
      s.activeTaskLabel = '厨师已下班';
      continue;
    }

    // Strict exclusive stall assignment: assigned chefs ALWAYS stand behind their stall (getStallChefStandPoint)
    if (s.assignedStallPadId) {
      const assignedStall = build.frontStalls.find(
        (st) =>
          st.padId === s.assignedStallPadId &&
          st.zoneId !== null &&
          st.assignedStaffIds.includes(s.id)
      );
      if (assignedStall && assignedStall.zoneId) {
        if (s.carrying === 'CLEAN_TABLEWARE' && s.carryAmount > 0) {
          world.cleanDishes = Math.min(Math.max(world.dishwareMax, 40), world.cleanDishes + s.carryAmount);
        }
        s.carrying = 'NONE';
        s.carryAmount = 0;
        s.carryBrothId = null;

        const chefStand = getStallChefStandPoint(assignedStall, world.shopLevel);
        const slotIdx = Math.max(0, assignedStall.assignedStaffIds.indexOf(s.id));
        const offsetX = assignedStall.w >= assignedStall.h ? (slotIdx - (assignedStall.assignedStaffIds.length - 1) * 0.5) * 26 : 0;
        const offsetY = assignedStall.h > assignedStall.w ? (slotIdx - (assignedStall.assignedStaffIds.length - 1) * 0.5) * 24 : 0;
        const standX = chefStand.x + offsetX;
        const standY = chefStand.y + offsetY;
        s.homeX = standX;
        s.homeY = standY;
        const stallMeta = getBuffetZoneDef(assignedStall.zoneId);
        if (Math.hypot(s.x - standX, s.y - standY) > 12) {
          pushWalkToBackstagePoint(s, s.x, s.y, standX, standY, {
            type: 'WALK_TO',
            targetX: standX,
            targetY: standY,
            duration: 0.05,
          });
          s.activeTaskLabel = `前往驻守·${stallMeta.shortName}`;
        } else {
          const frontH = getFrontHallBounds(world.shopLevel).height;
          s.facing =
            assignedStall.orientation === 'VERTICAL'
              ? assignedStall.x < 160
                ? 0
                : Math.PI
              : assignedStall.y > frontH - 96
                ? -Math.PI / 2
                : Math.PI / 2;
          s.activeTaskLabel = `驻守营业·${stallMeta.shortName}`;
        }
        continue;
      } else {
        s.assignedStallPadId = null;
      }
    }

    // Resolve carried items first
    if (s.carrying === 'DIRTY_DISHES') {
      pushWalkToBackstagePoint(s, s.x, s.y, washroomPt.x, washroomPt.y, {
        type: 'DROP_DIRTY',
        targetX: washroomPt.x,
        targetY: washroomPt.y,
        duration: 0.25,
      });
      s.activeTaskLabel = '送脏餐具至后场洗消间';
      continue;
    }

    if (s.carrying === 'CLEAN_TABLEWARE') {
      const needy = world.tables.find(
        (t) => t.status === 'NEEDS_TABLEWARE' && (!t.reservedByStaffId || t.reservedByStaffId === s.id)
      );
      if (needy) {
        needy.reservedByStaffId = s.id;
        pushWalkToBackstagePoint(s, s.x, s.y, needy.x, needy.y - 34, {
          type: 'SET_TABLEWARE',
          targetX: needy.x,
          targetY: needy.y - 34,
          targetId: needy.id,
          duration: 0.55,
        });
        s.activeTaskLabel = `为 ${needy.id + 1}号桌摆餐具`;
        continue;
      }
      const lowSterilizer = [...build.frontFixtures]
        .filter((f) => f.kind === 'STERILIZER' && f.stock < f.maxStock)
        .sort((a, b) => a.stock - b.stock)[0];
      if (lowSterilizer) {
        pushWalkToBackstagePoint(s, s.x, s.y, lowSterilizer.x, lowSterilizer.y + 28, {
          type: 'REFILL_STERILIZER',
          targetX: lowSterilizer.x,
          targetY: lowSterilizer.y + 28,
          targetId: lowSterilizer.id,
          duration: 0.45,
        });
        s.activeTaskLabel = '补满前场消毒柜餐具';
        continue;
      }
      world.cleanDishes = Math.min(Math.max(world.dishwareMax, 40), world.cleanDishes + s.carryAmount);
      s.carrying = 'NONE';
      s.carryAmount = 0;
    }

    if (s.carrying === 'RAW_MATERIAL') {
      const needyStall = build.frontStalls.find(
        (st) =>
          st.zoneId !== null &&
          ((STALL_TYPE_DEFS[st.zoneId].serviceMode === 'CHEF_PRODUCE' && st.rawBuffer < 8) ||
            st.dishConfigs.some((dc) => dc.currentStock < dc.targetStock))
      );
      if (needyStall) {
        pushWalkToBackstagePoint(
          s,
          s.x,
          s.y,
          needyStall.x + needyStall.w * 0.5,
          needyStall.y + needyStall.h + 18,
          {
            type: 'DELIVER_RAW_TO_STALL',
            targetX: needyStall.x + needyStall.w * 0.5,
            targetY: needyStall.y + needyStall.h + 18,
            targetId: needyStall.padId,
            duration: 0.5,
          }
        );
        s.activeTaskLabel = '向档口送货补菜';
        continue;
      }
      const needySeasonFix = build.frontFixtures.find(
        (f) => (f.kind === 'BROTH_COUNTER' || f.kind === 'SAUCE_BAR') && f.stock < f.maxStock
      );
      if (needySeasonFix) {
        pushWalkToBackstagePoint(s, s.x, s.y, needySeasonFix.x, needySeasonFix.y + 28, {
          type: 'REFILL_SEASONING_FIXTURE',
          targetX: needySeasonFix.x,
          targetY: needySeasonFix.y + 28,
          targetId: needySeasonFix.id,
          duration: 0.45,
        });
        s.activeTaskLabel = needySeasonFix.kind === 'BROTH_COUNTER' ? '补充锅底台调料' : '补充小料台调料';
        continue;
      }
      s.carrying = 'NONE';
      s.carryAmount = 0;
    }

    // ---- Helper task builders (usable by any waiter with matching skill trait!) ----
    const tryAssignRunnerTask = (allowDirtyAssist: boolean): boolean => {
      // 1) Take broth order
      const ordering = world.tables
        .filter(
          (t) =>
            t.status === 'ORDERING_BROTH' &&
            t.customer &&
            (!t.reservedByStaffId || t.reservedByStaffId === s.id)
        )
        .sort((a, b) => (a.customer?.patience ?? 100) - (b.customer?.patience ?? 100))[0];
      if (ordering && ordering.customer) {
        ordering.reservedByStaffId = s.id;
        pushWalkToBackstagePoint(s, s.x, s.y, ordering.x, ordering.y - 34, {
          type: 'TAKE_BROTH_ORDER',
          targetX: ordering.x,
          targetY: ordering.y - 34,
          targetId: ordering.id,
          duration: 0.4,
        });
        s.activeTaskLabel = `记录 ${ordering.id + 1}号桌锅底`;
        return true;
      }

      // 2) Prep pending broth strictly at front-hall BROTH_COUNTER
      const preppingTable = world.tables
        .filter(
          (t) =>
            t.status === 'PREPPING_BROTH' &&
            t.customer &&
            (!t.reservedByStaffId || t.reservedByStaffId === s.id)
        )
        .sort((a, b) => (a.customer?.patience ?? 100) - (b.customer?.patience ?? 100))[0];
      const brothCounter = build.frontFixtures
        .filter((f) => f.kind === 'BROTH_COUNTER')
        .sort((a, b) => b.stock - a.stock)[0];
      if (preppingTable && preppingTable.customer && brothCounter && !build.powerOutage) {
        if (brothCounter.stock > 0) {
          preppingTable.reservedByStaffId = s.id;
          const ord = build.brothPrepOrders.find((o) => o.tableId === preppingTable.id && !o.ready);
          const prepDur = Math.max(0.75, (ord?.prepTotal ?? 3) * 0.35);
          pushWalkToBackstagePoint(s, s.x, s.y, brothCounter.x, brothCounter.y + 30, {
            type: 'PREP_BROTH_BASE',
            targetX: brothCounter.x,
            targetY: brothCounter.y + 30,
            targetId: preppingTable.id,
            duration: prepDur,
          });
          s.taskQueue.push(
            {
              type: 'PICKUP_BROTH',
              targetX: brothCounter.x,
              targetY: brothCounter.y + 30,
              brothId: preppingTable.customer.brothId,
              duration: 0.35,
            },
            {
              type: 'SERVE_BROTH',
              targetX: preppingTable.x,
              targetY: preppingTable.y - 34,
              targetId: preppingTable.id,
              duration: 0.45,
            }
          );
          s.activeTaskLabel = `锅底台配锅→${preppingTable.id + 1}号桌`;
          return true;
        } else if ((build.rawMaterials.seasoning ?? 0) > 0) {
          pushWalkToBackstagePoint(s, s.x, s.y, warehousePt.x, warehousePt.y, {
            type: 'LOAD_RAW_FROM_WAREHOUSE',
            targetX: warehousePt.x,
            targetY: warehousePt.y,
            duration: 0.4,
          });
          pushWalkToBackstagePoint(s, warehousePt.x, warehousePt.y, brothCounter.x, brothCounter.y + 28, {
            type: 'REFILL_SEASONING_FIXTURE',
            targetX: brothCounter.x,
            targetY: brothCounter.y + 28,
            targetId: brothCounter.id,
            duration: 0.45,
          });
          s.activeTaskLabel = '补充锅底台底料';
          return true;
        }
      }

      // 3) Serve ready broth to WAITING_BROTH
      const waiting = world.tables
        .filter(
          (t) =>
            t.status === 'WAITING_BROTH' &&
            t.customer &&
            (!t.reservedByStaffId || t.reservedByStaffId === s.id)
        )
        .sort((a, b) => (a.customer?.patience ?? 100) - (b.customer?.patience ?? 100))[0];
      if (waiting && waiting.customer) {
        waiting.reservedByStaffId = s.id;
        const brothPass = getBrothPassAnchor(world);
        pushWalkToBackstagePoint(s, s.x, s.y, brothPass.x, brothPass.y, {
          type: 'PICKUP_BROTH',
          targetX: brothPass.x,
          targetY: brothPass.y,
          brothId: waiting.customer.brothId,
          duration: 0.4,
        });
        s.taskQueue.push({
          type: 'SERVE_BROTH',
          targetX: waiting.x,
          targetY: waiting.y - 34,
          targetId: waiting.id,
          duration: 0.45,
        });
        s.activeTaskLabel = `端锅底至 ${waiting.id + 1}号桌`;
        return true;
      }

      // 4) Assist clearing DIRTY tables after guests finish dining (Item 17b: 上锅传菜员配合清理餐桌!)
      if (allowDirtyAssist) {
        const dirty = world.tables
          .filter((t) => t.status === 'DIRTY' && (!t.reservedByStaffId || t.reservedByStaffId === s.id))
          .sort((a, b) => b.dirtyTime - a.dirtyTime)[0];
        if (dirty) {
          dirty.reservedByStaffId = s.id;
          pushWalkToBackstagePoint(s, s.x, s.y, dirty.x, dirty.y - 34, {
            type: 'CLEAR_TABLE',
            targetX: dirty.x,
            targetY: dirty.y - 34,
            targetId: dirty.id,
            duration: 0.75,
          });
          pushWalkToBackstagePoint(s, dirty.x, dirty.y - 34, washroomPt.x, washroomPt.y, {
            type: 'DROP_DIRTY',
            targetX: washroomPt.x,
            targetY: washroomPt.y,
            duration: 0.25,
          });
          s.activeTaskLabel = `配合清理 ${dirty.id + 1}号桌→洗消间`;
          return true;
        }
      }
      return false;
    };

    const tryAssignBusserTask = (): boolean => {
      const dirtyList = world.tables
        .filter(
          (t) => t.status === 'DIRTY' && (!t.reservedByStaffId || t.reservedByStaffId === s.id)
        )
        .sort((a, b) => b.dirtyTime - a.dirtyTime);
      if (dirtyList.length > 0) {
        const maxTrip = build.logistics.bussingCartLevel >= 1 ? 4 : 1;
        const batch = dirtyList.slice(0, maxTrip);
        let curX = s.x;
        let curY = s.y;
        for (const dtTable of batch) {
          dtTable.reservedByStaffId = s.id;
          pushWalkToBackstagePoint(s, curX, curY, dtTable.x, dtTable.y - 34, {
            type: 'CLEAR_TABLE',
            targetX: dtTable.x,
            targetY: dtTable.y - 34,
            targetId: dtTable.id,
            duration: build.logistics.bussingCartLevel >= 1 ? 0.55 : 0.8,
          });
          curX = dtTable.x;
          curY = dtTable.y - 34;
        }
        pushWalkToBackstagePoint(s, curX, curY, washroomPt.x, washroomPt.y, {
          type: 'DROP_DIRTY',
          targetX: washroomPt.x,
          targetY: washroomPt.y,
          duration: 0.25,
        });
        s.activeTaskLabel =
          batch.length > 1
            ? `推收餐车收 ${batch.length} 桌→洗消间`
            : `收 ${batch[0].id + 1}号桌→洗消间`;
        return true;
      }

      // Mid-meal plate clearing on DINING tables (Item 17b: 就餐时收桌保洁员收掉餐盘)
      if (!isPrep) {
        const diningNeedClear = world.tables.find(
          (t) =>
            t.status === 'DINING' &&
            t.customer &&
            t.customer.dineProgress >= 34 &&
            t.customer.dineProgress <= 82 &&
            !t.reservedByStaffId &&
            Math.random() < 0.35
        );
        if (diningNeedClear) {
          diningNeedClear.reservedByStaffId = s.id;
          pushWalkToBackstagePoint(s, s.x, s.y, diningNeedClear.x, diningNeedClear.y - 34, {
            type: 'CLEAR_DINING_PLATES',
            targetX: diningNeedClear.x,
            targetY: diningNeedClear.y - 34,
            targetId: diningNeedClear.id,
            duration: 0.65,
          });
          pushWalkToBackstagePoint(
            s,
            diningNeedClear.x,
            diningNeedClear.y - 34,
            washroomPt.x,
            washroomPt.y,
            {
              type: 'DROP_DIRTY',
              targetX: washroomPt.x,
              targetY: washroomPt.y,
              duration: 0.25,
            }
          );
          s.activeTaskLabel = `巡台收 ${diningNeedClear.id + 1}号桌空盘`;
          return true;
        }
      }
      return false;
    };

    const tryAssignSetterTask = (): boolean => {
      const needyTables = world.tables.filter(
        (t) =>
          t.status === 'NEEDS_TABLEWARE' &&
          (!t.reservedByStaffId || t.reservedByStaffId === s.id)
      );
      const stockedSterilizer = [...build.frontFixtures]
        .filter((f) => f.kind === 'STERILIZER' && f.stock > 0)
        .sort((a, b) => b.stock - a.stock)[0];
      if (needyTables.length > 0 && stockedSterilizer) {
        const count = Math.min(s.carryCapacity, needyTables.length, stockedSterilizer.stock);
        const targets = needyTables.slice(0, count);
        pushWalkToBackstagePoint(s, s.x, s.y, stockedSterilizer.x, stockedSterilizer.y + 28, {
          type: 'PICKUP_STERILIZER_DISH',
          targetX: stockedSterilizer.x,
          targetY: stockedSterilizer.y + 28,
          targetId: stockedSterilizer.id,
          duration: 0.35,
        });
        targets.forEach((t) => {
          t.reservedByStaffId = s.id;
          s.taskQueue.push({
            type: 'SET_TABLEWARE',
            targetX: t.x,
            targetY: t.y - 34,
            targetId: t.id,
            duration: 0.55,
          });
        });
        s.activeTaskLabel = `消毒柜取盘摆台 (${targets.length}桌)`;
        return true;
      }

      const lowSterilizer = [...build.frontFixtures]
        .filter((f) => f.kind === 'STERILIZER' && f.stock < f.maxStock * 0.85)
        .sort((a, b) => a.stock - b.stock)[0];
      if (lowSterilizer && world.cleanDishes > 0) {
        pushWalkToBackstagePoint(s, s.x, s.y, washroomPt.x, washroomPt.y, {
          type: 'PICKUP_CLEAN_DISH',
          targetX: washroomPt.x,
          targetY: washroomPt.y,
          duration: 0.4,
        });
        pushWalkToBackstagePoint(
          s,
          washroomPt.x,
          washroomPt.y,
          lowSterilizer.x,
          lowSterilizer.y + 28,
          {
            type: 'REFILL_STERILIZER',
            targetX: lowSterilizer.x,
            targetY: lowSterilizer.y + 28,
            targetId: lowSterilizer.id,
            duration: 0.45,
          }
        );
        s.activeTaskLabel = '洗消间运盘补消毒柜';
        return true;
      }
      return false;
    };

    const tryAssignStockerTask = (): boolean => {
      const targetStall = findStallNeedingRestock();
      if (targetStall && targetStall.zoneId) {
        const sDef = STALL_TYPE_DEFS[targetStall.zoneId];
        pushWalkToBackstagePoint(s, s.x, s.y, warehousePt.x, warehousePt.y, {
          type: 'LOAD_RAW_FROM_WAREHOUSE',
          targetX: warehousePt.x,
          targetY: warehousePt.y,
          duration: 0.45,
        });
        pushWalkToBackstagePoint(
          s,
          warehousePt.x,
          warehousePt.y,
          targetStall.x + targetStall.w * 0.5,
          targetStall.y + targetStall.h + 18,
          {
            type: 'DELIVER_RAW_TO_STALL',
            targetX: targetStall.x + targetStall.w * 0.5,
            targetY: targetStall.y + targetStall.h + 18,
            targetId: targetStall.padId,
            duration: 0.55,
          }
        );
        s.activeTaskLabel = `补货·${sDef.shortName}`;
        return true;
      }
      const lowFix = findSeasoningFixtureNeedingRefill(false);
      if (lowFix) {
        pushWalkToBackstagePoint(s, s.x, s.y, warehousePt.x, warehousePt.y, {
          type: 'LOAD_RAW_FROM_WAREHOUSE',
          targetX: warehousePt.x,
          targetY: warehousePt.y,
          duration: 0.4,
        });
        pushWalkToBackstagePoint(s, warehousePt.x, warehousePt.y, lowFix.x, lowFix.y + 28, {
          type: 'REFILL_SEASONING_FIXTURE',
          targetX: lowFix.x,
          targetY: lowFix.y + 28,
          targetId: lowFix.id,
          duration: 0.45,
        });
        s.activeTaskLabel = lowFix.kind === 'BROTH_COUNTER' ? '补充锅底台调料' : '补充小料台调料';
        return true;
      }
      return false;
    };

    // ---- During PREP (开店前准备): focus on tableware prep & washing leftovers ----
    if (isPrep) {
      if (staffHasTrait(s, 'SETTER')) {
        if (tryAssignSetterTask()) continue;
      }
      if (s.role === 'DISHWASHER') {
        if (washroomPt.built) {
          s.homeX = washroomPt.x;
          s.homeY = washroomPt.y;
        }
        if (world.dirtyDishes > 0 && !build.powerOutage && !build.waterOutage) {
          pushWalkToBackstagePoint(s, s.x, s.y, washroomPt.x, washroomPt.y, {
            type: 'WASH_DISHES',
            targetX: washroomPt.x,
            targetY: washroomPt.y,
            duration: 0.9,
          });
          s.activeTaskLabel = '开店前洗净餐具中';
          continue;
        }
      }
      if (s.role === 'HOST') {
        const entrance = getFrontHallEntranceLayout(world.shopLevel);
        s.homeX = entrance.hostHome.x;
        s.homeY = entrance.hostHome.y;
      }
      if (s.role === 'TECHNICIAN' && equipPt.built) {
        s.homeX = equipPt.x;
        s.homeY = equipPt.y;
      }
      s.activeTaskLabel = '开店前准备待命';
    } else {
      // ---- PLAYING & CLOSING Dispatch by 3 Categories & Multi-Skill Traits ----
      const category = getStaffCategory(s.role);

      if (category === 'WAITER') {
        let assigned = false;
        // 1. Prioritize primary role duty
        if (s.role === 'RUNNER') assigned = tryAssignRunnerTask(true);
        else if (s.role === 'BUSSER') assigned = tryAssignBusserTask();
        else if (s.role === 'SETTER') assigned = tryAssignSetterTask();
        else if (s.role === 'STOCKER') assigned = tryAssignStockerTask();

        // 2. Fallback to any other waiter skill traits owned by this staff!
        if (!assigned && staffHasTrait(s, 'RUNNER')) assigned = tryAssignRunnerTask(true);
        if (!assigned && staffHasTrait(s, 'BUSSER')) assigned = tryAssignBusserTask();
        if (!assigned && staffHasTrait(s, 'SETTER')) assigned = tryAssignSetterTask();
        if (!assigned && !isClosing && staffHasTrait(s, 'STOCKER')) assigned = tryAssignStockerTask();

        if (!assigned) {
          s.activeTaskLabel = isClosing ? '闭店前场巡视收尾' : '前场巡视候命';
        }
      } else if (s.role === 'HOST') {
        const entrance = getFrontHallEntranceLayout(world.shopLevel);
        s.homeX = entrance.hostHome.x;
        s.homeY = entrance.hostHome.y;
        const readyTable = world.tables.find(
          (t) => t.status === 'READY' && !isTableReservedForEnteringGuest(world, t.id)
        );
        if (!isClosing && world.queue.length > 0 && readyTable) {
          pushWalkToBackstagePoint(s, s.x, s.y, entrance.receptionStand.x, entrance.receptionStand.y, {
            type: 'WELCOME_GUEST',
            targetX: entrance.receptionStand.x,
            targetY: entrance.receptionStand.y,
            targetId: readyTable.id,
            duration: 0.55,
          });
          s.activeTaskLabel = '迎宾带位中';
        } else {
          s.activeTaskLabel = isClosing ? '闭店送客中' : '迎宾台值守';
        }
      } else if (s.role === 'DISHWASHER') {
        if (washroomPt.built) {
          s.homeX = washroomPt.x;
          s.homeY = washroomPt.y;
        }
        if (world.dirtyDishes > 0 && !build.powerOutage && !build.waterOutage) {
          pushWalkToBackstagePoint(s, s.x, s.y, washroomPt.x, washroomPt.y, {
            type: 'WASH_DISHES',
            targetX: washroomPt.x,
            targetY: washroomPt.y,
            duration: 0.9,
          });
          s.activeTaskLabel = build.dishwashOverloaded ? '洗消间超载抢洗中！' : '洗消间洗碗中';
        } else if (build.powerOutage || build.waterOutage) {
          s.activeTaskLabel = build.powerOutage ? '停电停工' : '断水停工';
        } else {
          s.activeTaskLabel = '洗消间待命';
        }
      } else if (s.role === 'TECHNICIAN') {
        if (equipPt.built) {
          s.homeX = equipPt.x;
          s.homeY = equipPt.y;
        }
        if ((world.equipmentHealth < 94 || world.oxygenLevel < 94) && equipPt.built) {
          pushWalkToBackstagePoint(s, s.x, s.y, equipPt.x, equipPt.y, {
            type: 'INSPECT_EQUIPMENT',
            targetX: equipPt.x,
            targetY: equipPt.y,
            duration: 1.4,
          });
          s.activeTaskLabel = '巡检设备间水电机组';
        } else if (world.restroomCleanliness < 94 && restroomPt.built) {
          pushWalkToBackstagePoint(s, s.x, s.y, restroomPt.x, restroomPt.y, {
            type: 'CLEAN_RESTROOM',
            targetX: restroomPt.x,
            targetY: restroomPt.y,
            duration: 1.4,
          });
          s.activeTaskLabel = '维护卫生间洁净度';
        } else {
          s.activeTaskLabel = isClosing ? '闭店设备与卫生间巡检' : '水电设备值守中';
        }
      } else if (s.role === 'INVENTORY_CLERK') {
        if (warehousePt.built) {
          s.homeX = warehousePt.x;
          s.homeY = warehousePt.y;
        }
        s.activeTaskLabel = isClosing ? '盘点仓库与采购核验' : '后场仓库盘点中';
      } else if (category === 'CHEF') {
        // Unassigned chefs stand behind matching configured stalls throughout business hours!
        const configuredStalls = build.frontStalls.filter(
          (st) => st.zoneId !== null && st.dishConfigs.length > 0
        );
        const matchingStall =
          configuredStalls.find((st) => staffHasTrait(s, getRequiredTraitForStall(st.zoneId!))) ??
          configuredStalls.find((st) => STALL_TYPE_DEFS[st.zoneId!].serviceMode !== 'SELF_SERVE') ??
          configuredStalls[0];
        if (matchingStall && matchingStall.zoneId) {
          const behindPt = getStallChefStandPoint(matchingStall, world.shopLevel);
          s.homeX = behindPt.x;
          s.homeY = behindPt.y;
          if (Math.hypot(s.x - behindPt.x, s.y - behindPt.y) > 14) {
            pushWalkToBackstagePoint(s, s.x, s.y, behindPt.x, behindPt.y, {
              type: 'WALK_TO',
              targetX: behindPt.x,
              targetY: behindPt.y,
              duration: 0.05,
            });
            s.activeTaskLabel = `前往档口·${STALL_TYPE_DEFS[matchingStall.zoneId].shortName}`;
          } else {
            const frontH = getFrontHallBounds(world.shopLevel).height;
            s.facing = matchingStall.y > frontH - 96 ? -Math.PI / 2 : Math.PI / 2;
            s.activeTaskLabel = `档口后方营业·${STALL_TYPE_DEFS[matchingStall.zoneId].shortName}`;
          }
        } else {
          s.activeTaskLabel = '后厨备料候命（请先为档口配置菜品）';
        }
      }
    }

    if (s.taskQueue.length === 0) {
      s.idleTimer += dt;
      const distHome = Math.hypot(s.homeX - s.x, s.homeY - s.y);
      if (s.idleTimer > 1.2 && distHome > 18) {
        pushWalkToBackstagePoint(s, s.x, s.y, s.homeX, s.homeY, {
          type: 'WALK_TO',
          targetX: s.homeX,
          targetY: s.homeY,
        });
        s.idleTimer = 0;
      }
    } else {
      s.idleTimer = 0;
    }
  }
}

function settleCustomerBill(world: GameWorld, table: DiningTable) {
  const cust = table.customer;
  if (!cust) return;

  const charDef = getCharacterDef(world.characterId);
  const stockerTipBonus = getBestStaffBonus(world, 'STOCKER');
  const setterTipBonus = table.setterBonus > 0 ? table.setterBonus * 0.005 : 0;

  const stockoutDiscount = cust.stockoutHits >= 2 ? 0.55 : cust.stockoutHits === 1 ? 0.8 : 1.0;
  const ticketPaid = Math.round(cust.ticketPrice * stockoutDiscount);

  let tip = 0;
  if (cust.satisfaction >= 68 && cust.stockoutHits === 0) {
    const sushiBonus = getBestStaffBonus(world, 'SUSHI_CHEF');
    const chefBonus = getMaxStaffTierForRole(world, 'CHEF') * 0.06;
    const partnerState = world.activePartnerId ? world.specialStaffBonds[world.activePartnerId] : null;
    const partnerTipBuff =
      partnerState && partnerState.partnerBond >= 70
        ? partnerState.relationship === 'MARRIED'
          ? 0.2
          : partnerState.relationship === 'DATING'
            ? 0.12
            : 0
        : 0;
    const policyTipBonus = evaluatePolicyBonuses(world).tipBonus;
    const tycoonTipBonus = evaluateTycoonModifiers(world).tipBonus;
    const baseTipRate =
      (cust.satisfaction - 58) / 140 +
      stockerTipBonus +
      sushiBonus +
      chefBonus +
      partnerTipBuff +
      setterTipBonus +
      table.brothBonus * 0.2 +
      charDef.bonuses.tipMultiplierBonus +
      world.finaleTipBonus +
      policyTipBonus +
      tycoonTipBonus;
    tip = Math.max(8, Math.round(ticketPaid * baseTipRate) + cust.bonusTip);
  }

  const totalEarned = ticketPaid + tip;
  world.cash += totalEarned;
  world.totalCashEarned += totalEarned;
  awardPlayerXpFromCash(world, totalEarned, { x: table.x, y: table.y });
  world.todayStats.ticketRevenue += ticketPaid;
  world.todayStats.tipRevenue += tip;
  world.todayStats.guestsServed += 1;
  world.totalGuestsServed += 1;
  if (cust.isVip) world.todayStats.vipServed += 1;

  let repDelta = 0;
  let reviewText = '味道不错，吃得很饱';
  let reviewColor = '#FDE047';

  if (cust.satisfaction >= 80 && cust.stockoutHits === 0) {
    repDelta = cust.isSuperCustomer ? 5 : cust.isVip ? 3 : 1.5;
    changeReputation(world, repDelta);
    const praises =
      cust.satisfaction >= 90
        ? ['海鲜超鲜甜！', '五星好评必回访！', '锅底太香了！']
        : ['食材新鲜物超所值！', '出品很赞！', '体验超棒！'];
    const basePraise = praises[Math.floor(Math.random() * praises.length)];
    reviewText = `${basePraise} 口碑+${repDelta}`;
    reviewColor = '#4ADE80';
  } else if (cust.satisfaction < 55 || cust.stockoutHits >= 2) {
    repDelta = -3;
    changeReputation(world, repDelta);
    reviewText =
      cust.stockoutHits >= 2
        ? `好多菜都断货了 口碑${repDelta}`
        : `就餐体验一般... 口碑${repDelta}`;
    reviewColor = '#F87171';
  } else if (cust.stockoutHits === 1) {
    reviewText = '有菜品缺货有点遗憾';
    reviewColor = '#FB923C';
  }

  sound.playCheckoutCombo();
  spawnParticles(world, table.x, table.y - 10, 'SPARKLE', cust.isSuperCustomer ? 12 : 7);
  addFloatingText(
    world,
    table.x,
    table.y - 34,
    cust.isSuperCustomer
      ? `超级VIP结账 +¥${ticketPaid} (打赏+¥${tip})`
      : tip > 0
      ? `+¥${ticketPaid} (小费+¥${tip})`
      : `+¥${ticketPaid}`,
    '#F7D060',
    cust.isSuperCustomer ? 16 : 15
  );

  // Process special customer storyline progression!
  if (cust.specialStoryId) {
    handleSpecialCustomerFinished(world, cust);
  }

  // Spawn guest walking from table back to reception/exit with overhead dining review bubble!
  spawnExitingGuestWalker(world, table, cust, {
    text: reviewText,
    color: reviewColor,
    repDelta,
  });

  table.customer = null;
  table.status = 'DIRTY';
  table.dirtyTime = 0;
  table.reservedByStaffId = null;
}

function applyStaffPromotionStats(s: HiredStaff, nextTier: StaffTier) {
  s.tier = nextTier;
  s.dailyWage = Math.round(38 * (nextTier === 2 ? 1.7 : nextTier === 3 ? 2.8 : 4.5));
  s.moveSpeed = Math.round(122 + (nextTier - 1) * 44);
  s.workSpeed = Number((0.95 + (nextTier - 1) * 0.65).toFixed(2));
  s.carryCapacity = nextTier === 2 ? 2 : nextTier === 3 ? 3 : 4;

  switch (s.role) {
    case 'HOST':
      s.bonusValue = nextTier === 2 ? 0.28 : nextTier === 3 ? 0.45 : 0.65;
      s.bonusTitle = nextTier >= 3 ? '礼宾安抚 · 招揽VIP' : '亲和迎宾';
      s.bonusDetail = `排队耐心衰减-${Math.round(s.bonusValue * 100)}%，带位自带+${nextTier * 4}好感${nextTier >= 3 ? `，VIP率+${nextTier * 5}%` : ''}`;
      break;
    case 'STOCKER':
      s.bonusValue = nextTier === 2 ? 0.12 : nextTier === 3 ? 0.22 : 0.35;
      s.bonusTitle = nextTier >= 3 ? '米其林冰台摆盘' : '保鲜补菜';
      s.bonusDetail = `单次补货×${s.carryCapacity}倍，全店小费+${Math.round(s.bonusValue * 100)}%，食材损耗-${nextTier * 8}%`;
      break;
    case 'RUNNER':
      s.bonusValue = nextTier === 2 ? 0.18 : nextTier === 3 ? 0.32 : 0.5;
      s.bonusTitle = nextTier >= 3 ? '沸鼎飘香加速' : '稳妥上锅';
      s.bonusDetail = `上锅后小费+${Math.round(s.bonusValue * 100)}%，顾客就餐满意度+${nextTier * 5}，翻台提速+${nextTier * 8}%`;
      break;
    case 'BUSSER':
      s.bonusValue = nextTier === 2 ? 3.5 : nextTier === 3 ? 6 : 10;
      s.bonusTitle = nextTier >= 3 ? '无痕除味净化' : '细致保洁';
      s.bonusDetail = `每收一桌恢复卫生+${s.bonusValue}，减少脏桌卫生扣除${nextTier * 12}%`;
      break;
    case 'DISHWASHER':
      s.bonusValue = nextTier === 2 ? 2 : nextTier === 3 ? 3 : 5;
      s.bonusTitle = nextTier >= 3 ? '高温杀菌闪亮' : '高效洗刷';
      s.bonusDetail = `单次洗净${s.bonusValue}套餐具，洗碗额外提升店铺卫生+${nextTier * 1.2}`;
      break;
    case 'SETTER':
      s.bonusValue = nextTier === 2 ? 14 : nextTier === 3 ? 24 : 38;
      s.bonusTitle = nextTier >= 3 ? '星级仪式摆台' : '齐整餐具';
      s.bonusDetail = `单次可携${s.carryCapacity}套餐具，该桌顾客初始耐心+${s.bonusValue}%，好评小费+${nextTier * 6}%`;
      break;
    case 'CHEF':
      s.bonusValue = nextTier === 2 ? 2 : nextTier === 3 ? 3 : 5;
      s.bonusTitle = nextTier >= 3 ? '铁板明档大厨' : '熟食现烹';
      s.bonusDetail = `单次出菜${s.bonusValue}份热菜熟食，熟食区小费+${nextTier * 8}%，损耗更低`;
      break;
    case 'LIVE_MASTER':
      s.bonusValue = nextTier === 2 ? 0.14 : nextTier === 3 ? 0.24 : 0.36;
      s.bonusTitle = nextTier >= 3 ? '海鲜池宗师' : '活鲜照料';
      s.bonusDetail = `自动维持暂养池高含氧，活鲜区小费+${Math.round(s.bonusValue * 100)}%，补货更稳`;
      break;
    case 'SUSHI_CHEF':
      s.bonusValue = nextTier === 2 ? 0.16 : nextTier === 3 ? 0.28 : 0.42;
      s.bonusTitle = nextTier >= 3 ? '板前刺身名匠' : '日料切配';
      s.bonusDetail = `刺身档口精致出品，高消费客群小费+${Math.round(s.bonusValue * 100)}%`;
      break;
    case 'TECHNICIAN':
      s.bonusValue = nextTier === 2 ? 1.5 : nextTier === 3 ? 2.4 : 3.6;
      s.bonusTitle = nextTier >= 3 ? '冷链机电专家' : '设备巡检';
      s.bonusDetail = `自动维护设备间与卫生间洁净度，大幅降低故障与食安风险`;
      break;
    case 'INVENTORY_CLERK':
      s.bonusValue = nextTier === 2 ? 0.12 : nextTier === 3 ? 0.18 : 0.25;
      s.bonusTitle = nextTier >= 3 ? '海港大宗议价师' : '智能闭店补仓';
      s.bonusDetail = `每日闭店自动补购低库存菜品与原料（次日闭店入库），采购成本 -${Math.round(s.bonusValue * 100)}%`;
      break;
  }
}

function applyCompletedOrder(world: GameWorld, order: PendingOrder): string | null {
  switch (order.type) {
    case 'HIRE_STAFF': {
      const cand = order.candidate;
      if (!cand) return null;
      const meta = STAFF_ROLE_META[cand.role];
      const sameRoleCount = world.staff.filter((s) => s.role === cand.role).length;
      const offset = sameRoleCount * 22;
      const hired: HiredStaff = {
        ...cand,
        staffCategory: cand.staffCategory ?? getStaffCategory(cand.role),
        skillTraits: cand.skillTraits ? [...cand.skillTraits] : getDefaultTraitsForRole(cand.role, cand.tier),
        id: nextUid('staff'),
        x: meta.homeX + offset,
        y: meta.homeY,
        homeX: meta.homeX + offset,
        homeY: meta.homeY,
        carrying: 'NONE',
        carryAmount: 0,
        carryBrothId: null,
        taskQueue: [],
        activeTaskLabel: '今晨报到上岗',
        idleTimer: 0,
        walkCycle: 0,
        tasksCompleted: 0,
        fatigue: 0,
        morale: 92,
      };
      world.staff.push(hired);
      spawnParticles(world, hired.x, hired.y, 'SPARKLE', 10);
      return `新员工「${hired.name}（${meta.title}）」今晨正式报到上岗！`;
    }

    case 'PROMOTE_STAFF': {
      const s = world.staff.find((st) => st.id === order.staffId);
      if (!s || !order.targetNumber) return null;
      const nextTier = Math.min(4, Math.max(2, order.targetNumber)) as StaffTier;
      applyStaffPromotionStats(s, nextTier);
      spawnParticles(world, s.x, s.y, 'SPARKLE', 10);
      return `「${s.name}」深造归来，正式晋升为 ${nextTier} 星骨干！`;
    }

    case 'FIRE_STAFF': {
      const idx = world.staff.findIndex((st) => st.id === order.staffId);
      if (idx === -1) return null;
      const removed = world.staff[idx];
      for (const t of world.tables) {
        if (t.reservedByStaffId === removed.id) t.reservedByStaffId = null;
      }
      world.staff.splice(idx, 1);
      return `「${removed.name}」已完成交接离职（节省日薪 ¥${removed.dailyWage}）。`;
    }

    case 'UNLOCK_SEAFOOD': {
      const itemId = order.targetId;
      if (!itemId || world.unlockedSeafoodIds.includes(itemId)) return null;
      const def = SEAFOOD_CATALOG.find((s) => s.id === itemId);
      if (!def) return null;
      world.unlockedSeafoodIds.push(itemId);
      if (isAvailableInSeason(def.seasons, world.season) && !world.activeSeafoodIds.includes(itemId)) {
        world.activeSeafoodIds.push(itemId);
      }
      rebuildActiveBuffetSlots(world);
      changeReputation(world, 3);
      return `冷链菜品「${def.name}」今晨到货解锁！可在菜单配置中自由上架或下架。`;
    }

    case 'UNLOCK_BROTH': {
      const brothId = order.targetId;
      if (!brothId || world.unlockedBrothIds.includes(brothId)) return null;
      const def = BROTH_CATALOG.find((b) => b.id === brothId);
      if (!def) return null;
      world.unlockedBrothIds.push(brothId);
      if (isAvailableInSeason(def.seasons, world.season) && !world.activeBrothIds.includes(brothId)) {
        world.activeBrothIds.push(brothId);
      }
      changeReputation(world, 2);
      return `新锅底「${def.name}」试煮成功，今日起可配置供应！`;
    }

    case 'UNLOCK_ZONE': {
      const zoneId = order.targetId as BuffetZoneId | undefined;
      if (!zoneId || world.unlockedZones.includes(zoneId)) return null;
      const zDef = getBuffetZoneDef(zoneId);
      world.unlockedZones.push(zoneId);
      if (zoneId === 'cooked_hot') {
        world.cookedMaxStock += 4;
      }
      const placed = autoPlaceNewlyUnlockedZone(world, zoneId);
      rebuildActiveBuffetSlots(world);
      changeReputation(world, 5);
      return `特色分区「${zDef.name}」正式竣工开放！${
        placed
          ? `已自动落位至【${placed.label}】，可在「前厅区域布局」调整。`
          : '请于开店前购置空区域位或在「前厅区域布局」中替换安放。'
      }`;
    }

    case 'PURCHASE_REGIME': {
      if (!order.targetId) return null;
      return applyCompletedRegimePurchase(world, order.targetId as RegimeId);
    }

    case 'PURCHASE_ZONE_PAD': {
      const padId = order.targetId;
      if (!padId) return null;
      const pad = FRONT_HALL_ZONE_PADS.find((p) => p.id === padId);
      if (!pad) return null;
      if (!world.purchasedPadIds.includes(padId)) {
        world.purchasedPadIds.push(padId);
      }
      ensureZonePadAssignments(world);
      changeReputation(world, 2);
      return `前厅扩建区域位「${pad.label}」施工竣工！请于开店前在「前厅区域布局」中为其配置特色菜品分区。`;
    }

    case 'UPGRADE_SHOP': {
      const targetLv = order.targetNumber;
      if (!targetLv || targetLv <= world.shopLevel) return null;
      const cfg = getShopConfig(targetLv);
      world.shopLevel = cfg.level;
      world.rawIngredientsMax += 15;
      world.cookedMaxStock += 2;
      if (!world.build) {
        applyAdaptiveFrontHallLayout(world);
      }
      changeReputation(world, 6);
      return `门店装潢竣工！正式晋升为 Lv.${cfg.level}「${cfg.title}」！`;
    }

    case 'EXPAND_TABLES': {
      const targetTables = order.targetNumber;
      if (!targetTables || targetTables <= world.tableLimit) return null;
      const prevLimit = world.tableLimit;
      world.tableLimit = targetTables;
      const newlyUnlocked = TABLE_UNLOCK_ORDER.slice(prevLimit, world.tableLimit);
      for (const idx of newlyUnlocked) {
        const table = world.tables[idx];
        if (table && table.status === 'LOCKED') {
          table.status = 'NEEDS_TABLEWARE';
        }
      }
      if (!world.build) {
        applyAdaptiveFrontHallLayout(world);
      }
      for (const idx of newlyUnlocked) {
        const table = world.tables[idx];
        if (table) {
          spawnParticles(world, table.x, table.y, 'SPARKLE', 8);
        }
      }
      world.dishwareMax += 4;
      world.cleanDishes += 4;
      return `大厅扩建竣工！现开放至 ${world.tableLimit} 张餐桌并已按前厅空间均匀排布（附赠 4 套餐具），请在开店前摆台。`;
    }

    case 'UPGRADE_DISHWARE': {
      const targetMax = order.targetNumber;
      if (!targetMax || targetMax <= world.dishwareMax) return null;
      const diff = targetMax - world.dishwareMax;
      world.dishwareMax = targetMax;
      world.cleanDishes += diff;
      return `消毒餐具库安装完毕！干净餐具容量扩充至 ${world.dishwareMax} 套（+${diff}）。`;
    }

    case 'UPGRADE_BUFFET': {
      const targetBonus = order.targetNumber;
      if (typeof targetBonus !== 'number') return null;
      const charExtra = getCharacterDef(world.characterId).bonuses.buffetCapacityExtra;
      world.buffetCapacityBonus = Math.max(world.buffetCapacityBonus, targetBonus + charExtra);
      rebuildActiveBuffetSlots(world);
      return `海鲜冰台扩容改装竣工！单格盛放量大幅提升。`;
    }

    case 'UNLOCK_TECH_NODE': {
      if (!order.targetId) return null;
      return applyCompletedTechNode(world, order.targetId);
    }
  }
}

export function openShopForBusiness(world: GameWorld): boolean {
  if (world.phase !== 'PREP') return false;
  const build = ensureBuildState(world);
  const check = canOpenShopWithBuildings(world);
  if (!check.ok) {
    sound.playPenalty();
    addAlert(world, check.reason ?? '门店设施未就绪，暂无法开业！', 'warning');
    addFloatingText(world, CANVAS_WIDTH / 2, 180, check.reason ?? '设施未就绪！', '#F87171', 14);
    return false;
  }

  build.day1TutorialCompleted = true;
  world.phase = 'PLAYING';
  world.dayTime = 0;
  world.rushHourActive = false;
  world.spawnTimer = 1.4;
  world.morningReport = [];

  // Immediately wake up & dispatch all chefs and stall-assigned staff to stand behind their configured stalls!
  const configuredStalls = build.frontStalls.filter(
    (st) => st.zoneId !== null && st.dishConfigs.length > 0
  );
  for (const s of world.staff) {
    const isChefOrAssigned = Boolean(s.assignedStallPadId) || getStaffCategory(s.role) === 'CHEF';
    if (!isChefOrAssigned) continue;
    s.isResting = false;
    s.restTimer = 0;
    s.restRoomId = undefined;
    s.restTableId = null;
    s.restSeatIndex = undefined;
    s.taskQueue = [];

    let targetStall = s.assignedStallPadId
      ? build.frontStalls.find((st) => st.padId === s.assignedStallPadId && st.zoneId !== null)
      : undefined;
    if (!targetStall && getStaffCategory(s.role) === 'CHEF') {
      targetStall =
        configuredStalls.find((st) => staffHasTrait(s, getRequiredTraitForStall(st.zoneId!))) ??
        configuredStalls.find((st) => STALL_TYPE_DEFS[st.zoneId!].serviceMode !== 'SELF_SERVE') ??
        configuredStalls[0];
    }
    if (targetStall && targetStall.zoneId) {
      const chefStand = getStallChefStandPoint(targetStall, world.shopLevel);
      const slotIdx = Math.max(0, targetStall.assignedStaffIds.indexOf(s.id));
      const count = Math.max(1, targetStall.assignedStaffIds.length);
      const offsetX =
        targetStall.assignedStaffIds.includes(s.id) && targetStall.w >= targetStall.h
          ? (slotIdx - (count - 1) * 0.5) * 26
          : 0;
      const standX = chefStand.x + offsetX;
      const standY = chefStand.y;
      s.homeX = standX;
      s.homeY = standY;
      if (Math.hypot(s.x - standX, s.y - standY) > 12) {
        s.taskQueue.push(
          ...buildCrossSceneSteps(s.x, s.y, standX, standY, {
            type: 'WALK_TO',
            targetX: standX,
            targetY: standY,
            duration: 0.05,
          })
        );
      }
      s.activeTaskLabel = `前往档口·${STALL_TYPE_DEFS[targetStall.zoneId].shortName}`;
    }
  }

  if (world.player.taskQueue.length === 0) {
    world.player.activeTaskLabel = '开门迎客中 · 点击餐桌点锅底/上锅底或巡视档口';
  }
  sound.playOpenShop();
  addFloatingText(world, CANVAS_WIDTH / 2, 180, `第 ${world.day} 周正式开门迎客！`, '#F1BE51', 18);
  addAlert(world, `11:00 挂牌开市！第 ${world.day} 周正式开始营业。`, 'info');
  return true;
}

/**
 * Req 7 & Req 16: After choosing to build/upgrade/demolish (post-Day 1) or during map expansion,
 * the store closes for this week and advances directly to next week's PREP phase.
 */
export function finishConstructionWeek(world: GameWorld): boolean {
  if (world.phase !== 'PREP') return false;
  const build = ensureBuildState(world);
  if (!build.closedForConstructionThisWeek && build.expansionWeeksRemaining <= 0) {
    return false;
  }

  // Deduct weekly base rent & wages during closure week
  const wages = world.staff.reduce((sum, s) => sum + s.dailyWage, 0);
  const rent = getShopConfig(world.shopLevel).baseRent;
  world.cash -= wages + rent;
  world.totalDaysSurvived = world.day;

  const reason =
    build.expansionWeeksRemaining > 0
      ? `第 ${world.day} 周停业扩建施工完成（扣除租金 ¥${rent} 与薪资 ¥${wages}）`
      : `第 ${world.day} 周停业改建竣工（扣除租金 ¥${rent} 与薪资 ¥${wages}），下周可恢复营业！`;
  addAlert(world, reason, 'info');

  startNextDay(world);
  return true;
}

export function enterClosingPhase(world: GameWorld) {
  if (world.phase !== 'PLAYING') return;
  world.phase = 'CLOSING';
  world.rushHourActive = false;
  world.dayTime = world.dayDuration;

  if (world.queue.length > 0) {
    world.queue = [];
    addAlert(world, '22:00 营业时间结束，门口尚未入座的候客礼貌离去。', 'info');
  }

  // 1) Deliver orders placed on previous closing day ("第二天关店后才能进来")
  deliverArrivedWarehouseOrders(world);

  // 2) If an Inventory Clerk is hired, automatically inspect & place today's closing procurement orders!
  runInventoryClerkAutoOrders(world);

  // NEVER auto-settle! Always let player finish cleaning, order stock, play closing staff stories, and manually click settle!
  sound.playClosingBell();
  const isInspectionNight =
    world.day > 0 &&
    world.day % INSPECTION_INTERVAL_DAYS === 0 &&
    world.lastInspectionDay !== world.day;
  addFloatingText(
    world,
    CANVAS_WIDTH / 2,
    180,
    isInspectionNight
      ? '22:00 闭店收尾 · 今晚将迎半月联合检查组！'
      : '22:00 停止迎新 · 闭店收尾（可后场采购并手动结算）',
    '#FBBF24',
    15
  );
  addAlert(
    world,
    isInspectionNight
      ? `【双周联合检查】第 ${world.day} 周已闭店！请尽快收净脏桌脏碗、巡检设备与冷库备货，点击「手动打烊结算」时检查组将正式进店核查！`
      : '22:00 已进入闭店收尾！可点击员工交谈、在后场「冷链库房」补购库存，收尾妥当后点击右下角「手动打烊结算」。',
    'warning'
  );
  saveGameToSlot(world, 'auto');
}

export function completeClosingAndSettle(world: GameWorld, manualEarly = false): boolean {
  if (world.phase !== 'CLOSING') return false;
  const prog = getClosingProgress(world);
  if (prog.seatedGuests > 0) {
    addAlert(world, `店内仍有 ${prog.seatedGuests} 桌顾客未用餐完毕，请接待结账后再手动结算！`, 'warning');
    return false;
  }

  if (prog.allClean) {
    world.hygiene = Math.min(100, world.hygiene + 6);
    world.closingCleanBonusAwarded = true;
    addAlert(world, '闭店清场整洁无遗漏！获得打烊卫生奖励 +6。', 'success');
  } else if (manualEarly) {
    world.closingCleanBonusAwarded = false;
    addAlert(world, '已手动提前结账，未清理的脏桌与餐具将留待下周开店前处理。', 'info');
  }

  // Trigger Half-Month Periodic Joint Inspection every 15 days after closing!
  if (
    world.day > 0 &&
    world.day % INSPECTION_INTERVAL_DAYS === 0 &&
    world.lastInspectionDay !== world.day
  ) {
    const inspectionModal = runHalfMonthInspection(world);
    world.pendingStoryModal = inspectionModal;
    if (inspectionModal.inspectionScorecard?.grade === '不合格') {
      sound.playPenalty();
    } else {
      sound.playStoryFanfare();
    }
    addAlert(
      world,
      `【半月联合检查】${inspectionModal.inspectionScorecard?.summaryRewardText ?? inspectionModal.headline}`,
      inspectionModal.inspectionScorecard?.grade === '不合格' ? 'penalty' : 'success'
    );
    return true;
  }

  finishBusinessDay(world);
  return true;
}

export function finishBusinessDay(world: GameWorld) {
  for (const t of world.tables) {
    if (t.status === 'DINING' && t.customer) {
      settleCustomerBill(world, t);
    } else if (
      (t.status === 'WAITING_BROTH' ||
        t.status === 'ORDERING_BROTH' ||
        t.status === 'PREPPING_BROTH') &&
      t.customer
    ) {
      t.customer = null;
      t.status = 'READY';
    }
    t.reservedByStaffId = null;
  }

  world.queue = [];

  const wages = world.staff.reduce((sum, s) => sum + s.dailyWage, 0);
  const rent = getShopConfig(world.shopLevel).baseRent;
  world.todayStats.staffWages = wages;
  world.todayStats.rentCost = rent;

  world.cash -= wages + rent;
  world.totalDaysSurvived = world.day;

  // Deduct emergency small-business loan daily installment if active
  if (world.loan.remainingPrincipal > 0) {
    const pay = Math.min(world.loan.remainingPrincipal, world.loan.dailyInstallment);
    world.cash -= pay;
    world.loan.remainingPrincipal = Math.max(0, world.loan.remainingPrincipal - pay);
    world.loan.daysRemaining = Math.max(0, world.loan.daysRemaining - 1);
    if (world.loan.remainingPrincipal === 0) {
      world.loan.dailyInstallment = 0;
      world.loan.daysRemaining = 0;
      addAlert(world, `【银团周转贷】今日扣收 ¥${pay}，全部借款本息已结清！`, 'success');
    } else {
      addAlert(
        world,
        `【银团周转贷】自动扣收当日分期 ¥${pay}，尚余本息 ¥${world.loan.remainingPrincipal}（剩 ${world.loan.daysRemaining} 天）。`,
        'info'
      );
    }
  }

  // Record 14-day business review history
  const dayRev = world.todayStats.ticketRevenue + world.todayStats.tipRevenue;
  const dayCost =
    world.todayStats.ingredientCost +
    world.todayStats.staffWages +
    world.todayStats.rentCost +
    world.todayStats.penaltyFines;
  world.dailyHistory.push({
    day: world.day,
    season: world.season,
    revenue: dayRev,
    cost: dayCost,
    profit: dayRev - dayCost,
    guests: world.todayStats.guestsServed,
    reputation: Math.round(world.reputation),
    hygiene: Math.round(world.hygiene),
    walkouts: world.todayStats.walkouts,
    stockouts: world.totalStockoutComplaints,
    weather: world.weather,
    holiday: world.holiday,
  });
  if (world.dailyHistory.length > 14) {
    world.dailyHistory = world.dailyHistory.slice(-14);
  }

  // Sync cross-run encyclopedia & unlock achievements!
  const newlyUnlockedTitles = syncWorldToEncyclopedia(world);
  if (newlyUnlockedTitles.length > 0) {
    for (const title of newlyUnlockedTitles) {
      addAlert(world, `【成就达成】解锁勋章「${title}」！可在图鉴馆中查阅收藏。`, 'success');
    }
  }

  if (
    world.penaltyStrikes > 0 &&
    world.todayStats.walkouts <= 1 &&
    world.todayStats.healthInspectionsFailed === 0 &&
    world.hygiene >= 78
  ) {
    world.penaltyStrikes = Math.max(0, world.penaltyStrikes - 1);
    addAlert(world, '今日客诉极少且卫生达标（≥78），监管部门撤销 1 次违规记点！', 'success');
  }

  checkGameOver(world);
  if (world.phase !== 'GAME_OVER') {
    world.phase = 'DAY_SUMMARY';
    sound.playDaySummary();
  }
}

export function startNextDay(world: GameWorld) {
  world.day += 1;
  world.dayTime = 0;
  world.rushHourActive = false;
  world.spawnTimer = 1.6;
  world.closingCleanBonusAwarded = false;
  world.specialVisitCooldown = Math.min(world.specialVisitCooldown, 14);
  world.incidentsTriggeredToday = 0;
  world.incidentCooldown = 20 + Math.random() * 16;
  world.facilityEventsDoneToday = [];
  world.staffChattedTodayIds = [];
  world.attendanceCheckedToday = false;
  world.dormFeastDoneToday = false;
  world.regimeSwitchCooldown = Math.max(0, world.regimeSwitchCooldown - 1);
  world.activeScene = 'DINING_HALL';
  world.player.taskQueue = [];
  world.player.activeTaskLabel = '开店前准备中 · 可摆台/备菜/烹熟食或巡视场馆';

  // Advance Four Seasons calendar! (5 days per season)
  const prevWeather = world.weather;
  let seasonChanged = false;
  let seasonChangedMsg: string | null = null;
  world.dayInSeason += 1;
  if (world.dayInSeason > DAYS_PER_SEASON) {
    world.dayInSeason = 1;
    const curIdx = SEASON_ORDER.indexOf(world.season);
    const nextIdx = (curIdx + 1) % SEASON_ORDER.length;
    world.season = SEASON_ORDER[nextIdx];
    seasonChanged = true;
    if (nextIdx === 0) {
      world.year += 1;
    }
    const newSeasonDef = getSeasonDef(world.season);
    seasonChangedMsg = `节气更迭！进入第 ${world.year} 年「${newSeasonDef.name}」（食材成本 ×${newSeasonDef.costMultiplier}，客流 ×${newSeasonDef.customerRateMult}）！`;

    // Filter out off-season active dishes & broths automatically
    world.activeSeafoodIds = world.activeSeafoodIds.filter((id) => {
      const def = SEAFOOD_CATALOG.find((s) => s.id === id);
      return def ? isAvailableInSeason(def.seasons, world.season) : false;
    });
    if (world.activeSeafoodIds.length < 2) {
      for (const id of world.unlockedSeafoodIds) {
        const def = SEAFOOD_CATALOG.find((s) => s.id === id);
        if (def && isAvailableInSeason(def.seasons, world.season) && !world.activeSeafoodIds.includes(id)) {
          world.activeSeafoodIds.push(id);
        }
      }
    }
    world.activeBrothIds = world.activeBrothIds.filter((id) => {
      const def = BROTH_CATALOG.find((b) => b.id === id);
      return def ? isAvailableInSeason(def.seasons, world.season) : false;
    });
    if (world.activeBrothIds.length === 0) {
      world.activeBrothIds = ['spicy_tallow', 'seafood_clear'];
    }
  }

  // Return carried dishes, handle overnight dormitory rest, and expire part-time contracts
  const expiredPartTimers: string[] = [];
  for (let i = world.staff.length - 1; i >= 0; i--) {
    const s = world.staff[i];
    s.taskQueue = [];
    if (s.carrying === 'CLEAN_TABLEWARE') {
      world.cleanDishes = Math.min(world.dishwareMax, world.cleanDishes + s.carryAmount);
    } else if (s.carrying === 'DIRTY_DISHES') {
      world.dirtyDishes = Math.min(world.dishwareMax, world.dirtyDishes + s.carryAmount);
    }
    s.carrying = 'NONE';
    s.carryAmount = 0;
    s.carryBrothId = null;
    s.isResting = false;
    s.restRoomId = undefined;
    s.restTableId = null;
    s.restSeatIndex = undefined;
    s.x = s.homeX;
    s.y = s.homeY;
    s.fatigue = Math.max(0, s.fatigue - 38);

    if (s.isPartTime && typeof s.remainingDays === 'number') {
      s.remainingDays -= 1;
      if (s.remainingDays <= 0) {
        expiredPartTimers.push(s.name);
        world.staff.splice(i, 1);
      }
    }
  }

  if (world.player.carrying === 'CLEAN_TABLEWARE') {
    world.cleanDishes = Math.min(world.dishwareMax, world.cleanDishes + world.player.carryAmount);
  } else if (world.player.carrying === 'DIRTY_DISHES') {
    world.dirtyDishes = Math.min(world.dishwareMax, world.dirtyDishes + world.player.carryAmount);
  }
  world.player.carrying = 'NONE';
  world.player.carryAmount = 0;
  world.player.carryBrothId = null;
  world.player.substitutingStallPadId = null;

  // Partner relationship maintenance daily check!
  if (world.activePartnerId) {
    const pBond = world.specialStaffBonds[world.activePartnerId];
    const pDef = getSpecialStaffDef(world.activePartnerId);
    if (pBond.relationship === 'DATING' || pBond.relationship === 'MARRIED') {
      if (!pBond.wishFulfilledToday) {
        pBond.daysSinceDate += 1;
        if (pBond.daysSinceDate >= 2) {
          pBond.partnerBond = Math.max(20, pBond.partnerBond - 12);
          addAlert(
            world,
            `【伴侣思念】你已连续 ${pBond.daysSinceDate} 天没抽出时间陪伴「${pDef.name}」，亲密度降至 ${Math.round(pBond.partnerBond)}%，快去宿舍/办公室满足 TA 的心愿吧！`,
            'warning'
          );
        }
      }
      pBond.wishFulfilledToday = false;
      if (!pBond.currentWish) {
        pBond.currentWish = pDef.wishes[world.day % pDef.wishes.length];
      }
    }
  }

  // Advance scheduled orders
  const remainingOrders: PendingOrder[] = [];
  const reports: string[] = [];
  if (seasonChangedMsg) reports.push(seasonChangedMsg);
  if (expiredPartTimers.length > 0) {
    reports.push(`兼职合约期满离岗：${expiredPartTimers.join('、')}`);
  }
  for (const order of world.pendingOrders) {
    order.daysRemaining -= 1;
    if (order.daysRemaining <= 0) {
      const msg = applyCompletedOrder(world, order);
      if (msg) reports.push(msg);
    } else {
      remainingOrders.push(order);
    }
  }
  const tycoonReports = advanceDailyTycoonEvents(world);
  reports.unshift(...tycoonReports);

  // Settle weekly building rules: dormitory housing & staff quitting, shower bonuses, expansion countdown & mood roll!
  const buildNotes = settleEndOfWeekBuildings(world);
  reports.unshift(...buildNotes);

  if (world.day % INSPECTION_INTERVAL_DAYS === 0) {
    reports.unshift(
      `【双周检查预告】本周是第 ${world.day} 周，打烊闭店后联合检查组将查验设备运行、卫生洁净与冷链备货，请提前检修巡查！`
    );
  }
  world.pendingOrders = remainingOrders;
  world.morningReport = reports;

  syncActiveMenuFromPolicySlots(world, false);
  recomputeBuildMetrics(world);
  world.candidates = generateCandidatePool(world.shopLevel, world.unlockedZones);
  world.todayStats = createEmptyDailyStats(world.day, world.shopLevel);

  world.phase = 'PREP';
  syncSeasonalVisualState(world, seasonChanged);
  sound.setEnvironment(world.season, world.weather, true);

  const weatherChanged = world.weather !== prevWeather;
  if (reports.length > 0) {
    reports.forEach((r) => addAlert(world, `【今晨动态】${r}`, 'success'));
  }

  // Choreographed morning audio feedback so Season, Weather, and Holiday cues never clash
  let nextCueDelayMs = 0;
  if (seasonChanged) {
    sound.playSeasonChange(world.season);
    nextCueDelayMs += 720;
  }
  if (weatherChanged || world.weather === 'TYPHOON' || world.weather === 'SNOWY') {
    const targetWeather = world.weather;
    if (nextCueDelayMs > 0 && typeof window !== 'undefined') {
      window.setTimeout(() => sound.playWeatherChange(targetWeather), nextCueDelayMs);
    } else {
      sound.playWeatherChange(targetWeather);
    }
    nextCueDelayMs += 680;
  }
  if (world.holiday !== 'NONE') {
    if (nextCueDelayMs > 0 && typeof window !== 'undefined') {
      window.setTimeout(() => sound.playHolidayFanfare(), nextCueDelayMs);
    } else {
      sound.playHolidayFanfare();
    }
    if (!world.pendingStoryModal && world.festivalEventShownDay !== world.day) {
      const charDef = getCharacterDef(world.characterId);
      const festEvent = getFestivalStoryEvent(world.holiday, charDef.name, world.day);
      if (festEvent) {
        world.pendingStoryModal = festEvent;
        world.festivalEventShownDay = world.day;
      }
    }
  } else if (nextCueDelayMs === 0) {
    if (reports.length > 0) {
      sound.playUpgrade();
    } else {
      sound.playClick();
    }
  }
  addAlert(
    world,
    `第 ${world.year} 年${getSeasonDef(world.season).shortName}季 · 第 ${world.day} 周「开店前准备」开始！可配置菜品/餐位、触发特聘伙伴剧情或巡视7大场馆。`,
    'info'
  );
  saveGameToSlot(world, 'auto');
}

export function claimCurrentChapter(world: GameWorld): boolean {
  if (world.mainStoryCompleted) return false;
  const { allDone } = evaluateChapterObjectives(world);
  if (!allDone) return false;

  const chDef = MAIN_CHAPTERS[world.mainChapter - 1];
  const charDef = getCharacterDef(world.characterId);
  const script = MAIN_CHAPTER_SCRIPTS[chDef.chapter];

  world.cash += chDef.rewardCash;
  world.totalCashEarned += chDef.rewardCash;
  awardPlayerXpFromCash(world, chDef.rewardCash);
  changeReputation(world, chDef.rewardReputation);
  sound.playStoryFanfare();

  if (world.mainChapter >= MAIN_CHAPTERS.length) {
    world.mainStoryCompleted = true;
    world.finaleTipBonus = 0.3;
    world.pendingStoryModal = {
      id: nextUid('ch_finale'),
      category: 'FINALE',
      badge: script.badge,
      speakerName: charDef.name,
      speakerTitle: `${charDef.title} · 传奇店长`,
      accentColor: '#E5A93B',
      headline: script.headline,
      body: chDef.completionNarrative,
      lines: script.lines(charDef.name),
      choices: script.choices,
      rewardHighlight: chDef.rewardNote,
      triggersEndingAfterClose: true,
    };
    addAlert(world, `主线终章达成！做出最终抉择即可见证店铺、角色、特殊店员与时代的四维史诗结局！`, 'success');
  } else {
    const nextCh = MAIN_CHAPTERS[world.mainChapter];
    world.mainChapter += 1;
    world.specialVisitCooldown = Math.min(world.specialVisitCooldown, 6);
    world.pendingStoryModal = {
      id: nextUid('ch_done'),
      category: 'MAIN_CHAPTER',
      badge: script.badge,
      speakerName: charDef.name,
      speakerTitle: charDef.title,
      accentColor: charDef.accentColor,
      headline: `${chDef.title} · ${script.headline}`,
      body: `${chDef.completionNarrative}\n\n【下一阶段 · ${nextCh.title}】${nextCh.narrative}`,
      lines: script.lines(charDef.name),
      choices: script.choices,
      rewardHighlight: chDef.rewardNote,
    };
    addAlert(world, `完成「${chDef.title}」并获得 ¥${chDef.rewardCash}！推进至「${nextCh.title}」。`, 'success');
  }

  return true;
}

export function tickWorld(world: GameWorld, rawDt: number) {
  // Pause simulation while reading a story modal or outside active phases
  if (!isActivePlayPhase(world.phase) || world.pendingStoryModal) return;

  // Auto-trigger Main Story chapter dialogue immediately once all chapter objectives are met!
  if (!world.mainStoryCompleted && evaluateChapterObjectives(world).allDone) {
    claimCurrentChapter(world);
    return;
  }

  const dt = Math.min(rawDt, 0.05) * world.speedMultiplier;
  const charDef = getCharacterDef(world.characterId);
  const isPrep = world.phase === 'PREP';
  const isPlaying = world.phase === 'PLAYING';
  const isClosing = world.phase === 'CLOSING';

  // Tick building & logistics engine (real-time power/water fees, broth prep queue, dynamic guest walkers, stall chefs, hot kitchen, auto carts)
  tickBuildingSystem(world, dt);

  if (isPlaying) {
    world.dayTime += dt;

    const progress = world.dayTime / world.dayDuration;
    const isRush = (progress > 0.14 && progress < 0.34) || (progress > 0.58 && progress < 0.85);
    if (isRush && !world.rushHourActive) {
      world.rushHourActive = true;
      sound.playRushWarning();
      addAlert(world, '用餐高峰期到来！客流加快，注意补菜、上锅与收桌卫生。', 'warning');
    } else if (!isRush && world.rushHourActive) {
      world.rushHourActive = false;
    }

    if (world.dayTime >= world.dayDuration) {
      enterClosingPhase(world);
      return;
    }

    // 0. In-service unexpected incidents & branching side-quests! (Disabled once ending reached)
    if (
      !world.mainStoryCompleted &&
      progress >= 0.24 &&
      progress <= 0.8 &&
      world.incidentsTriggeredToday < 1 &&
      !world.pendingStoryModal
    ) {
      world.incidentCooldown -= dt;
      if (world.incidentCooldown <= 0) {
        const incident = pickServiceIncident(world);
        if (incident) {
          world.incidentsTriggeredToday += 1;
          world.pendingStoryModal = incident;
          sound.playSpecialArrival();
          addAlert(world, `【营业突发事件】${incident.headline}`, 'warning');
          return;
        }
        world.incidentCooldown = 24;
      }
    }

    // 1. Hidden special customer organic discovery & arrival (Disabled once ending reached)
    if (!world.mainStoryCompleted) {
      world.specialVisitCooldown -= dt;
    }
    if (
      !world.mainStoryCompleted &&
      world.specialVisitCooldown <= 0 &&
      world.queue.length < 5 &&
      progress < 0.82 &&
      !hasActiveSpecialCustomer(world)
    ) {
      const storyId = pickEligibleSpecialStory(world);
      if (storyId) {
        const def = getSpecialStoryDef(storyId);
        const prog = world.specialStories[storyId];
        const firstDiscovery = !prog.discovered;
        prog.discovered = true;

        const party = createSpecialCustomerParty(world, storyId);
        const entrance = getFrontHallEntranceLayout(world.shopLevel);
        const slotPos = entrance.getQueueSlotPos(world.queue.length);
        world.queue.push({
          id: party.id,
          party,
          x: slotPos.x,
          y: slotPos.y,
          waitTime: 0,
        });
        repositionQueue(world);
        world.specialVisitCooldown = Math.max(20, 30 - world.mainChapter * 2);
        sound.playSpecialArrival();
        addFloatingText(
          world,
          entrance.reception.x + 12,
          entrance.reception.y - 34,
          firstDiscovery ? `发现奇遇食客「${def.customerName}」！` : `熟客「${def.customerName}」再度登门！`,
          def.color,
          15
        );
        addAlert(
          world,
          firstDiscovery
            ? `【发现新奇遇】气度不凡的食客「${def.customerName}（${def.roleTitle}）」来到门口排队！已自动记录至「剧情」见闻录，妥善接待以探寻隐秘机缘。`
            : `奇遇食客「${def.customerName}（${def.roleTitle}）」再次来到门口排队！请务必优质接待。`,
          'success'
        );
      } else {
        world.specialVisitCooldown = 16;
      }
    }

    // 2. Spawn regular / VIP / Super customers (affected by Season, Ticket Filter, Weather/Holiday/Marketing/Rivals!)
    const shopCfg = getShopConfig(world.shopLevel);
    const seasonDef = getSeasonDef(world.season);
    const filterPreview = getTicketFilterPreview(world);
    const tycoonTickMods = evaluateTycoonModifiers(world);
    const repFactor = 0.55 + (world.reputation / 100) * 0.85;
    const rushFactor = world.rushHourActive ? 1.45 : 1.0;
    const tableFactor = 0.8 + Math.min(3.8, (world.tableLimit / 12) * 0.9);
    const baseInterval =
      8.4 /
      (shopCfg.customerRate *
        seasonDef.customerRateMult *
        filterPreview.demandMultiplier *
        tycoonTickMods.customerRateMult *
        repFactor *
        rushFactor *
        tableFactor);

    const maxQueueLen = world.tableLimit >= 24 ? 8 : 6;
    world.spawnTimer -= dt;
    if (world.spawnTimer <= 0 && world.queue.length < maxQueueLen && progress < 0.92) {
      const party = createCustomerParty(world);
      const entrance = getFrontHallEntranceLayout(world.shopLevel);
      const slotPos = entrance.getQueueSlotPos(world.queue.length);
      world.queue.push({
        id: party.id,
        party,
        x: slotPos.x,
        y: slotPos.y,
        waitTime: 0,
      });
      repositionQueue(world);
      if (party.isSuperCustomer) {
        addAlert(world, '「船王家族超VIP团」大驾光临！接待妥当将获超高消费与打赏！', 'success');
      }
      const minInterval = world.tableLimit >= 36 ? 0.75 : world.tableLimit >= 24 ? 1.05 : world.tableLimit >= 12 ? 1.55 : 2.1;
      world.spawnTimer = Math.max(minInterval, baseInterval * (0.8 + Math.random() * 0.4));
    }

    // 3. Update queue patience (with early-game pacing curve & Days 1-2 newbie strike protection)
    const earlyPace = world.day <= 3 ? 0.72 : world.day <= 5 ? 0.85 : 1.0;
    const isNewbieProtection = world.day <= 2;
    const tickPolicy = evaluatePolicyBonuses(world);
    const hostDecayReduction = Math.min(
      0.8,
      getBestStaffBonus(world, 'HOST') +
        charDef.bonuses.patienceDecayReduction +
        tickPolicy.patienceDecayReduction
    );
    for (let i = world.queue.length - 1; i >= 0; i--) {
      const q = world.queue[i];
      q.waitTime += dt;
      const baseDecay = (q.party.specialStoryId ? 2.15 : q.party.isVip ? 2.85 : 2.25) * earlyPace;
      const decayRate = baseDecay * (1 - hostDecayReduction) * tycoonTickMods.patienceMult;
      q.party.patience -= decayRate * dt;

      if (q.party.patience <= 0) {
        world.queue.splice(i, 1);
        repositionQueue(world);
        world.todayStats.walkouts += 1;
        world.totalWalkouts += 1;
        const repLoss = q.party.specialStoryId ? 6 : q.party.isVip ? 5 : 3;
        changeReputation(world, -repLoss);
        sound.playWalkout();
        spawnParticles(world, q.x, q.y, 'ANGRY', 6);
        const label = q.party.displayName ? `「${q.party.displayName}」失望离开` : '排队久等离开';
        addFloatingText(world, q.x + 12, q.y - 16, `${label}！口碑-${repLoss}`, '#EF4444', 13);
        addAlert(
          world,
          `${q.party.displayName || (q.party.isVip ? 'VIP贵宾' : '顾客')}因排队过久离场，口碑 -${repLoss}。`,
          'penalty'
        );
        if (world.totalWalkouts % 4 === 0) {
          if (isNewbieProtection) {
            addAlert(world, '【新店扶持期】前两日开业磨合免记违规，请尽快安排迎宾带位！', 'warning');
            checkGameOver(world);
          } else {
            addPenaltyStrike(world, 1, '顾客流失/逃单累计达 4 次，引发消协集中投诉');
          }
        } else {
          checkGameOver(world);
        }
      }
    }
  }

  // 4. Update tables (during PLAYING & CLOSING; during PREP tables don't decay hygiene)
  const earlyPaceNow = world.day <= 3 ? 0.72 : world.day <= 5 ? 0.85 : 1.0;
  const isNewbieProtectionNow = world.day <= 2;
  const policyBonusesNow = evaluatePolicyBonuses(world);
  if (!isPrep) {
    const busserMitigation = Math.min(
      0.78,
      getMaxStaffTierForRole(world, 'BUSSER') * 0.12 +
        world.hygieneDecayPerk +
        policyBonusesNow.hygieneDecayReduction
    );
    let dirtyCount = 0;

    for (const table of world.tables) {
      if (table.status === 'LOCKED') continue;
      table.boilPhase += dt * 5;

      if (
        (table.status === 'ORDERING_BROTH' ||
          table.status === 'PREPPING_BROTH' ||
          table.status === 'WAITING_BROTH') &&
        table.customer
      ) {
        const tycoonPatienceMult = evaluateTycoonModifiers(world).patienceMult;
        const stageFactor =
          table.status === 'PREPPING_BROTH' ? 0.35 : table.status === 'ORDERING_BROTH' ? 0.82 : 1.0;
        const waitDecay =
          (table.customer.isVip ? 2.95 : 2.45) *
          stageFactor *
          earlyPaceNow *
          (1 - Math.min(0.65, charDef.bonuses.patienceDecayReduction + policyBonusesNow.patienceDecayReduction)) *
          tycoonPatienceMult *
          (isClosing ? 0.5 : 1);
        table.customer.patience -= waitDecay * dt;
        if (table.customer.patience <= 0) {
          const cust = table.customer;
          const repLoss = cust.specialStoryId ? 8 : cust.isVip ? 7 : 5;
          spawnExitingGuestWalker(world, table, cust, {
            text: `等太久走了！口碑-${repLoss}`,
            color: '#EF4444',
            repDelta: -repLoss,
          });
          table.customer = null;
          table.status = 'DIRTY';
          table.dirtyTime = 0;
          table.reservedByStaffId = null;
          world.todayStats.walkouts += 1;
          world.totalWalkouts += 1;
          changeReputation(world, -repLoss);
          sound.playWalkout();
          spawnParticles(world, table.x, table.y, 'ANGRY', 7);
          addFloatingText(world, table.x, table.y - 26, `久等未上锅离开！口碑-${repLoss}`, '#EF4444', 13);
          addAlert(
            world,
            `${table.id + 1}号桌（${cust.displayName || '顾客'}）久等锅底离席，口碑 -${repLoss}。`,
            'penalty'
          );
          if (world.totalWalkouts % 4 === 0) {
            if (isNewbieProtectionNow) {
              addAlert(world, '【新店扶持期】前两周开业磨合免记违规，落座后请尽快点单并端上锅底！', 'warning');
              checkGameOver(world);
            } else {
              addPenaltyStrike(world, 1, '顾客流失/逃单累计达 4 次，引发严重服务投诉');
            }
          } else {
            checkGameOver(world);
          }
        }
      } else if (table.status === 'DINING' && table.customer) {
        const cust = table.customer;
        const closingPace = isClosing ? 1.35 : 1.0;
        const speedBoost = (1 + table.brothBonus * 0.45 + charDef.bonuses.dineSpeedBonus) * closingPace;
        cust.dineProgress += (100 / 18) * speedBoost * dt;

        // Customer dining self-talk & Special NPC favorite dish/broth chatter!
        if (cust.speechTimer && cust.speechTimer > 0) {
          cust.speechTimer -= dt;
          if (cust.speechTimer <= 0) {
            cust.speechText = null;
            cust.speechTimer = 0;
          }
        } else {
          if (cust.speechCooldown === undefined) {
            cust.speechCooldown = cust.specialStoryId
              ? 1.2 + Math.random() * 1.4
              : 2.2 + Math.random() * 4.5;
          } else {
            cust.speechCooldown -= dt;
          }
          if (cust.speechCooldown <= 0) {
            const activeBubbles = world.tables.filter(
              (t) => t.status === 'DINING' && t.customer?.speechText
            ).length;
            if (cust.specialStoryId || activeBubbles < 3) {
              cust.speechText = pickCustomerSpeech(world, cust);
              cust.speechTimer = cust.specialStoryId ? 5.2 : 4.2;
              cust.speechCooldown = cust.specialStoryId
                ? 5.5 + Math.random() * 2.5
                : 8.5 + Math.random() * 5.0;
            } else {
              cust.speechCooldown = 2.5 + Math.random() * 2.0;
            }
          }
        }

        if (Math.random() < dt * 2.4) {
          spawnParticles(world, table.x, table.y - 8, 'STEAM', 1);
        }

        const hasBuiltStalls = Boolean(world.build?.frontStalls.some((s) => Boolean(s.zoneId)));
        if (!hasBuiltStalls) {
          // Dish & fixture consumption is physically driven by walking guests (tickGuestWalkers: Sterilizer -> Sauce -> Stall)!
          cust.nextGrabTimer = Math.max(0, cust.nextGrabTimer - dt);
        }

        if (cust.dineProgress >= 100) {
          settleCustomerBill(world, table);
        }
      } else if (table.status === 'DIRTY') {
        dirtyCount += 1;
        table.dirtyTime += dt;
        if (table.dirtyTime > 7.5) {
          const closingRelief = isClosing ? 0.2 : 1.0;
          world.hygiene = Math.max(
            0,
            world.hygiene - 0.42 * earlyPaceNow * (1 - busserMitigation) * closingRelief * dt
          );
          if (Math.random() < dt * 2.2) {
            spawnParticles(world, table.x, table.y - 8, 'FLY', 1);
          }
        }
      }
    }

    // 5. Dirty sink overflow hygiene drain (only during PLAYING)
    if (isPlaying) {
      if (world.dirtyDishes >= Math.ceil(world.dishwareMax * 0.75)) {
        world.hygiene = Math.max(
          0,
          world.hygiene - 0.32 * earlyPaceNow * (1 - world.hygieneDecayPerk) * dt
        );
        if (Math.random() < dt * 1.8) {
          spawnParticles(world, 221, 112, 'FLY', 1);
        }
      } else if (dirtyCount === 0 && world.dirtyDishes <= 1 && world.hygiene < 100) {
        world.hygiene = Math.min(100, world.hygiene + 0.42 * dt);
      }

      // 5b. Backstage facility meters: Restroom Cleanliness (seafood handwashing!) & Equipment Health
      const activeDiners = world.tables.filter((t) => t.status === 'DINING').length;
      const techBonus = getBestStaffBonus(world, 'TECHNICIAN');
      const busserRestroomHelp = getMaxStaffTierForRole(world, 'BUSSER') * 0.25;
      const liveMasterOxy = getMaxStaffTierForRole(world, 'LIVE_MASTER') * 0.6;

      world.restroomCleanliness = Math.max(
        0,
        Math.min(
          100,
          world.restroomCleanliness -
            (0.05 + activeDiners * 0.09) * earlyPaceNow * dt +
            (techBonus * 0.45 + busserRestroomHelp) * dt
        )
      );
      world.equipmentHealth = Math.max(
        0,
        Math.min(100, world.equipmentHealth - 0.09 * earlyPaceNow * dt + techBonus * 0.65 * dt)
      );
      world.oxygenLevel = Math.max(
        20,
        Math.min(100, world.oxygenLevel - 0.07 * earlyPaceNow * dt + (techBonus * 0.4 + liveMasterOxy) * dt)
      );

      if (world.restroomCleanliness < 30) {
        world.hygiene = Math.max(0, world.hygiene - 0.16 * earlyPaceNow * dt);
      }

      // 6. Health inspection penalty (only during open business hours)
      world.hygieneInspectionCooldown = Math.max(0, world.hygieneInspectionCooldown - dt);
      if (world.hygiene < 35 && world.hygieneInspectionCooldown <= 0) {
        const fine = world.day <= 3 ? 80 : 80 + world.shopLevel * 70;
        world.cash -= fine;
        world.todayStats.penaltyFines += fine;
        world.totalPenaltyFines += fine;
        world.todayStats.healthInspectionsFailed += 1;
        changeReputation(world, -6);
        world.hygiene = 60;
        world.hygieneInspectionCooldown = 38;

        sound.playInspectionAlarm();
        addFloatingText(world, CANVAS_WIDTH / 2, 168, `食安突击整改罚款 -¥${fine} · 口碑-6`, '#EF4444', 17);
        if (isNewbieProtectionNow) {
          addAlert(
            world,
            `卫生低于 35 触发食安巡查！罚款 ¥${fine}、口碑 -6（新店前两日首次仅书面整改，免记违规）。请及时收桌洗碗！`,
            'penalty'
          );
          checkGameOver(world);
        } else {
          addAlert(
            world,
            `卫生不达标（低于 35）触发食安突击检查！罚款 ¥${fine}，口碑 -6，记 1 次违规。请及时清理餐桌、洗碗与洗手间。`,
            'penalty'
          );
          addPenaltyStrike(world, 1, '食品安全突击检查不合格');
        }
      }
    }
  }

  // 7. Update Buffet flash timers
  for (const slot of world.buffetSlots) {
    if (slot.lastGrabFlash > 0) {
      slot.lastGrabFlash = Math.max(0, slot.lastGrabFlash - dt);
    }
  }

  // 8. Update Player task execution (with collider penetration detection & temporary ghost mode lifecycle)
  if (world.activeScene === 'DINING_HALL') {
    updatePlayerGhostMode(world, dt);

    if (world.player.y >= 24 && (world.player.ghostModeTimer ?? 0) <= 0) {
      const hallColliders = getFrontHallColliders(world);
      const pen = detectColliderPenetration(
        world.player.x,
        world.player.y,
        hallColliders,
        PLAYER_STEP_RADIUS - 0.5
      );
      if (pen.penetrating) {
        const nextStep = world.player.taskQueue[0];
        const escaped = findNearestWalkableIn3x3(
          world,
          world.player.x,
          world.player.y,
          hallColliders,
          PATH_GRID_CELL,
          PLAYER_STEP_RADIUS,
          nextStep?.targetX,
          nextStep?.targetY
        );
        if (escaped.found) {
          world.player.x = escaped.x;
          world.player.y = escaped.y;
        } else {
          world.player.stationStuckTime = (world.player.stationStuckTime ?? 0) + dt;
          if (world.player.stationStuckTime >= GHOST_STUCK_TRIGGER_SECONDS) {
            triggerPlayerGhostMode(world);
          }
        }
      }
    }
  }

  if ((world.player.manualMoveTimer ?? 0) > 0) {
    world.player.manualMoveTimer = Math.max(0, (world.player.manualMoveTimer ?? 0) - dt);
  }

  const speedMult = 1 + policyBonusesNow.speedBonus;
  if (world.player.taskQueue.length > 0) {
    const pAdapter = {
      isPlayer: true,
      x: world.player.x,
      y: world.player.y,
      speed: world.player.speed * speedMult,
      workSpeed: 1.35 * charDef.bonuses.playerWorkSpeedMult * speedMult,
      carrying: world.player.carrying,
      carryAmount: world.player.carryAmount,
      carryBrothId: world.player.carryBrothId,
      taskQueue: world.player.taskQueue,
      activeTaskLabel: world.player.activeTaskLabel,
      walkCycle: world.player.walkCycle,
      facing: world.player.facing,
    };
    advanceActorTasks(world, dt, pAdapter);
    world.player.x = pAdapter.x;
    world.player.y = pAdapter.y;
    world.player.carrying = pAdapter.carrying;
    world.player.carryAmount = pAdapter.carryAmount;
    world.player.carryBrothId = pAdapter.carryBrothId;
    world.player.taskQueue = pAdapter.taskQueue;
    world.player.walkCycle = pAdapter.walkCycle;
    world.player.facing = pAdapter.facing;
    if (world.player.taskQueue.length === 0) {
      world.player.activeTaskLabel =
        world.player.carrying === 'NONE'
          ? isPrep
            ? '筹备待命中 · 摆台备菜后点击正式开店'
            : isClosing
            ? '闭店收尾中 · 清理余桌并洗净餐具'
            : '待命中 · 点击工位/餐桌或使用方向键'
          : `手持物品中 · 点击目标工位交付`;
    }
  }

  // 9. Update Staff Resting / Morale Recovery & AI movement
  updateStaffRestingBehavior(world, dt);
  assignStaffTasks(world, dt);
  for (const s of world.staff) {
    if (s.isResting) continue;
    const sAdapter = {
      isPlayer: false,
      staff: s,
      x: s.x,
      y: s.y,
      speed: s.moveSpeed * speedMult,
      workSpeed: s.workSpeed * speedMult,
      carrying: s.carrying,
      carryAmount: s.carryAmount,
      carryBrothId: s.carryBrothId,
      taskQueue: s.taskQueue,
      activeTaskLabel: s.activeTaskLabel,
      walkCycle: s.walkCycle,
      facing: s.facing,
    };
    advanceActorTasks(world, dt, sAdapter);
    s.x = sAdapter.x;
    s.y = sAdapter.y;
    s.carrying = sAdapter.carrying;
    s.carryAmount = sAdapter.carryAmount;
    s.carryBrothId = sAdapter.carryBrothId;
    s.taskQueue = sAdapter.taskQueue;
    s.walkCycle = sAdapter.walkCycle;
    s.facing = sAdapter.facing;
  }

  // 10. Manual closing settlement only (no auto-settle when clean!)
  if (isPlaying) {
    for (const s of world.staff) {
      if (s.isResting) continue;
      s.fatigue = Math.min(100, s.fatigue + 0.24 * dt);
      if (s.fatigue >= 45) {
        s.morale = Math.max(28, s.morale - 0.35 * dt);
      }
    }
  }

  // 11. Update Floating Texts & Particles
  for (let i = world.floatingTexts.length - 1; i >= 0; i--) {
    const ft = world.floatingTexts[i];
    ft.life -= rawDt;
    ft.y -= 26 * rawDt;
    if (ft.life <= 0) world.floatingTexts.splice(i, 1);
  }

  for (let i = world.particles.length - 1; i >= 0; i--) {
    const pt = world.particles[i];
    pt.life -= rawDt;
    pt.x += pt.vx * rawDt;
    pt.y += pt.vy * rawDt;
    if (pt.kind === 'FLY') {
      pt.vx += (Math.random() - 0.5) * 140 * rawDt;
      pt.vy += (Math.random() - 0.5) * 140 * rawDt;
    }
    if (pt.life <= 0) world.particles.splice(i, 1);
  }

  // 12. Update dynamic Four-Season visual layers (sakura petals, summer heatwave distortion, autumn leaves, winter snow)
  updateSeasonalVisuals(world, rawDt);
}

function getManagerWashroomPoint(world: GameWorld) {
  return getBackstageRoomWorldPoint(world, ['dish_washroom'], FRONT_BACK_ARCHWAYS[0].x, -120);
}

function getManagerWarehousePoint(world: GameWorld) {
  return getBackstageRoomWorldPoint(
    world,
    ['warehouse_live', 'warehouse_ambient', 'warehouse_basic'],
    FRONT_BACK_ARCHWAYS[2].x,
    -120
  );
}

function prependDropIfNeeded(
  world: GameWorld,
  neededCarry: GameWorld['player']['carrying']
): { steps: TaskStep[]; endX: number; endY: number } {
  const cur = world.player.carrying;
  if (cur === 'NONE' || cur === neededCarry) {
    return { steps: [], endX: world.player.x, endY: world.player.y };
  }
  if (cur === 'DIRTY_DISHES') {
    const washPt = getManagerWashroomPoint(world);
    const steps = buildCrossSceneSteps(
      world.player.x,
      world.player.y,
      washPt.x,
      washPt.y,
      {
        type: 'DROP_DIRTY',
        targetX: washPt.x,
        targetY: washPt.y,
        duration: 0.25,
      },
      washPt.doorX
    );
    return { steps, endX: washPt.x, endY: washPt.y };
  }
  if (cur === 'CLEAN_TABLEWARE') {
    world.cleanDishes = Math.min(Math.max(world.dishwareMax, 40), world.cleanDishes + world.player.carryAmount);
  }
  world.player.carrying = 'NONE';
  world.player.carryAmount = 0;
  world.player.carryBrothId = null;
  return { steps: [], endX: world.player.x, endY: world.player.y };
}

/**
 * Walks the Manager directly into the built backstage dish_washroom to drop carried dirty dishes and wash dishes!
 */
export function sendManagerToWashDishes(world: GameWorld): boolean {
  if (!isActivePlayPhase(world.phase) || world.pendingStoryModal) return false;
  const washPt = getManagerWashroomPoint(world);
  if (!washPt.built) {
    addFloatingText(world, world.player.x, world.player.y - 24, '后场尚未建造「餐具洗消间」！', '#F87171', 12);
    return false;
  }
  if (world.activeScene === 'BACKSTAGE') {
    world.player.x = world.backstagePlayer.x;
    world.player.y = world.backstagePlayer.y + BACKSTAGE_WORLD_OFFSET_Y;
    world.activeScene = 'DINING_HALL';
    world.backstagePlayer.targetX = null;
    world.backstagePlayer.targetY = null;
  }
  const p = world.player;
  p.substitutingStallPadId = null;
  const carryingDirty = p.carrying === 'DIRTY_DISHES' ? p.carryAmount : 0;
  const totalDirty = world.dirtyDishes + carryingDirty;
  if (totalDirty <= 0) {
    addFloatingText(world, washPt.x, washPt.y - 24, '洗消间暂无脏餐具需要清洗', '#34D399', 12);
    return false;
  }

  const steps: TaskStep[] = [];
  if (carryingDirty > 0) {
    steps.push(
      ...buildCrossSceneSteps(
        p.x,
        p.y,
        washPt.x,
        washPt.y,
        {
          type: 'DROP_DIRTY',
          targetX: washPt.x,
          targetY: washPt.y,
          duration: 0.25,
        },
        washPt.doorX
      )
    );
  }
  const batches = Math.max(1, Math.min(6, Math.ceil(totalDirty / 2)));
  for (let i = 0; i < batches; i++) {
    const washStep: TaskStep = {
      type: 'WASH_DISHES',
      targetX: washPt.x,
      targetY: washPt.y,
      duration: 0.72,
    };
    if (i === 0 && steps.length === 0) {
      steps.push(...buildCrossSceneSteps(p.x, p.y, washPt.x, washPt.y, washStep, washPt.doorX));
    } else {
      steps.push(washStep);
    }
  }
  p.taskQueue = steps;
  p.activeTaskLabel = '前往后场洗消间洗碗';
  sound.playClick();
  return true;
}

function hitBox(px: number, py: number, cx: number, cy: number, w: number, h: number): boolean {
  return px >= cx - w / 2 && px <= cx + w / 2 && py >= cy - h / 2 && py <= cy + h / 2;
}

export function handleCanvasClick(
  world: GameWorld,
  x: number,
  y: number
): 'OPEN_ZONE_CONFIG' | void {
  if (!isActivePlayPhase(world.phase) || world.pendingStoryModal) return;
  const p = world.player;
  p.substitutingStallPadId = null;

  // During PREP (开店前) or CLOSING (闭店时), clicking any staff member starts a conversation (disabled post-ending!)
  if (!world.mainStoryCompleted && (world.phase === 'PREP' || world.phase === 'CLOSING')) {
    const clickedStaff = [...world.staff]
      .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))
      .find((s) => Math.hypot(s.x - x, s.y - y) <= 28);
    if (clickedStaff) {
      talkToStaffMember(world, clickedStaff);
      return;
    }
  }

  // Front-hall clicks stay in front hall; backstage clicks (pt.y < -12) are routed by App.tsx directly to walkPlayerToBackstage.

  const entrance = getFrontHallEntranceLayout(world.shopLevel);
  const clickedOutdoorVeranda =
    x >= entrance.veranda.x - 10 &&
    x <= entrance.veranda.x + entrance.veranda.w + 14 &&
    y >= entrance.veranda.y - 14 &&
    y <= entrance.veranda.y + entrance.veranda.h + 18;
  const clickedQueuedGuest = world.queue.some((q) => Math.hypot(q.x - x, q.y - y) <= 28);

  if (
    hitBox(x, y, entrance.reception.x, entrance.reception.y, entrance.reception.w + 26, entrance.reception.h + 26) ||
    clickedOutdoorVeranda ||
    clickedQueuedGuest
  ) {
    if (world.phase === 'PREP') {
      addFloatingText(world, entrance.reception.x, entrance.reception.y - 24, '筹备阶段未开门，点击「正式开店」迎客', '#F1BE51', 12);
      return;
    }
    if (world.phase === 'CLOSING') {
      addFloatingText(world, entrance.reception.x, entrance.reception.y - 24, '已打烊停止迎客，请先完成收尾清理', '#FBBF24', 12);
      return;
    }
    if (world.queue.length === 0) {
      addFloatingText(world, entrance.reception.x, entrance.reception.y - 24, '当前暂无排队顾客', '#94A3B8', 12);
      return;
    }
    const ready = world.tables.find((t) => t.status === 'READY');
    if (!ready) {
      addFloatingText(world, entrance.reception.x, entrance.reception.y - 24, '请先摆餐具准备空桌！', '#F59E0B', 13);
      return;
    }
    const pre = prependDropIfNeeded(world, 'NONE');
    p.taskQueue = [
      ...pre.steps,
      ...buildCrossSceneSteps(pre.endX, pre.endY, entrance.receptionStand.x, entrance.receptionStand.y, {
        type: 'WELCOME_GUEST',
        targetX: entrance.receptionStand.x,
        targetY: entrance.receptionStand.y,
        targetId: ready.id,
        duration: 0.45,
      }),
    ];
    p.activeTaskLabel = '前往迎宾带位';
    sound.playClick();
    return;
  }

  // Front hall has no fixed top broth counter; broth prep & serving are triggered via tables / backstage pass.

  // Click on Free-Placed Front Fixtures (消毒柜 / 小料台 / 锅底台)
  const build = ensureBuildState(world);
  for (const fx of build.frontFixtures) {
    if (hitBox(x, y, fx.x, fx.y, 64, 52)) {
      if (fx.kind === 'STERILIZER') {
        if (fx.stock >= fx.maxStock) {
          addFloatingText(world, fx.x, fx.y - 24, `消毒柜餐具充足 (${fx.stock}/${fx.maxStock})`, '#34D399', 12);
          return;
        }
        const washPt = getManagerWashroomPoint(world);
        if (!washPt.built) {
          addFloatingText(world, fx.x, fx.y - 24, '后场尚未建造「餐具洗消间」！', '#F87171', 12);
          return;
        }
        if (world.cleanDishes <= 0 && world.dirtyDishes <= 0 && p.carrying !== 'CLEAN_TABLEWARE') {
          addFloatingText(world, fx.x, fx.y - 24, '后场洗消间暂无餐具可取！', '#F59E0B', 12);
          return;
        }
        const pre = prependDropIfNeeded(world, 'CLEAN_TABLEWARE');
        const steps: TaskStep[] = [...pre.steps];
        let curX = pre.endX;
        let curY = pre.endY;
        if (p.carrying !== 'CLEAN_TABLEWARE') {
          if (world.cleanDishes <= 0 && world.dirtyDishes > 0) {
            steps.push(
              ...buildCrossSceneSteps(
                curX,
                curY,
                washPt.x,
                washPt.y,
                {
                  type: 'WASH_DISHES',
                  targetX: washPt.x,
                  targetY: washPt.y,
                  duration: 0.72,
                },
                washPt.doorX
              )
            );
            curX = washPt.x;
            curY = washPt.y;
          }
          steps.push(
            ...buildCrossSceneSteps(
              curX,
              curY,
              washPt.x,
              washPt.y,
              {
                type: 'PICKUP_CLEAN_DISH',
                targetX: washPt.x,
                targetY: washPt.y,
                duration: 0.35,
              },
              washPt.doorX
            )
          );
          curX = washPt.x;
          curY = washPt.y;
        }
        steps.push(
          ...buildCrossSceneSteps(curX, curY, fx.x, fx.y + 30, {
            type: 'REFILL_STERILIZER',
            targetX: fx.x,
            targetY: fx.y + 30,
            targetId: fx.id,
            duration: 0.4,
          })
        );
        p.taskQueue = steps;
        p.activeTaskLabel =
          world.cleanDishes <= 0 && world.dirtyDishes > 0
            ? '去后场洗消间洗碗并取碗补消毒柜'
            : '去后场洗消间取净碗补消毒柜';
        sound.playClick();
        return;
      } else if (fx.kind === 'BROTH_COUNTER') {
        const preppingTable = world.tables.find((t) => t.status === 'PREPPING_BROTH' && t.customer);
        const waitingTable = world.tables.find((t) => t.status === 'WAITING_BROTH' && t.customer);
        if (preppingTable && preppingTable.customer) {
          if (fx.stock <= 0) {
            const rawAvail = build.rawMaterials.seasoning ?? 0;
            if (rawAvail <= 0) {
              addFloatingText(world, fx.x, fx.y - 24, '锅底台与仓库均缺少锅底调料，请去办公室采购！', '#F87171', 12);
              return;
            }
            const whPt = getManagerWarehousePoint(world);
            const pre = prependDropIfNeeded(world, 'RAW_MATERIAL');
            p.taskQueue = [
              ...pre.steps,
              ...buildCrossSceneSteps(
                pre.endX,
                pre.endY,
                whPt.x,
                whPt.y,
                {
                  type: 'LOAD_RAW_FROM_WAREHOUSE',
                  targetX: whPt.x,
                  targetY: whPt.y,
                  duration: 0.35,
                },
                whPt.doorX
              ),
              ...buildCrossSceneSteps(whPt.x, whPt.y, fx.x, fx.y + 30, {
                type: 'REFILL_SEASONING_FIXTURE',
                targetX: fx.x,
                targetY: fx.y + 30,
                targetId: fx.id,
                duration: 0.4,
              }),
            ];
            p.activeTaskLabel = '去后场仓库取料补充锅底台';
            sound.playClick();
            return;
          }
          const pre = prependDropIfNeeded(world, 'NONE');
          p.taskQueue = [
            ...pre.steps,
            ...buildCrossSceneSteps(pre.endX, pre.endY, fx.x, fx.y + 30, {
              type: 'PREP_BROTH_BASE',
              targetX: fx.x,
              targetY: fx.y + 30,
              targetId: preppingTable.id,
              duration: 0.75,
            }),
            {
              type: 'PICKUP_BROTH',
              targetX: fx.x,
              targetY: fx.y + 30,
              brothId: preppingTable.customer.brothId,
              duration: 0.35,
            },
            {
              type: 'SERVE_BROTH',
              targetX: preppingTable.x,
              targetY: preppingTable.y - 42,
              targetId: preppingTable.id,
              duration: 0.35,
            },
          ];
          p.activeTaskLabel = `锅底台配锅→${preppingTable.id + 1}号桌`;
          sound.playClick();
          return;
        }
        if (waitingTable && waitingTable.customer) {
          const pre = prependDropIfNeeded(world, 'BROTH_POT');
          const steps: TaskStep[] = [...pre.steps];
          let curX = pre.endX;
          let curY = pre.endY;
          if (p.carrying !== 'BROTH_POT') {
            steps.push(
              ...buildCrossSceneSteps(curX, curY, fx.x, fx.y + 30, {
                type: 'PICKUP_BROTH',
                targetX: fx.x,
                targetY: fx.y + 30,
                brothId: waitingTable.customer.brothId,
                duration: 0.4,
              })
            );
            curX = fx.x;
            curY = fx.y + 30;
          }
          steps.push(
            ...buildCrossSceneSteps(curX, curY, waitingTable.x, waitingTable.y - 42, {
              type: 'SERVE_BROTH',
              targetX: waitingTable.x,
              targetY: waitingTable.y - 42,
              targetId: waitingTable.id,
              duration: 0.35,
            })
          );
          p.taskQueue = steps;
          p.activeTaskLabel = `从锅底台端锅去 ${waitingTable.id + 1}号桌`;
          sound.playClick();
          return;
        }
        if (fx.stock < fx.maxStock) {
          const rawAvail = build.rawMaterials.seasoning ?? 0;
          if (rawAvail <= 0) {
            addFloatingText(world, fx.x, fx.y - 24, '仓库缺少锅底蘸料原材，请去办公室采买！', '#F87171', 12);
            return;
          }
          const whPt = getManagerWarehousePoint(world);
          const pre = prependDropIfNeeded(world, 'RAW_MATERIAL');
          p.taskQueue = [
            ...pre.steps,
            ...buildCrossSceneSteps(
              pre.endX,
              pre.endY,
              whPt.x,
              whPt.y,
              {
                type: 'LOAD_RAW_FROM_WAREHOUSE',
                targetX: whPt.x,
                targetY: whPt.y,
                duration: 0.35,
              },
              whPt.doorX
            ),
            ...buildCrossSceneSteps(whPt.x, whPt.y, fx.x, fx.y + 30, {
              type: 'REFILL_SEASONING_FIXTURE',
              targetX: fx.x,
              targetY: fx.y + 30,
              targetId: fx.id,
              duration: 0.4,
            }),
          ];
          p.activeTaskLabel = '从后场仓库运锅底调料补锅底台';
          sound.playClick();
          return;
        }
        addFloatingText(world, fx.x, fx.y - 24, `锅底台底料充足 (${fx.stock}/${fx.maxStock})`, '#34D399', 12);
        return;
      } else {
        if (fx.stock >= fx.maxStock) {
          addFloatingText(world, fx.x, fx.y - 24, `小料台蘸料充足 (${fx.stock}/${fx.maxStock})`, '#34D399', 12);
          return;
        }
        const rawAvail = build.rawMaterials.seasoning ?? 0;
        if (rawAvail <= 0) {
          addFloatingText(world, fx.x, fx.y - 24, '仓库缺少锅底蘸料原材，请去办公室采买！', '#F87171', 12);
          return;
        }
        const whPt = getManagerWarehousePoint(world);
        const pre = prependDropIfNeeded(world, 'RAW_MATERIAL');
        p.taskQueue = [
          ...pre.steps,
          ...buildCrossSceneSteps(
            pre.endX,
            pre.endY,
            whPt.x,
            whPt.y,
            {
              type: 'LOAD_RAW_FROM_WAREHOUSE',
              targetX: whPt.x,
              targetY: whPt.y,
              duration: 0.35,
            },
            whPt.doorX
          ),
          ...buildCrossSceneSteps(whPt.x, whPt.y, fx.x, fx.y + 30, {
            type: 'REFILL_SEASONING_FIXTURE',
            targetX: fx.x,
            targetY: fx.y + 30,
            targetId: fx.id,
            duration: 0.4,
          }),
        ];
        p.activeTaskLabel = '从后场仓库运调料补小料台';
        sound.playClick();
        return;
      }
    }
  }

  // Click on Built Front-Hall Stalls
  for (const pad of build.frontStalls) {
    if (!pad.zoneId) continue;
    if (x >= pad.x && x <= pad.x + pad.w && y >= pad.y && y <= pad.y + pad.h) {
      const sDef = STALL_TYPE_DEFS[pad.zoneId];
      const reqTrait = getRequiredTraitForStall(pad.zoneId);
      const hasTrait = (world.player.traits ?? []).includes(reqTrait);

      if (world.phase === 'PLAYING') {
        if (sDef.serviceMode !== 'SELF_SERVE') {
          if (hasTrait) {
            const standPt = getStallChefStandPoint(pad, world.shopLevel);
            const pre = prependDropIfNeeded(world, 'NONE');
            p.taskQueue = [
              ...pre.steps,
              ...buildCrossSceneSteps(pre.endX, pre.endY, standPt.x, standPt.y, {
                type: 'SUBSTITUTE_STALL',
                targetX: standPt.x,
                targetY: standPt.y,
                targetId: pad.padId,
                duration: 0.25,
              }),
            ];
            p.activeTaskLabel = `前往代班·${sDef.shortName}`;
            sound.playClick();
            return;
          } else {
            addFloatingText(
              world,
              pad.x + pad.w * 0.5,
              pad.y - 10,
              `需掌握「${STAFF_SKILL_TRAIT_META[reqTrait].label}」特性方可代班`,
              '#FBBF24',
              12
            );
          }
        }
        const needsDish = pad.dishConfigs.some((d) => d.currentStock < d.targetStock);
        const needsRaw = sDef.serviceMode === 'CHEF_PRODUCE' && pad.rawBuffer < 12;
        if (!needsDish && !needsRaw) {
          if (hasTrait) {
            const standPt = getStallChefStandPoint(pad, world.shopLevel);
            p.taskQueue = buildCrossSceneSteps(p.x, p.y, standPt.x, standPt.y, {
              type: 'SUBSTITUTE_STALL',
              targetX: standPt.x,
              targetY: standPt.y,
              targetId: pad.padId,
              duration: 0.25,
            });
            p.activeTaskLabel = `前往代班·${sDef.shortName}`;
            sound.playClick();
          } else {
            addFloatingText(world, pad.x + pad.w * 0.5, pad.y - 8, `【${sDef.shortName}】台面库存已满`, '#34D399', 12);
          }
          return;
        }
        const rawHave = build.rawMaterials[sDef.rawMaterialId] ?? 0;
        if (rawHave <= 0) {
          sound.playPenalty();
          addFloatingText(world, pad.x + pad.w * 0.5, pad.y - 10, `仓库原料不足！请回办公室采买`, '#F87171', 12);
          return;
        }
        const whPt = getManagerWarehousePoint(world);
        const pre = prependDropIfNeeded(world, 'RAW_MATERIAL');
        p.taskQueue = [
          ...pre.steps,
          ...buildCrossSceneSteps(
            pre.endX,
            pre.endY,
            whPt.x,
            whPt.y,
            {
              type: 'LOAD_RAW_FROM_WAREHOUSE',
              targetX: whPt.x,
              targetY: whPt.y,
              duration: 0.35,
            },
            whPt.doorX
          ),
          ...buildCrossSceneSteps(whPt.x, whPt.y, pad.x + pad.w * 0.5, pad.y + pad.h + 18, {
            type: 'DELIVER_RAW_TO_STALL',
            targetX: pad.x + pad.w * 0.5,
            targetY: pad.y + pad.h + 18,
            targetId: pad.padId,
            duration: 0.45,
          }),
        ];
        p.activeTaskLabel = `去后场仓库补货·${sDef.shortName}`;
        sound.playClick();
        return;
      }

      addFloatingText(
        world,
        pad.x + pad.w * 0.5,
        pad.y - 10,
        `双击【${sDef.shortName}】打开菜品与员工配置`,
        '#FDE047',
        12
      );
      sound.playClick();
      return;
    }
  }

  for (const table of world.tables) {
    if (table.status === 'LOCKED') continue;
    if (hitBox(x, y, table.x, table.y, 128, 86)) {
      if (table.status === 'ORDERING_BROTH' && table.customer) {
        const pre = prependDropIfNeeded(world, 'NONE');
        p.taskQueue = [
          ...pre.steps,
          ...buildCrossSceneSteps(pre.endX, pre.endY, table.x, table.y - 42, {
            type: 'TAKE_BROTH_ORDER',
            targetX: table.x,
            targetY: table.y - 42,
            targetId: table.id,
            duration: 0.35,
          }),
        ];
        p.activeTaskLabel = `前往 ${table.id + 1}号桌记录锅底`;
        sound.playClick();
        return;
      }

      if (table.status === 'PREPPING_BROTH' && table.customer) {
        const brothCounter = build.frontFixtures
          .filter((f) => f.kind === 'BROTH_COUNTER')
          .sort((a, b) => b.stock - a.stock)[0];
        if (!brothCounter) {
          addFloatingText(world, table.x, table.y - 26, '前场未建锅底台，无法配制锅底！', '#F87171', 12);
          return;
        }
        if (brothCounter.stock <= 0) {
          addFloatingText(world, brothCounter.x, brothCounter.y - 24, '锅底台缺底料，请点击锅底台补料！', '#F59E0B', 12);
          return;
        }
        const pre = prependDropIfNeeded(world, 'NONE');
        p.taskQueue = [
          ...pre.steps,
          ...buildCrossSceneSteps(pre.endX, pre.endY, brothCounter.x, brothCounter.y + 30, {
            type: 'PREP_BROTH_BASE',
            targetX: brothCounter.x,
            targetY: brothCounter.y + 30,
            targetId: table.id,
            duration: 0.75,
          }),
          {
            type: 'PICKUP_BROTH',
            targetX: brothCounter.x,
            targetY: brothCounter.y + 30,
            brothId: table.customer.brothId,
            duration: 0.35,
          },
          {
            type: 'SERVE_BROTH',
            targetX: table.x,
            targetY: table.y - 42,
            targetId: table.id,
            duration: 0.35,
          },
        ];
        p.activeTaskLabel = `去锅底台配锅→${table.id + 1}号桌`;
        sound.playClick();
        return;
      }

      if (table.status === 'WAITING_BROTH' && table.customer) {
        const pre = prependDropIfNeeded(world, 'BROTH_POT');
        const steps: TaskStep[] = [...pre.steps];
        let curX = pre.endX;
        let curY = pre.endY;
        if (p.carrying !== 'BROTH_POT') {
          const brothPass = getBrothPassAnchor(world);
          steps.push(
            ...buildCrossSceneSteps(curX, curY, brothPass.x, brothPass.y, {
              type: 'PICKUP_BROTH',
              targetX: brothPass.x,
              targetY: brothPass.y,
              brothId: table.customer.brothId,
              duration: 0.4,
            })
          );
          curX = brothPass.x;
          curY = brothPass.y;
        }
        steps.push(
          ...buildCrossSceneSteps(curX, curY, table.x, table.y - 42, {
            type: 'SERVE_BROTH',
            targetX: table.x,
            targetY: table.y - 42,
            targetId: table.id,
            duration: 0.35,
          })
        );
        p.taskQueue = steps;
        p.activeTaskLabel = `为 ${table.id + 1}号桌上锅底`;
        sound.playClick();
        return;
      }

      if (table.status === 'DIRTY') {
        const washPt = getManagerWashroomPoint(world);
        const pre = prependDropIfNeeded(world, 'NONE');
        p.taskQueue = [
          ...pre.steps,
          ...buildCrossSceneSteps(pre.endX, pre.endY, table.x, table.y - 42, {
            type: 'CLEAR_TABLE',
            targetX: table.x,
            targetY: table.y - 42,
            targetId: table.id,
            duration: 0.65,
          }),
          ...buildCrossSceneSteps(
            table.x,
            table.y - 42,
            washPt.x,
            washPt.y,
            {
              type: 'DROP_DIRTY',
              targetX: washPt.x,
              targetY: washPt.y,
              duration: 0.25,
            },
            washPt.doorX
          ),
        ];
        p.activeTaskLabel = `清理 ${table.id + 1}号桌送后场洗消间`;
        sound.playClick();
        return;
      }

      if (table.status === 'NEEDS_TABLEWARE') {
        if (p.carrying === 'CLEAN_TABLEWARE' && p.carryAmount > 0) {
          p.taskQueue = buildCrossSceneSteps(p.x, p.y, table.x, table.y - 42, {
            type: 'SET_TABLEWARE',
            targetX: table.x,
            targetY: table.y - 42,
            targetId: table.id,
            duration: 0.45,
          });
          p.activeTaskLabel = `为 ${table.id + 1}号桌摆餐具`;
          sound.playClick();
          return;
        }
        const stockedSter = build.frontFixtures
          .filter((f) => f.kind === 'STERILIZER' && f.stock > 0)
          .sort((a, b) => b.stock - a.stock)[0];
        if (stockedSter) {
          const pre = prependDropIfNeeded(world, 'NONE');
          p.taskQueue = [
            ...pre.steps,
            ...buildCrossSceneSteps(pre.endX, pre.endY, stockedSter.x, stockedSter.y + 30, {
              type: 'PICKUP_STERILIZER_DISH',
              targetX: stockedSter.x,
              targetY: stockedSter.y + 30,
              targetId: stockedSter.id,
              duration: 0.35,
            }),
            {
              type: 'SET_TABLEWARE',
              targetX: table.x,
              targetY: table.y - 42,
              targetId: table.id,
              duration: 0.45,
            },
          ];
          p.activeTaskLabel = `从消毒柜取盘摆台 ${table.id + 1}号桌`;
          sound.playClick();
          return;
        }
        // Fallback: if sterilizer is empty, walk directly to backstage dish_washroom to wash (if needed) & pick up clean dishes!
        const washPt = getManagerWashroomPoint(world);
        if (washPt.built && (world.cleanDishes > 0 || world.dirtyDishes > 0)) {
          const pre = prependDropIfNeeded(world, 'CLEAN_TABLEWARE');
          const steps: TaskStep[] = [...pre.steps];
          let curX = pre.endX;
          let curY = pre.endY;
          if (world.cleanDishes <= 0 && world.dirtyDishes > 0) {
            steps.push(
              ...buildCrossSceneSteps(
                curX,
                curY,
                washPt.x,
                washPt.y,
                {
                  type: 'WASH_DISHES',
                  targetX: washPt.x,
                  targetY: washPt.y,
                  duration: 0.72,
                },
                washPt.doorX
              )
            );
            curX = washPt.x;
            curY = washPt.y;
          }
          steps.push(
            ...buildCrossSceneSteps(
              curX,
              curY,
              washPt.x,
              washPt.y,
              {
                type: 'PICKUP_CLEAN_DISH',
                targetX: washPt.x,
                targetY: washPt.y,
                duration: 0.35,
              },
              washPt.doorX
            ),
            ...buildCrossSceneSteps(washPt.x, washPt.y, table.x, table.y - 42, {
              type: 'SET_TABLEWARE',
              targetX: table.x,
              targetY: table.y - 42,
              targetId: table.id,
              duration: 0.45,
            })
          );
          p.taskQueue = steps;
          p.activeTaskLabel = `从后场洗消间取盘摆台 ${table.id + 1}号桌`;
          sound.playClick();
          return;
        }
        addFloatingText(world, table.x, table.y - 26, '消毒柜与洗消间均无净餐具，请先洗碗！', '#F59E0B', 13);
        return;
      }

      if (table.status === 'READY' && world.queue.length > 0) {
        const pre = prependDropIfNeeded(world, 'NONE');
        p.taskQueue = [
          ...pre.steps,
          ...buildCrossSceneSteps(pre.endX, pre.endY, entrance.receptionStand.x, entrance.receptionStand.y, {
            type: 'WELCOME_GUEST',
            targetX: entrance.receptionStand.x,
            targetY: entrance.receptionStand.y,
            targetId: table.id,
            duration: 0.45,
          }),
        ];
        p.activeTaskLabel = `带位至 ${table.id + 1}号桌`;
        sound.playClick();
        return;
      }

      if (table.status === 'DINING') {
        addFloatingText(
          world,
          table.x,
          table.y - 26,
          table.customer?.displayName
            ? `${table.customer.displayName}正在细细品鉴`
            : '顾客正在自行取餐享用火锅',
          '#F7D060',
          12
        );
        return;
      }
    }
  }

  const safePt = pushOutsideColliders(world, x, y, 11);
  p.taskQueue = buildCrossSceneSteps(p.x, p.y, safePt.x, safePt.y, {
    type: 'WALK_TO',
    targetX: safePt.x,
    targetY: safePt.y,
  });
  p.activeTaskLabel = '移动中';
}

export function walkPlayerToBackstage(
  world: GameWorld,
  backstageX: number,
  backstageY: number
) {
  if (!isActivePlayPhase(world.phase) || world.pendingStoryModal) return;
  const p = world.player;
  p.substitutingStallPadId = null;
  const arch = findNearestFrontBackArchway((p.x + backstageX) * 0.5);
  const steps: TaskStep[] = [];
  if (p.y > 42) {
    steps.push({ type: 'WALK_TO', targetX: arch.x, targetY: 28 });
  }
  steps.push({
    type: 'ENTER_BACKSTAGE',
    targetX: arch.x,
    targetY: -10,
    backstageTargetX: backstageX,
    backstageTargetY: backstageY,
  });
  p.taskQueue = steps;
  p.activeTaskLabel = '前往后场...';
  sound.playClick();
}

export function movePlayerByKeys(world: GameWorld, dx: number, dy: number, dt: number) {
  if (!isActivePlayPhase(world.phase) || world.pendingStoryModal) return;
  if (dx === 0 && dy === 0) return;

  const p = world.player;
  p.substitutingStallPadId = null;
  // If manager is currently standing deep inside backstage (y < -14) after finishing a washroom/warehouse task,
  // hand off WASD control at the exact same world coordinates without jumping!
  if (p.y < -14) {
    world.activeScene = 'BACKSTAGE';
    world.backstagePlayer.x = p.x;
    world.backstagePlayer.y = Math.max(24, Math.min(650, p.y - BACKSTAGE_WORLD_OFFSET_Y));
    world.backstagePlayer.targetX = null;
    world.backstagePlayer.targetY = null;
    p.taskQueue = [];
    return;
  }
  const bounds = getFrontHallBounds(world.shopLevel);
  const len = Math.hypot(dx, dy);
  const nx = dx / len;
  const ny = dy / len;
  p.taskQueue = [];

  const stepX = nx * p.speed * dt;
  const stepY = ny * p.speed * dt;
  let wantX = Math.max(FRONT_HALL_MIN_X, Math.min(bounds.width - 24, p.x + stepX));
  let wantY = Math.min(bounds.height - 24, p.y + stepY);

  // Strictly match the open archway interior so brushing past archway edges never pulls or jumps the player
  const inArchwayBand = (xVal: number) =>
    FRONT_BACK_ARCHWAYS.find((a) => Math.abs(xVal - a.x) <= a.halfWidth - 6);

  const curArch = inArchwayBand(p.x);
  if (curArch && (p.y < 26 || inArchwayBand(wantX) === curArch)) {
    // Inside an archway opening: allow walking smoothly north across the threshold with zero X suction
    if (wantY < 26) {
      wantX = Math.max(
        curArch.x - (curArch.halfWidth - 6),
        Math.min(curArch.x + (curArch.halfWidth - 6), wantX)
      );
    }
    wantY = Math.max(-14, wantY);
  } else {
    // Walk freely along the north partition wall (y = 26) with zero magnetic pull into nearby archways
    if (wantY < 26) {
      wantY = 26;
    }
  }

  // Enforce solid collision against tables, occupied buffet zones, reception & kitchen stations,
  // with collider penetration detection and temporary ghost mode (>2s stuck within 2 grids of a station)
  const colliders = getFrontHallColliders(world);
  const prePen = detectColliderPenetration(p.x, p.y, colliders, PLAYER_STEP_RADIUS);
  let ghostActive = (p.ghostModeTimer ?? 0) > 0;
  let resolved = resolveFrontHallStep(
    world,
    p.x,
    p.y,
    wantX,
    wantY,
    Boolean(curArch),
    PLAYER_STEP_RADIUS,
    ghostActive
  );

  if (!ghostActive) {
    const wantDist = Math.hypot(wantX - p.x, wantY - p.y);
    const moved = Math.hypot(resolved.x - p.x, resolved.y - p.y);
    const isStalled =
      (resolved.blocked && wantDist > 0.2 && moved < wantDist * 0.25) ||
      prePen.penetrating ||
      resolved.penetrating;
    const nearStation =
      prePen.penetrating ||
      resolved.penetrating ||
      isWithinTwoGridOfStationCollider(p.x, p.y, colliders, STATION_TWO_GRID_RANGE);

    if (isStalled && nearStation) {
      p.stationStuckTime = (p.stationStuckTime ?? 0) + dt;
      if (p.stationStuckTime >= GHOST_STUCK_TRIGGER_SECONDS) {
        triggerPlayerGhostMode(world);
        ghostActive = true;
        resolved = resolveFrontHallStep(
          world,
          p.x,
          p.y,
          wantX,
          wantY,
          Boolean(curArch),
          PLAYER_STEP_RADIUS,
          true
        );
      }
    } else if (!resolved.blocked && !resolved.penetrating && !prePen.penetrating) {
      p.stationStuckTime = Math.max(0, (p.stationStuckTime ?? 0) - dt * 2);
    }
  }

  p.x = resolved.x;
  p.y = resolved.y;
  p.facing = Math.atan2(ny, nx);
  p.walkCycle += dt * 11;
  p.manualMoveTimer = 0.14;
  p.activeTaskLabel = '手动巡场中 · 按空格交互';

  // Seamless zero-jump handoff into Backstage ONLY when genuinely walking north past the threshold center (wy <= -12)
  if (p.y <= -12 && ny < -0.25 && curArch && Math.abs(p.x - curArch.x) <= curArch.halfWidth - 5) {
    world.activeScene = 'BACKSTAGE';
    world.backstagePlayer.x = p.x;
    world.backstagePlayer.y = p.y - BACKSTAGE_WORLD_OFFSET_Y;
    world.backstagePlayer.targetX = null;
    world.backstagePlayer.targetY = null;
    world.backstagePlayer.pendingInteractScene = null;
    world.backstagePlayer.pendingInteractType = null;
    world.backstagePlayer.pendingFrontHallTarget = null;
    if (world.phase === 'CLOSING' && world.onboardingStep === 7) {
      world.onboardingStep = 8;
    }
  }
}

export function interactNearestStation(world: GameWorld) {
  if (!isActivePlayPhase(world.phase) || world.pendingStoryModal) return;
  const px = world.player.x;
  const py = world.player.y;

  let bestDist = 115;
  let bestTarget: { x: number; y: number } | null = null;

  const entranceRec = getFrontHallEntranceLayout(world.shopLevel).reception;
  const buildNow = ensureBuildState(world);
  const points: Array<{ x: number; y: number }> = [
    { x: entranceRec.x, y: entranceRec.y },
    ...buildNow.frontFixtures.map((fx) => ({ x: fx.x, y: fx.y })),
    ...buildNow.frontStalls
      .filter((s) => s.minShopLevel <= world.shopLevel)
      .map((s) => ({ x: s.x + s.w * 0.5, y: s.y + s.h * 0.5 })),
    ...world.tables.filter((t) => t.status !== 'LOCKED').map((t) => ({ x: t.x, y: t.y })),
  ];

  for (const pt of points) {
    const d = Math.hypot(pt.x - px, pt.y - py);
    if (d < bestDist) {
      bestDist = d;
      bestTarget = pt;
    }
  }

  if (bestTarget) {
    return handleCanvasClick(world, bestTarget.x, bestTarget.y);
  }
}

function ensurePrepPhase(world: GameWorld, actionName: string): boolean {
  if (world.phase !== 'PREP') {
    addAlert(world, `「${actionName}」仅限在开店前准备阶段办理，营业与收尾期间暂不支持即时变动。`, 'warning');
    return false;
  }
  return true;
}

export function hireCandidate(world: GameWorld, candidateId: string): boolean {
  if (!ensurePrepPhase(world, '签约招募员工')) return false;

  const shopCfg = getShopConfig(world.shopLevel);
  const regularStaffCount = world.staff.filter((s) => !s.isSpecial && !s.isPartTime).length;
  const pendingHires = world.pendingOrders.filter((o) => o.type === 'HIRE_STAFF').length;
  const pendingFires = world.pendingOrders.filter((o) => o.type === 'FIRE_STAFF').length;
  const projectedRegular = regularStaffCount + pendingHires - pendingFires;

  if (projectedRegular >= shopCfg.maxStaffCount) {
    addAlert(world, `常规员工编制（含待报到）已达上限 ${shopCfg.maxStaffCount} 人，请先升级店铺！`, 'warning');
    return false;
  }
  const idx = world.candidates.findIndex((c) => c.candidateId === candidateId);
  if (idx === -1) return false;
  const cand = world.candidates[idx];
  if (world.cash < cand.hireCost) {
    addAlert(world, `资金不足，签约 ${cand.name} 需要 ¥${cand.hireCost}。`, 'warning');
    return false;
  }

  world.cash -= cand.hireCost;
  world.candidates.splice(idx, 1);

  const meta = STAFF_ROLE_META[cand.role];
  world.pendingOrders.push({
    id: nextUid('ord'),
    type: 'HIRE_STAFF',
    title: `新员工报到 · ${cand.name}`,
    detail: `${meta.title}（${cand.tier}星）将于下周开店前到岗`,
    daysRemaining: 1,
    totalDays: 1,
    cost: cand.hireCost,
    candidate: cand,
  });

  sound.playHireStamp();
  addAlert(world, `已签约 ${cand.name}（${meta.title}），预计下周开店前正式报到上岗！`, 'success');
  return true;
}

export function promoteStaff(world: GameWorld, staffId: string): boolean {
  if (!ensurePrepPhase(world, '安排员工深造')) return false;

  const s = world.staff.find((st) => st.id === staffId);
  if (!s || s.isSpecial) return false;
  if (world.pendingOrders.some((o) => o.type === 'PROMOTE_STAFF' && o.staffId === staffId)) {
    addAlert(world, `${s.name} 已在晋升深造排期中，明日开店前即可晋升。`, 'info');
    return false;
  }
  if (world.pendingOrders.some((o) => o.type === 'FIRE_STAFF' && o.staffId === staffId)) {
    addAlert(world, `${s.name} 已安排离职，无法预约深造。`, 'warning');
    return false;
  }

  const maxTier = getShopConfig(world.shopLevel).maxStaffTier;
  if (s.tier >= maxTier || s.tier >= 4) {
    addAlert(world, '需先完成店铺等级升级以解锁更高员工品阶。', 'warning');
    return false;
  }
  const nextTier = (s.tier + 1) as StaffTier;
  const upgradeCost = Math.round(180 * nextTier * nextTier * 0.72);
  if (world.cash < upgradeCost) {
    addAlert(world, `资金不足，为 ${s.name} 报名深造需要 ¥${upgradeCost}。`, 'warning');
    return false;
  }
  world.cash -= upgradeCost;

  world.pendingOrders.push({
    id: nextUid('ord'),
    type: 'PROMOTE_STAFF',
    title: `员工深造 · ${s.name}`,
    detail: `晋升至 ${nextTier} 星，下周开店前学成生效`,
    daysRemaining: 1,
    totalDays: 1,
    cost: upgradeCost,
    staffId: s.id,
    targetNumber: nextTier,
  });

  sound.playHireStamp();
  addAlert(world, `已为 ${s.name} 安排 ${nextTier} 星特训深造，下周开店前正式晋升！`, 'success');
  return true;
}

export function fireStaff(world: GameWorld, staffId: string) {
  const idx = world.staff.findIndex((st) => st.id === staffId);
  if (idx === -1) return;
  const s = world.staff[idx];

  // Return any carried tableware safely before dismissing
  if (s.carrying === 'CLEAN_TABLEWARE' && s.carryAmount > 0) {
    world.cleanDishes = Math.min(Math.max(world.dishwareMax, 40), world.cleanDishes + s.carryAmount);
  }
  // Release any table reservations held by this staff member
  for (const t of world.tables) {
    if (t.reservedByStaffId === staffId) {
      t.reservedByStaffId = null;
    }
  }
  // Unassign from any front-hall stall
  if (world.build) {
    for (const stall of world.build.frontStalls) {
      if (stall.assignedStaffIds.includes(staffId)) {
        stall.assignedStaffIds = stall.assignedStaffIds.filter((id) => id !== staffId);
      }
    }
  }
  // Remove any pending orders tied to this staff member
  world.pendingOrders = world.pendingOrders.filter((o) => o.staffId !== staffId);

  // Immediately remove from active staff roster
  world.staff.splice(idx, 1);
  recomputeBuildMetrics(world);
  sound.playClick();
  addAlert(world, `已解雇员工「${s.name}」，其岗位与宿舍床位已立即释放。`, 'info');
}

export function cancelPendingFire(world: GameWorld, staffId: string) {
  if (!ensurePrepPhase(world, '撤销离职安排')) return;
  const idx = world.pendingOrders.findIndex(
    (o) => o.type === 'FIRE_STAFF' && o.staffId === staffId
  );
  if (idx === -1) return;
  const [removed] = world.pendingOrders.splice(idx, 1);
  sound.playClick();
  addAlert(world, `已撤销「${removed.title}」的离职安排。`, 'info');
}

export function unlockSeafoodItem(world: GameWorld, itemId: string): boolean {
  if (!ensurePrepPhase(world, '冷链海鲜订货')) return false;
  if (world.unlockedSeafoodIds.includes(itemId)) return false;
  if (world.pendingOrders.some((o) => o.type === 'UNLOCK_SEAFOOD' && o.targetId === itemId)) {
    return false;
  }
  const def = SEAFOOD_CATALOG.find((s) => s.id === itemId);
  if (!def || def.isSpecialReward) return false;
  if (!world.unlockedZones.includes(def.zone)) {
    const z = getBuffetZoneDef(def.zone);
    addAlert(world, `采购 ${def.name} 需要先扩建「${z.name}」。`, 'warning');
    return false;
  }
  if (world.shopLevel < def.minShopLevel) {
    addAlert(world, `订购 ${def.name} 需要店铺达到 Lv.${def.minShopLevel}。`, 'warning');
    return false;
  }
  if (world.cash < def.unlockCost) {
    addAlert(world, `资金不足，签订 ${def.name} 冷链渠道需要 ¥${def.unlockCost}。`, 'warning');
    return false;
  }
  world.cash -= def.unlockCost;
  world.pendingOrders.push({
    id: nextUid('ord'),
    type: 'UNLOCK_SEAFOOD',
    title: `冷链上新 · ${def.name}`,
    detail: `明日开店前鲜货到店上架（餐位 +¥${def.ticketBonus}）`,
    daysRemaining: 1,
    totalDays: 1,
    cost: def.unlockCost,
    targetId: itemId,
  });
  sound.playHireStamp();
  addAlert(world, `已签约冷链采购「${def.name}」，预计明日开店前到货上架！`, 'success');
  return true;
}

export function unlockBrothItem(world: GameWorld, brothId: string): boolean {
  if (!ensurePrepPhase(world, '秘制锅底研发')) return false;
  if (world.unlockedBrothIds.includes(brothId)) return false;
  if (world.pendingOrders.some((o) => o.type === 'UNLOCK_BROTH' && o.targetId === brothId)) {
    return false;
  }
  const def = BROTH_CATALOG.find((b) => b.id === brothId);
  if (!def) return false;
  if (world.shopLevel < def.minShopLevel) {
    addAlert(world, `研发 ${def.name} 需要店铺达到 Lv.${def.minShopLevel}。`, 'warning');
    return false;
  }
  if (world.cash < def.unlockCost) {
    addAlert(world, `资金不足，研发 ${def.name} 需要 ¥${def.unlockCost}。`, 'warning');
    return false;
  }
  world.cash -= def.unlockCost;
  world.pendingOrders.push({
    id: nextUid('ord'),
    type: 'UNLOCK_BROTH',
    title: `锅底试煮 · ${def.name}`,
    detail: `明日开店前研发完成并加入菜单`,
    daysRemaining: 1,
    totalDays: 1,
    cost: def.unlockCost,
    targetId: brothId,
  });
  sound.playHireStamp();
  addAlert(world, `已启动「${def.name}」慢熬试煮，明日开店前正式上线！`, 'success');
  return true;
}

export function upgradeShopLevel(world: GameWorld): boolean {
  if (!ensurePrepPhase(world, '店铺装潢升级')) return false;
  if (world.shopLevel >= SHOP_LEVEL_CONFIG.length) return false;
  if (world.pendingOrders.some((o) => o.type === 'UPGRADE_SHOP')) {
    addAlert(world, '已有店铺装潢升级正在排期施工中，请耐心等待竣工！', 'info');
    return false;
  }
  const nextCfg = SHOP_LEVEL_CONFIG[world.shopLevel];
  if (world.cash < nextCfg.upgradeCost) {
    addAlert(world, `资金不足，预约升级店铺需要 ¥${nextCfg.upgradeCost}。`, 'warning');
    return false;
  }
  const leadDays = nextCfg.level >= 3 ? 2 : 1;
  world.cash -= nextCfg.upgradeCost;
  world.pendingOrders.push({
    id: nextUid('ord'),
    type: 'UPGRADE_SHOP',
    title: `门店升级 · Lv.${nextCfg.level} ${nextCfg.title}`,
    detail: `装潢施工需 ${leadDays} 周，竣工后开放新编制与更高品阶`,
    daysRemaining: leadDays,
    totalDays: leadDays,
    cost: nextCfg.upgradeCost,
    targetNumber: nextCfg.level,
  });
  sound.playHireStamp();
  addAlert(
    world,
    `已委托施工队升级 Lv.${nextCfg.level}「${nextCfg.title}」，预计 ${leadDays} 周后开店前竣工！`,
    'success'
  );
  return true;
}

export function expandTables(world: GameWorld): boolean {
  if (!ensurePrepPhase(world, '扩建大厅餐桌')) return false;
  if (world.pendingOrders.some((o) => o.type === 'EXPAND_TABLES')) {
    addAlert(world, '大厅餐桌扩建已在夜间施工排期中，明日开店前即可启用！', 'info');
    return false;
  }
  const nextTier = TABLE_EXPANSION_TIERS.find((t) => t.tables > world.tableLimit);
  if (!nextTier) return false;
  if (world.shopLevel < nextTier.minShopLevel) {
    addAlert(world, `扩建至 ${nextTier.tables} 桌需要店铺 Lv.${nextTier.minShopLevel}。`, 'warning');
    return false;
  }
  if (world.cash < nextTier.cost) {
    addAlert(world, `资金不足，扩建餐桌需要 ¥${nextTier.cost}。`, 'warning');
    return false;
  }
  world.cash -= nextTier.cost;
  world.pendingOrders.push({
    id: nextUid('ord'),
    type: 'EXPAND_TABLES',
    title: `扩建餐桌 · ${nextTier.label}`,
    detail: `夜间装台改造，明日开店前开放并附赠 2 套餐具`,
    daysRemaining: 1,
    totalDays: 1,
    cost: nextTier.cost,
    targetNumber: nextTier.tables,
  });
  sound.playHireStamp();
  addAlert(world, `已预约大厅扩建至 ${nextTier.tables} 张餐桌，预计明日开店前竣工！`, 'success');
  return true;
}

export function upgradeDishware(world: GameWorld): boolean {
  if (!ensurePrepPhase(world, '扩容消毒餐具库')) return false;
  if (world.pendingOrders.some((o) => o.type === 'UPGRADE_DISHWARE')) {
    addAlert(world, '消毒餐具库扩容已在配送安装排期中。', 'info');
    return false;
  }
  const nextTier = DISHWARE_UPGRADE_TIERS.find((t) => t.maxDishes > world.dishwareMax);
  if (!nextTier) return false;
  if (world.cash < nextTier.cost) {
    addAlert(world, `资金不足，预约升级餐具库需要 ¥${nextTier.cost}。`, 'warning');
    return false;
  }
  world.cash -= nextTier.cost;
  world.pendingOrders.push({
    id: nextUid('ord'),
    type: 'UPGRADE_DISHWARE',
    title: `设备升级 · ${nextTier.label}`,
    detail: `明日开店前送货安装完毕`,
    daysRemaining: 1,
    totalDays: 1,
    cost: nextTier.cost,
    targetNumber: nextTier.maxDishes,
  });
  sound.playHireStamp();
  addAlert(world, `已订购「${nextTier.label}」，预计明日开店前安装到位！`, 'success');
  return true;
}

export function upgradeBuffetCapacity(world: GameWorld): boolean {
  if (!ensurePrepPhase(world, '升级海鲜冰台')) return false;
  if (world.pendingOrders.some((o) => o.type === 'UPGRADE_BUFFET')) {
    addAlert(world, '海鲜冰台扩容改造已在排期中。', 'info');
    return false;
  }
  const charExtra = getCharacterDef(world.characterId).bonuses.buffetCapacityExtra;
  const effectiveBase = world.buffetCapacityBonus - charExtra;
  const nextTier = BUFFET_CAPACITY_TIERS.find((t) => t.bonus > effectiveBase);
  if (!nextTier) return false;
  if (world.cash < nextTier.cost) {
    addAlert(world, `资金不足，预约升级海鲜冰台需要 ¥${nextTier.cost}。`, 'warning');
    return false;
  }
  world.cash -= nextTier.cost;
  world.pendingOrders.push({
    id: nextUid('ord'),
    type: 'UPGRADE_BUFFET',
    title: `冰台改装 · ${nextTier.label}`,
    detail: `明日开店前改造竣工，单格容量提升`,
    daysRemaining: 1,
    totalDays: 1,
    cost: nextTier.cost,
    targetNumber: nextTier.bonus,
  });
  sound.playHireStamp();
  addAlert(world, `已预约「${nextTier.label}」改装工程，预计明日开店前竣工！`, 'success');
  return true;
}

export function trainManagerTrait(world: GameWorld, trait: StaffSkillTrait): boolean {
  if (!world.player.traits) {
    world.player.traits = [];
  }
  if (world.player.traits.includes(trait)) return false;
  const meta = STAFF_SKILL_TRAIT_META[trait];
  if (world.cash < meta.trainCost) {
    sound.playPenalty();
    addAlert(world, `资金不足，研习「${meta.label}」特性需要 ¥${meta.trainCost}。`, 'warning');
    return false;
  }
  world.cash -= meta.trainCost;
  world.player.traits.push(trait);
  sound.playUpgrade();
  addFloatingText(
    world,
    world.player.x,
    world.player.y - 26,
    `店长习得特性：${meta.label}！`,
    meta.color,
    14
  );
  addAlert(
    world,
    `店长成功习得「${meta.label}」岗位特性！营业中单击对应档口即可直接上台代班。`,
    'success'
  );
  return true;
}
