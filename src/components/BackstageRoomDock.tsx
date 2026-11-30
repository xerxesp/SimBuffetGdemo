import { useState } from 'react';
import {
  ArrowLeft,
  Briefcase,
  Heart,
  MessageCircle,
  Package,
  Sparkles,
  Truck,
  Wrench,
} from 'lucide-react';
import {
  BACKSTAGE_ROOM_DEFS,
  getRawMaterialSeasonalPrice,
  RAW_MATERIAL_DEFS,
  RAW_MATERIAL_ORDER,
} from '../data/buildingConfig';
import {
  getSeasonDef,
  isAvailableInSeason,
  PART_TIME_JOBS,
  SEAFOOD_CATALOG,
} from '../data/gameConfig';
import { getSpecialStaffDef } from '../data/storyConfig';
import {
  backstageRoomKindToSceneId,
  ensureBuildState,
  getBackstageSlotSpecialNpcId,
  purchaseRawMaterialInOffice,
} from '../engine/buildingSystem';
import {
  canTriggerRecruitmentSideStory,
  getBackstagePlayerRoom,
  getBackstagePlayerSlot,
} from '../engine/policyAndTech';
import {
  getAvailableSpecialStaffQuests,
  getDishUnitPurchaseCost,
} from '../engine/storyAndFacilities';
import { FacilitySceneId, GameWorld, SpecialStaffId } from '../types/game';
import { HudResourceSvgIcon, SeafoodSvgIcon, SeasonSvgIcon } from './VintageIcons';

interface BackstageRoomDockProps {
  world: GameWorld;
  isTouchDevice?: boolean;
  hudScale?: number;
  compactLayout?: boolean;
  bottomOffsetPx?: number;
  rightReservePx?: number;
  onExitBackstage: () => void;
  onWalkToRoom: (roomId: FacilitySceneId) => void;
  onWalkToSlot?: (slotId: string) => void;
  onPerformRoomAction: (roomId: FacilitySceneId) => void;
  onTriggerRoomStory: (roomId: FacilitySceneId) => void;
  onTriggerRecruitmentSideStory: (staffId: SpecialStaffId) => void;
  onTriggerSpecialQuest: (staffId: SpecialStaffId) => void;
  onInteractSpecialStaff: (staffId: SpecialStaffId, mode: 'CHAT' | 'GIFT') => void;
  onConfessOrPropose: (staffId: SpecialStaffId) => void;
  onSpendTimePartner: (staffId: SpecialStaffId, fulfillWish: boolean) => void;
  onProcureIngredients: (amount: number) => void;
  onPlaceWarehouseOrder: (itemId: string, quantity: number) => void;
  onPostPartTime: (jobId: string) => void;
  onOpenBackstageBuild?: () => void;
  onRefreshWorld?: () => void;
}

const ROOM_ACTION_LABEL: Record<FacilitySceneId, string> = {
  cold_storage: '仓库巡检维护',
  hot_kitchen: '热厨火力巡检',
  dish_washroom: '集中高温洗消',
  office: '核查考勤 (+士气)',
  restroom: '全面保洁补耗材',
  equipment_room: '水电机组检修 (¥30)',
  dormitory: '安排宵夜慰问 (¥40)',
  shower_room: '员工淋浴间清洁',
};

export function BackstageRoomDock({
  world,
  isTouchDevice = false,
  hudScale = 1,
  compactLayout = false,
  bottomOffsetPx = 10,
  rightReservePx = 0,
  onExitBackstage,
  onWalkToRoom,
  onWalkToSlot,
  onPerformRoomAction,
  onTriggerRoomStory,
  onTriggerRecruitmentSideStory,
  onTriggerSpecialQuest,
  onInteractSpecialStaff,
  onConfessOrPropose,
  onSpendTimePartner,
  onProcureIngredients,
  onPlaceWarehouseOrder,
  onPostPartTime,
  onOpenBackstageBuild,
  onRefreshWorld,
}: BackstageRoomDockProps) {
  const [drawerMode, setDrawerMode] = useState<'NONE' | 'WAREHOUSE' | 'PROCURE' | 'PART_TIME'>(
    'NONE'
  );
  const [warehouseFilter, setWarehouseFilter] = useState<'ALL' | 'ACTIVE' | 'LOW'>('ALL');
  const build = ensureBuildState(world);
  const rawTotalUsed = RAW_MATERIAL_ORDER.reduce((sum, k) => sum + (build.rawMaterials[k] ?? 0), 0);
  const hasLiveWh = build.backstageSlots.some((s) => s.roomKind === 'warehouse_live');
  const hasOfficeRoom = build.backstageSlots.some((s) => s.roomKind === 'office');
  const builtSlots = build.backstageSlots.filter(
    (s) => s.minShopLevel <= world.shopLevel && s.roomKind !== null
  );

  const currentSlot = getBackstagePlayerSlot(world);
  const currentRoomId = currentSlot?.roomKind
    ? backstageRoomKindToSceneId(currentSlot.roomKind)
    : getBackstagePlayerRoom(world);
  const currentRoomDef = currentSlot?.roomKind ? BACKSTAGE_ROOM_DEFS[currentSlot.roomKind] : null;
  const seasonDef = getSeasonDef(world.season);
  const availQuests = getAvailableSpecialStaffQuests(world);

  const effectivePhase = world.phase === 'PAUSED' ? world.pausedFromPhase : world.phase;
  const isClosing = effectivePhase === 'CLOSING';
  const hasInventoryClerk = world.staff.some((s) => s.role === 'INVENTORY_CLERK');

  const npcStaffId = currentSlot?.roomKind
    ? getBackstageSlotSpecialNpcId(currentSlot.roomKind)
    : null;
  const npcBond = npcStaffId ? world.specialStaffBonds[npcStaffId] : null;
  const npcDef = npcStaffId ? getSpecialStaffDef(npcStaffId) : null;
  const recruitCheck = npcStaffId ? canTriggerRecruitmentSideStory(world, npcStaffId) : null;
  const storyDoneToday = currentRoomId
    ? world.facilityEventsDoneToday.includes(currentRoomId)
    : false;

  const partnerId = world.activePartnerId;
  const partnerBond = partnerId ? world.specialStaffBonds[partnerId] : null;
  const partnerDef = partnerId ? getSpecialStaffDef(partnerId) : null;

  // Build full warehouse procurement list: ALL unlocked & in-season dishes the store can serve (not only currently slotted policy cards!)
  const activeDishSet = new Set<string>([
    ...world.buffetSlots.map((s) => s.itemId),
    ...world.activeSeafoodIds,
  ]);
  const allServableDishIds = Array.from(
    new Set([
      ...activeDishSet,
      ...world.unlockedSeafoodIds.filter((id) => {
        const def = SEAFOOD_CATALOG.find((item) => item.id === id);
        return Boolean(def && isAvailableInSeason(def.seasons, world.season));
      }),
    ])
  ).sort((a, b) => {
    const aActive = activeDishSet.has(a) ? 0 : 1;
    const bActive = activeDishSet.has(b) ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;
    const stockA = world.warehouseStock[a] ?? 0;
    const stockB = world.warehouseStock[b] ?? 0;
    return stockA - stockB;
  });

  const lowWarehouseCount = Array.from(activeDishSet).filter(
    (id) => (world.warehouseStock[id] ?? 0) <= 8
  ).length;
  const allLowCount = allServableDishIds.filter(
    (id) => (world.warehouseStock[id] ?? 0) <= 8
  ).length;
  const visibleDishIds = allServableDishIds.filter((id) => {
    if (warehouseFilter === 'ACTIVE') return activeDishSet.has(id);
    if (warehouseFilter === 'LOW') return (world.warehouseStock[id] ?? 0) <= 8;
    return true;
  });

  const canOpenWarehouse =
    currentRoomId === 'cold_storage' || currentRoomId === 'office';

  const getInTransitQty = (itemId: string) =>
    world.pendingDeliveries
      .filter((d) => d.itemId === itemId)
      .reduce((acc, d) => acc + d.quantity, 0);

  const isScaled = Math.abs(hudScale - 1) > 0.005;
  const dockAnchorLeft = rightReservePx > 0;

  return (
    <div
      className={`absolute z-30 pointer-events-none flex flex-col gap-2 ${
        dockAnchorLeft
          ? 'items-start'
          : 'left-2.5 right-2.5 md:left-1/2 md:right-auto md:-translate-x-1/2 md:w-[92vw] md:max-w-[820px] xl:max-w-[940px] items-center'
      }`}
      style={{
        bottom: `calc(env(safe-area-inset-bottom, 0px) + ${bottomOffsetPx}px)`,
        ...(dockAnchorLeft
          ? {
              left: 'calc(env(safe-area-inset-left, 0px) + 10px)',
              width: `calc((100vw - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px) - ${rightReservePx + 18}px) / ${hudScale})`,
              maxWidth: '880px',
            }
          : {}),
        ...(isScaled
          ? {
              transform: `scale(${hudScale})`,
              transformOrigin: dockAnchorLeft ? 'bottom left' : 'bottom center',
            }
          : {}),
      }}
    >
      {/* Expandable Warehouse Closing Procurement Drawer (Cold Storage / Office) */}
      {canOpenWarehouse && drawerMode === 'WAREHOUSE' && (
        <div className="pointer-events-auto game-panel mobile-dock-panel rounded-xl p-3 sm:p-3.5 w-full max-w-[840px] space-y-2.5 max-h-[52dvh] flex flex-col">
          <div className="flex items-center justify-between gap-2 text-xs shrink-0 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-display font-bold text-[#E8C97A] flex items-center gap-1.5">
                <HudResourceSvgIcon kind="DELIVERY" className="w-4 h-4 shrink-0" />
                <span>闭店全菜品冷链补货单 ·</span>
                <SeasonSvgIcon season={world.season} className="w-4 h-4 shrink-0" />
                <span>{seasonDef.name}（行情 ×{seasonDef.costMultiplier}）</span>
              </span>
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded border ${
                  isClosing
                    ? 'bg-[#2c2110] border-[#e8c97a] text-[#FDE047]'
                    : 'bg-[#1a100b] border-[#593b25] text-[#C5AE92]'
                }`}
              >
                {isClosing ? '闭店下单窗口已开放 · 下周闭店后到货入库' : '仅限每周闭店收尾阶段下单'}
              </span>
              {hasInventoryClerk && (
                <span className="text-[11px] text-[#86EFAC] font-semibold">
                  ✓ 已雇库存采购员（闭店自动补单）
                </span>
              )}
            </div>
            <button
              onClick={() => setDrawerMode('NONE')}
              className="text-[#C5AE92] hover:text-[#FFF6E5] px-2 py-1 cursor-pointer"
            >
              收起
            </button>
          </div>

          {/* Filter Tabs: All Servable / Currently On-Sale / Low Stock */}
          <div className="flex items-center justify-between gap-2 flex-wrap shrink-0">
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'ALL', label: `全部可上 (${allServableDishIds.length})` },
                  { id: 'ACTIVE', label: `当前在售 (${activeDishSet.size})` },
                  { id: 'LOW', label: `低库存 (${allLowCount})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setWarehouseFilter(f.id)}
                  className={`px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer transition-colors ${
                    warehouseFilter === f.id
                      ? 'bg-[#3d291c] border border-[#E8C97A] text-[#FDE68A]'
                      : 'game-btn-wood text-[#C5AE92]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <span className="text-[10px] text-[#B59876]">
              支持为全部已解锁且当季可上架的菜品提前备货
            </span>
          </div>

          {/* Per-Dish Warehouse Stock & Order Grid */}
          <div className="overflow-y-auto touch-scroll pr-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {visibleDishIds.map((itemId) => {
              const def = SEAFOOD_CATALOG.find((c) => c.id === itemId);
              if (!def) return null;
              const isOnMenu = activeDishSet.has(itemId);
              const stock = world.warehouseStock[itemId] ?? 0;
              const inTransit = getInTransitQty(itemId);
              const unitCost = getDishUnitPurchaseCost(world, itemId);
              const batchQty = 12;
              const batchCost = unitCost * batchQty;
              const canOrder = isClosing && world.cash >= batchCost;

              return (
                <div
                  key={itemId}
                  className={`game-card p-2.5 rounded-lg flex items-center justify-between gap-2 ${
                    stock <= 6 && isOnMenu ? 'border-[#f87171]/70' : ''
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-md bg-[#180e0a] border border-[#6b472b] flex items-center justify-center shrink-0">
                      <SeafoodSvgIcon itemId={def.id} zoneId={def.zone} className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-display text-xs font-bold text-[#FFF6E5] truncate">
                          {def.shortName}
                        </span>
                        <span
                          className={`text-[9px] font-bold shrink-0 ${
                            isOnMenu ? 'text-[#86EFAC]' : 'text-[#93C5FD]'
                          }`}
                        >
                          {isOnMenu ? '在售' : '可备货'}
                        </span>
                      </div>
                      <div className="text-[10px] font-mono-num flex items-center gap-2 mt-0.5">
                        <span className={stock <= 6 ? 'text-[#FCA5A5] font-bold' : 'text-[#DECBB0]'}>
                          库余 {stock} 份
                        </span>
                        {inTransit > 0 && (
                          <span className="text-[#7DD3FC]">在途 +{inTransit}</span>
                        )}
                      </div>
                      <div className="text-[10px] font-mono-num text-[#B59876]">
                        单价 ¥{unitCost}/份
                      </div>
                    </div>
                  </div>
                  <button
                    disabled={!canOrder}
                    onClick={() => onPlaceWarehouseOrder(itemId, batchQty)}
                    className={`px-2.5 py-1.5 min-h-[34px] rounded text-[11px] font-bold shrink-0 whitespace-nowrap ${
                      canOrder ? 'game-btn-gold cursor-pointer' : 'game-btn-disabled'
                    }`}
                  >
                    +{batchQty}份 ¥{batchCost}
                  </button>
                </div>
              );
            })}

            {/* Raw Ingredients for Cooked Counter */}
            {(() => {
              const unitCost = getDishUnitPurchaseCost(world, '__RAW__');
              const batchQty = 12;
              const batchCost = unitCost * batchQty;
              const inTransit = getInTransitQty('__RAW__');
              const canOrder = isClosing && world.cash >= batchCost;
              return (
                <div
                  className={`game-card p-2.5 rounded-lg flex items-center justify-between gap-2 ${
                    world.rawIngredients <= 8 ? 'border-[#fb923c]/75' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-display text-xs font-bold text-[#FDBA74] truncate">
                      熟食冷链原料
                    </div>
                    <div className="text-[10px] font-mono-num flex items-center gap-2 mt-0.5">
                      <span className="text-[#DECBB0]">
                        库余 {world.rawIngredients}/{world.rawIngredientsMax}
                      </span>
                      {inTransit > 0 && (
                        <span className="text-[#7DD3FC]">在途 +{inTransit}</span>
                      )}
                    </div>
                    <div className="text-[10px] font-mono-num text-[#B59876]">
                      单价 ¥{unitCost}/份
                    </div>
                  </div>
                  <button
                    disabled={!canOrder}
                    onClick={() => onPlaceWarehouseOrder('__RAW__', batchQty)}
                    className={`px-2.5 py-1.5 min-h-[34px] rounded text-[11px] font-bold shrink-0 whitespace-nowrap ${
                      canOrder ? 'game-btn-gold cursor-pointer' : 'game-btn-disabled'
                    }`}
                  >
                    +{batchQty}份 ¥{batchCost}
                  </button>
                </div>
              );
            })()}
          </div>

          {/* In-Transit Cold-Chain Trucks Manifest */}
          {world.pendingDeliveries.length > 0 && (
            <div className="game-inset px-3 py-2 rounded-lg text-[11px] flex items-center gap-2 flex-wrap shrink-0">
              <span className="font-bold text-[#7DD3FC] whitespace-nowrap">
                在途冷链车 ({world.pendingDeliveries.length} 笔)：
              </span>
              {world.pendingDeliveries.slice(0, 6).map((d) => (
                <span
                  key={d.id}
                  className="px-2 py-0.5 rounded bg-[#24160f] border border-[#6b472b] text-[#E6D6C0] font-mono-num"
                >
                  {d.itemName} ×{d.quantity}（第{d.arrivalDay}周闭店入库）
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Expandable Office Seasonal Raw Material Procurement Drawer (Req 12) */}
      {drawerMode === 'PROCURE' && (
        <div className="pointer-events-auto game-panel mobile-dock-panel rounded-xl p-3 sm:p-3.5 w-full max-w-[820px] space-y-2.5 max-h-[52dvh] flex flex-col">
          <div className="flex items-center justify-between gap-2 text-xs shrink-0 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-display font-bold text-[#E8C97A]">
                办公室季节原材料采买 · {seasonDef.name}（实时行情）
              </span>
              <span
                className={`font-mono-num text-[11px] font-bold px-2 py-0.5 rounded border ${
                  rawTotalUsed >= build.warehouseCapacity
                    ? 'bg-[#3b1212] border-[#f87171] text-[#FCA5A5]'
                    : 'bg-[#1a100b] border-[#6b472b] text-[#DECBB0]'
                }`}
              >
                仓库占用 {rawTotalUsed}/{build.warehouseCapacity}
              </span>
              {!hasOfficeRoom && (
                <span className="text-[11px] font-bold text-[#FCA5A5]">
                  请先在后场建造办公室！
                </span>
              )}
            </div>
            <button
              onClick={() => setDrawerMode('NONE')}
              className="text-[#C5AE92] hover:text-[#FFF6E5] px-2 py-1 cursor-pointer"
            >
              收起
            </button>
          </div>
          <div className="overflow-y-auto touch-scroll pr-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {RAW_MATERIAL_ORDER.map((matId) => {
              const def = RAW_MATERIAL_DEFS[matId];
              const unitPrice = getRawMaterialSeasonalPrice(matId, world.season);
              const stock = build.rawMaterials[matId] ?? 0;
              const lockedByLive = def.requiredStorage === 'LIVE' && !hasLiveWh;
              const canBuy5 =
                hasOfficeRoom &&
                !lockedByLive &&
                rawTotalUsed < build.warehouseCapacity &&
                world.cash >= unitPrice * 5;
              const canBuy15 =
                hasOfficeRoom &&
                !lockedByLive &&
                rawTotalUsed < build.warehouseCapacity &&
                world.cash >= unitPrice * 15;
              return (
                <div
                  key={matId}
                  className={`game-card p-2.5 rounded-lg flex flex-col justify-between gap-2 ${
                    lockedByLive ? 'opacity-70 border-[#64748b]/60' : ''
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-display text-xs font-bold" style={{ color: def.accentColor }}>
                        {def.name}
                      </span>
                      <span className="font-mono-num text-[11px] font-bold text-[#FDE68A]">
                        ¥{unitPrice}/份
                      </span>
                    </div>
                    <div className="text-[10px] text-[#C5AE92] mt-0.5 flex items-center justify-between">
                      <span>库存 {stock} 份</span>
                      <span>
                        {lockedByLive
                          ? '需升级活鲜仓库'
                          : def.requiredStorage === 'LIVE'
                            ? '活鲜冷链仓'
                            : '常温/初级仓'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      disabled={!canBuy5}
                      onClick={() => {
                        purchaseRawMaterialInOffice(world, matId, 5);
                        onRefreshWorld?.();
                      }}
                      className={`flex-1 py-1.5 rounded text-[11px] font-bold ${
                        canBuy5 ? 'game-btn-gold cursor-pointer' : 'game-btn-disabled'
                      }`}
                    >
                      +5 (¥{unitPrice * 5})
                    </button>
                    <button
                      disabled={!canBuy15}
                      onClick={() => {
                        purchaseRawMaterialInOffice(world, matId, 15);
                        onRefreshWorld?.();
                      }}
                      className={`flex-1 py-1.5 rounded text-[11px] font-bold ${
                        canBuy15 ? 'game-btn-wood text-[#6EE7B7] cursor-pointer' : 'game-btn-disabled'
                      }`}
                    >
                      +15 (¥{unitPrice * 15})
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {currentRoomId === 'office' && drawerMode === 'PART_TIME' && (
        <div className="pointer-events-auto game-panel mobile-dock-panel rounded-xl p-3.5 w-full max-w-[780px] space-y-2.5 overflow-y-auto touch-scroll">
          <div className="flex items-center justify-between text-xs">
            <span className="font-display font-bold text-[#7DD3FC]">
              发布灵活用工兼职（不占常规编制 · 即刻上岗 · 当前在岗 {world.staff.filter((s) => s.isPartTime).length}/3）
            </span>
            <button
              onClick={() => setDrawerMode('NONE')}
              className="text-[#C5AE92] hover:text-[#FFF6E5] cursor-pointer"
            >
              收起
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {PART_TIME_JOBS.map((job) => (
              <button
                key={job.id}
                onClick={() => onPostPartTime(job.id)}
                className="game-btn-wood p-2.5 rounded-lg text-left cursor-pointer"
              >
                <div className="font-bold text-xs text-[#FFF6E5]">{job.title}</div>
                <div className="text-[10px] text-[#E8C97A] font-mono-num mt-0.5">
                  周薪 ¥{job.dailyWage} · 签约 {job.durationDays} 周
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Main Floating Room Command Dock */}
      <div
        className={`pointer-events-auto hud-float backdrop-blur-md rounded-xl w-full ${
          compactLayout ? 'px-2.5 py-1.5 space-y-1.5' : 'px-2.5 sm:px-4 py-2 sm:py-2.5 space-y-2'
        }`}
      >
        {/* Top Row: Quick Room Jump Bar + Exit to Dining Hall */}
        <div
          className={`flex items-center justify-between gap-2 border-b border-[#593b25] ${
            compactLayout ? 'pb-1.5' : 'pb-2'
          }`}
        >
          <div className="flex items-center gap-1.5 flex-nowrap sm:flex-wrap overflow-x-auto no-scrollbar touch-scroll min-w-0">
            {builtSlots.length === 0 ? (
              <span className="text-[11px] text-[#C5AE92] whitespace-nowrap">
                暂无已建后场房间 · 请点击场中 + 号或「后场建造」
              </span>
            ) : (
              builtSlots.map((slot) => {
                if (!slot.roomKind) return null;
                const def = BACKSTAGE_ROOM_DEFS[slot.roomKind];
                const sceneId = backstageRoomKindToSceneId(slot.roomKind);
                const active = currentSlot?.slotId === slot.slotId;
                const slotNpcId = getBackstageSlotSpecialNpcId(slot.roomKind);
                const hasUnrecruitedNpc =
                  !world.mainStoryCompleted &&
                  slotNpcId &&
                  !world.specialStaffBonds[slotNpcId].recruited;
                const needsClosingProcure =
                  sceneId === 'cold_storage' && isClosing && lowWarehouseCount > 0;
                return (
                  <button
                    key={slot.slotId}
                    onClick={() => {
                      setDrawerMode('NONE');
                      if (onWalkToSlot) {
                        onWalkToSlot(slot.slotId);
                      } else {
                        onWalkToRoom(sceneId);
                      }
                    }}
                    className={`px-2.5 py-1.5 sm:py-1 rounded text-[11px] font-bold border cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#42291c] border-[#e8c97a] text-[#FFF6E5]'
                        : 'bg-[#1c100b] border-[#593b25] text-[#C5AE92] hover:border-[#c9a45c]'
                    }`}
                  >
                    {def.shortName}
                    {hasUnrecruitedNpc && <span className="text-[#FACC15] ml-1">!</span>}
                    {needsClosingProcure && <span className="text-[#7DD3FC] ml-1">补</span>}
                  </button>
                );
              })
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => setDrawerMode((m) => (m === 'PROCURE' ? 'NONE' : 'PROCURE'))}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 sm:py-1 rounded text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                drawerMode === 'PROCURE' ? 'game-btn-gold' : 'game-btn-wood text-[#6EE7B7]'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              <span>原料采买</span>
            </button>
            {onOpenBackstageBuild && (
              <button
                onClick={onOpenBackstageBuild}
                className="game-btn-wood inline-flex items-center gap-1 px-2.5 py-1.5 sm:py-1 rounded text-xs font-bold text-[#FDE68A] cursor-pointer whitespace-nowrap shrink-0"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>后场建造</span>
              </button>
            )}
            <button
              onClick={onExitBackstage}
              className="game-btn-gold inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 sm:py-1 rounded text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{isTouchDevice ? '回前厅' : '返回前厅 [M]'}</span>
            </button>
          </div>
        </div>

        {/* Live Backstage Utility & Capacity Status Strip */}
        <div className="flex items-center justify-between gap-2 text-[11px] font-mono-num flex-wrap text-[#DECBB0]">
          <div className="flex items-center gap-3 flex-wrap">
            <span className={build.powerOutage ? 'text-[#F87171] font-bold' : 'text-[#FDE047]'}>
              ⚡电 {build.powerDemand}/{build.powerSupply}
              {build.powerOutage ? ' (断电!)' : ''}
            </span>
            <span className={build.waterOutage ? 'text-[#F87171] font-bold' : 'text-[#7DD3FC]'}>
              💧水 {build.waterDemand}/{build.waterSupply}
              {build.waterOutage ? ' (断水!)' : ''}
            </span>
            <span className={rawTotalUsed >= build.warehouseCapacity ? 'text-[#F87171] font-bold' : ''}>
              仓 {rawTotalUsed}/{build.warehouseCapacity}
            </span>
            <span className={build.dishwashOverloaded ? 'text-[#F87171] font-bold' : ''}>
              洗消 {world.dirtyDishes}/{build.dishwashCapacity}
              {build.dishwashOverloaded ? ' (超载!)' : ''}
            </span>
            <span className={world.staff.length > build.dormitoryBeds ? 'text-[#F87171] font-bold' : ''}>
              宿 {world.staff.length}/{build.dormitoryBeds}床
            </span>
          </div>
          <span className="text-[10px] text-[#B59876]">
            本周已扣水电 ¥{Math.round(world.todayStats.utilityCost ?? 0)}
          </span>
        </div>

        {/* Bottom Row: Contextual Actions for Current Room */}
        {!currentRoomId || !currentRoomDef ? (
          <div className="text-[11px] sm:text-xs text-[#D6C3A8] flex items-center justify-between gap-3 py-0.5">
            <span>
              当前位于 <strong className="text-[#FFF6E5]">后场中央走廊</strong> ·{' '}
              {isTouchDevice ? (
                <>
                  <strong className="text-[#E8C97A]">单指拖动视角</strong> 或{' '}
                  <strong className="text-[#E8C97A]">点击已建房间/上方标签</strong> 走入巡视
                </>
              ) : (
                <>
                  使用 <strong className="text-[#E8C97A]">WASD / 方向键</strong> 或{' '}
                  <strong className="text-[#E8C97A]">点击任意已建房间</strong> 走入巡视
                </>
              )}
            </span>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className="font-display text-sm font-bold"
                  style={{ color: currentRoomDef.accentColor }}
                >
                  {currentRoomDef.name}
                  {currentSlot ? ` Lv.${currentSlot.level}` : ''}
                </span>
                {world.mainStoryCompleted && (
                  <span className="text-[11px] font-semibold text-[#6EE7B7]">
                    · 终章已完结（剧情不再触发）
                  </span>
                )}
                {!world.mainStoryCompleted && npcDef && npcBond && (
                  <span className="text-[11px] text-[#E8C97A]">
                    · 室内人物：
                    {npcBond.recruited
                      ? `${npcDef.name}（好感 ${npcBond.affection}）`
                      : npcBond.recruitmentStage === 1
                        ? `${npcDef.name}（招募支线 1/2）`
                        : '神秘访客'}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 flex-nowrap sm:flex-wrap overflow-x-auto no-scrollbar touch-scroll pb-0.5 sm:pb-0">
              {/* 1. Primary Room Operational Action */}
              <button
                onClick={() => onPerformRoomAction(currentRoomId)}
                className="game-btn-wood inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold text-[#FFF6E5] cursor-pointer whitespace-nowrap"
              >
                <Wrench className="w-3.5 h-3.5 text-[#7DD3FC]" />
                {ROOM_ACTION_LABEL[currentRoomId]}
              </button>

              {/* 2. Closing Cold-Chain Warehouse Procurement (Cold Storage & Office) */}
              {canOpenWarehouse && (
                <button
                  onClick={() =>
                    setDrawerMode((m) => (m === 'WAREHOUSE' ? 'NONE' : 'WAREHOUSE'))
                  }
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap ${
                    isClosing && lowWarehouseCount > 0
                      ? 'game-btn-gold'
                      : 'game-btn-wood text-[#7DD3FC] border-[#8c6239]'
                  }`}
                >
                  <Truck className="w-3.5 h-3.5" />
                  闭店冷链补货
                  {lowWarehouseCount > 0 ? ` (${lowWarehouseCount}缺)` : ''}
                </button>
              )}

              {/* 3. Daily Room Story Event (Frozen after main ending) */}
              {!world.mainStoryCompleted && (
                <button
                  disabled={storyDoneToday}
                  onClick={() => onTriggerRoomStory(currentRoomId)}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap ${
                    storyDoneToday
                      ? 'game-btn-disabled'
                      : 'game-btn-wood text-[#E8C97A] border-[#b6924d] cursor-pointer'
                  }`}
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  {storyDoneToday ? '本周巡视剧情已看' : '巡视互动剧情'}
                </button>
              )}

              {/* 4. Office Sub-Drawers */}
              {currentRoomId === 'office' && (
                <>
                  <button
                    onClick={() =>
                      setDrawerMode((p) => (p === 'PROCURE' ? 'NONE' : 'PROCURE'))
                    }
                    className="game-btn-wood inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold text-[#6EE7B7] cursor-pointer whitespace-nowrap"
                  >
                    <Package className="w-3.5 h-3.5" />
                    加急原料
                  </button>
                  <button
                    onClick={() =>
                      setDrawerMode((p) => (p === 'PART_TIME' ? 'NONE' : 'PART_TIME'))
                    }
                    className="game-btn-wood inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold text-[#7DD3FC] cursor-pointer whitespace-nowrap"
                  >
                    <Briefcase className="w-3.5 h-3.5" />
                    发布兼职
                  </button>
                </>
              )}

              {/* 5. Special Staff NPC Side-Story Recruitment OR Personal Arc (Frozen after main ending) */}
              {!world.mainStoryCompleted &&
                npcStaffId &&
                npcBond &&
                npcDef &&
                !npcBond.recruited &&
                recruitCheck && (
                  <button
                    disabled={!recruitCheck.canTrigger}
                    onClick={() => onTriggerRecruitmentSideStory(npcStaffId)}
                    className={`inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap ${
                      recruitCheck.canTrigger ? 'game-btn-gold cursor-pointer' : 'game-btn-disabled'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {recruitCheck.hint}
                  </button>
                )}

              {!world.mainStoryCompleted &&
                npcStaffId &&
                npcBond &&
                npcDef &&
                npcBond.recruited && (
                  <>
                    {availQuests.includes(npcStaffId) && (
                      <button
                        onClick={() => onTriggerSpecialQuest(npcStaffId)}
                        className="game-btn-gold inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {npcDef.name}第{npcBond.storyStage + 1}幕剧情
                      </button>
                    )}
                    <button
                      onClick={() => onInteractSpecialStaff(npcStaffId, 'CHAT')}
                      className="game-btn-wood px-2.5 py-1.5 rounded-lg text-xs font-bold text-[#F9A8D4] cursor-pointer whitespace-nowrap"
                    >
                      闲聊 +5
                    </button>
                    <button
                      onClick={() => onInteractSpecialStaff(npcStaffId, 'GIFT')}
                      className="game-btn-wood px-2.5 py-1.5 rounded-lg text-xs font-bold text-[#F2CE74] cursor-pointer whitespace-nowrap"
                    >
                      赠礼 ¥45
                    </button>
                    {npcBond.affection >= 80 && npcBond.relationship !== 'MARRIED' && (
                      <button
                        onClick={() => onConfessOrPropose(npcStaffId)}
                        className="game-btn-gold inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap"
                      >
                        <Heart className="w-3.5 h-3.5" />
                        {npcBond.relationship === 'DATING' ? '海港求婚' : '倾心表白'}
                      </button>
                    )}
                  </>
                )}

              {/* 6. Dormitory Partner Maintenance Actions (Frozen after main ending) */}
              {!world.mainStoryCompleted &&
                currentRoomId === 'dormitory' &&
                partnerId &&
                partnerBond &&
                partnerDef && (
                  <>
                    <button
                      onClick={() => onSpendTimePartner(partnerId, false)}
                      className="game-btn-wood inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold text-[#F9A8D4] cursor-pointer whitespace-nowrap"
                    >
                      <Heart className="w-3.5 h-3.5" />
                      陪伴{partnerDef.name}（亲密{Math.round(partnerBond.partnerBond)}%）
                    </button>
                    <button
                      onClick={() => onSpendTimePartner(partnerId, true)}
                      className="game-btn-gold inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      满足心愿 ¥50
                    </button>
                  </>
                )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
