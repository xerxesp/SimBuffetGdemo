import { useState } from 'react';
import { ChefHat, Sparkles, Store, UserCheck, Users, X, Zap } from 'lucide-react';
import { STALL_TYPE_DEFS } from '../data/buildingConfig';
import {
  getRequiredTraitForStall,
  SEAFOOD_CATALOG,
  STAFF_ROLE_META,
  STAFF_SKILL_TRAIT_META,
} from '../data/gameConfig';
import {
  demolishFrontStall,
  ensureBuildState,
  getStallStaffingSummary,
  quickAssignIdleStaffToStall,
  setStallDishTargetStock,
  toggleAssignStaffToStall,
  toggleStallDish,
  upgradeFrontStall,
} from '../engine/buildingSystem';
import { GameWorld } from '../types/game';
import { sound } from '../utils/sound';

interface StallConfigModalProps {
  world: GameWorld;
  focusedPadId?: string | null;
  onRefreshWorld: () => void;
  onOpenBuildStalls: () => void;
  onOpenStaffModal: () => void;
  onClose: () => void;
}

export function StallConfigModal({
  world,
  focusedPadId = null,
  onRefreshWorld,
  onOpenBuildStalls,
  onOpenStaffModal,
  onClose,
}: StallConfigModalProps) {
  const build = ensureBuildState(world);
  const isPrep = world.phase === 'PREP';
  const builtStalls = build.frontStalls.filter(
    (s) => s.minShopLevel <= world.shopLevel && s.zoneId !== null
  );

  const [selectedPadId, setSelectedPadId] = useState<string | 'ALL'>(() => {
    if (focusedPadId && builtStalls.some((s) => s.padId === focusedPadId)) {
      return focusedPadId;
    }
    return 'ALL';
  });

  const visibleStalls =
    selectedPadId === 'ALL'
      ? builtStalls
      : builtStalls.filter((s) => s.padId === selectedPadId);

  const managerTraits = world.player.traits ?? [];

  const runAndRefresh = (fn: () => boolean | void) => {
    fn();
    onRefreshWorld();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4"
      onClick={onClose}
    >
      <div
        className="game-panel mobile-modal-frame w-full max-w-[920px] max-h-[86dvh] rounded-2xl flex flex-col overflow-hidden border-2 border-[#c9a45c]/80 shadow-[0_24px_64px_rgba(0,0,0,0.85)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#593b25] bg-[#21130c]/90 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#3a2214] border border-[#e8c97a]/70 flex items-center justify-center shrink-0">
              <ChefHat className="w-4 h-4 text-[#F6DA8D]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-[#FFF6E5] truncate">
                档口配置（菜品配置与员工调配）
              </h2>
              <p className="text-[11px] text-[#C5AE92] truncate">
                双击地图已建档口可直达对应档口 · 厨师一律站立于档口后方出品 · 营业中单击档口可由店长代班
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
              aria-label="关闭档口配置"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Stall Selector Strip */}
        {builtStalls.length > 0 && (
          <div className="px-4 pt-2.5 pb-2 border-b border-[#4b311e] bg-[#1b100a]/80 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                setSelectedPadId('ALL');
              }}
              className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-bold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedPadId === 'ALL'
                  ? 'bg-[#422818] border-[#e8c97a] text-[#FFF6E5]'
                  : 'bg-[#22140d] border-[#593b25] text-[#C5AE92] hover:border-[#b6924d] hover:text-[#FFF6E5]'
              }`}
            >
              全部档口 ({builtStalls.length})
            </button>
            {builtStalls.map((pad) => {
              if (!pad.zoneId) return null;
              const def = STALL_TYPE_DEFS[pad.zoneId];
              const active = selectedPadId === pad.padId;
              return (
                <button
                  key={pad.padId}
                  type="button"
                  onClick={() => {
                    sound.playClick();
                    setSelectedPadId(pad.padId);
                  }}
                  className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-bold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#422818] border-[#e8c97a] text-[#FFF6E5]'
                      : 'bg-[#22140d] border-[#593b25] text-[#C5AE92] hover:border-[#b6924d] hover:text-[#FFF6E5]'
                  }`}
                >
                  <span style={{ color: active ? '#FFF6E5' : def.accentColor }}>
                    {def.shortName}
                  </span>
                  <span className="ml-1 font-mono-num text-[10px] opacity-80">Lv.{pad.level}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Body */}
        <div className="p-4 overflow-y-auto touch-scroll flex-1 space-y-3.5">
          {builtStalls.length === 0 ? (
            <div className="rounded-xl bg-[#180e09] border border-[#593b25] p-6 text-center space-y-3">
              <Store className="w-8 h-8 text-[#F6DA8D] mx-auto" />
              <div className="text-sm font-bold text-[#FFF6E5]">前场尚未建造任何档口</div>
              <p className="text-xs text-[#C5AE92]">
                请先打开「建筑建造 → 前场档口」将档口拖放到前厅档口位，落成后即可在此配置上架菜品与派驻厨师。
              </p>
              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  onClose();
                  onOpenBuildStalls();
                }}
                className="game-btn-gold px-4 py-2 rounded-lg text-xs font-bold cursor-pointer"
              >
                前往建造前场档口
              </button>
            </div>
          ) : (
            visibleStalls.map((pad) => {
              if (!pad.zoneId) return null;
              const sDef = STALL_TYPE_DEFS[pad.zoneId];
              const maxDishes = sDef.maxDishesByLevel[pad.level - 1];
              const maxStaff = sDef.maxStaffByLevel[pad.level - 1];
              const nextCost = pad.level < 3 ? sDef.upgradeCosts[pad.level - 1] : null;
              const canUpgrade = isPrep && nextCost !== null && world.cash >= nextCost;
              const eligibleDishes = SEAFOOD_CATALOG.filter(
                (d) => d.zone === pad.zoneId && build.researchedDishIds.includes(d.id)
              );
              const staffing = getStallStaffingSummary(world, pad.padId);
              const reqTrait = getRequiredTraitForStall(pad.zoneId);
              const reqTraitMeta = STAFF_SKILL_TRAIT_META[reqTrait];
              const managerCanSubstitute = managerTraits.includes(reqTrait);
              const preferredRoleNames = sDef.preferredRoles
                .map((r) => STAFF_ROLE_META[r].title)
                .join(' / ');
              const roleKindLabel =
                sDef.serviceMode === 'CHEF_PRODUCE'
                  ? '厨师'
                  : sDef.serviceMode === 'CATCH_STAFF'
                    ? '活鲜师'
                    : '驻守员';

              return (
                <div
                  key={pad.padId}
                  className="rounded-xl bg-[#25160e] border border-[#6b472b] p-3.5 space-y-3"
                >
                  {/* Stall Title + Upgrade/Demolish + Manager Substitute Hint */}
                  <div className="flex items-start sm:items-center justify-between gap-2 flex-wrap border-b border-[#4b311e] pb-2.5">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className="font-display text-base font-bold"
                          style={{ color: sDef.accentColor }}
                        >
                          {sDef.name} Lv.{pad.level}
                        </span>
                        <span className="text-[11px] text-[#C5AE92]">
                          {pad.label} · {sDef.serviceModeLabel}
                        </span>
                        <span
                          className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#180e09] border border-[#593b25]"
                          style={{ color: reqTraitMeta.color }}
                        >
                          需要特性：{reqTraitMeta.label}
                        </span>
                      </div>
                      <div className="text-[11px] flex items-center gap-2 flex-wrap">
                        <span className="font-mono-num text-[#DECBB0]">
                          菜品槽 {pad.dishConfigs.length}/{maxDishes} · 驻守 {pad.assignedStaffIds.length}/{maxStaff} · 耗电 {sDef.powerDemandByLevel[pad.level - 1]}kW
                        </span>
                        {managerCanSubstitute ? (
                          <span className="text-[#6EE7B7] font-semibold inline-flex items-center gap-0.5">
                            <UserCheck className="w-3 h-3" />
                            店长可代班（营业中单击地图档口）
                          </span>
                        ) : (
                          <span className="text-[#B59876]">
                            （店长研习「{reqTraitMeta.label}」后可亲临代班）
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {nextCost !== null ? (
                        <button
                          type="button"
                          disabled={!canUpgrade}
                          onClick={() => runAndRefresh(() => upgradeFrontStall(world, pad.padId))}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                            canUpgrade ? 'game-btn-gold cursor-pointer' : 'game-btn-disabled'
                          }`}
                        >
                          {isPrep ? `升级 Lv.${pad.level + 1}（¥${nextCost}）` : `Lv.${pad.level} (筹备期可升)`}
                        </button>
                      ) : (
                        <span className="px-2.5 py-1 rounded-lg bg-[#172c22] border border-[#34d399]/60 text-[11px] font-bold text-[#6EE7B7]">
                          已满级 Lv.3
                        </span>
                      )}
                      {isPrep && (
                        <button
                          type="button"
                          onClick={() => {
                            runAndRefresh(() => demolishFrontStall(world, pad.padId));
                            if (selectedPadId === pad.padId) setSelectedPadId('ALL');
                          }}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-[#4a1818] hover:bg-[#7f1d1d] border border-[#f87171]/50 text-[#FECACA] cursor-pointer"
                        >
                          拆除
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Part 1: 菜品配置 */}
                  <div className="space-y-1.5">
                    <div className="text-xs font-display font-bold text-[#E8C97A]">
                      菜品配置（勾选上架菜品并调整目标备货量）
                    </div>
                    {eligibleDishes.length === 0 ? (
                      <div className="text-[11px] text-[#B59876]">
                        该档口暂无已研发菜品，请前往「菜品研发」解锁对应菜品。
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
                                  ? 'bg-[#2e1c11] border-[#e8c97a]/80'
                                  : 'bg-[#170e09] border-[#593b25]'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  runAndRefresh(() => toggleStallDish(world, pad.padId, dish.id))
                                }
                                className="text-left min-w-0 flex-1 cursor-pointer"
                              >
                                <div className="font-bold text-[#FFF6E5] truncate">
                                  {active ? '✓ ' : '+ '}
                                  {dish.shortName}
                                </div>
                                <div className="text-[10px] text-[#B59876] font-mono-num">
                                  {cfg
                                    ? `库存 ${cfg.currentStock} / 目标 ${cfg.targetStock}`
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

                  {/* Part 2: 员工配置与调配面板 */}
                  {staffing && (
                    <div className="rounded-xl bg-[#160e09]/90 border border-[#6e4c2e]/70 p-3 space-y-2.5">
                      <div className="flex items-start sm:items-center justify-between gap-2 flex-wrap">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-display font-bold text-[#7DD3FC] inline-flex items-center gap-1">
                              <Users className="w-3.5 h-3.5" />
                              员工配置与调配面板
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
                              编制：Lv.1({staffing.maxStaffByLevel[0]}) → Lv.2(
                              {staffing.maxStaffByLevel[1]}) → Lv.3({staffing.maxStaffByLevel[2]})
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
                                onClick={() => {
                                  sound.playClick();
                                  onClose();
                                  onOpenStaffModal();
                                }}
                                className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold game-btn-wood text-[#F6DA8D] cursor-pointer"
                              >
                                无闲置员工 · 去招募
                              </button>
                            ) : (
                              <span className="text-[11px] font-bold text-[#6EE7B7] font-mono-num">
                                ✓ 当前等级编制已满
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {staffing.maxStaff > 0 && (
                        <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-[#4b311e]/70 text-[11px]">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[#C5AE92]">档口后方工位：</span>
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
                                ⚠ 缺少驻守{roleKindLabel}（可用店长代班或派人）
                              </span>
                            ) : (
                              <span className="text-[#B59876]">由服务员巡回补货</span>
                            )}
                          </div>
                        </div>
                      )}

                      {staffing.assigned.length > 0 && (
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
                                        info.isPreferredRole ? 'text-[#6EE7B7]' : 'text-[#FBBF24]'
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
                                    <span className="text-[#C5AE92]">（{info.traitDetail}）</span>
                                  </div>
                                  <div className="text-[10px] font-mono-num text-[#B59876] flex items-center gap-2.5">
                                    <span className="text-[#7DD3FC] font-bold">
                                      效率 ×{info.effectiveMultiplier.toFixed(2)}
                                    </span>
                                    <span>满意 {Math.round(info.staff.morale)}%</span>
                                    <span
                                      className={
                                        info.staff.isResting ? 'text-[#F87171]' : 'text-[#6EE7B7]'
                                      }
                                    >
                                      {info.staff.isResting ? '休息中' : '档口后方在岗'}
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
                      )}

                      {staffing.openSlots > 0 && staffing.idleCandidates.length > 0 && (
                        <div className="space-y-1.5 pt-1 border-t border-[#4b311e]/70">
                          <div className="text-[10px] font-bold text-[#DECBB0]">
                            闲置可调配员工（点击快速派驻至此档口）：
                          </div>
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
                                        cand.isPreferredRole ? 'text-[#6EE7B7]' : 'text-[#C5AE92]'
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
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
