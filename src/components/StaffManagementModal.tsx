import { useState } from 'react';
import { Award, BedDouble, Sparkles, UserCheck, Users, X } from 'lucide-react';
import {
  getDefaultTraitsForRole,
  getStaffCategory,
  STAFF_CATEGORY_META,
  STAFF_ROLE_META,
  STAFF_SKILL_TRAIT_META,
} from '../data/gameConfig';
import { ensureBuildState } from '../engine/buildingSystem';
import { trainManagerTrait } from '../engine/simulation';
import { GameWorld, StaffCategory, StaffSkillTrait } from '../types/game';
import { sound } from '../utils/sound';

type StaffFilterTab = 'ALL' | StaffCategory;

interface StaffManagementModalProps {
  world: GameWorld;
  onHireStaff: (candidateId: string) => void;
  onPromoteStaff: (staffId: string) => void;
  onFireStaff: (staffId: string) => void;
  onOpenDormitoryBuild: () => void;
  onRefreshWorld: () => void;
  onClose: () => void;
}

const ALL_SKILL_TRAITS: StaffSkillTrait[] = [
  'STOCKER',
  'RUNNER',
  'SETTER',
  'BUSSER',
  'HOT_CHEF',
  'LIVE_SEAFOOD',
  'SASHIMI',
];

export function StaffManagementModal({
  world,
  onHireStaff,
  onPromoteStaff,
  onFireStaff,
  onOpenDormitoryBuild,
  onRefreshWorld,
  onClose,
}: StaffManagementModalProps) {
  const [filterTab, setFilterTab] = useState<StaffFilterTab>('ALL');
  const [confirmFireId, setConfirmFireId] = useState<string | null>(null);
  const build = ensureBuildState(world);
  const isPrep = world.phase === 'PREP';
  const managerTraits = world.player.traits ?? [];

  const filteredStaff = world.staff.filter((s) => {
    if (filterTab === 'ALL') return true;
    const cat = s.staffCategory ?? getStaffCategory(s.role);
    return cat === filterTab;
  });

  const filteredCandidates = world.candidates.filter((c) => {
    if (filterTab === 'ALL') return true;
    const cat = c.staffCategory ?? getStaffCategory(c.role);
    return cat === filterTab;
  });

  const countByCat = (cat: StaffCategory) =>
    world.staff.filter((s) => (s.staffCategory ?? getStaffCategory(s.role)) === cat).length;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4"
      onClick={onClose}
    >
      <div
        className="game-panel mobile-modal-frame w-full max-w-[900px] max-h-[86dvh] rounded-2xl flex flex-col overflow-hidden border-2 border-[#c9a45c]/80 shadow-[0_24px_64px_rgba(0,0,0,0.85)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#593b25] bg-[#21130c]/90 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#3a2214] border border-[#e8c97a]/70 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4 text-[#F6DA8D]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-[#FFF6E5] truncate">
                员工管理与店长特性
              </h2>
              <p className="text-[11px] text-[#C5AE92] truncate">
                三大岗系（服务员 · 厨师 · 其他独立岗位）｜店长掌握特性后，营业中单击档口即可亲自代班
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
              aria-label="关闭员工管理"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="px-4 pt-2.5 pb-2 border-b border-[#4b311e] bg-[#1b100a]/80 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          {(
            [
              { id: 'ALL', label: '全部员工', count: world.staff.length },
              { id: 'WAITER', label: STAFF_CATEGORY_META.WAITER.label, count: countByCat('WAITER') },
              { id: 'CHEF', label: STAFF_CATEGORY_META.CHEF.label, count: countByCat('CHEF') },
              { id: 'OTHER', label: STAFF_CATEGORY_META.OTHER.label, count: countByCat('OTHER') },
            ] as const
          ).map((t) => {
            const active = filterTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  sound.playClick();
                  setFilterTab(t.id);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg text-xs font-bold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#422818] border-[#e8c97a] text-[#FFF6E5]'
                    : 'bg-[#22140d] border-[#593b25] text-[#C5AE92] hover:border-[#b6924d] hover:text-[#FFF6E5]'
                }`}
              >
                <span>{t.label}</span>
                <span className="font-mono-num text-[10px] opacity-80">{t.count}人</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Body */}
        <div className="p-4 overflow-y-auto touch-scroll flex-1 space-y-4">
          {/* Section 1: Manager Substitute Traits */}
          <section className="rounded-xl bg-[#24150d] border border-[#c9a45c]/55 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 text-[#F6DA8D]" />
                <h3 className="font-display text-sm font-bold text-[#F6DA8D]">
                  店长岗位特性（营业中单击档口即可上台代班）
                </h3>
              </div>
              <span className="font-mono-num text-[11px] text-[#DECBB0]">
                已掌握 {managerTraits.length}/{ALL_SKILL_TRAITS.length} 项
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {ALL_SKILL_TRAITS.map((trait) => {
                const meta = STAFF_SKILL_TRAIT_META[trait];
                const owned = managerTraits.includes(trait);
                const canTrain = !owned && world.cash >= meta.trainCost;
                return (
                  <div
                    key={trait}
                    className={`rounded-lg p-2.5 border flex flex-col justify-between gap-2 ${
                      owned
                        ? 'bg-[#172c22] border-[#34d399]/65'
                        : 'bg-[#1a100a] border-[#593b25]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className="text-xs font-bold"
                          style={{ color: owned ? '#6EE7B7' : meta.color }}
                        >
                          {meta.label}
                        </span>
                        <span className="text-[10px] text-[#B59876]">
                          {meta.category === 'CHEF' ? '厨师系' : '服务系'}
                        </span>
                      </div>
                      <p className="text-[10px] text-[#C5AE92] mt-0.5 leading-snug">
                        {meta.description}
                      </p>
                    </div>
                    {owned ? (
                      <div className="text-[10px] font-bold text-[#6EE7B7] inline-flex items-center gap-1">
                        <UserCheck className="w-3 h-3" />
                        已掌握 · 可代班
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={!canTrain}
                        onClick={() => {
                          trainManagerTrait(world, trait);
                          onRefreshWorld();
                        }}
                        className={`w-full py-1 rounded text-[11px] font-bold ${
                          canTrain ? 'game-btn-gold cursor-pointer' : 'game-btn-disabled'
                        }`}
                      >
                        研习 ¥{meta.trainCost}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Dormitory Housing Banner */}
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-center justify-between gap-3 flex-wrap ${
              build.unhousedStaffCount > 0
                ? 'bg-[#3b1414] border-[#f87171]/70 text-[#FECACA]'
                : 'bg-[#1a0f0a] border-[#593b25] text-[#DECBB0]'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <BedDouble className="w-4 h-4 text-[#F6DA8D] shrink-0" />
              <div>
                <span className="font-bold">
                  宿舍床位：{world.staff.length} 名在岗员工 / {build.dormitoryBeds} 床位
                </span>
                {build.unhousedStaffCount > 0 ? (
                  <span className="ml-2 text-[#F87171] font-semibold">
                    （缺 {build.unhousedStaffCount} 床！员工收尾后满意度将骤降）
                  </span>
                ) : (
                  <span className="ml-2 text-[#B59876]">
                    · 疲劳员工会在宿舍或前场空闲餐桌休息恢复
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onClose();
                onOpenDormitoryBuild();
              }}
              className="px-3 py-1.5 rounded-lg bg-[#2b1910] border border-[#b6924d] text-[11px] font-bold text-[#F6DA8D] hover:bg-[#3d2517] cursor-pointer whitespace-nowrap"
            >
              前往后场建宿舍
            </button>
          </div>

          {/* Category Description */}
          {filterTab !== 'ALL' && (
            <div className="text-[11px] text-[#C5AE92] px-1">
              <strong style={{ color: STAFF_CATEGORY_META[filterTab].color }}>
                {STAFF_CATEGORY_META[filterTab].label}：
              </strong>
              {STAFF_CATEGORY_META[filterTab].description}
            </div>
          )}

          {/* Section 2: Hired Staff Roster */}
          <section className="space-y-2">
            <h3 className="font-display text-sm font-bold text-[#F6DA8D]">
              在岗员工名单（{filteredStaff.length} 人）
            </h3>
            {filteredStaff.length === 0 ? (
              <div className="rounded-xl bg-[#180e09] border border-[#4b311e] p-4 text-xs text-[#C5AE92]">
                当前分类暂无在岗员工，可在下方招聘市场直接签约招募。
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {filteredStaff.map((s) => {
                  const roleMeta = STAFF_ROLE_META[s.role];
                  const cat = s.staffCategory ?? getStaffCategory(s.role);
                  const catMeta = STAFF_CATEGORY_META[cat];
                  const traits =
                    s.skillTraits && s.skillTraits.length > 0
                      ? s.skillTraits
                      : getDefaultTraitsForRole(s.role, s.tier, 0);
                  const promoteCost = s.tier === 1 ? 260 : s.tier === 2 ? 520 : null;
                  const assignedStall = s.assignedStallPadId
                    ? build.frontStalls.find((st) => st.padId === s.assignedStallPadId)
                    : null;

                  return (
                    <div
                      key={s.id}
                      className="rounded-xl bg-[#25160e] border border-[#6b472b] p-3 flex items-start justify-between gap-2.5"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-display text-sm font-bold text-[#FFF6E5]">
                            {s.name}
                          </span>
                          <span
                            className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#180e09] border border-[#593b25]"
                            style={{ color: catMeta.color }}
                          >
                            {catMeta.shortLabel}
                          </span>
                          <span className="text-xs font-bold text-[#E8C97A]">
                            {roleMeta.title} · {'★'.repeat(s.tier)}
                          </span>
                        </div>

                        {traits.length > 0 && (
                          <div className="flex items-center gap-1 flex-wrap">
                            {traits.map((t) => (
                              <span
                                key={t}
                                className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#1b100a] border border-[#593b25]"
                                style={{ color: STAFF_SKILL_TRAIT_META[t].color }}
                              >
                                {STAFF_SKILL_TRAIT_META[t].label}
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="text-[11px] text-[#C5AE92] font-mono-num">
                          周薪 ¥{s.dailyWage} · 满意 {Math.round(s.morale)}% · 疲劳 {Math.round(s.fatigue)}%
                        </div>
                        <div className="text-[10px] text-[#B59876] truncate">
                          {assignedStall
                            ? `驻守档口：${assignedStall.label}`
                            : s.activeTaskLabel}
                        </div>
                      </div>

                      <div className="flex flex-col gap-1.5 shrink-0">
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
                        {confirmFireId === s.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmFireId(null);
                                onFireStaff(s.id);
                              }}
                              className="px-2 py-1.5 rounded-lg text-[11px] font-bold bg-[#b91c1c] hover:bg-[#dc2626] text-[#FFF6E5] border border-[#fca5a5]/70 cursor-pointer whitespace-nowrap"
                            >
                              确认解雇
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                sound.playClick();
                                setConfirmFireId(null);
                              }}
                              className="px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-[#22140d] hover:bg-[#311d12] text-[#C5AE92] border border-[#6b472b] cursor-pointer whitespace-nowrap"
                            >
                              取消
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              sound.playClick();
                              setConfirmFireId(s.id);
                            }}
                            className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#4a1818] hover:bg-[#7f1d1d] text-[#FECACA] border border-[#f87171]/50 cursor-pointer whitespace-nowrap"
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

          {/* Section 3: Recruitment Pool */}
          <section className="space-y-2 pt-2 border-t border-[#4b311e]">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="font-display text-sm font-bold text-[#F6DA8D] flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#FDE047]" />
                本周招聘市场（筹备期签约即上岗）
              </h3>
              <span className="text-[11px] text-[#B59876]">
                高星服务员与厨师自动携带多项跨岗特性
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {filteredCandidates.map((c) => {
                const roleMeta = STAFF_ROLE_META[c.role];
                const cat = c.staffCategory ?? getStaffCategory(c.role);
                const catMeta = STAFF_CATEGORY_META[cat];
                const traits =
                  c.skillTraits && c.skillTraits.length > 0
                    ? c.skillTraits
                    : getDefaultTraitsForRole(c.role, c.tier, 0);
                const canHire = isPrep && world.cash >= c.hireCost;
                return (
                  <div
                    key={c.candidateId}
                    className="rounded-xl bg-[#25160e] border border-[#6b472b] p-3 flex flex-col justify-between gap-2"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-display text-sm font-bold text-[#FFF6E5]">
                          {c.name}
                        </span>
                        <span
                          className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#180e09] border border-[#593b25]"
                          style={{ color: catMeta.color }}
                        >
                          {catMeta.shortLabel}
                        </span>
                      </div>
                      <div className="text-xs font-bold text-[#E8C97A]">
                        {roleMeta.title} · {'★'.repeat(c.tier)}
                      </div>
                      {traits.length > 0 && (
                        <div className="flex items-center gap-1 flex-wrap pt-0.5">
                          {traits.map((t) => (
                            <span
                              key={t}
                              className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#1b100a] border border-[#593b25]"
                              style={{ color: STAFF_SKILL_TRAIT_META[t].color }}
                            >
                              {STAFF_SKILL_TRAIT_META[t].label}
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="text-[11px] text-[#C5AE92] font-mono-num">
                        签约 ¥{c.hireCost} · 周薪 ¥{c.dailyWage}
                      </div>
                      <div className="text-[10px] text-[#B59876] leading-snug">{c.bonusDetail}</div>
                    </div>
                    <button
                      type="button"
                      disabled={!canHire}
                      onClick={() => onHireStaff(c.candidateId)}
                      className={`w-full py-1.5 rounded-lg text-xs font-bold ${
                        canHire ? 'game-btn-gold cursor-pointer' : 'game-btn-disabled'
                      }`}
                    >
                      {!isPrep ? '仅筹备期签约' : `签约招募（¥${c.hireCost}）`}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
