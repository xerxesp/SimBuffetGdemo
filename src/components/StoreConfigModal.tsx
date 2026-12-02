import { useState } from 'react';
import {
  AlertTriangle,
  Building2,
  ChefHat,
  Crosshair,
  Droplets,
  Flame,
  Hammer,
  Maximize2,
  Sparkles,
  Trash2,
  Truck,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  BACKSTAGE_ROOM_DEFS,
  FRONT_FIXTURE_COSTS,
  getMapExpansionTier,
  LOGISTICS_UPGRADE_COSTS,
  MAP_EXPANSION_TIERS,
  RAW_MATERIAL_DEFS,
  STALL_TYPE_DEFS,
} from '../data/buildingConfig';
import { SEAFOOD_CATALOG, STAFF_ROLE_META } from '../data/gameConfig';
import {
  autoPlaceFrontFixture,
  buildBackstageRoom,
  buildFrontStall,
  demolishBackstageRoom,
  demolishFrontStall,
  ensureBuildState,
  getActiveTableCount,
  getDishResearchStatus,
  getStallStaffingSummary,
  getTotalRawMaterialStock,
  LogisticsUpgradeKey,
  purchaseLogisticsUpgrade,
  quickAssignIdleStaffToStall,
  researchNewDish,
  setStallDishTargetStock,
  startShopScaleExpansion,
  toggleAssignStaffToStall,
  toggleStallDish,
  upgradeBackstageRoom,
  upgradeFrontStall,
} from '../engine/buildingSystem';
import {
  BackstageRoomKind,
  BuffetZoneId,
  GameWorld,
} from '../types/game';

export type ConfigTab =
  | 'FRONT_BUILD'
  | 'BACKSTAGE_BUILD'
  | 'STALL_RD'
  | 'STAFF'
  | 'EXPAND';

interface StoreConfigModalProps {
  world: GameWorld;
  initialTab?: ConfigTab;
  onClose: () => void;
  onEnterBuildPlacement: (mode: 'TABLE' | 'STERILIZER' | 'SAUCE_BAR' | 'BROTH_COUNTER' | 'DEMOLISH') => void;
  onHireStaff: (candidateId: string) => void;
  onPromoteStaff: (staffId: string) => void;
  onFireStaff: (staffId: string) => void;
  onRefreshWorld: () => void;
}

const ALL_STALL_TYPES: BuffetZoneId[] = [
  'ice_seafood',
  'hotpot_sides',
  'cooked_hot',
  'drinks_dessert',
  'sashimi_sushi',
  'steam_dimsum',
  'teppan_bbq',
  'live_seafood',
  'raw_marinated',
  'wagyu_carving',
];

const BUILDABLE_BACKSTAGE_KINDS: BackstageRoomKind[] = [
  'warehouse_basic',
  'office',
  'dish_washroom',
  'equipment_room',
  'dormitory',
  'hot_kitchen',
  'restroom',
  'shower_room',
];

export function StoreConfigModal({
  world,
  initialTab = 'FRONT_BUILD',
  onClose,
  onEnterBuildPlacement,
  onHireStaff,
  onPromoteStaff,
  onFireStaff,
  onRefreshWorld,
}: StoreConfigModalProps) {
  const [tab, setTab] = useState<ConfigTab>(initialTab);
  const [selectedStallTypeByPad, setSelectedStallTypeByPad] = useState<Record<string, BuffetZoneId>>({});
  const [selectedBackstageKindBySlot, setSelectedBackstageKindBySlot] = useState<
    Record<string, BackstageRoomKind>
  >({});

  const build = ensureBuildState(world);
  const isPrep = world.phase === 'PREP';
  const tierDef = getMapExpansionTier(world.shopLevel);
  const activeTables = getActiveTableCount(world);
  const sterilizerCount = build.frontFixtures.filter((f) => f.kind === 'STERILIZER').length;
  const sauceBarCount = build.frontFixtures.filter((f) => f.kind === 'SAUCE_BAR').length;
  const brothCounterCount = build.frontFixtures.filter((f) => f.kind === 'BROTH_COUNTER').length;
  const unlockedStalls = build.frontStalls.filter((s) => s.minShopLevel <= world.shopLevel);
  const builtStalls = unlockedStalls.filter((s) => s.zoneId !== null);
  const unlockedBackSlots = build.backstageSlots.filter((s) => s.minShopLevel <= world.shopLevel);
  const totalRawUsed = getTotalRawMaterialStock(build);

  const runAndRefresh = (fn: () => boolean | void) => {
    fn();
    onRefreshWorld();
  };

  const tabs: Array<{ id: ConfigTab; label: string; icon: typeof Hammer; badge?: string }> = [
    { id: 'FRONT_BUILD', label: '前场建造', icon: Hammer },
    { id: 'BACKSTAGE_BUILD', label: '后场与后勤', icon: Building2 },
    { id: 'STALL_RD', label: '档口与研发', icon: ChefHat },
    {
      id: 'STAFF',
      label: '员工宿舍',
      icon: Users,
      badge: build.unhousedStaffCount > 0 ? '缺床' : undefined,
    },
    { id: 'EXPAND', label: '店铺扩建', icon: Maximize2 },
  ];

  const unresearchedDishes = SEAFOOD_CATALOG.filter(
    (d) => !build.researchedDishIds.includes(d.id) && !d.isSpecialReward
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-black/72 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="game-panel mobile-modal-frame w-full max-w-[980px] max-h-[86dvh] sm:max-h-[88vh] rounded-2xl flex flex-col overflow-hidden border border-[#cfa356]/75 shadow-2xl">
        {/* Modal Header */}
        <div className="px-4 sm:px-5 py-3 border-b border-[#5b3b24] flex items-center justify-between gap-3 shrink-0 bg-[#1c110b]/90">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-display text-base sm:text-lg font-bold text-[#FFF6E5]">
                门店建造与经营配置
              </h2>
              <span className="font-mono-num text-xs font-bold text-[#F6DA8D]">
                资金 ¥{world.cash.toLocaleString()}
              </span>
              <span className="text-[11px] text-[#C5AE92]">
                · {world.shopLevel}级店（{tierDef.title}）
              </span>
            </div>
            <p className="text-[11px] text-[#B59876] mt-0.5 truncate">
              {world.day === 1
                ? '首周开荒搭建免停业！完成基础前场与后场搭建后即可直接开门营业。'
                : isPrep
                  ? '第 2 周起在筹备期执行建造/升级/拆除后，本周将进入停业施工，次周恢复营业。'
                  : '营业中仅可查看状态、配置档口员工或研发新菜；建筑施工请在每周筹备期操作。'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭窗口"
            className="w-9 h-9 rounded-lg game-btn-wood flex items-center justify-center text-[#EFE2D0] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-3 sm:px-5 py-2 border-b border-[#5b3b24] bg-[#160d09]/80 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition-colors shrink-0 ${
                  active
                    ? 'game-btn-gold'
                    : 'game-btn-wood text-[#C5AE92] hover:text-[#FFF6E5]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
                {t.badge && (
                  <span className="px-1.5 py-0.2 rounded bg-[#7f1d1d] text-[#FECACA] text-[10px]">
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Construction Closure Banner (Post-Day 1) */}
        {build.closedForConstructionThisWeek && (
          <div className="px-4 py-2 bg-[#3b2110] border-b border-[#d97706]/70 text-xs text-[#FDE68A] flex items-center gap-2 shrink-0">
            <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0" />
            <span>
              本周已排期建筑施工，门店本周<strong>停业施工</strong>，关闭面板后点击右下角「停业施工 · 跳至次周」即可竣工并进入下周营业！
            </span>
          </div>
        )}

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto touch-scroll p-3.5 sm:p-5 space-y-4">
          {/* ==========================================
              TAB 1: FRONT_BUILD (前场自由设施 + 固定档口)
             ========================================== */}
          {tab === 'FRONT_BUILD' && (
            <>
              {/* Free-Placed Customer Fixtures */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#F6DA8D]">
                      顾客使用类 · 前场自由选位建造
                    </h3>
                    <p className="text-[11px] text-[#B59876]">
                      餐桌、消毒柜、小料台与锅底台可在前厅空地任意选位摆放或拆除，自由规划客流与传菜动线。
                    </p>
                  </div>
                  <div className="font-mono-num text-xs text-[#DECBB0]">
                    餐桌 {activeTables}/{tierDef.maxTables} · 消毒柜 {sterilizerCount} · 小料台 {sauceBarCount} · 锅底台 {brothCounterCount}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {(
                    [
                      {
                        kind: 'TABLE' as const,
                        name: '火锅餐桌',
                        cost: FRONT_FIXTURE_COSTS.TABLE,
                        desc: `容纳 2-4 位食客就餐（上限 ${tierDef.maxTables} 桌）`,
                      },
                      {
                        kind: 'STERILIZER' as const,
                        name: '前场消毒柜',
                        cost: FRONT_FIXTURE_COSTS.STERILIZER,
                        desc: '顾客自行取餐具，需员工/拖车从洗消间补盘',
                      },
                      {
                        kind: 'SAUCE_BAR' as const,
                        name: '自助小料台',
                        cost: FRONT_FIXTURE_COSTS.SAUCE_BAR,
                        desc: '顾客自行调制蘸料，消耗锅底蘸料原材',
                      },
                      {
                        kind: 'BROTH_COUNTER' as const,
                        name: '前场锅底台',
                        cost: FRONT_FIXTURE_COSTS.BROTH_COUNTER,
                        desc: '前场现熬出锅操作台，加快配锅并缩短传锅动线',
                      },
                    ] as const
                  ).map((item) => {
                    const canAfford = isPrep && world.cash >= item.cost;
                    return (
                      <div key={item.kind} className="game-card p-3 rounded-xl flex flex-col justify-between gap-2.5">
                        <div>
                          <div className="flex items-center justify-between">
                            <span className="font-display text-sm font-bold text-[#FFF6E5]">
                              {item.name}
                            </span>
                            <span className="font-mono-num text-xs font-bold text-[#F6DA8D]">
                              ¥{item.cost}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#C5AE92] mt-1 leading-relaxed">{item.desc}</p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={!canAfford}
                            onClick={() => {
                              onClose();
                              onEnterBuildPlacement(item.kind);
                            }}
                            className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 ${
                              canAfford ? 'game-btn-gold cursor-pointer' : 'game-btn-disabled'
                            }`}
                          >
                            <Crosshair className="w-3.5 h-3.5" />
                            <span>地图选位</span>
                          </button>
                          <button
                            type="button"
                            disabled={!canAfford}
                            onClick={() => runAndRefresh(() => autoPlaceFrontFixture(world, item.kind))}
                            className={`py-1.5 px-2.5 rounded-lg text-[11px] font-bold ${
                              canAfford
                                ? 'game-btn-wood text-[#6EE7B7] cursor-pointer'
                                : 'game-btn-disabled'
                            }`}
                          >
                            快建
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  <div className="game-card p-3 rounded-xl flex flex-col justify-between gap-2.5 border-[#f87171]/40">
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="font-display text-sm font-bold text-[#FCA5A5]">
                          拆除模式
                        </span>
                        <span className="text-[11px] text-[#C5AE92]">返还 50%</span>
                      </div>
                      <p className="text-[11px] text-[#C5AE92] mt-1 leading-relaxed">
                        进入地图点击任意餐桌、消毒柜或小料台即可拆除并腾出动线空间。
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={!isPrep}
                      onClick={() => {
                        onClose();
                        onEnterBuildPlacement('DEMOLISH');
                      }}
                      className={`w-full py-1.5 px-2 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 ${
                        isPrep
                          ? 'bg-[#5c1c1c] hover:bg-[#7f1d1d] border border-[#f87171]/60 text-[#FECACA] cursor-pointer'
                          : 'game-btn-disabled'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>进入地图拆除</span>
                    </button>
                  </div>
                </div>
              </section>

              {/* Fixed Front-Hall Stall Pads */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#F6DA8D]">
                      档口区位 · 10 大品类自由建造 / 升级 / 拆除
                    </h3>
                    <p className="text-[11px] text-[#B59876]">
                      已解锁 {unlockedStalls.length} 块固定档口区位（总计 15 块，随店铺扩建逐步开放）。
                    </p>
                  </div>
                  <span className="font-mono-num text-xs text-[#DECBB0]">
                    已建 {builtStalls.length}/{unlockedStalls.length}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {unlockedStalls.map((pad) => {
                    const chosenType = selectedStallTypeByPad[pad.padId] ?? 'ice_seafood';
                    const chosenDef = STALL_TYPE_DEFS[chosenType];
                    if (!pad.zoneId) {
                      const canBuild = isPrep && world.cash >= chosenDef.buildCost;
                      return (
                        <div key={pad.padId} className="game-card p-3 rounded-xl space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="font-display text-xs font-bold text-[#FDE68A]">
                              {pad.label} · 空置可建
                            </span>
                            <span className="font-mono-num text-[11px] text-[#93C5FD]">
                              耗电 {chosenDef.powerDemandByLevel[0]}kW
                            </span>
                          </div>
                          <select
                            value={chosenType}
                            onChange={(e) =>
                              setSelectedStallTypeByPad((prev) => ({
                                ...prev,
                                [pad.padId]: e.target.value as BuffetZoneId,
                              }))
                            }
                            className="w-full bg-[#170e09] border border-[#6e4b2e] rounded-lg px-2.5 py-1.5 text-xs text-[#FFF6E5]"
                          >
                            {ALL_STALL_TYPES.map((stId) => {
                              const sDef = STALL_TYPE_DEFS[stId];
                              return (
                                <option key={stId} value={stId}>
                                  {sDef.name}（¥{sDef.buildCost}）
                                </option>
                              );
                            })}
                          </select>
                          <div className="text-[11px] text-[#C5AE92] leading-snug">
                            <span className="font-bold" style={{ color: chosenDef.accentColor }}>
                              {chosenDef.serviceModeLabel}
                            </span>
                            <div className="mt-0.5 text-[#B59876]">{chosenDef.description}</div>
                          </div>
                          <button
                            type="button"
                            disabled={!canBuild}
                            onClick={() =>
                              runAndRefresh(() =>
                                buildFrontStall(world, chosenType, pad.x + pad.w * 0.5, pad.y + pad.h * 0.5)
                              )
                            }
                            className={`w-full py-1.5 rounded-lg text-xs font-bold ${
                              canBuild ? 'game-btn-gold cursor-pointer' : 'game-btn-disabled'
                            }`}
                          >
                            建造「{chosenDef.shortName}」（¥{chosenDef.buildCost}）
                          </button>
                        </div>
                      );
                    }

                    const curDef = STALL_TYPE_DEFS[pad.zoneId];
                    const nextCost = pad.level < 3 ? curDef.upgradeCosts[pad.level - 1] : null;
                    const canUpgrade = isPrep && nextCost !== null && world.cash >= nextCost;
                    const maxDishes = curDef.maxDishesByLevel[pad.level - 1];
                    const maxStaff = curDef.maxStaffByLevel[pad.level - 1];

                    return (
                      <div key={pad.padId} className="game-card p-3 rounded-xl space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <span className="font-display text-sm font-bold" style={{ color: curDef.accentColor }}>
                              {curDef.name}
                            </span>
                            <span className="ml-1.5 font-mono-num text-xs font-bold text-[#FDE68A]">
                              Lv.{pad.level}
                            </span>
                          </div>
                          <span className="text-[10px] text-[#B59876]">{pad.label}</span>
                        </div>
                        <div className="text-[11px] text-[#DECBB0] space-y-0.5">
                          <div>运作：{curDef.serviceModeLabel}</div>
                          <div className="font-mono-num text-[#C5AE92]">
                            菜品槽 {pad.dishConfigs.length}/{maxDishes} · 驻守 {pad.assignedStaffIds.length}/{maxStaff} · 耗电 {curDef.powerDemandByLevel[pad.level - 1]}kW
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 pt-1">
                          {nextCost !== null ? (
                            <button
                              type="button"
                              disabled={!canUpgrade}
                              onClick={() => runAndRefresh(() => upgradeFrontStall(world, pad.padId))}
                              className={`flex-1 py-1.5 rounded-lg text-xs font-bold ${
                                canUpgrade ? 'game-btn-gold cursor-pointer' : 'game-btn-disabled'
                              }`}
                            >
                              升级 Lv.{pad.level + 1}（¥{nextCost}）
                            </button>
                          ) : (
                            <span className="flex-1 text-center text-xs font-bold text-[#6EE7B7] py-1.5">
                              已满级 Lv.3
                            </span>
                          )}
                          <button
                            type="button"
                            disabled={!isPrep}
                            onClick={() => runAndRefresh(() => demolishFrontStall(world, pad.padId))}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold ${
                              isPrep
                                ? 'bg-[#4a1818] hover:bg-[#7f1d1d] border border-[#f87171]/50 text-[#FECACA] cursor-pointer'
                                : 'game-btn-disabled'
                            }`}
                          >
                            拆除
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          )}

          {/* ==========================================
              TAB 2: BACKSTAGE_BUILD (后场房间 + 水电 + 后勤升级)
             ========================================== */}
          {tab === 'BACKSTAGE_BUILD' && (
            <>
              {/* Power / Water / Capacity Live Dashboard */}
              <div className="game-inset p-3 rounded-xl grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs font-mono-num">
                <div className="space-y-0.5">
                  <div className="text-[11px] text-[#C5AE92] flex items-center gap-1">
                    <Zap className="w-3.5 h-3.5 text-[#FDE047]" />
                    电力供给
                  </div>
                  <div className={build.powerOutage ? 'text-[#F87171] font-bold' : 'text-[#FDE047] font-bold'}>
                    {build.powerDemand} / {build.powerSupply} kW {build.powerOutage ? '断电!' : ''}
                  </div>
                </div>
                <div className="space-y-0.5">
                  <div className="text-[11px] text-[#C5AE92] flex items-center gap-1">
                    <Droplets className="w-3.5 h-3.5 text-[#38BDF8]" />
                    水力供给
                  </div>
                  <div className={build.waterOutage ? 'text-[#F87171] font-bold' : 'text-[#7DD3FC] font-bold'}>
                    {build.waterDemand} / {build.waterSupply} {build.waterOutage ? '断水!' : ''}
                  </div>
                </div>
                <div className="space-y-0.5">
                  <div className="text-[11px] text-[#C5AE92]">仓库容量</div>
                  <div className={totalRawUsed >= build.warehouseCapacity ? 'text-[#F87171] font-bold' : 'text-[#FFF6E5] font-bold'}>
                    {totalRawUsed} / {build.warehouseCapacity}
                  </div>
                </div>
                <div className="space-y-0.5">
                  <div className="text-[11px] text-[#C5AE92]">洗消承载</div>
                  <div className={build.dishwashOverloaded ? 'text-[#F87171] font-bold' : 'text-[#FFF6E5] font-bold'}>
                    脏{world.dirtyDishes} / {build.dishwashCapacity}
                  </div>
                </div>
                <div className="space-y-0.5">
                  <div className="text-[11px] text-[#C5AE92]">宿舍床位</div>
                  <div className={build.unhousedStaffCount > 0 ? 'text-[#F87171] font-bold' : 'text-[#6EE7B7] font-bold'}>
                    员工{world.staff.length} / {build.dormitoryBeds}床
                  </div>
                </div>
              </div>

              {/* Backstage Selectable Regions */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#F6DA8D]">
                      后场房间建造区（已解锁 {unlockedBackSlots.length}/10 块区域）
                    </h3>
                    <p className="text-[11px] text-[#B59876]">
                      初始建议建齐：设备间、洗消间、初级仓库、办公室、员工宿舍；宿舍越高级床位越少但员工越满意！
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {unlockedBackSlots.map((slot) => {
                    const chosenKind = selectedBackstageKindBySlot[slot.slotId] ?? 'warehouse_basic';
                    const chosenDef = BACKSTAGE_ROOM_DEFS[chosenKind];

                    if (!slot.roomKind) {
                      const canBuild = isPrep && world.cash >= chosenDef.buildCost;
                      return (
                        <div key={slot.slotId} className="game-card p-3 rounded-xl space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="font-display text-xs font-bold text-[#93C5FD]">
                              {slot.label} · 后场空地
                            </span>
                            <span className="font-mono-num text-[11px] text-[#C5AE92]">
                              ¥{chosenDef.buildCost}
                            </span>
                          </div>
                          <select
                            value={chosenKind}
                            onChange={(e) =>
                              setSelectedBackstageKindBySlot((prev) => ({
                                ...prev,
                                [slot.slotId]: e.target.value as BackstageRoomKind,
                              }))
                            }
                            className="w-full bg-[#170e09] border border-[#6e4b2e] rounded-lg px-2.5 py-1.5 text-xs text-[#FFF6E5]"
                          >
                            {BUILDABLE_BACKSTAGE_KINDS.map((k) => {
                              const d = BACKSTAGE_ROOM_DEFS[k];
                              return (
                                <option key={k} value={k}>
                                  {d.name}（¥{d.buildCost}）
                                </option>
                              );
                            })}
                          </select>
                          <p className="text-[11px] text-[#B59876] leading-snug">
                            {chosenDef.description}
                          </p>
                          <button
                            type="button"
                            disabled={!canBuild}
                            onClick={() =>
                              runAndRefresh(() => buildBackstageRoom(world, slot.slotId, chosenKind))
                            }
                            className={`w-full py-1.5 rounded-lg text-xs font-bold ${
                              canBuild ? 'game-btn-gold cursor-pointer' : 'game-btn-disabled'
                            }`}
                          >
                            建造「{chosenDef.shortName}」（¥{chosenDef.buildCost}）
                          </button>
                        </div>
                      );
                    }

                    const curDef = BACKSTAGE_ROOM_DEFS[slot.roomKind];
                    const nextCost = slot.level < 3 ? curDef.upgradeCosts[slot.level - 1] : null;
                    const capVal = curDef.capacityByLevel[slot.level - 1];
                    const pwr = curDef.powerDemandByLevel[slot.level - 1];
                    const wtr = curDef.waterDemandByLevel[slot.level - 1];

                    return (
                      <div key={slot.slotId} className="game-card p-3 rounded-xl space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <span className="font-display text-sm font-bold" style={{ color: curDef.accentColor }}>
                              {curDef.name}
                            </span>
                            <span className="ml-1.5 font-mono-num text-xs font-bold text-[#FDE68A]">
                              Lv.{slot.level}
                            </span>
                          </div>
                          <span className="text-[10px] text-[#B59876]">{slot.label}</span>
                        </div>
                        <div className="text-[11px] text-[#C5AE92] font-mono-num flex items-center gap-2 flex-wrap">
                          <span>承载 {capVal}</span>
                          <span>{pwr < 0 ? `发电 +${-pwr}kW` : `耗电 ${pwr}kW`}</span>
                          <span>{wtr < 0 ? `供水 +${-wtr}` : `耗水 ${wtr}`}</span>
                        </div>
                        <p className="text-[11px] text-[#B59876] leading-snug">{curDef.upgradeHint}</p>

                        {/* Warehouse Branch Upgrade (Basic -> Ambient OR Live) */}
                        {slot.roomKind === 'warehouse_basic' ? (
                          <div className="space-y-1.5 pt-1">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={!isPrep || world.cash < 360}
                                onClick={() =>
                                  runAndRefresh(() =>
                                    upgradeBackstageRoom(world, slot.slotId, 'warehouse_ambient')
                                  )
                                }
                                className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold ${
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
                                className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold ${
                                  isPrep && world.cash >= 360
                                    ? 'game-btn-wood text-[#7DD3FC] cursor-pointer'
                                    : 'game-btn-disabled'
                                }`}
                              >
                                转活鲜库 ¥360
                              </button>
                            </div>
                            <button
                              type="button"
                              disabled={!isPrep}
                              onClick={() => runAndRefresh(() => demolishBackstageRoom(world, slot.slotId))}
                              className={`w-full py-1 rounded-lg text-[11px] font-bold ${
                                isPrep
                                  ? 'bg-[#4a1818] hover:bg-[#7f1d1d] border border-[#f87171]/50 text-[#FECACA] cursor-pointer'
                                  : 'game-btn-disabled'
                              }`}
                            >
                              拆除房间
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 pt-1">
                            {nextCost !== null ? (
                              <button
                                type="button"
                                disabled={!isPrep || world.cash < nextCost}
                                onClick={() =>
                                  runAndRefresh(() => upgradeBackstageRoom(world, slot.slotId))
                                }
                                className={`flex-1 py-1.5 rounded-lg text-xs font-bold ${
                                  isPrep && world.cash >= nextCost
                                    ? 'game-btn-gold cursor-pointer'
                                    : 'game-btn-disabled'
                                }`}
                              >
                                升级 Lv.{slot.level + 1}（¥{nextCost}）
                              </button>
                            ) : (
                              <span className="flex-1 text-center text-xs font-bold text-[#6EE7B7] py-1.5">
                                已满级 Lv.3
                              </span>
                            )}
                            <button
                              type="button"
                              disabled={!isPrep}
                              onClick={() => runAndRefresh(() => demolishBackstageRoom(world, slot.slotId))}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold ${
                                isPrep
                                  ? 'bg-[#4a1818] hover:bg-[#7f1d1d] border border-[#f87171]/50 text-[#FECACA] cursor-pointer'
                                  : 'game-btn-disabled'
                              }`}
                            >
                              拆除
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Logistics Carts & Automation */}
              <section className="space-y-2.5 pt-1">
                <h3 className="font-display text-sm font-bold text-[#F6DA8D] flex items-center gap-1.5">
                  <Truck className="w-4 h-4 text-[#7DD3FC]" />
                  后勤运载与自动化设备升级
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {(
                    [
                      {
                        title: '收餐车（前场收桌 → 洗消间）',
                        level: build.logistics.bussingCartLevel,
                        step1Key: 'BUSSING_MANUAL' as LogisticsUpgradeKey,
                        step1Label: `手推收餐车 ¥${LOGISTICS_UPGRADE_COSTS.BUSSING_CART_MANUAL}（一次收4桌）`,
                        step1Cost: LOGISTICS_UPGRADE_COSTS.BUSSING_CART_MANUAL,
                        step2Key: 'BUSSING_AUTO' as LogisticsUpgradeKey,
                        step2Label: `自动巡航收餐车 ¥${LOGISTICS_UPGRADE_COSTS.BUSSING_CART_AUTO}（无人收6桌）`,
                        step2Cost: LOGISTICS_UPGRADE_COSTS.BUSSING_CART_AUTO,
                      },
                      {
                        title: '原材平板拖车（仓库 → 各前场档口）',
                        level: build.logistics.materialCartLevel,
                        step1Key: 'MATERIAL_MANUAL' as LogisticsUpgradeKey,
                        step1Label: `原材平板拖车 ¥${LOGISTICS_UPGRADE_COSTS.MATERIAL_CART_MANUAL}（一次运10份）`,
                        step1Cost: LOGISTICS_UPGRADE_COSTS.MATERIAL_CART_MANUAL,
                        step2Key: 'MATERIAL_AUTO' as LogisticsUpgradeKey,
                        step2Label: `自动原材拖车 ¥${LOGISTICS_UPGRADE_COSTS.MATERIAL_CART_AUTO}（无人补货）`,
                        step2Cost: LOGISTICS_UPGRADE_COSTS.MATERIAL_CART_AUTO,
                      },
                      {
                        title: '餐具平板拖车（洗消间 → 前场消毒柜）',
                        level: build.logistics.tablewareCartLevel,
                        step1Key: 'TABLEWARE_MANUAL' as LogisticsUpgradeKey,
                        step1Label: `餐具平板拖车 ¥${LOGISTICS_UPGRADE_COSTS.TABLEWARE_CART_MANUAL}（一次运6套）`,
                        step1Cost: LOGISTICS_UPGRADE_COSTS.TABLEWARE_CART_MANUAL,
                        step2Key: 'TABLEWARE_AUTO' as LogisticsUpgradeKey,
                        step2Label: `自动餐具拖车 ¥${LOGISTICS_UPGRADE_COSTS.TABLEWARE_CART_AUTO}（无人补消毒柜）`,
                        step2Cost: LOGISTICS_UPGRADE_COSTS.TABLEWARE_CART_AUTO,
                      },
                    ] as const
                  ).map((row) => (
                    <div key={row.title} className="game-card p-3 rounded-xl space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[#FFF6E5]">{row.title}</span>
                        <span className="font-mono-num text-[#7DD3FC]">
                          {row.level === 2 ? '全自动运行中' : row.level === 1 ? '已配手推车' : '纯人工搬运'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {row.level === 0 && (
                          <button
                            type="button"
                            disabled={!isPrep || world.cash < row.step1Cost}
                            onClick={() =>
                              runAndRefresh(() => purchaseLogisticsUpgrade(world, row.step1Key))
                            }
                            className={`flex-1 py-1.5 rounded-lg text-xs font-bold ${
                              isPrep && world.cash >= row.step1Cost
                                ? 'game-btn-gold cursor-pointer'
                                : 'game-btn-disabled'
                            }`}
                          >
                            {row.step1Label}
                          </button>
                        )}
                        {row.level === 1 && (
                          <button
                            type="button"
                            disabled={!isPrep || world.cash < row.step2Cost}
                            onClick={() =>
                              runAndRefresh(() => purchaseLogisticsUpgrade(world, row.step2Key))
                            }
                            className={`flex-1 py-1.5 rounded-lg text-xs font-bold ${
                              isPrep && world.cash >= row.step2Cost
                                ? 'game-btn-gold cursor-pointer'
                                : 'game-btn-disabled'
                            }`}
                          >
                            {row.step2Label}
                          </button>
                        )}
                        {row.level === 2 && (
                          <div className="text-xs font-bold text-[#6EE7B7]">✓ 已升级至全自动无人拖车</div>
                        )}
                      </div>
                    </div>
                  ))}

                  <div className="game-card p-3 rounded-xl space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[#FFF6E5]">洗消间 · 商用自动洗碗机</span>
                      <span className="font-mono-num text-[#7DD3FC]">
                        {build.logistics.autoDishwasher ? '已安装运行' : '人工手洗'}
                      </span>
                    </div>
                    {build.logistics.autoDishwasher ? (
                      <div className="text-xs font-bold text-[#6EE7B7]">
                        ✓ 自动洗碗机运转中（通电通水时高速全自动洗盘）
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={!isPrep || world.cash < LOGISTICS_UPGRADE_COSTS.AUTO_DISHWASHER}
                        onClick={() =>
                          runAndRefresh(() => purchaseLogisticsUpgrade(world, 'AUTO_DISHWASHER'))
                        }
                        className={`w-full py-1.5 rounded-lg text-xs font-bold ${
                          isPrep && world.cash >= LOGISTICS_UPGRADE_COSTS.AUTO_DISHWASHER
                            ? 'game-btn-gold cursor-pointer'
                            : 'game-btn-disabled'
                        }`}
                      >
                        购置商用自动洗碗机（¥{LOGISTICS_UPGRADE_COSTS.AUTO_DISHWASHER}）
                      </button>
                    )}
                  </div>
                </div>
              </section>
            </>
          )}

          {/* ==========================================
              TAB 3: STALL_RD (档口菜品/驻守配置 + 菜品研发)
             ========================================== */}
          {tab === 'STALL_RD' && (
            <>
              <section className="space-y-2.5">
                <h3 className="font-display text-sm font-bold text-[#F6DA8D]">
                  已建档口 · 菜品上架数量与固定员工分配
                </h3>
                {builtStalls.length === 0 ? (
                  <div className="game-inset p-4 rounded-xl text-xs text-[#C5AE92]">
                    尚未建造任何前场档口，请先前往「前场建造」搭建档口！
                  </div>
                ) : (
                  <div className="space-y-3">
                    {builtStalls.map((pad) => {
                      if (!pad.zoneId) return null;
                      const sDef = STALL_TYPE_DEFS[pad.zoneId];
                      const maxDishes = sDef.maxDishesByLevel[pad.level - 1];
                      const maxStaff = sDef.maxStaffByLevel[pad.level - 1];
                      const eligibleDishes = SEAFOOD_CATALOG.filter(
                        (d) =>
                          d.zone === pad.zoneId && build.researchedDishIds.includes(d.id)
                      );
                      const staffing = getStallStaffingSummary(world, pad.padId);
                      const preferredRoleNames = sDef.preferredRoles
                        .map((r) => STAFF_ROLE_META[r].title)
                        .join(' / ');
                      const roleKindLabel =
                        sDef.serviceMode === 'CHEF_PRODUCE'
                          ? '厨师'
                          : sDef.serviceMode === 'CATCH_STAFF'
                            ? '捕捞员'
                            : '驻守员';

                      return (
                        <div key={pad.padId} className="game-card p-3.5 rounded-xl space-y-2.5">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2">
                              <span
                                className="font-display text-sm font-bold"
                                style={{ color: sDef.accentColor }}
                              >
                                {sDef.name} Lv.{pad.level}
                              </span>
                              <span className="text-[11px] text-[#C5AE92]">
                                （{pad.label} · {sDef.serviceModeLabel}）
                              </span>
                            </div>
                            <span className="font-mono-num text-[11px] text-[#DECBB0]">
                              菜品 {pad.dishConfigs.length}/{maxDishes} · 驻守{roleKindLabel}{' '}
                              {pad.assignedStaffIds.length}/{maxStaff}
                            </span>
                          </div>

                          {/* Dish Selection & Target Stock */}
                          <div className="space-y-1.5">
                            <div className="text-[11px] font-bold text-[#E8C97A]">
                              可选已研发菜品（勾选上架并设定台面备货量）：
                            </div>
                            {eligibleDishes.length === 0 ? (
                              <div className="text-[11px] text-[#B59876]">
                                该档口暂无已研发菜品，请前往下方「菜品研发中心」开发新菜！
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                {eligibleDishes.map((dish) => {
                                  const cfg = pad.dishConfigs.find((c) => c.dishId === dish.id);
                                  const active = Boolean(cfg);
                                  return (
                                    <div
                                      key={dish.id}
                                      className={`p-2 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                                        active
                                          ? 'bg-[#2c1b12] border-[#e8c97a]/80'
                                          : 'bg-[#170e09] border-[#593b25]'
                                      }`}
                                    >
                                      <button
                                        type="button"
                                        onClick={() =>
                                          runAndRefresh(() =>
                                            toggleStallDish(world, pad.padId, dish.id)
                                          )
                                        }
                                        className="text-left min-w-0 flex-1 cursor-pointer"
                                      >
                                        <div className="font-bold text-[#FFF6E5] truncate">
                                          {active ? '✓ ' : '+ '}
                                          {dish.shortName}
                                        </div>
                                        <div className="text-[10px] text-[#B59876] font-mono-num">
                                          {cfg
                                            ? `现存 ${cfg.currentStock} / 目标 ${cfg.targetStock}`
                                            : '点击上架'}
                                        </div>
                                      </button>
                                      {cfg && (
                                        <div className="flex items-center gap-1 shrink-0">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              runAndRefresh(() =>
                                                setStallDishTargetStock(
                                                  world,
                                                  pad.padId,
                                                  dish.id,
                                                  cfg.targetStock - 2
                                                )
                                              )
                                            }
                                            className="w-6 h-6 rounded game-btn-wood text-xs font-bold cursor-pointer"
                                          >
                                            -
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              runAndRefresh(() =>
                                                setStallDishTargetStock(
                                                  world,
                                                  pad.padId,
                                                  dish.id,
                                                  cfg.targetStock + 2
                                                )
                                              )
                                            }
                                            className="w-6 h-6 rounded game-btn-wood text-xs font-bold cursor-pointer"
                                          >
                                            +
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          {/* Dedicated Staff Deployment Panel (员工调配面板) */}
                          {staffing && (
                            <div className="rounded-xl bg-[#160e09]/90 border border-[#6e4c2e]/70 p-3 space-y-2.5">
                              {/* Header: Level Requirement + One-Click Quick Dispatch */}
                              <div className="flex items-start sm:items-center justify-between gap-2 flex-wrap">
                                <div className="space-y-0.5">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-xs font-display font-bold text-[#7DD3FC] inline-flex items-center gap-1">
                                      <Users className="w-3.5 h-3.5" />
                                      员工调配面板
                                    </span>
                                    <span
                                      className={`text-[11px] font-mono-num font-bold ${
                                        staffing.isUnderstaffed
                                          ? 'text-[#F87171]'
                                          : staffing.maxStaff === 0
                                            ? 'text-[#C5AE92]'
                                            : 'text-[#6EE7B7]'
                                      }`}
                                    >
                                      {staffing.maxStaff === 0
                                        ? `Lv.${pad.level} 暂无需常驻（升级 Lv.2 解锁 ${staffing.maxStaffByLevel[1]} 位）`
                                        : staffing.minRequiredStaff > 0
                                          ? `Lv.${pad.level} 需至少 ${staffing.minRequiredStaff} 名${roleKindLabel} · 已派 ${staffing.assigned.length}/${staffing.maxStaff} 人`
                                          : `Lv.${pad.level} 可派驻 ${staffing.assigned.length}/${staffing.maxStaff} 人`}
                                    </span>
                                  </div>
                                  <div className="text-[10px] text-[#B59876] flex items-center gap-2 flex-wrap">
                                    <span>
                                      等级编制：Lv.1({staffing.maxStaffByLevel[0]}) → Lv.2(
                                      {staffing.maxStaffByLevel[1]}) → Lv.3(
                                      {staffing.maxStaffByLevel[2]})
                                    </span>
                                    <span className="text-[#E8C97A]">
                                      对口推荐：{preferredRoleNames}（+25% 专精产出）
                                    </span>
                                  </div>
                                </div>

                                {staffing.maxStaff > 0 && (
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {staffing.openSlots > 0 && staffing.idleCandidates.length > 0 ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          runAndRefresh(() => {
                                            quickAssignIdleStaffToStall(world, pad.padId);
                                          })
                                        }
                                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold game-btn-gold inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <Zap className="w-3.5 h-3.5" />
                                        一键分配闲置员工（补 {Math.min(staffing.openSlots, staffing.idleCandidates.length)} 人）
                                      </button>
                                    ) : staffing.openSlots > 0 ? (
                                      <button
                                        type="button"
                                        onClick={() => setTab('STAFF')}
                                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold game-btn-wood text-[#F6DA8D] cursor-pointer"
                                      >
                                        无闲置员工 · 前往招募
                                      </button>
                                    ) : (
                                      <span className="text-[11px] font-bold text-[#6EE7B7] font-mono-num">
                                        ✓ 当前等级编制已满
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>

                              {/* Visual Seat Slots + Aggregate Production Efficiency */}
                              {staffing.maxStaff > 0 && (
                                <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-[#4b311e]/70 text-[11px]">
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-[#C5AE92]">档口工位：</span>
                                    {Array.from({ length: staffing.maxStaff }).map((_, idx) => {
                                      const occ = staffing.assigned[idx];
                                      return (
                                        <span
                                          key={idx}
                                          className={`px-2 py-0.5 rounded border font-mono-num text-[10px] font-bold ${
                                            occ
                                              ? occ.isPreferredRole
                                                ? 'bg-[#1b3a2e] border-[#34d399]/70 text-[#A7F3D0]'
                                                : 'bg-[#2c2115] border-[#e8c97a]/60 text-[#FDE68A]'
                                              : staffing.isUnderstaffed && idx < staffing.minRequiredStaff
                                                ? 'bg-[#421515] border-[#f87171]/70 text-[#FECACA]'
                                                : 'bg-[#1f140d] border-[#593b25] text-[#8E765A]'
                                          }`}
                                        >
                                          {occ
                                            ? `${occ.staff.name}${occ.isPreferredRole ? ' ★对口' : ''}`
                                            : staffing.isUnderstaffed && idx < staffing.minRequiredStaff
                                              ? `空位${idx + 1}(必需)`
                                              : `空位${idx + 1}`}
                                        </span>
                                      );
                                    })}
                                  </div>
                                  <div className="font-mono-num">
                                    {staffing.totalEffectiveRate > 0 ? (
                                      <span className="text-[#6EE7B7] font-bold">
                                        综合产出倍率 ×{staffing.totalEffectiveRate.toFixed(2)}
                                      </span>
                                    ) : staffing.minRequiredStaff > 0 ? (
                                      <span className="text-[#F87171] font-bold">
                                        ⚠ 缺少驻守{roleKindLabel}，档口停产
                                      </span>
                                    ) : (
                                      <span className="text-[#B59876]">由前场服务员巡回补货</span>
                                    )}
                                  </div>
                                </div>
                              )}

                              {/* Assigned Staff Detailed Trait Bonus Cards */}
                              {staffing.assigned.length > 0 && (
                                <div className="space-y-1.5">
                                  <div className="text-[10px] font-bold text-[#DECBB0]">
                                    已指派员工与特性加成状态：
                                  </div>
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                    {staffing.assigned.map((info) => {
                                      const roleMeta = STAFF_ROLE_META[info.staff.role];
                                      return (
                                        <div
                                          key={info.staff.id}
                                          className="rounded-lg bg-[#25170e] border border-[#e8c97a]/55 p-2.5 flex items-start justify-between gap-2"
                                        >
                                          <div className="min-w-0 space-y-1">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                              <span className="text-xs font-bold text-[#FFF6E5]">
                                                {info.staff.name}
                                              </span>
                                              <span
                                                className="text-[10px] font-bold"
                                                style={{ color: roleMeta.color }}
                                              >
                                                {roleMeta.title} · {'★'.repeat(info.staff.tier)}
                                              </span>
                                              <span
                                                className={`text-[10px] font-mono-num font-bold ${
                                                  info.isPreferredRole
                                                    ? 'text-[#6EE7B7]'
                                                    : 'text-[#FBBF24]'
                                                }`}
                                              >
                                                {info.isPreferredRole
                                                  ? `对口专精 +${info.specialistBonusPct}%`
                                                  : '跨岗协助'}
                                              </span>
                                            </div>
                                            <div className="text-[10px] text-[#FDE68A] flex items-center gap-1 flex-wrap">
                                              <Sparkles className="w-3 h-3 shrink-0 text-[#FDE047]" />
                                              <span className="font-bold">{info.traitTitle}</span>
                                              <span className="text-[#C5AE92]">
                                                （{info.traitDetail}）
                                              </span>
                                            </div>
                                            <div className="text-[10px] font-mono-num text-[#B59876] flex items-center gap-2.5 flex-wrap">
                                              <span className="text-[#7DD3FC] font-bold">
                                                有效效率 ×{info.effectiveMultiplier.toFixed(2)}
                                              </span>
                                              <span>士气 {Math.round(info.staff.morale)}%</span>
                                              <span
                                                className={
                                                  info.staff.isResting
                                                    ? 'text-[#F87171]'
                                                    : 'text-[#6EE7B7]'
                                                }
                                              >
                                                {info.staff.isResting ? '休息中(暂停产出)' : '在岗生效中'}
                                              </span>
                                            </div>
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              runAndRefresh(() =>
                                                toggleAssignStaffToStall(world, pad.padId, info.staff.id)
                                              )
                                            }
                                            className="px-2 py-1 rounded-md text-[10px] font-bold bg-[#4a1818] hover:bg-[#7f1d1d] border border-[#f87171]/50 text-[#FECACA] shrink-0 cursor-pointer"
                                          >
                                            撤回
                                          </button>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}

                              {/* Idle Unassigned Staff Quick-Select List */}
                              {staffing.openSlots > 0 && (
                                <div className="space-y-1.5 pt-1 border-t border-[#4b311e]/70">
                                  <div className="flex items-center justify-between gap-2 text-[10px]">
                                    <span className="font-bold text-[#DECBB0]">
                                      闲置可调配员工（{staffing.idleCandidates.length} 人，点击单项快速派驻）：
                                    </span>
                                  </div>
                                  {staffing.idleCandidates.length === 0 ? (
                                    <div className="text-[11px] text-[#B59876]">
                                      当前暂无闲置员工，可撤回其他档口员工或前往「员工宿舍」招募新员工。
                                    </div>
                                  ) : (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                                      {staffing.idleCandidates.map((cand) => {
                                        const roleMeta = STAFF_ROLE_META[cand.staff.role];
                                        return (
                                          <button
                                            key={cand.staff.id}
                                            type="button"
                                            onClick={() =>
                                              runAndRefresh(() =>
                                                toggleAssignStaffToStall(world, pad.padId, cand.staff.id)
                                              )
                                            }
                                            className={`text-left p-2 rounded-lg border transition-colors cursor-pointer ${
                                              cand.isPreferredRole
                                                ? 'bg-[#192b24] border-[#34d399]/60 hover:border-[#6ee7b7] hover:bg-[#1f372d]'
                                                : 'bg-[#21140d] border-[#593b25] hover:border-[#e8c97a] hover:bg-[#2d1b11]'
                                            }`}
                                          >
                                            <div className="flex items-center justify-between gap-1 text-[11px]">
                                              <span className="font-bold text-[#FFF6E5] truncate">
                                                + {cand.staff.name}
                                              </span>
                                              <span
                                                className={`font-mono-num text-[10px] font-bold shrink-0 ${
                                                  cand.isPreferredRole
                                                    ? 'text-[#6EE7B7]'
                                                    : 'text-[#C5AE92]'
                                                }`}
                                              >
                                                {cand.isPreferredRole
                                                  ? `对口 ×${cand.effectiveMultiplier.toFixed(2)}`
                                                  : `×${cand.effectiveMultiplier.toFixed(2)}`}
                                              </span>
                                            </div>
                                            <div className="text-[10px] text-[#B59876] truncate mt-0.5">
                                              <span style={{ color: roleMeta.color }}>
                                                {roleMeta.shortTitle}·{cand.staff.tier}星
                                              </span>
                                              <span> · {cand.staff.bonusTitle}</span>
                                            </div>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Dish R&D Center */}
              <section className="space-y-2.5 pt-2">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#F6DA8D] flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-[#FDE047]" />
                      新菜品研发中心（已研发 {build.researchedDishIds.length} 道）
                    </h3>
                    <p className="text-[11px] text-[#B59876]">
                      需同时满足「店铺与对应档口等级」「厨师星级」「消耗对应原材与研发资金」方可开发新菜。
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {unresearchedDishes.map((dish) => {
                    const st = getDishResearchStatus(world, dish.id);
                    const rawDef = RAW_MATERIAL_DEFS[st.recipe.rawMaterialId];
                    const stallDef = STALL_TYPE_DEFS[dish.zone];
                    return (
                      <div key={dish.id} className="game-card p-3 rounded-xl flex flex-col justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-display text-xs font-bold text-[#FFF6E5]">
                              {dish.name}
                            </span>
                            <span className="text-[10px] font-bold" style={{ color: stallDef.accentColor }}>
                              {stallDef.shortName}
                            </span>
                          </div>
                          <div className="text-[10px] space-y-0.5 font-mono-num">
                            <div className={st.shopOk && st.stallOk ? 'text-[#6EE7B7]' : 'text-[#FCA5A5]'}>
                              {st.shopOk && st.stallOk ? '✓' : '✕'} {st.recipe.minShopLevel}级店 & {stallDef.shortName} Lv.{st.recipe.minStallLevel}
                            </div>
                            <div className={st.chefOk ? 'text-[#6EE7B7]' : 'text-[#FCA5A5]'}>
                              {st.chefOk ? '✓' : '✕'} 需 {st.recipe.requiredChefTier} 星及以上厨师
                            </div>
                            <div className={st.rawOk && st.cashOk ? 'text-[#6EE7B7]' : 'text-[#FCA5A5]'}>
                              {st.rawOk && st.cashOk ? '✓' : '✕'} {rawDef.shortName} {st.rawHave}/{st.recipe.researchRawCost} · ¥{st.recipe.researchCashCost}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!st.canResearch}
                          onClick={() => runAndRefresh(() => researchNewDish(world, dish.id))}
                          className={`w-full py-1.5 rounded-lg text-xs font-bold ${
                            st.canResearch ? 'game-btn-gold cursor-pointer' : 'game-btn-disabled'
                          }`}
                        >
                          {st.canResearch ? '研发新菜' : '条件未满足'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          )}

          {/* ==========================================
              TAB 4: STAFF & DORMITORY
             ========================================== */}
          {tab === 'STAFF' && (
            <div className="space-y-4">
              {/* Dormitory & Shower Housing Status */}
              <div
                className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-3 flex-wrap ${
                  build.unhousedStaffCount > 0
                    ? 'bg-[#3b1414] border-[#f87171]/70 text-[#FECACA]'
                    : 'game-inset text-[#DECBB0]'
                }`}
              >
                <div>
                  <div className="font-bold">
                    员工宿舍承载：{world.staff.length} 名在岗员工 / {build.dormitoryBeds} 个床位
                    {build.unhousedStaffCount > 0 && (
                      <span className="ml-2 text-[#F87171]">
                        ▲ {build.unhousedStaffCount} 名员工无住宿！收尾后满意度骤降并可能直接跑路！
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#B59876] mt-0.5">
                    提示：宿舍越高级单间人数越少（6→4→2床）但员工满意度越高；配建男/女淋浴间可进一步提升同性别员工满意度。
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('BACKSTAGE_BUILD')}
                  className="game-btn-wood px-3 py-1.5 rounded-lg text-xs font-bold text-[#FDE68A] cursor-pointer"
                >
                  去建宿舍/淋浴间
                </button>
              </div>

              {/* Current Staff */}
              <section className="space-y-2">
                <h3 className="font-display text-sm font-bold text-[#F6DA8D]">
                  当前在岗员工（{world.staff.length} 人）
                </h3>
                {world.staff.length === 0 ? (
                  <div className="game-inset p-3.5 rounded-xl text-xs text-[#C5AE92]">
                    尚未雇佣员工，下方人才市场可直接签约招募。
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {world.staff.map((s) => {
                      const roleMeta = STAFF_ROLE_META[s.role];
                      const promoteCost = s.tier === 1 ? 260 : s.tier === 2 ? 520 : null;
                      return (
                        <div key={s.id} className="game-card p-3 rounded-xl flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-display text-sm font-bold text-[#FFF6E5]">
                                {s.name}
                              </span>
                              <span className="text-[10px] font-bold text-[#93C5FD]">
                                {s.gender === 'F' ? '女' : '男'}
                              </span>
                              <span className="text-xs font-bold text-[#E8C97A]">
                                {roleMeta.title} · {s.tier}星
                              </span>
                            </div>
                            <div className="text-[11px] text-[#C5AE92] font-mono-num mt-0.5">
                              周薪 ¥{s.dailyWage} · 满意度 {Math.round(s.morale)}% · 疲劳 {Math.round(s.fatigue)}%
                            </div>
                            <div className="text-[10px] text-[#B59876] truncate">
                              {s.assignedStallPadId ? `固定驻守档口：${s.assignedStallPadId}` : s.activeTaskLabel}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {promoteCost !== null && (
                              <button
                                type="button"
                                disabled={!isPrep || world.cash < promoteCost}
                                onClick={() => onPromoteStaff(s.id)}
                                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold ${
                                  isPrep && world.cash >= promoteCost
                                    ? 'game-btn-gold cursor-pointer'
                                    : 'game-btn-disabled'
                                }`}
                              >
                                升星 ¥{promoteCost}
                              </button>
                            )}
                            {!s.isSpecial && (
                              <button
                                type="button"
                                disabled={!isPrep}
                                onClick={() => onFireStaff(s.id)}
                                className={`px-2 py-1.5 rounded-lg text-[11px] font-bold ${
                                  isPrep
                                    ? 'bg-[#4a1818] text-[#FECACA] border border-[#f87171]/50 cursor-pointer'
                                    : 'game-btn-disabled'
                                }`}
                              >
                                解雇
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Candidates Pool */}
              <section className="space-y-2">
                <h3 className="font-display text-sm font-bold text-[#F6DA8D]">
                  本周招聘市场（次周报到上岗）
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {world.candidates.map((c) => {
                    const roleMeta = STAFF_ROLE_META[c.role];
                    const canHire = isPrep && world.cash >= c.hireCost;
                    return (
                      <div key={c.candidateId} className="game-card p-3 rounded-xl flex flex-col justify-between gap-2">
                        <div>
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-display text-sm font-bold text-[#FFF6E5]">
                              {c.name}
                            </span>
                            <span className="text-xs font-bold text-[#E8C97A]">
                              {roleMeta.title} · {c.tier}星
                            </span>
                          </div>
                          <div className="text-[11px] text-[#C5AE92] font-mono-num mt-0.5">
                            签约费 ¥{c.hireCost} · 周薪 ¥{c.dailyWage}
                          </div>
                          <div className="text-[11px] text-[#B59876] mt-0.5">{c.bonusDetail}</div>
                        </div>
                        <button
                          type="button"
                          disabled={!canHire}
                          onClick={() => onHireStaff(c.candidateId)}
                          className={`w-full py-1.5 rounded-lg text-xs font-bold ${
                            canHire ? 'game-btn-gold cursor-pointer' : 'game-btn-disabled'
                          }`}
                        >
                          签约招募（¥{c.hireCost}）
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          )}

          {/* ==========================================
              TAB 5: EXPAND (5级地图扩建体系)
             ========================================== */}
          {tab === 'EXPAND' && (
            <div className="space-y-3.5">
              <div className="game-inset p-3.5 rounded-xl flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <div className="font-display text-sm font-bold text-[#F6DA8D]">
                    当前规模：{world.shopLevel}级店 · {tierDef.title}
                  </div>
                  <div className="text-xs text-[#C5AE92] mt-0.5 font-mono-num">
                    老板等级 Lv.{world.playerLevel} · 最多 {tierDef.maxTables} 张餐桌 · {tierDef.maxStalls} 个档口 · {tierDef.maxBackstageRooms} 间后场房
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
                      className={`game-card p-3 rounded-xl flex flex-col justify-between gap-2.5 ${
                        isCurrent
                          ? 'border-[#e8c97a] bg-[#2a1b12]'
                          : isUnlocked
                            ? 'opacity-85'
                            : ''
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-display text-sm font-bold text-[#FFF6E5]">
                            {lv}级店
                          </span>
                          <span className="text-[10px] font-bold text-[#E8C97A]">
                            {isCurrent ? '当前规模' : isUnlocked ? '已达成' : `需老板Lv.${t.requiredPlayerLevel}`}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-[#F6DA8D]">{t.title}</div>
                        <div className="text-[11px] text-[#DECBB0] font-mono-num space-y-0.5">
                          <div>餐桌上限：{t.maxTables} 张</div>
                          <div>档口区位：{t.maxStalls} 块</div>
                          <div>后场房间：{t.maxBackstageRooms} 间</div>
                          <div>
                            地图：{t.frontW}×{t.frontH}
                          </div>
                        </div>
                        {lv > 1 && (
                          <div className="text-[11px] text-[#B59876] font-mono-num pt-1 border-t border-[#593b25]/60">
                            费用 ¥{t.expandCost.toLocaleString()} · 停业 {t.closureWeeks} 周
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
                            {world.playerLevel < t.requiredPlayerLevel
                              ? `需老板Lv.${t.requiredPlayerLevel}`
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
        </div>
      </div>
    </div>
  );
}
