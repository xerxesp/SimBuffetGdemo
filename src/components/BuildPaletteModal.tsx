import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Armchair,
  Building2,
  Droplets,
  Flame,
  Hammer,
  Lock,
  Maximize2,
  Store,
  Trash2,
  Truck,
  X,
  Zap,
} from 'lucide-react';
import {
  BACKSTAGE_BAY_DEFS,
  BACKSTAGE_ROOM_DEFS,
  FRONT_FIXTURE_COSTS,
  getFreeSegmentsInBay,
  getMapExpansionTier,
  LOGISTICS_UPGRADE_COSTS,
  MAP_EXPANSION_TIERS,
  STALL_TYPE_DEFS,
} from '../data/buildingConfig';
import {
  demolishBackstageRoom,
  ensureBuildState,
  getActiveTableCount,
  getTotalRawMaterialStock,
  LogisticsUpgradeKey,
  purchaseLogisticsUpgrade,
  startShopScaleExpansion,
  upgradeBackstageRoom,
} from '../engine/buildingSystem';
import { BackstageRoomKind, BuffetZoneId, GameWorld } from '../types/game';
import { sound } from '../utils/sound';

export type BuildPaletteTab = 'FIXTURES' | 'STALLS' | 'BACKSTAGE' | 'EXPAND' | 'DEMOLISH';

export type ActiveBuildSelection =
  | {
      category: 'FIXTURE';
      fixtureKind: 'TABLE' | 'STERILIZER' | 'SAUCE_BAR' | 'BROTH_COUNTER';
      label: string;
      cost: number;
    }
  | {
      category: 'STALL';
      stallZoneId: BuffetZoneId;
      label: string;
      cost: number;
    }
  | {
      category: 'BACKSTAGE_ROOM';
      roomKind: BackstageRoomKind;
      label: string;
      cost: number;
    }
  | {
      category: 'DEMOLISH';
      label: string;
      cost: number;
    };

interface BuildPaletteModalProps {
  world: GameWorld;
  initialTab?: BuildPaletteTab;
  onSelectBuilding: (
    selection: ActiveBuildSelection,
    pointerStart?: { clientX: number; clientY: number }
  ) => void;
  onRefreshWorld?: () => void;
  onClose: () => void;
}

const FIXTURE_CARDS: Array<{
  kind: 'TABLE' | 'STERILIZER' | 'SAUCE_BAR' | 'BROTH_COUNTER';
  name: string;
  desc: string;
  accent: string;
}> = [
  {
    kind: 'TABLE',
    name: '火锅餐桌',
    desc: '自由摆放于前场空地，满足顾客入座就餐需求。',
    accent: '#E8C97A',
  },
  {
    kind: 'STERILIZER',
    name: '消毒柜',
    desc: '可紧邻档口摆放，供顾客取盘及摆台服务员取用净餐具。',
    accent: '#38BDF8',
  },
  {
    kind: 'SAUCE_BAR',
    name: '小料台',
    desc: '可靠近档口摆放，顾客自调蘸料并消耗锅底蘸料原材。',
    accent: '#F59E0B',
  },
  {
    kind: 'BROTH_COUNTER',
    name: '锅底台',
    desc: '可靠近档口摆放，上锅传菜员在此现配锅底并传至餐桌。',
    accent: '#FB923C',
  },
];

export function BuildPaletteModal({
  world,
  initialTab = 'FIXTURES',
  onSelectBuilding,
  onRefreshWorld,
  onClose,
}: BuildPaletteModalProps) {
  const [tab, setTab] = useState<BuildPaletteTab>(initialTab);
  const dragStartRef = useRef<{
    x: number;
    y: number;
    selection: ActiveBuildSelection;
  } | null>(null);

  const build = ensureBuildState(world);
  const isPrep = world.phase === 'PREP';
  const tier = getMapExpansionTier(world.shopLevel);
  const activeTables = getActiveTableCount(world);
  const sterilizerCount = build.frontFixtures.filter((f) => f.kind === 'STERILIZER').length;
  const sauceBarCount = build.frontFixtures.filter((f) => f.kind === 'SAUCE_BAR').length;
  const brothCounterCount = build.frontFixtures.filter((f) => f.kind === 'BROTH_COUNTER').length;
  const builtStallCount = build.frontStalls.filter((s) => s.zoneId !== null).length;
  const remainingStallSlots = Math.max(0, tier.maxStalls - builtStallCount);
  const unlockedBays = BACKSTAGE_BAY_DEFS.filter((b) => b.minShopLevel <= world.shopLevel);
  const builtBackSlots = build.backstageSlots.filter(
    (s) => s.minShopLevel <= world.shopLevel && s.roomKind !== null
  );
  const emptyBackstageCount = unlockedBays.filter(
    (b) => getFreeSegmentsInBay(build.backstageSlots, b.bayId).length > 0
  ).length;
  const totalRawUsed = getTotalRawMaterialStock(build);

  const runAndRefresh = (fn: () => boolean | void) => {
    fn();
    onRefreshWorld?.();
  };

  const beginPointerDrag = (
    e: React.PointerEvent,
    selection: ActiveBuildSelection,
    disabled: boolean
  ) => {
    if (disabled) return;
    dragStartRef.current = { x: e.clientX, y: e.clientY, selection };
  };

  const handlePointerMoveCard = (e: React.PointerEvent) => {
    const start = dragStartRef.current;
    if (!start) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) >= 10) {
      const sel = start.selection;
      dragStartRef.current = null;
      sound.playClick();
      onSelectBuilding(sel, { clientX: e.clientX, clientY: e.clientY });
    }
  };

  const handleCardClick = (selection: ActiveBuildSelection, disabled: boolean) => {
    dragStartRef.current = null;
    if (disabled) return;
    sound.playClick();
    onSelectBuilding(selection);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4"
      onClick={onClose}
    >
      <div
        className="game-panel mobile-modal-frame w-full max-w-[880px] max-h-[86dvh] rounded-2xl flex flex-col overflow-hidden border-2 border-[#c9a45c]/80 shadow-[0_24px_64px_rgba(0,0,0,0.85)]"
        onClick={(e) => e.stopPropagation()}
        onPointerUp={() => {
          dragStartRef.current = null;
        }}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#593b25] bg-[#21130c]/90 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#3a2214] border border-[#e8c97a]/70 flex items-center justify-center shrink-0">
              <Hammer className="w-4 h-4 text-[#F6DA8D]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-base font-bold text-[#FFF6E5] truncate">
                  建筑建造与店铺扩建
                </h2>
                <span className="text-[11px] font-mono-num text-[#E8C97A]">
                  {world.shopLevel}级店 · {tier.title}
                </span>
              </div>
              <p className="text-[11px] text-[#C5AE92] truncate">
                {isPrep
                  ? '选中或拖出建筑至地图自由选位 · 绿框可建 / 红框不可建 · 双击确认 · 右键/Esc 取消'
                  : '当前非筹备期，可查看规模与水电状态，新建/改建请在每周开店前筹备期进行'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="text-right font-mono-num">
              <div className="text-[10px] text-[#B59876]">当前资金</div>
              <div className="text-sm font-bold text-[#F6DA8D]">
                ¥{Math.floor(world.cash).toLocaleString()}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-lg bg-[#2b1910] border border-[#6b472b] text-[#DFCDB6] hover:text-[#FFF6E5] hover:border-[#e8c97a] flex items-center justify-center cursor-pointer"
              aria-label="关闭建筑建造"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Category Tab Strip */}
        <div className="px-4 pt-2.5 pb-2 border-b border-[#4b311e] bg-[#1b100a]/80 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          {(
            [
              {
                id: 'FIXTURES',
                label: '前场设施',
                sub: `${activeTables}/${tier.maxTables}桌`,
                icon: Armchair,
              },
              {
                id: 'STALLS',
                label: '前场档口',
                sub: `${builtStallCount}/${tier.maxStalls}档`,
                icon: Store,
              },
              {
                id: 'BACKSTAGE',
                label: '后场房间',
                sub: `${emptyBackstageCount}空位`,
                icon: Building2,
              },
              {
                id: 'EXPAND',
                label: '店铺扩建',
                sub: `${world.shopLevel}/5级`,
                icon: Maximize2,
              },
              {
                id: 'DEMOLISH',
                label: '拆除工具',
                sub: '返还残值',
                icon: Trash2,
              },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  sound.playClick();
                  setTab(t.id);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg text-xs font-bold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? t.id === 'DEMOLISH'
                      ? 'bg-[#5c1919] border-[#f87171] text-[#FEE2E2]'
                      : 'bg-[#422818] border-[#e8c97a] text-[#FFF6E5]'
                    : 'bg-[#22140d] border-[#593b25] text-[#C5AE92] hover:border-[#b6924d] hover:text-[#FFF6E5]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{t.label}</span>
                <span className="font-mono-num text-[10px] opacity-80">{t.sub}</span>
              </button>
            );
          })}
        </div>

        {/* Construction Closure Banner */}
        {build.closedForConstructionThisWeek && (
          <div className="px-4 py-2 bg-[#3b2110] border-b border-[#d97706]/70 text-xs text-[#FDE68A] flex items-center gap-2 shrink-0">
            <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0" />
            <span>
              本周已排期建筑施工，门店本周<strong>停业施工</strong>，关闭面板后点击右下角「停业施工 · 跳至次周」即可竣工！
            </span>
          </div>
        )}

        {/* Body */}
        <div className="p-4 overflow-y-auto touch-scroll flex-1 space-y-4">
          {/* TAB 1: FRONT FIXTURES */}
          {tab === 'FIXTURES' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {FIXTURE_CARDS.map((fx) => {
                const cost = FRONT_FIXTURE_COSTS[fx.kind];
                const atLimit = fx.kind === 'TABLE' && activeTables >= tier.maxTables;
                const noCash = world.cash < cost;
                const disabled = !isPrep || atLimit || noCash;
                const sel: ActiveBuildSelection = {
                  category: 'FIXTURE',
                  fixtureKind: fx.kind,
                  label: fx.name,
                  cost,
                };
                const countText =
                  fx.kind === 'TABLE'
                    ? `已摆 ${activeTables}/${tier.maxTables}`
                    : fx.kind === 'STERILIZER'
                      ? `已摆 ${sterilizerCount}`
                      : fx.kind === 'BROTH_COUNTER'
                        ? `已摆 ${brothCounterCount}`
                        : `已摆 ${sauceBarCount}`;
                return (
                  <button
                    key={fx.kind}
                    type="button"
                    disabled={disabled}
                    onPointerDown={(e) => beginPointerDrag(e, sel, disabled)}
                    onPointerMove={handlePointerMoveCard}
                    onClick={() => handleCardClick(sel, disabled)}
                    className={`text-left rounded-xl p-3.5 border transition-all select-none flex flex-col justify-between gap-2.5 min-h-[126px] ${
                      disabled
                        ? 'bg-[#1a110c]/70 border-[#442d1d] opacity-55 cursor-not-allowed'
                        : 'bg-[#25160e] border-[#6b472b] hover:border-[#e8c97a] hover:bg-[#311d12] cursor-grab active:cursor-grabbing'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="font-display text-sm font-bold"
                          style={{ color: fx.accent }}
                        >
                          {fx.name}
                        </span>
                        <span className="font-mono-num text-xs font-bold text-[#F6DA8D]">
                          ¥{cost}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#D6C3A8] mt-1.5 leading-relaxed">
                        {fx.desc}
                      </p>
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-mono-num pt-1.5 border-t border-[#4b311e]">
                      <span className="text-[#C5AE92]">{countText}</span>
                      <span className={disabled ? 'text-[#F87171]' : 'text-[#4ADE80] font-semibold'}>
                        {!isPrep
                          ? '仅筹备期'
                          : atLimit
                            ? '已达桌数上限'
                            : noCash
                              ? '资金不足'
                              : '拖拽/点击摆放'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* TAB 2: STALLS (Gated by Shop Level!) */}
          {tab === 'STALLS' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {Object.values(STALL_TYPE_DEFS)
                .sort((a, b) => a.minShopLevel - b.minShopLevel || a.buildCost - b.buildCost)
                .map((def) => {
                  const levelLocked = def.minShopLevel > world.shopLevel;
                  const noCash = world.cash < def.buildCost;
                  const noSlot = remainingStallSlots <= 0;
                  const disabled = !isPrep || levelLocked || noCash || noSlot;
                  const sel: ActiveBuildSelection = {
                    category: 'STALL',
                    stallZoneId: def.id,
                    label: def.name,
                    cost: def.buildCost,
                  };
                  return (
                    <button
                      key={def.id}
                      type="button"
                      disabled={disabled}
                      onPointerDown={(e) => beginPointerDrag(e, sel, disabled)}
                      onPointerMove={handlePointerMoveCard}
                      onClick={() => handleCardClick(sel, disabled)}
                      className={`text-left rounded-xl p-3 border transition-all select-none flex flex-col justify-between gap-2 ${
                        disabled
                          ? 'bg-[#1a110c]/70 border-[#442d1d] opacity-60 cursor-not-allowed'
                          : 'bg-[#25160e] border-[#6b472b] hover:border-[#e8c97a] hover:bg-[#311d12] cursor-grab active:cursor-grabbing'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="font-display text-sm font-bold flex items-center gap-1"
                            style={{ color: levelLocked ? '#94A3B8' : def.accentColor }}
                          >
                            {levelLocked && <Lock className="w-3 h-3 text-[#F87171]" />}
                            {def.name}
                          </span>
                          <span className="font-mono-num text-xs font-bold text-[#F6DA8D]">
                            ¥{def.buildCost}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1 text-[10px] mt-1">
                          <span className="text-[#E8C97A]/90">{def.serviceModeLabel}</span>
                          <span
                            className={`font-mono-num font-bold ${
                              levelLocked ? 'text-[#F87171]' : 'text-[#86EFAC]'
                            }`}
                          >
                            {def.minShopLevel}级店解锁
                          </span>
                        </div>
                        <p className="text-[11px] text-[#C5AE92] mt-1 line-clamp-2 leading-snug">
                          {def.description}
                        </p>
                      </div>
                      <div className="flex items-center justify-between text-[10px] font-mono-num pt-1.5 border-t border-[#4b311e]">
                        <span className="inline-flex items-center gap-1 text-[#FDE047]">
                          <Zap className="w-3 h-3" />
                          {def.powerDemandByLevel[0]}kW
                        </span>
                        <span className={disabled ? 'text-[#F87171]' : 'text-[#4ADE80] font-semibold'}>
                          {levelLocked
                            ? `需${def.minShopLevel}级店`
                            : !isPrep
                              ? '仅筹备期'
                                : noSlot
                                  ? '已达档口上限'
                                  : noCash
                                    ? '资金不足'
                                    : '前场自由摆放'}
                        </span>
                      </div>
                    </button>
                  );
                })}
            </div>
          )}

          {/* TAB 3: BACKSTAGE ROOMS + UPGRADES + LOGISTICS */}
          {tab === 'BACKSTAGE' && (
            <div className="space-y-4">
              {/* Utility & Capacity Status Strip */}
              <div className="rounded-xl bg-[#180e09]/90 border border-[#593b25] p-3 grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs font-mono-num">
                <div>
                  <div className="text-[10px] text-[#B59876]">电力供给</div>
                  <div className={build.powerOutage ? 'text-[#F87171] font-bold' : 'text-[#FDE047] font-bold'}>
                    {build.powerDemand}/{build.powerSupply}kW
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#B59876]">水力供给</div>
                  <div className={build.waterOutage ? 'text-[#F87171] font-bold' : 'text-[#7DD3FC] font-bold'}>
                    {build.waterDemand}/{build.waterSupply}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#B59876]">仓库容量</div>
                  <div className={totalRawUsed >= build.warehouseCapacity ? 'text-[#F87171] font-bold' : 'text-[#FFF6E5] font-bold'}>
                    {totalRawUsed}/{build.warehouseCapacity}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#B59876]">洗消承载</div>
                  <div className={build.dishwashOverloaded ? 'text-[#F87171] font-bold' : 'text-[#FFF6E5] font-bold'}>
                    脏{world.dirtyDishes}/{build.dishwashCapacity}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#B59876]">宿舍床位</div>
                  <div className={build.unhousedStaffCount > 0 ? 'text-[#F87171] font-bold' : 'text-[#6EE7B7] font-bold'}>
                    {world.staff.length}/{build.dormitoryBeds}床
                  </div>
                </div>
              </div>

              {/* Buildable Backstage Room Blueprints */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {Object.values(BACKSTAGE_ROOM_DEFS)
                  .filter((d) => d.kind !== 'warehouse_ambient' && d.kind !== 'warehouse_live')
                  .map((def) => {
                    const alreadyUnique =
                      Boolean(def.unique) &&
                      build.backstageSlots.some((s) => s.roomKind === def.kind);
                    const noCash = world.cash < def.buildCost;
                    const noSlot = emptyBackstageCount === 0;
                    const disabled = !isPrep || alreadyUnique || noCash || noSlot;
                    const sel: ActiveBuildSelection = {
                      category: 'BACKSTAGE_ROOM',
                      roomKind: def.kind,
                      label: def.name,
                      cost: def.buildCost,
                    };
                    const pwr = def.powerDemandByLevel[0];
                    const wtr = def.waterDemandByLevel[0];
                    return (
                      <button
                        key={def.kind}
                        type="button"
                        disabled={disabled}
                        onPointerDown={(e) => beginPointerDrag(e, sel, disabled)}
                        onPointerMove={handlePointerMoveCard}
                        onClick={() => handleCardClick(sel, disabled)}
                        className={`text-left rounded-xl p-3 border transition-all select-none flex flex-col justify-between gap-2 ${
                          disabled
                            ? 'bg-[#1a110c]/70 border-[#442d1d] opacity-55 cursor-not-allowed'
                            : 'bg-[#25160e] border-[#6b472b] hover:border-[#7DD3FC] hover:bg-[#1f262c] cursor-grab active:cursor-grabbing'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className="font-display text-sm font-bold"
                              style={{ color: def.accentColor }}
                            >
                              {def.name}
                            </span>
                            <span className="font-mono-num text-xs font-bold text-[#F6DA8D]">
                              ¥{def.buildCost}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#C5AE92] mt-1 line-clamp-2 leading-snug">
                            {def.description}
                          </p>
                        </div>
                        <div className="flex items-center justify-between text-[10px] font-mono-num pt-1.5 border-t border-[#4b311e]">
                          <div className="flex items-center gap-2">
                            {pwr !== 0 && (
                              <span className={pwr < 0 ? 'text-[#4ADE80]' : 'text-[#FDE047]'}>
                                <Zap className="w-3 h-3 inline mr-0.5" />
                                {pwr < 0 ? `+${Math.abs(pwr)}` : `-${pwr}`}
                              </span>
                            )}
                            {wtr !== 0 && (
                              <span className={wtr < 0 ? 'text-[#38BDF8]' : 'text-[#7DD3FC]'}>
                                <Droplets className="w-3 h-3 inline mr-0.5" />
                                {wtr < 0 ? `+${Math.abs(wtr)}` : `-${wtr}`}
                              </span>
                            )}
                          </div>
                          <span className={disabled ? 'text-[#F87171]' : 'text-[#4ADE80] font-semibold'}>
                            {alreadyUnique
                              ? '已建成'
                              : !isPrep
                                ? '仅筹备期'
                                : noSlot
                                  ? '无空房位'
                                  : noCash
                                    ? '资金不足'
                                    : '拖至后场空位'}
                          </span>
                        </div>
                      </button>
                    );
                  })}
              </div>

              {/* Built Backstage Rooms Upgrade & Warehouse Branching */}
              {builtBackSlots.length > 0 && (
                <section className="space-y-2 pt-2 border-t border-[#4b311e]">
                  <h3 className="font-display text-xs font-bold text-[#F6DA8D]">
                    已建后场房间 · 升级与转型（{builtBackSlots.length}/{unlockedBays.length} 间）
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                    {builtBackSlots.map((slot) => {
                      if (!slot.roomKind) return null;
                      const def = BACKSTAGE_ROOM_DEFS[slot.roomKind];
                      const nextCost = slot.level < 3 ? def.upgradeCosts[slot.level - 1] : null;
                      return (
                        <div
                          key={slot.slotId}
                          className="rounded-xl bg-[#22140d] border border-[#593b25] p-2.5 flex flex-col justify-between gap-2"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-1">
                              <span
                                className="font-display text-xs font-bold"
                                style={{ color: def.accentColor }}
                              >
                                {def.name} Lv.{slot.level}
                              </span>
                              <span className="text-[10px] font-mono-num text-[#B59876]">
                                {slot.label}
                              </span>
                            </div>
                            <div className="text-[10px] text-[#C5AE92] mt-0.5 leading-snug">
                              {def.upgradeHint}
                            </div>
                          </div>

                          {slot.roomKind === 'warehouse_basic' ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={!isPrep || world.cash < 360}
                                onClick={() =>
                                  runAndRefresh(() =>
                                    upgradeBackstageRoom(world, slot.slotId, 'warehouse_ambient')
                                  )
                                }
                                className={`flex-1 py-1.5 rounded text-[10px] font-bold ${
                                  isPrep && world.cash >= 360
                                    ? 'game-btn-gold cursor-pointer'
                                    : 'game-btn-disabled'
                                }`}
                              >
                                转常温库 ¥360
                              </button>
                              <button
                                type="button"
                                disabled={!isPrep || world.cash < 360}
                                onClick={() =>
                                  runAndRefresh(() =>
                                    upgradeBackstageRoom(world, slot.slotId, 'warehouse_live')
                                  )
                                }
                                className={`flex-1 py-1.5 rounded text-[10px] font-bold ${
                                  isPrep && world.cash >= 360
                                    ? 'game-btn-wood text-[#7DD3FC] cursor-pointer'
                                    : 'game-btn-disabled'
                                }`}
                              >
                                转活鲜库 ¥360
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              {nextCost !== null ? (
                                <button
                                  type="button"
                                  disabled={!isPrep || world.cash < nextCost}
                                  onClick={() =>
                                    runAndRefresh(() => upgradeBackstageRoom(world, slot.slotId))
                                  }
                                  className={`flex-1 py-1.5 rounded text-[11px] font-bold ${
                                    isPrep && world.cash >= nextCost
                                      ? 'game-btn-gold cursor-pointer'
                                      : 'game-btn-disabled'
                                  }`}
                                >
                                  升级 Lv.{slot.level + 1}（¥{nextCost}）
                                </button>
                              ) : (
                                <span className="flex-1 text-center text-[11px] font-bold text-[#6EE7B7] py-1">
                                  已满级 Lv.3
                                </span>
                              )}
                              <button
                                type="button"
                                disabled={!isPrep}
                                onClick={() =>
                                  runAndRefresh(() => demolishBackstageRoom(world, slot.slotId))
                                }
                                className={`px-2 py-1.5 rounded text-[11px] font-bold ${
                                  isPrep
                                    ? 'bg-[#4a1818] hover:bg-[#7f1d1d] border border-[#f87171]/50 text-[#FECACA] cursor-pointer'
                                    : 'game-btn-disabled'
                                }`}
                              >
                                拆
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Backstage Logistics & Automation Upgrades */}
              <section className="space-y-2 pt-2 border-t border-[#4b311e]">
                <h3 className="font-display text-xs font-bold text-[#F6DA8D] flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-[#7DD3FC]" />
                  后勤运载与自动洗消升级
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {(
                    [
                      {
                        title: '收餐车（前场收桌 → 洗消间）',
                        level: build.logistics.bussingCartLevel,
                        step1Key: 'BUSSING_MANUAL' as LogisticsUpgradeKey,
                        step1Label: `手推收餐车 ¥${LOGISTICS_UPGRADE_COSTS.BUSSING_CART_MANUAL}`,
                        step1Cost: LOGISTICS_UPGRADE_COSTS.BUSSING_CART_MANUAL,
                        step2Key: 'BUSSING_AUTO' as LogisticsUpgradeKey,
                        step2Label: `自动巡航收餐车 ¥${LOGISTICS_UPGRADE_COSTS.BUSSING_CART_AUTO}`,
                        step2Cost: LOGISTICS_UPGRADE_COSTS.BUSSING_CART_AUTO,
                      },
                      {
                        title: '原材平板拖车（仓库 → 前场档口）',
                        level: build.logistics.materialCartLevel,
                        step1Key: 'MATERIAL_MANUAL' as LogisticsUpgradeKey,
                        step1Label: `原材平板拖车 ¥${LOGISTICS_UPGRADE_COSTS.MATERIAL_CART_MANUAL}`,
                        step1Cost: LOGISTICS_UPGRADE_COSTS.MATERIAL_CART_MANUAL,
                        step2Key: 'MATERIAL_AUTO' as LogisticsUpgradeKey,
                        step2Label: `自动原材拖车 ¥${LOGISTICS_UPGRADE_COSTS.MATERIAL_CART_AUTO}`,
                        step2Cost: LOGISTICS_UPGRADE_COSTS.MATERIAL_CART_AUTO,
                      },
                      {
                        title: '餐具平板拖车（洗消间 → 消毒柜）',
                        level: build.logistics.tablewareCartLevel,
                        step1Key: 'TABLEWARE_MANUAL' as LogisticsUpgradeKey,
                        step1Label: `餐具平板拖车 ¥${LOGISTICS_UPGRADE_COSTS.TABLEWARE_CART_MANUAL}`,
                        step1Cost: LOGISTICS_UPGRADE_COSTS.TABLEWARE_CART_MANUAL,
                        step2Key: 'TABLEWARE_AUTO' as LogisticsUpgradeKey,
                        step2Label: `自动餐具拖车 ¥${LOGISTICS_UPGRADE_COSTS.TABLEWARE_CART_AUTO}`,
                        step2Cost: LOGISTICS_UPGRADE_COSTS.TABLEWARE_CART_AUTO,
                      },
                    ] as const
                  ).map((row) => (
                    <div
                      key={row.title}
                      className="rounded-xl bg-[#22140d] border border-[#593b25] p-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#FFF6E5] truncate">{row.title}</div>
                        <div className="text-[10px] font-mono-num text-[#7DD3FC]">
                          {row.level === 2 ? '全自动运行中' : row.level === 1 ? '已配手推车' : '纯人工搬运'}
                        </div>
                      </div>
                      {row.level === 0 ? (
                        <button
                          type="button"
                          disabled={!isPrep || world.cash < row.step1Cost}
                          onClick={() =>
                            runAndRefresh(() => purchaseLogisticsUpgrade(world, row.step1Key))
                          }
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold shrink-0 ${
                            isPrep && world.cash >= row.step1Cost
                              ? 'game-btn-gold cursor-pointer'
                              : 'game-btn-disabled'
                          }`}
                        >
                          {row.step1Label}
                        </button>
                      ) : row.level === 1 ? (
                        <button
                          type="button"
                          disabled={!isPrep || world.cash < row.step2Cost}
                          onClick={() =>
                            runAndRefresh(() => purchaseLogisticsUpgrade(world, row.step2Key))
                          }
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold shrink-0 ${
                            isPrep && world.cash >= row.step2Cost
                              ? 'game-btn-gold cursor-pointer'
                              : 'game-btn-disabled'
                          }`}
                        >
                          {row.step2Label}
                        </button>
                      ) : (
                        <span className="text-[11px] font-bold text-[#6EE7B7] shrink-0">✓ 满级</span>
                      )}
                    </div>
                  ))}

                  <div className="rounded-xl bg-[#22140d] border border-[#593b25] p-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#FFF6E5] truncate">
                        洗消间 · 商用自动洗碗机
                      </div>
                      <div className="text-[10px] font-mono-num text-[#7DD3FC]">
                        {build.logistics.autoDishwasher ? '全自动运转中' : '人工洗碗'}
                      </div>
                    </div>
                    {build.logistics.autoDishwasher ? (
                      <span className="text-[11px] font-bold text-[#6EE7B7] shrink-0">✓ 已安装</span>
                    ) : (
                      <button
                        type="button"
                        disabled={!isPrep || world.cash < LOGISTICS_UPGRADE_COSTS.AUTO_DISHWASHER}
                        onClick={() =>
                          runAndRefresh(() => purchaseLogisticsUpgrade(world, 'AUTO_DISHWASHER'))
                        }
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold shrink-0 ${
                          isPrep && world.cash >= LOGISTICS_UPGRADE_COSTS.AUTO_DISHWASHER
                            ? 'game-btn-gold cursor-pointer'
                            : 'game-btn-disabled'
                        }`}
                      >
                        购置 ¥{LOGISTICS_UPGRADE_COSTS.AUTO_DISHWASHER}
                      </button>
                    )}
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* TAB 4: SHOP SCALE EXPANSION (Merged from StoreConfigModal) */}
          {tab === 'EXPAND' && (
            <div className="space-y-3.5">
              <div className="rounded-xl bg-[#1a0f0a] border border-[#593b25] p-3.5 flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <div className="font-display text-sm font-bold text-[#F6DA8D]">
                    当前规模：{world.shopLevel}级店 · {tier.title}
                  </div>
                  <div className="text-xs text-[#C5AE92] mt-0.5 font-mono-num">
                    店长等级 Lv.{world.playerLevel} · 餐桌上限 {tier.maxTables} · 档口 {tier.maxStalls} · 后场房位 {tier.maxBackstageRooms}
                  </div>
                </div>
                {build.expansionWeeksRemaining > 0 && (
                  <div className="px-3 py-1.5 rounded-lg bg-[#3b2110] border border-[#f59e0b] text-xs font-bold text-[#FDE68A]">
                    扩建施工中：剩余 {build.expansionWeeksRemaining} 周（关闭面板点击跳周推进）
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-5 gap-2.5">
                {([1, 2, 3, 4, 5] as const).map((lv) => {
                  const t = MAP_EXPANSION_TIERS[lv];
                  const isCurrent = world.shopLevel === lv;
                  const isUnlocked = world.shopLevel >= lv;
                  const isNext = world.shopLevel + 1 === lv;
                  const canStart =
                    isNext &&
                    isPrep &&
                    build.expansionWeeksRemaining <= 0 &&
                    world.playerLevel >= t.requiredPlayerLevel &&
                    world.cash >= t.expandCost;

                  return (
                    <div
                      key={lv}
                      className={`rounded-xl p-3 border flex flex-col justify-between gap-2.5 ${
                        isCurrent
                          ? 'border-[#e8c97a] bg-[#2e1c11]'
                          : isUnlocked
                            ? 'border-[#593b25] bg-[#1e120c] opacity-85'
                            : 'border-[#593b25] bg-[#24150d]'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-display text-sm font-bold text-[#FFF6E5]">
                            {lv}级店
                          </span>
                          <span className="text-[10px] font-bold text-[#E8C97A]">
                            {isCurrent
                              ? '当前规模'
                              : isUnlocked
                                ? '已达成'
                                : `需Lv.${t.requiredPlayerLevel}`}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-[#F6DA8D]">{t.title}</div>
                        <div className="text-[11px] text-[#DECBB0] font-mono-num space-y-0.5">
                          <div>餐桌上限：{t.maxTables} 张</div>
                          <div>档口区位：{t.maxStalls} 块</div>
                          <div>后场房位：{t.maxBackstageRooms} 间</div>
                          <div>
                            大厅：{t.frontW}×{t.frontH}
                          </div>
                        </div>
                        {lv > 1 && (
                          <div className="text-[11px] text-[#B59876] font-mono-num pt-1 border-t border-[#593b25]/60">
                            ¥{t.expandCost.toLocaleString()} · 停业 {t.closureWeeks} 周
                          </div>
                        )}
                      </div>

                      {isNext && (
                        <button
                          type="button"
                          disabled={!canStart}
                          onClick={() => runAndRefresh(() => startShopScaleExpansion(world))}
                          className={`w-full py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1 ${
                            canStart ? 'game-btn-gold cursor-pointer' : 'game-btn-disabled'
                          }`}
                        >
                          <Flame className="w-3.5 h-3.5" />
                          <span>
                            {!isPrep
                              ? '仅筹备期'
                              : world.playerLevel < t.requiredPlayerLevel
                                ? `需Lv.${t.requiredPlayerLevel}`
                                : `扩建 (停${t.closureWeeks}周)`}
                          </span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 5: DEMOLISH */}
          {tab === 'DEMOLISH' && (
            <div className="max-w-[460px] mx-auto py-4 text-center space-y-4">
              <div className="w-12 h-12 rounded-xl bg-[#4c1616] border border-[#f87171] mx-auto flex items-center justify-center">
                <Trash2 className="w-6 h-6 text-[#FCA5A5]" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-display text-base font-bold text-[#FEE2E2]">
                  全场景拆除模式
                </h3>
                <p className="text-xs text-[#D6C3A8] leading-relaxed">
                  进入拆除模式后，将光标移至前场餐桌、消毒柜、小料台、锅底台、档口或后场房间上，
                  红框锁定目标后双击确认拆除并返还部分建造费用。
                </p>
              </div>
              <button
                type="button"
                disabled={!isPrep}
                onClick={() =>
                  handleCardClick(
                    { category: 'DEMOLISH', label: '拆除工具', cost: 0 },
                    !isPrep
                  )
                }
                className={`px-6 py-2.5 min-h-[44px] rounded-xl text-sm font-bold transition-colors ${
                  isPrep
                    ? 'bg-[#7f1d1d] hover:bg-[#991b1b] border border-[#f87171] text-[#FFF6E5] cursor-pointer'
                    : 'game-btn-disabled'
                }`}
              >
                {isPrep ? '启用拆除工具' : '仅筹备期可拆除'}
              </button>
            </div>
          )}
        </div>

        {/* Footer Tip */}
        <div className="px-4 py-2.5 border-t border-[#4b311e] bg-[#180e09]/90 flex items-center justify-between gap-2 text-[11px] text-[#C5AE92] shrink-0">
          <span>
            {world.day === 1
              ? '首周开荒搭建免停业！完成布局后随时挂牌开店。'
              : '第 2 周起在筹备期新建或改建将停业施工，次周竣工恢复营业。'}
          </span>
          <span className="font-mono-num text-[#E8C97A] shrink-0 hidden sm:inline">
            双击地图确认 · Esc 退出
          </span>
        </div>
      </div>
    </div>
  );
}
