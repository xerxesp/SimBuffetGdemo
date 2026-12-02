import { useState } from 'react';
import { CheckCircle2, Flame, FlaskConical, Sparkles, X } from 'lucide-react';
import { RAW_MATERIAL_DEFS, STALL_TYPE_DEFS } from '../data/buildingConfig';
import { BROTH_CATALOG, SEAFOOD_CATALOG } from '../data/gameConfig';
import {
  ensureBuildState,
  getDishResearchStatus,
  researchNewDish,
} from '../engine/buildingSystem';
import { unlockBrothItem } from '../engine/simulation';
import { BuffetZoneId, GameWorld } from '../types/game';
import { sound } from '../utils/sound';

type ResearchTab = 'DISHES' | 'BROTHS';

interface DishResearchModalProps {
  world: GameWorld;
  onRefreshWorld: () => void;
  onClose: () => void;
}

export function DishResearchModal({
  world,
  onRefreshWorld,
  onClose,
}: DishResearchModalProps) {
  const [tab, setTab] = useState<ResearchTab>('DISHES');
  const [zoneFilter, setZoneFilter] = useState<'ALL' | BuffetZoneId>('ALL');
  const build = ensureBuildState(world);

  const unresearchedDishes = SEAFOOD_CATALOG.filter(
    (d) => !build.researchedDishIds.includes(d.id) && !d.isSpecialReward
  ).filter((d) => zoneFilter === 'ALL' || d.zone === zoneFilter);

  const researchedDishes = SEAFOOD_CATALOG.filter((d) =>
    build.researchedDishIds.includes(d.id)
  ).filter((d) => zoneFilter === 'ALL' || d.zone === zoneFilter);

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
        className="game-panel mobile-modal-frame w-full max-w-[880px] max-h-[86dvh] rounded-2xl flex flex-col overflow-hidden border-2 border-[#c9a45c]/80 shadow-[0_24px_64px_rgba(0,0,0,0.85)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#593b25] bg-[#21130c]/90 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#3a2214] border border-[#e8c97a]/70 flex items-center justify-center shrink-0">
              <FlaskConical className="w-4 h-4 text-[#F6DA8D]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-[#FFF6E5] truncate">
                菜品与锅底研发中心
              </h2>
              <p className="text-[11px] text-[#C5AE92] truncate">
                满足店铺与档口等级、厨师星级及原材资金后可研发新菜，解锁后即可在「档口配置」中上架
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
              aria-label="关闭菜品研发"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="px-4 pt-2.5 pb-2 border-b border-[#4b311e] bg-[#1b100a]/80 flex items-center justify-between gap-2 flex-wrap shrink-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                setTab('DISHES');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                tab === 'DISHES'
                  ? 'bg-[#422818] border-[#e8c97a] text-[#FFF6E5]'
                  : 'bg-[#22140d] border-[#593b25] text-[#C5AE92] hover:border-[#b6924d] hover:text-[#FFF6E5]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>档口菜品研发</span>
              <span className="font-mono-num text-[10px] opacity-80">
                已研 {build.researchedDishIds.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                setTab('BROTHS');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                tab === 'BROTHS'
                  ? 'bg-[#422818] border-[#e8c97a] text-[#FFF6E5]'
                  : 'bg-[#22140d] border-[#593b25] text-[#C5AE92] hover:border-[#b6924d] hover:text-[#FFF6E5]'
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              <span>特色锅底配方</span>
              <span className="font-mono-num text-[10px] opacity-80">
                {world.unlockedBrothIds.length}/{BROTH_CATALOG.length}
              </span>
            </button>
          </div>

          {tab === 'DISHES' && (
            <select
              value={zoneFilter}
              onChange={(e) => setZoneFilter(e.target.value as 'ALL' | BuffetZoneId)}
              className="bg-[#1a100a] border border-[#6b472b] rounded-lg px-2.5 py-1.5 text-xs text-[#FFF6E5]"
            >
              <option value="ALL">全部档口品类</option>
              {Object.values(STALL_TYPE_DEFS).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto touch-scroll flex-1 space-y-4">
          {tab === 'DISHES' && (
            <>
              <section className="space-y-2.5">
                <h3 className="font-display text-sm font-bold text-[#F6DA8D]">
                  待研发新菜（{unresearchedDishes.length} 道）
                </h3>
                {unresearchedDishes.length === 0 ? (
                  <div className="rounded-xl bg-[#180e09] border border-[#4b311e] p-4 text-xs text-[#6EE7B7]">
                    当前筛选分类下所有可研发菜品已全部掌握！
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {unresearchedDishes.map((dish) => {
                      const st = getDishResearchStatus(world, dish.id);
                      const rawDef = RAW_MATERIAL_DEFS[st.recipe.rawMaterialId];
                      const stallDef = STALL_TYPE_DEFS[dish.zone];
                      return (
                        <div
                          key={dish.id}
                          className="rounded-xl bg-[#25160e] border border-[#6b472b] p-3 flex flex-col justify-between gap-2.5"
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-display text-xs font-bold text-[#FFF6E5]">
                                {dish.name}
                              </span>
                              <span
                                className="text-[10px] font-bold"
                                style={{ color: stallDef.accentColor }}
                              >
                                {stallDef.shortName}
                              </span>
                            </div>
                            <div className="text-[10px] space-y-0.5 font-mono-num">
                              <div
                                className={
                                  st.shopOk && st.stallOk ? 'text-[#6EE7B7]' : 'text-[#FCA5A5]'
                                }
                              >
                                {st.shopOk && st.stallOk ? '✓' : '✕'} {st.recipe.minShopLevel}级店 &{' '}
                                {stallDef.shortName} Lv.{st.recipe.minStallLevel}
                              </div>
                              <div className={st.chefOk ? 'text-[#6EE7B7]' : 'text-[#FCA5A5]'}>
                                {st.chefOk ? '✓' : '✕'} 需 {st.recipe.requiredChefTier} 星及以上厨师
                              </div>
                              <div
                                className={
                                  st.rawOk && st.cashOk ? 'text-[#6EE7B7]' : 'text-[#FCA5A5]'
                                }
                              >
                                {st.rawOk && st.cashOk ? '✓' : '✕'} {rawDef.shortName} {st.rawHave}/
                                {st.recipe.researchRawCost} · ¥{st.recipe.researchCashCost}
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
                            {st.canResearch ? '开始研发' : '条件未满足'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="space-y-2 pt-2 border-t border-[#4b311e]">
                <h3 className="font-display text-xs font-bold text-[#C5AE92]">
                  已掌握菜品配方（{researchedDishes.length} 道）
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                  {researchedDishes.map((dish) => {
                    const stallDef = STALL_TYPE_DEFS[dish.zone];
                    return (
                      <div
                        key={dish.id}
                        className="rounded-lg bg-[#19100b] border border-[#4b311e] px-2.5 py-2 flex items-center justify-between gap-1.5"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#EFE2D0] truncate">
                            {dish.shortName}
                          </div>
                          <div
                            className="text-[10px] truncate"
                            style={{ color: stallDef.accentColor }}
                          >
                            {stallDef.shortName}
                          </div>
                        </div>
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#4ADE80] shrink-0" />
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          )}

          {tab === 'BROTHS' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {BROTH_CATALOG.map((broth) => {
                const unlocked = world.unlockedBrothIds.includes(broth.id);
                const levelOk = world.shopLevel >= broth.minShopLevel;
                const canUnlock = !unlocked && levelOk && world.cash >= broth.unlockCost;
                return (
                  <div
                    key={broth.id}
                    className={`rounded-xl p-3.5 border flex flex-col justify-between gap-2.5 ${
                      unlocked
                        ? 'bg-[#2a1a10] border-[#e8c97a]/70'
                        : 'bg-[#22140d] border-[#593b25]'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-[#fff6e5]/40 shrink-0"
                            style={{ backgroundColor: broth.color }}
                          />
                          <span className="font-display text-sm font-bold text-[#FFF6E5] truncate">
                            {broth.name}
                          </span>
                        </div>
                        <span className="font-mono-num text-[11px] font-bold text-[#F6DA8D] shrink-0">
                          +¥{broth.priceBonus}/桌
                        </span>
                      </div>
                      <p className="text-[11px] text-[#C5AE92] leading-snug">{broth.description}</p>
                      <div className="text-[10px] font-mono-num text-[#B59876]">
                        需 {broth.minShopLevel} 级店
                      </div>
                    </div>
                    {unlocked ? (
                      <div className="text-xs font-bold text-[#6EE7B7] inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        已解锁配方（锅底台现配）
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={!canUnlock}
                        onClick={() => runAndRefresh(() => unlockBrothItem(world, broth.id))}
                        className={`w-full py-1.5 rounded-lg text-xs font-bold ${
                          canUnlock ? 'game-btn-gold cursor-pointer' : 'game-btn-disabled'
                        }`}
                      >
                        {!levelOk
                          ? `需 ${broth.minShopLevel} 级店`
                          : `研发锅底（¥${broth.unlockCost}）`}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
