import { useState } from 'react';
import {
  ArrowLeft,
  Briefcase,
  ChevronDown,
  ChevronUp,
  Heart,
  MessageCircle,
  Package,
  Sparkles,
  Wrench,
} from 'lucide-react';
import {
  BACKSTAGE_ROOM_DEFS,
  getRawMaterialSeasonalPrice,
  RAW_MATERIAL_DEFS,
  RAW_MATERIAL_ORDER,
} from '../data/buildingConfig';
import { getSeasonDef, PART_TIME_JOBS } from '../data/gameConfig';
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
import { getAvailableSpecialStaffQuests } from '../engine/storyAndFacilities';
import { FacilitySceneId, GameWorld, SpecialStaffId } from '../types/game';

interface BackstageRoomDockProps {
  world: GameWorld;
  isTouchDevice?: boolean;
  hudScale?: number;
  compactLayout?: boolean;
  topOffsetPx?: number;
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
  topOffsetPx = 62,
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
  onPostPartTime,
  onOpenBackstageBuild,
  onRefreshWorld,
}: BackstageRoomDockProps) {
  const [drawerMode, setDrawerMode] = useState<'NONE' | 'PROCURE' | 'PART_TIME'>('NONE');
  const [collapsed, setCollapsed] = useState(false);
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

  const isScaled = Math.abs(hudScale - 1) > 0.005;

  const procureDrawer =
    !collapsed && drawerMode === 'PROCURE' ? (
      <div className="pointer-events-auto game-panel mobile-dock-panel rounded-xl p-3 sm:p-3.5 w-full max-w-[760px] space-y-2.5 max-h-[50dvh] flex flex-col shadow-[0_18px_44px_rgba(0,0,0,0.78)]">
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
    ) : null;

  const partTimeDrawer =
    !collapsed && currentRoomId === 'office' && drawerMode === 'PART_TIME' ? (
      <div className="pointer-events-auto game-panel mobile-dock-panel rounded-xl p-3.5 w-full max-w-[760px] space-y-2.5 overflow-y-auto touch-scroll shadow-[0_18px_44px_rgba(0,0,0,0.78)]">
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
    ) : null;

  return (
    <div
      className="absolute z-30 left-1/2 -translate-x-1/2 pointer-events-none flex flex-col items-center gap-2 w-[min(740px,calc(100vw-24px))] lg:w-[min(740px,calc(100vw-280px))]"
      style={{
        top: `calc(env(safe-area-inset-top, 0px) + ${topOffsetPx}px)`,
        ...(isScaled
          ? {
              transform: `scale(${hudScale})`,
              transformOrigin: 'top center',
            }
          : {}),
      }}
    >
      {/* Main Floating Room Command Dock — Anchored top-center so bottom management buttons stay 100% clear */}
      <div
        className={`pointer-events-auto hud-float backdrop-blur-md rounded-xl w-full ${
          compactLayout ? 'px-2.5 py-1.5 space-y-1.5' : 'px-2.5 sm:px-3.5 py-2 space-y-1.5'
        }`}
      >
        {/* Top Row: Quick Room Jump Bar + Exit to Dining Hall */}
        <div
          className={`flex items-center justify-between gap-2 ${
            collapsed ? '' : `border-b border-[#593b25] ${compactLayout ? 'pb-1.5' : 'pb-1.5'}`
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
              title="让店长从拱门步行返回前厅大堂"
              className="game-btn-gold inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 sm:py-1 rounded text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>走回前厅</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCollapsed((v) => !v);
                setDrawerMode('NONE');
              }}
              title={collapsed ? '展开后场操作栏详情' : '收起后场操作栏详情'}
              className="p-1.5 sm:p-1 rounded bg-[#1c100b] border border-[#593b25] text-[#C5AE92] hover:text-[#FFF6E5] hover:border-[#c9a45c] cursor-pointer shrink-0"
              aria-label={collapsed ? '展开后场操作栏' : '收起后场操作栏'}
            >
              {collapsed ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronUp className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Live Backstage Utility & Capacity Status Strip */}
        {!collapsed && (
          <>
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

              {/* 2. Daily Room Story Event (Frozen after main ending) */}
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

              {/* 3. Office Sub-Drawers (Procurement & Part-Time) */}
              {currentRoomId === 'office' && (
                <>
                  <button
                    onClick={() =>
                      setDrawerMode((p) => (p === 'PROCURE' ? 'NONE' : 'PROCURE'))
                    }
                    className="game-btn-wood inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold text-[#6EE7B7] cursor-pointer whitespace-nowrap"
                  >
                    <Package className="w-3.5 h-3.5" />
                    采买原材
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

              {/* 4. Special Staff NPC Side-Story Recruitment OR Personal Arc */}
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

              {/* 5. Dormitory Partner Maintenance Actions */}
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
          </>
        )}
      </div>

      {/* Expandable Drawers drop cleanly downward below the top-center dock */}
      {procureDrawer}
      {partTimeDrawer}
    </div>
  );
}
