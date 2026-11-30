import React, { useRef, useState } from 'react';
import {
  Armchair,
  Building2,
  Droplets,
  Hammer,
  Store,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  BACKSTAGE_ROOM_DEFS,
  FRONT_FIXTURE_COSTS,
  getMapExpansionTier,
  STALL_TYPE_DEFS,
} from '../data/buildingConfig';
import { ensureBuildState, getActiveTableCount } from '../engine/buildingSystem';
import { BackstageRoomKind, BuffetZoneId, GameWorld } from '../types/game';
import { sound } from '../utils/sound';

export type BuildPaletteTab = 'FIXTURES' | 'STALLS' | 'BACKSTAGE' | 'DEMOLISH';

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
    desc: '前场餐具补给点，顾客就餐前自行取用净餐具。',
    accent: '#38BDF8',
  },
  {
    kind: 'SAUCE_BAR',
    name: '小料台',
    desc: '顾客自配蘸料与葱蒜香油，显著提升满意评分。',
    accent: '#F59E0B',
  },
  {
    kind: 'BROTH_COUNTER',
    name: '锅底台',
    desc: '前场现熬出锅操作台，加快配锅速度并大幅缩短传锅动线。',
    accent: '#FB923C',
  },
];

export function BuildPaletteModal({
  world,
  initialTab = 'FIXTURES',
  onSelectBuilding,
  onClose,
}: BuildPaletteModalProps) {
  const [tab, setTab] = useState<BuildPaletteTab>(initialTab);
  const dragStartRef = useRef<{
    x: number;
    y: number;
    selection: ActiveBuildSelection;
  } | null>(null);

  const build = ensureBuildState(world);
  const tier = getMapExpansionTier(world.shopLevel);
  const activeTables = getActiveTableCount(world);
  const sterilizerCount = build.frontFixtures.filter((f) => f.kind === 'STERILIZER').length;
  const sauceBarCount = build.frontFixtures.filter((f) => f.kind === 'SAUCE_BAR').length;
  const brothCounterCount = build.frontFixtures.filter((f) => f.kind === 'BROTH_COUNTER').length;
  const emptyStallCount = build.frontStalls.filter(
    (s) => s.minShopLevel <= world.shopLevel && s.zoneId === null
  ).length;
  const emptyBackstageCount = build.backstageSlots.filter(
    (s) => s.minShopLevel <= world.shopLevel && s.roomKind === null
  ).length;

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
        className="game-panel mobile-modal-frame w-full max-w-[820px] max-h-[86dvh] rounded-2xl flex flex-col overflow-hidden border-2 border-[#c9a45c]/80 shadow-[0_24px_64px_rgba(0,0,0,0.85)]"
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
              <h2 className="font-display text-base font-bold text-[#FFF6E5] truncate">
                建筑建造蓝图
              </h2>
              <p className="text-[11px] text-[#C5AE92] truncate">
                选中或拖出建筑至地图选位 · 绿框可建 / 红框不可建 · 双击确认落成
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
              aria-label="关闭建筑蓝图"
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
                sub: `${emptyStallCount}空位`,
                icon: Store,
              },
              {
                id: 'BACKSTAGE',
                label: '后场房间',
                sub: `${emptyBackstageCount}空房位`,
                icon: Building2,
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

        {/* Cards Grid */}
        <div className="p-4 overflow-y-auto touch-scroll flex-1">
          {tab === 'FIXTURES' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {FIXTURE_CARDS.map((fx) => {
                const cost = FRONT_FIXTURE_COSTS[fx.kind];
                const atLimit = fx.kind === 'TABLE' && activeTables >= tier.maxTables;
                const noCash = world.cash < cost;
                const disabled = atLimit || noCash;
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
                    className={`text-left rounded-xl p-3.5 border transition-all select-none flex flex-col justify-between gap-2.5 min-h-[124px] ${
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
                        {atLimit ? '已达桌数上限' : noCash ? '资金不足' : '拖拽/点击摆放'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {tab === 'STALLS' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {Object.values(STALL_TYPE_DEFS).map((def) => {
                const noCash = world.cash < def.buildCost;
                const noSlot = emptyStallCount === 0;
                const disabled = noCash || noSlot;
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
                        ? 'bg-[#1a110c]/70 border-[#442d1d] opacity-55 cursor-not-allowed'
                        : 'bg-[#25160e] border-[#6b472b] hover:border-[#e8c97a] hover:bg-[#311d12] cursor-grab active:cursor-grabbing'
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
                      <div className="text-[10px] text-[#E8C97A]/90 mt-1">
                        {def.serviceModeLabel}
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
                        {noSlot ? '无空档口位' : noCash ? '资金不足' : '拖至档口位'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {tab === 'BACKSTAGE' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {Object.values(BACKSTAGE_ROOM_DEFS).map((def) => {
                const alreadyUnique =
                  Boolean(def.unique) &&
                  build.backstageSlots.some((s) => s.roomKind === def.kind);
                const noCash = world.cash < def.buildCost;
                const noSlot = emptyBackstageCount === 0;
                const disabled = alreadyUnique || noCash || noSlot;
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
                          ? '已建成(唯一)'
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
          )}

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
                  进入拆除模式后，将光标移至前场餐桌、消毒柜、小料台、固定档口或后场房间上，
                  红框锁定目标后双击确认拆除并返还部分建造费用。
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  handleCardClick(
                    { category: 'DEMOLISH', label: '拆除工具', cost: 0 },
                    false
                  )
                }
                className="px-6 py-2.5 min-h-[44px] rounded-xl bg-[#7f1d1d] hover:bg-[#991b1b] border border-[#f87171] text-sm font-bold text-[#FFF6E5] cursor-pointer transition-colors"
              >
                启用拆除工具
              </button>
            </div>
          )}
        </div>

        {/* Footer Tip */}
        <div className="px-4 py-2.5 border-t border-[#4b311e] bg-[#180e09]/90 flex items-center justify-between gap-2 text-[11px] text-[#C5AE92] shrink-0">
          <span>提示：选择任意建造项目施工后，本周将进入施工停业筹备，下周正式营业。</span>
          <span className="font-mono-num text-[#E8C97A] shrink-0 hidden sm:inline">
            双击地图确认 · Esc 退出
          </span>
        </div>
      </div>
    </div>
  );
}
