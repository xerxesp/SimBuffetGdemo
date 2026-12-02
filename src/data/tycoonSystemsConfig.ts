import {
  DecorThemeId,
  HolidayId,
  MarketingCampaignId,
  SeasonId,
  WeatherId,
} from '../types/game';

// ============================================================================
// 1. DYNAMIC WEATHER DEFINITIONS
// ============================================================================

export interface WeatherDef {
  id: WeatherId;
  name: string;
  shortName: string;
  color: string;
  customerRateMult: number;
  costMultiplier: number;
  patienceMult: number; // >1 = faster patience decay, <1 = slower
  tipBonus: number;
  description: string;
}

export const WEATHER_CATALOG: Record<WeatherId, WeatherDef> = {
  SUNNY: {
    id: 'SUNNY',
    name: '晴朗海风',
    shortName: '晴',
    color: '#F6DA8D',
    customerRateMult: 1.0,
    costMultiplier: 1.0,
    patienceMult: 1.0,
    tipBonus: 0,
    description: '海港天朗气清，客流平稳，冷链到货准时。',
  },
  RAINY: {
    id: 'RAINY',
    name: '海滨细雨',
    shortName: '雨',
    color: '#7DD3FC',
    customerRateMult: 1.14,
    costMultiplier: 1.05,
    patienceMult: 0.92,
    tipBonus: 0.05,
    description: '绵绵细雨最宜围炉吃锅！客流 +14%，顾客更愿慢慢品味，小费 +5%。',
  },
  TYPHOON: {
    id: 'TYPHOON',
    name: '台风过境',
    shortName: '台风',
    color: '#A78BFA',
    customerRateMult: 1.26,
    costMultiplier: 1.32,
    patienceMult: 0.88,
    tipBonus: 0.12,
    description: '渔船避风导致冷链进价 ×1.32，但避风食客涌入吃热锅：客流 +26%，小费 +12%！',
  },
  HEATWAVE: {
    id: 'HEATWAVE',
    name: '盛夏酷暑',
    shortName: '酷暑',
    color: '#FB923C',
    customerRateMult: 0.96,
    costMultiplier: 0.95,
    patienceMult: 1.12,
    tipBonus: 0.04,
    description: '天气燥热顾客耐心略易下滑，但冰鲜采购价略降 5%，酒水甜品与冷饮备受欢迎。',
  },
  SNOWY: {
    id: 'SNOWY',
    name: '冬日飞雪',
    shortName: '雪',
    color: '#E0F2FE',
    customerRateMult: 1.32,
    costMultiplier: 1.15,
    patienceMult: 0.9,
    tipBonus: 0.14,
    description: '寒潮降雪火锅旺季爆发！客流 +32%，小费 +14%，海鲜冷链运输费 +15%。',
  },
};

export function getWeatherDef(id: WeatherId): WeatherDef {
  return WEATHER_CATALOG[id] ?? WEATHER_CATALOG.SUNNY;
}

// ============================================================================
// 2. SEASONAL HOLIDAYS & FESTIVALS
// ============================================================================

export interface HolidayDef {
  id: HolidayId;
  name: string;
  shortName: string;
  color: string;
  customerRateMult: number;
  costMultiplier: number;
  vipBonus: number;
  tipBonus: number;
  description: string;
}

export const HOLIDAY_CATALOG: Record<HolidayId, HolidayDef> = {
  NONE: {
    id: 'NONE',
    name: '平日营业',
    shortName: '',
    color: '#C5AE92',
    customerRateMult: 1.0,
    costMultiplier: 1.0,
    vipBonus: 0,
    tipBonus: 0,
    description: '常规营业周。',
  },
  SPRING_FESTIVAL: {
    id: 'SPRING_FESTIVAL',
    name: '新春团圆宴',
    shortName: '春节',
    color: '#F87171',
    customerRateMult: 1.38,
    costMultiplier: 1.08,
    vipBonus: 0.12,
    tipBonus: 0.22,
    description: '春季第 2 周张灯结彩迎新春！合家团圆聚餐火爆，客流 +38%，小费 +22%，贵宾云集。',
  },
  GOLDEN_WEEK: {
    id: 'GOLDEN_WEEK',
    name: '港湾黄金周',
    shortName: '黄金周',
    color: '#FBBF24',
    customerRateMult: 1.36,
    costMultiplier: 1.05,
    vipBonus: 0.08,
    tipBonus: 0.12,
    description: '春季第 4 周旅游客流暴涨！进店客流 +36%，VIP 概率 +8%，小费 +12%。',
  },
  DRAGON_BOAT: {
    id: 'DRAGON_BOAT',
    name: '端午龙舟海鲜节',
    shortName: '端午节',
    color: '#34D399',
    customerRateMult: 1.28,
    costMultiplier: 0.94,
    vipBonus: 0.07,
    tipBonus: 0.12,
    description: '夏季第 2 周龙舟竞渡响彻港湾！观赛食客蜂拥而至，客流 +28%，小费 +12%。',
  },
  FISHING_OPEN: {
    id: 'FISHING_OPEN',
    name: '休渔开海狂欢季',
    shortName: '开海季',
    color: '#38BDF8',
    customerRateMult: 1.32,
    costMultiplier: 0.75,
    vipBonus: 0.06,
    tipBonus: 0.08,
    description: '夏季第 4 周千帆开海！冷链食材进货享 75 折狂欢，鲜货丰收客流 +32%！',
  },
  MID_AUTUMN: {
    id: 'MID_AUTUMN',
    name: '中秋赏月蟹宴',
    shortName: '中秋节',
    color: '#F59E0B',
    customerRateMult: 1.35,
    costMultiplier: 1.06,
    vipBonus: 0.1,
    tipBonus: 0.18,
    description: '秋季第 2 周团圆赏月吃膏蟹！客流 +35%，小费 +18%，贵宾纷至沓来。',
  },
  NATIONAL_DAY: {
    id: 'NATIONAL_DAY',
    name: '国庆盛典美食周',
    shortName: '国庆节',
    color: '#FB7185',
    customerRateMult: 1.42,
    costMultiplier: 1.08,
    vipBonus: 0.11,
    tipBonus: 0.16,
    description: '秋季第 4 周举国同庆旅游高峰！客流暴涨 +42%，贵宾与美食打卡客云集。',
  },
  WINTER_SOLSTICE: {
    id: 'WINTER_SOLSTICE',
    name: '冬至围炉暖锅节',
    shortName: '冬至节',
    color: '#60A5FA',
    customerRateMult: 1.34,
    costMultiplier: 1.04,
    vipBonus: 0.09,
    tipBonus: 0.15,
    description: '冬季第 2 周寒潮来袭，最宜围炉涮海鲜！客流 +34%，热锅消费欲望高涨。',
  },
  NEW_YEAR_EVE: {
    id: 'NEW_YEAR_EVE',
    name: '岁末跨年沸鼎夜',
    shortName: '跨年周',
    color: '#F472B6',
    customerRateMult: 1.46,
    costMultiplier: 1.12,
    vipBonus: 0.16,
    tipBonus: 0.25,
    description: '冬季第 4 周全年最高潮！客流 +46%，VIP 概率 +16%，小费 +25%！',
  },
};

export function getHolidayForCalendar(season: SeasonId, dayInSeason: number): HolidayId {
  if (season === 'SPRING') {
    if (dayInSeason === 2) return 'SPRING_FESTIVAL';
    if (dayInSeason === 4) return 'GOLDEN_WEEK';
  } else if (season === 'SUMMER') {
    if (dayInSeason === 2) return 'DRAGON_BOAT';
    if (dayInSeason === 4) return 'FISHING_OPEN';
  } else if (season === 'AUTUMN') {
    if (dayInSeason === 2) return 'MID_AUTUMN';
    if (dayInSeason === 4) return 'NATIONAL_DAY';
  } else if (season === 'WINTER') {
    if (dayInSeason === 2) return 'WINTER_SOLSTICE';
    if (dayInSeason === 4) return 'NEW_YEAR_EVE';
  }
  return 'NONE';
}

export function getHolidayDef(id: HolidayId): HolidayDef {
  return HOLIDAY_CATALOG[id] ?? HOLIDAY_CATALOG.NONE;
}

export function getFestivalStoryEvent(
  holidayId: HolidayId,
  managerName: string,
  day: number
): import('../types/game').StoryModalEvent | null {
  if (holidayId === 'NONE') return null;
  const def = getHolidayDef(holidayId);
  const id = `fest_${holidayId}_d${day}`;

  switch (holidayId) {
    case 'SPRING_FESTIVAL':
      return {
        id,
        category: 'FESTIVAL',
        badge: '节庆盛典 · 新春团圆宴',
        speakerName: '林阿伯',
        speakerTitle: '临港商会会长',
        accentColor: def.color,
        headline: '爆竹声里迎新春 · 团圆海鲜宴开席',
        body: '新春佳节至，整条临港老街挂满了大红灯笼，返乡家庭与商客都在寻找最热闹鲜香的团圆自助火锅！',
        lines: [
          {
            speaker: '林阿伯',
            title: '临港商会会长',
            text: `${managerName}掌柜，新年大吉！码头早市一早就热闹非凡，今晚全城街坊都盼着吃一顿热气腾腾的团圆海鲜锅呢！`,
          },
          {
            speaker: '你',
            text: '新春头彩一定要打响！咱们得决定今天主打什么节庆方案。',
          },
        ],
        choices: [
          {
            id: 'fest_spring_banquet',
            label: '挂灯笼办「满堂红团圆宴」',
            hint: '投入 ¥180 布置年味花灯与贺岁招牌 · 口碑 +6 · 今日客流 +22% · 客单价 +¥16',
            cashDelta: -180,
            reputationDelta: 6,
            festivalEffect: {
              holidayId,
              title: '满堂红团圆宴',
              effectSummary: '客流 +22% · 客单价 +¥16 · 小费 +15%',
              customerRateMult: 1.22,
              costMultiplier: 1.0,
              vipBonus: 0.08,
              tipBonus: 0.15,
              ticketDelta: 16,
              patienceMult: 0.9,
            },
            outcomeText: '大红灯笼与鎏金年画瞬间点亮门面，街坊们纷纷举家进店，年味十足！',
          },
          {
            id: 'fest_spring_hongbao',
            label: '全员派发新春开工大红包',
            hint: '支出 ¥120 慰劳团队 · 全体员工士气 +25 / 疲劳清零 · 口碑 +3 · 小费 +10%',
            cashDelta: -120,
            reputationDelta: 3,
            moraleDelta: 25,
            festivalEffect: {
              holidayId,
              title: '全员贺岁同心',
              effectSummary: '团队士气高涨 · 顾客耐心更佳 · 小费 +10%',
              customerRateMult: 1.08,
              costMultiplier: 1.0,
              vipBonus: 0.04,
              tipBonus: 0.1,
              ticketDelta: 6,
              patienceMult: 0.85,
            },
            outcomeText: '拿到红包的伙计们喜气洋洋，跑堂切配干劲倍增，整座大厅笑声不断！',
          },
          {
            id: 'fest_spring_steady',
            label: '推出惠民年货拼盘稳健迎客',
            hint: '零成本参与 · 获赠全品类鲜货原材补给 · 客流 +12%',
            reputationDelta: 2,
            rawMaterialBonus: 12,
            festivalEffect: {
              holidayId,
              title: '新春惠民拼盘',
              effectSummary: '获赠原材 +12 · 客流 +12%',
              customerRateMult: 1.12,
              costMultiplier: 0.95,
              vipBonus: 0.02,
              tipBonus: 0.05,
              ticketDelta: 0,
              patienceMult: 0.95,
            },
            outcomeText: '老渔民朋友顺道送来一批头鲜年货，平价实惠的拼盘赢得满堂喝彩！',
          },
        ],
      };

    case 'GOLDEN_WEEK':
      return {
        id,
        category: 'FESTIVAL',
        badge: '节庆盛典 · 港湾黄金周',
        speakerName: '苏婉清',
        speakerTitle: '美食专栏主笔',
        accentColor: def.color,
        headline: '五一港湾黄金周 · 游客打卡潮来袭',
        body: '春暖花开黄金周，大批观光游客涌入临港码头，正是打响外地口碑与冲击营收的绝佳机会！',
        lines: [
          {
            speaker: '苏婉清',
            title: '美食专栏主笔',
            text: `${managerName}店长，黄金周旅游大巴一车接一车停在码头外！今天可是冲击全城美食热榜的好日子。`,
          },
        ],
        choices: [
          {
            id: 'fest_gold_promo',
            label: '联名码头导览推出打卡套餐',
            hint: '投入 ¥200 · 口碑 +7 · 今日客流 +26% · VIP 概率 +10%',
            cashDelta: -200,
            reputationDelta: 7,
            festivalEffect: {
              holidayId,
              title: '黄金周打卡名店',
              effectSummary: '客流 +26% · VIP +10% · 客单价 +¥14',
              customerRateMult: 1.26,
              costMultiplier: 1.0,
              vipBonus: 0.1,
              tipBonus: 0.12,
              ticketDelta: 14,
              patienceMult: 0.92,
            },
            outcomeText: '游客手举推荐地图直奔店门，门口排起长龙，打卡好评刷爆港湾！',
          },
          {
            id: 'fest_gold_vip',
            label: '专设「鲜味品鉴席」提高单价',
            hint: '口碑 +4 · 客单价 +¥24 · 小费 +18%',
            reputationDelta: 4,
            festivalEffect: {
              holidayId,
              title: '尊享鲜味品鉴席',
              effectSummary: '客单价 +¥24 · 小费 +18% · VIP +12%',
              customerRateMult: 1.06,
              costMultiplier: 1.0,
              vipBonus: 0.12,
              tipBonus: 0.18,
              ticketDelta: 24,
              patienceMult: 0.88,
            },
            outcomeText: '精致的鲜味品鉴摆盘吸引了众多高端食客，单桌营收大幅攀升！',
          },
          {
            id: 'fest_gold_supply',
            label: '提前向渔船直采充盈后仓',
            hint: '支出 ¥100 · 全品类原材大幅入库 · 食材采购 9 折',
            cashDelta: -100,
            rawMaterialBonus: 18,
            festivalEffect: {
              holidayId,
              title: '渔船直采备战',
              effectSummary: '原材入库 +18 · 采购成本 9 折',
              customerRateMult: 1.08,
              costMultiplier: 0.9,
              vipBonus: 0.03,
              tipBonus: 0.05,
              ticketDelta: 0,
              patienceMult: 0.95,
            },
            outcomeText: '后仓塞满鲜嫩虾蟹与时蔬，哪怕黄金周客流再猛也不怕断档！',
          },
        ],
      };

    case 'DRAGON_BOAT':
      return {
        id,
        category: 'FESTIVAL',
        badge: '节庆盛典 · 端午龙舟海鲜节',
        speakerName: '阿豪',
        speakerTitle: '临港龙舟队鼓手',
        accentColor: def.color,
        headline: '鼓声震海港 · 端午龙舟海鲜节',
        body: '港湾龙舟赛鸣锣开桨，岸边观赛人群摩肩接踵，赛后更是全城聚餐庆功的黄金时段！',
        lines: [
          {
            speaker: '阿豪',
            title: '临港龙舟队鼓手',
            text: `${managerName}老板！咱们龙舟队刚划完预赛，全岸上千号观众都在找地方吃鲜香海鲜锅配粽子呢！`,
          },
        ],
        choices: [
          {
            id: 'fest_dragon_sponsor',
            label: '冠名赞助港湾龙舟队招牌',
            hint: '投入 ¥220 · 口碑 +8 · 今日客流 +28% · VIP 概率 +10%',
            cashDelta: -220,
            reputationDelta: 8,
            festivalEffect: {
              holidayId,
              title: '龙舟冠名沸鼎号',
              effectSummary: '客流 +28% · 口碑飙升 · VIP +10%',
              customerRateMult: 1.28,
              costMultiplier: 1.0,
              vipBonus: 0.1,
              tipBonus: 0.14,
              ticketDelta: 12,
              patienceMult: 0.9,
            },
            outcomeText: '绣着店名的龙舟战旗在海风中猎猎作响，夺冠庆功宴直接引爆全馆人气！',
          },
          {
            id: 'fest_dragon_zongzi',
            label: '每桌奉送手作海味鲍鱼粽',
            hint: '投入 ¥120 · 口碑 +5 · 客单价 +¥18 · 顾客耐心显著提升',
            cashDelta: -120,
            reputationDelta: 5,
            festivalEffect: {
              holidayId,
              title: '手作海味鲍鱼粽',
              effectSummary: '客单价 +¥18 · 顾客耐心 +20% · 小费 +16%',
              customerRateMult: 1.12,
              costMultiplier: 1.0,
              vipBonus: 0.06,
              tipBonus: 0.16,
              ticketDelta: 18,
              patienceMult: 0.8,
            },
            outcomeText: '糯香鲜美的鲍鱼粽刚上桌就征服了食客味蕾，连排队的客人都愿意多等片刻！',
          },
          {
            id: 'fest_dragon_bonus',
            label: '赛前邀员工观赛吃粽鼓士气',
            hint: '零成本 · 全员士气 +22 / 疲劳清零 · 口碑 +2',
            reputationDelta: 2,
            moraleDelta: 22,
            festivalEffect: {
              holidayId,
              title: '端午同舟共济',
              effectSummary: '团队士气饱满 · 客流 +10%',
              customerRateMult: 1.1,
              costMultiplier: 0.96,
              vipBonus: 0.03,
              tipBonus: 0.08,
              ticketDelta: 4,
              patienceMult: 0.92,
            },
            outcomeText: '热火朝天的龙舟鼓点让大伙心气十足，今天前场后厨配合得天衣无缝！',
          },
        ],
      };

    case 'FISHING_OPEN':
      return {
        id,
        category: 'FESTIVAL',
        badge: '节庆盛典 · 休渔开海狂欢季',
        speakerName: '老船长陈伯',
        speakerTitle: '远洋渔船船长',
        accentColor: def.color,
        headline: '千帆竞发开海季 · 码头头鲜大丰收',
        body: '休渔期结束，千艘渔船满载活虾肥蟹归港！冷链采购全场 75 折，全城老饕都冲着第一口开海头鲜而来！',
        lines: [
          {
            speaker: '老船长陈伯',
            title: '远洋渔船船长',
            text: `${managerName}！头一网肥蟹大虾刚靠岸，活蹦乱跳的！今天全码头海鲜价大跳水，快决定怎么大干一场吧！`,
          },
        ],
        choices: [
          {
            id: 'fest_open_haul',
            label: '包下码头头网直供全仓囤鲜',
            hint: '支出 ¥160 · 全品类原材暴增 +24 · 今日采购再享 85 折',
            cashDelta: -160,
            reputationDelta: 4,
            rawMaterialBonus: 24,
            festivalEffect: {
              holidayId,
              title: '头网直供鲜货满仓',
              effectSummary: '原材 +24 · 进货折上折 · 客流 +16%',
              customerRateMult: 1.16,
              costMultiplier: 0.85,
              vipBonus: 0.06,
              tipBonus: 0.1,
              ticketDelta: 8,
              patienceMult: 0.92,
            },
            outcomeText: '一筐筐带着海风咸鲜的头网海货源源不断送进后仓，成本骤降鲜度拉满！',
          },
          {
            id: 'fest_open_feast',
            label: '高调举办「开海百鲜狂欢夜」',
            hint: '投入 ¥220 · 口碑 +7 · 客流 +30% · 客单价 +¥20',
            cashDelta: -220,
            reputationDelta: 7,
            festivalEffect: {
              holidayId,
              title: '开海百鲜狂欢夜',
              effectSummary: '客流 +30% · 客单价 +¥20 · 小费 +16%',
              customerRateMult: 1.3,
              costMultiplier: 0.95,
              vipBonus: 0.1,
              tipBonus: 0.16,
              ticketDelta: 20,
              patienceMult: 0.9,
            },
            outcomeText: '冰台堆满膏满肉肥的开海珍鲜，整座大厅座无虚席，欢呼声震天！',
          },
          {
            id: 'fest_open_discount',
            label: '主打高性价比海鲜回馈街坊',
            hint: '零成本 · 口碑 +5 · 全员士气 +12',
            reputationDelta: 5,
            moraleDelta: 12,
            festivalEffect: {
              holidayId,
              title: '开海平价惠民鲜宴',
              effectSummary: '口碑大涨 · 客流 +18% · 耐心 +15%',
              customerRateMult: 1.18,
              costMultiplier: 0.9,
              vipBonus: 0.04,
              tipBonus: 0.08,
              ticketDelta: 0,
              patienceMult: 0.85,
            },
            outcomeText: '老街坊们口口相传「这家开海不涨价还更鲜」，回头客络绎不绝！',
          },
        ],
      };

    case 'MID_AUTUMN':
      return {
        id,
        category: 'FESTIVAL',
        badge: '节庆盛典 · 中秋赏月蟹宴',
        speakerName: '林阿伯',
        speakerTitle: '临港商会会长',
        accentColor: def.color,
        headline: '秋风起蟹脚痒 · 中秋赏月团圆蟹宴',
        body: '明月高悬港湾，金秋膏蟹正肥！无数家庭与赏月贵宾都在寻觅一家温馨气派的海鲜火锅名馆共度良宵。',
        lines: [
          {
            speaker: '林阿伯',
            title: '临港商会会长',
            text: `海上生明月，天涯共此时！${managerName}掌柜，今夜秋月朗照，老顾客们可都惦记着你家的中秋蟹宴呢。`,
          },
        ],
        choices: [
          {
            id: 'fest_mid_crab',
            label: '重金备齐金秋肥蟹办赏月家宴',
            hint: '投入 ¥240 · 口碑 +7 · 客单价 +¥26 · 小费 +22%',
            cashDelta: -240,
            reputationDelta: 7,
            festivalEffect: {
              holidayId,
              title: '金秋明月膏蟹宴',
              effectSummary: '客单价 +¥26 · 小费 +22% · VIP +12%',
              customerRateMult: 1.2,
              costMultiplier: 1.0,
              vipBonus: 0.12,
              tipBonus: 0.22,
              ticketDelta: 26,
              patienceMult: 0.88,
            },
            outcomeText: '金黄流油的蟹膏映衬着满厅灯火，贵宾赞不绝口，出手格外大方！',
          },
          {
            id: 'fest_mid_mooncake',
            label: '赠潮汕手作月饼礼盒维系口碑',
            hint: '投入 ¥120 · 口碑 +6 · 顾客耐心大幅提升 · 士气 +15',
            cashDelta: -120,
            reputationDelta: 6,
            moraleDelta: 15,
            festivalEffect: {
              holidayId,
              title: '月饼传情暖客心',
              effectSummary: '口碑 +6 · 顾客耐心 +22% · 小费 +12%',
              customerRateMult: 1.14,
              costMultiplier: 1.0,
              vipBonus: 0.06,
              tipBonus: 0.12,
              ticketDelta: 10,
              patienceMult: 0.78,
            },
            outcomeText: '一盒温热的潮汕朥饼让每位食客如沐春风，离店时连连给出五星好评！',
          },
          {
            id: 'fest_mid_tea',
            label: '联手茶坊推出「赏月工夫茶席」',
            hint: '零成本 · 额外获利 +¥160 · 口碑 +3',
            cashDelta: 160,
            reputationDelta: 3,
            festivalEffect: {
              holidayId,
              title: '明月工夫茶配海鲜',
              effectSummary: '联名分成 +¥160 · 客流 +10%',
              customerRateMult: 1.1,
              costMultiplier: 1.0,
              vipBonus: 0.05,
              tipBonus: 0.1,
              ticketDelta: 6,
              patienceMult: 0.9,
            },
            outcomeText: '凤凰单丛茶香解腻提鲜，茶坊老板豪爽分红，食客体验更是雅致非凡！',
          },
        ],
      };

    case 'NATIONAL_DAY':
      return {
        id,
        category: 'FESTIVAL',
        badge: '节庆盛典 · 国庆盛典美食周',
        speakerName: '苏婉清',
        speakerTitle: '美食专栏主笔',
        accentColor: def.color,
        headline: '盛世华诞美食节 · 港湾客流爆棚',
        body: '国庆长假全城欢腾，美食节主舞台就在街口，排队长龙从早延续到深夜！',
        lines: [
          {
            speaker: '苏婉清',
            title: '美食专栏主笔',
            text: `${managerName}店长，市文旅局正在评选「国庆必吃海鲜榜」，今天只要接住这波大客流，门店名气将响彻全城！`,
          },
        ],
        choices: [
          {
            id: 'fest_nat_stage',
            label: '参评「国庆必吃海鲜榜」全力冲刺',
            hint: '投入 ¥260 · 口碑 +9 · 客流 +32% · 客单价 +¥22',
            cashDelta: -260,
            reputationDelta: 9,
            festivalEffect: {
              holidayId,
              title: '国庆必吃榜单名店',
              effectSummary: '客流 +32% · 客单价 +¥22 · VIP +12%',
              customerRateMult: 1.32,
              costMultiplier: 1.0,
              vipBonus: 0.12,
              tipBonus: 0.18,
              ticketDelta: 22,
              patienceMult: 0.9,
            },
            outcomeText: '「国庆必吃推荐」金匾高悬门楣，四面八方的食客慕名打卡，人气爆棚！',
          },
          {
            id: 'fest_nat_shift',
            label: '加发节假日双倍津贴稳住服务',
            hint: '支出 ¥160 · 全员士气拉满 +30 / 疲劳清零 · 顾客耐心提升',
            cashDelta: -160,
            reputationDelta: 4,
            moraleDelta: 30,
            festivalEffect: {
              holidayId,
              title: '金牌服务稳如泰山',
              effectSummary: '全员士气高昂 · 耐心 +22% · 小费 +14%',
              customerRateMult: 1.15,
              costMultiplier: 1.0,
              vipBonus: 0.06,
              tipBonus: 0.14,
              ticketDelta: 10,
              patienceMult: 0.78,
            },
            outcomeText: '伙计们干劲十足，高峰期翻台传菜如行云流水，几乎零差评！',
          },
          {
            id: 'fest_nat_stock',
            label: '对接冷链专车应急补仓',
            hint: '支出 ¥100 · 全品类原材 +22 · 客流 +12%',
            cashDelta: -100,
            rawMaterialBonus: 22,
            festivalEffect: {
              holidayId,
              title: '国庆冷链专车保供',
              effectSummary: '原材 +22 · 进货 92 折 · 客流 +12%',
              customerRateMult: 1.12,
              costMultiplier: 0.92,
              vipBonus: 0.04,
              tipBonus: 0.06,
              ticketDelta: 4,
              patienceMult: 0.94,
            },
            outcomeText: '满载海货与肉蔬的冷链专车准点卸货，长假全程货源无忧！',
          },
        ],
      };

    case 'WINTER_SOLSTICE':
      return {
        id,
        category: 'FESTIVAL',
        badge: '节庆盛典 · 冬至围炉暖锅节',
        speakerName: '林阿伯',
        speakerTitle: '临港商会会长',
        accentColor: def.color,
        headline: '冬至大如年 · 围炉暖锅驱寒潮',
        body: '寒风凛冽冬至夜，热气腾腾的滋补花胶鸡锅与鲜活海鲜成为全城最治愈的去处！',
        lines: [
          {
            speaker: '林阿伯',
            title: '临港商会会长',
            text: `${managerName}掌柜，俗话说「冬至大如年」，外面冷风飕飕的，推开你家门闻到滚烫高汤香，谁不想进来大快朵颐！`,
          },
        ],
        choices: [
          {
            id: 'fest_win_broth',
            label: '熬制秘制姜母花胶滋补高汤',
            hint: '投入 ¥180 · 口碑 +6 · 客单价 +¥22 · 小费 +18%',
            cashDelta: -180,
            reputationDelta: 6,
            festivalEffect: {
              holidayId,
              title: '冬至滋补暖心锅',
              effectSummary: '客单价 +¥22 · 小费 +18% · 客流 +20%',
              customerRateMult: 1.2,
              costMultiplier: 1.0,
              vipBonus: 0.08,
              tipBonus: 0.18,
              ticketDelta: 22,
              patienceMult: 0.86,
            },
            outcomeText: '一锅滚烫醇厚的滋补汤底暖透身心，满堂蒸腾热气把严寒隔绝在外！',
          },
          {
            id: 'fest_win_tangyuan',
            label: '免费奉送暖姜汤圆与员工热饮',
            hint: '支出 ¥90 · 口碑 +5 · 全员士气 +20 · 顾客耐心提升',
            cashDelta: -90,
            reputationDelta: 5,
            moraleDelta: 20,
            festivalEffect: {
              holidayId,
              title: '冬至暖姜汤圆礼',
              effectSummary: '口碑 +5 · 顾客耐心 +20% · 团队暖心',
              customerRateMult: 1.14,
              costMultiplier: 1.0,
              vipBonus: 0.05,
              tipBonus: 0.12,
              ticketDelta: 8,
              patienceMult: 0.8,
            },
            outcomeText: '进门一碗热腾腾的姜汁汤圆暖手暖胃，客人们与员工脸上都洋溢着笑意！',
          },
          {
            id: 'fest_win_direct',
            label: '启用冬储暖冬直采省成本',
            hint: '零成本 · 原材 +14 · 食材采购 88 折',
            rawMaterialBonus: 14,
            festivalEffect: {
              holidayId,
              title: '冬储直采抗寒价',
              effectSummary: '原材 +14 · 采购 88 折',
              customerRateMult: 1.08,
              costMultiplier: 0.88,
              vipBonus: 0.03,
              tipBonus: 0.06,
              ticketDelta: 0,
              patienceMult: 0.94,
            },
            outcomeText: '提前锁定的冬储渠道稳稳抵御了寒潮涨价，利润率大幅领先同行！',
          },
        ],
      };

    case 'NEW_YEAR_EVE':
    default:
      return {
        id,
        category: 'FESTIVAL',
        badge: '节庆盛典 · 岁末跨年沸鼎夜',
        speakerName: '林阿伯',
        speakerTitle: '临港商会会长',
        accentColor: def.color,
        headline: '烟火辞旧岁 · 跨年沸鼎狂欢夜',
        body: '全年最盛大的跨年之夜到来！港湾上空即将绽放绚烂烟花，全城食客与贵宾齐聚沸鼎海鲜，共迎新年！',
        lines: [
          {
            speaker: '林阿伯',
            title: '临港商会会长',
            text: `${managerName}掌柜，一年辛苦打拼终于迎来岁末跨年！今晚可是全年客单价最高、小费最丰厚的黄金狂欢夜！`,
          },
        ],
        choices: [
          {
            id: 'fest_nye_gala',
            label: '举办「海港跨年至尊沸鼎盛典」',
            hint: '投入 ¥300 · 口碑 +10 · 客流 +35% · 客单价 +¥32 · 小费 +28%',
            cashDelta: -300,
            reputationDelta: 10,
            festivalEffect: {
              holidayId,
              title: '跨年至尊沸鼎盛典',
              effectSummary: '客流 +35% · 客单价 +¥32 · 小费 +28%',
              customerRateMult: 1.35,
              costMultiplier: 1.0,
              vipBonus: 0.16,
              tipBonus: 0.28,
              ticketDelta: 32,
              patienceMult: 0.86,
            },
            outcomeText: '香槟与海鲜火锅交织，窗外烟花盛放，今夜成为临港食客终生难忘的传奇盛宴！',
          },
          {
            id: 'fest_nye_bonus',
            label: '举办跨年庆功宴犒赏全体员工',
            hint: '支出 ¥180 · 全员士气 +35 / 疲劳清零 · 口碑 +5 · 小费 +18%',
            cashDelta: -180,
            reputationDelta: 5,
            moraleDelta: 35,
            festivalEffect: {
              holidayId,
              title: '跨年同心庆功宴',
              effectSummary: '全员士气爆棚 · 小费 +18% · 客单价 +¥16',
              customerRateMult: 1.18,
              costMultiplier: 1.0,
              vipBonus: 0.08,
              tipBonus: 0.18,
              ticketDelta: 16,
              patienceMult: 0.82,
            },
            outcomeText: '大伙齐声倒数迎接新年，团结一心的服务氛围感染了全场每一位食客！',
          },
          {
            id: 'fest_nye_gift',
            label: '联合港湾商铺发跨年福运券',
            hint: '零成本 · 额外现金回流 +¥220 · 口碑 +4',
            cashDelta: 220,
            reputationDelta: 4,
            festivalEffect: {
              holidayId,
              title: '跨年福运联名礼',
              effectSummary: '联名引流 +¥220 · 客流 +15%',
              customerRateMult: 1.15,
              costMultiplier: 0.96,
              vipBonus: 0.06,
              tipBonus: 0.12,
              ticketDelta: 8,
              patienceMult: 0.92,
            },
            outcomeText: '跨年福运券带来大批消费力十足的商圈新客，岁末账本再创历史新高！',
          },
        ],
      };
  }
}

// ============================================================================
// 3. NEIGHBORHOOD RIVALS & CITY LEADERBOARD
// ============================================================================

export interface RivalTemplate {
  id: string;
  name: string;
  style: string;
  baseScore: number;
  growthPerDay: number;
  avgTicket: number;
  eventTitle: string;
  eventDesc: string;
  customerRateMult: number;
}

export const CITY_RIVALS: RivalTemplate[] = [
  {
    id: 'rival_1',
    name: '御龙湾海上皇宫',
    style: '顶级海鲜御宴 · 榜首霸主',
    baseScore: 760,
    growthPerDay: 2.8,
    avgTicket: 528,
    eventTitle: '御龙湾举办帝王蟹奢宴',
    eventDesc: '全城高端食客被吸引分流，近 2 周普通客流 -14%。可通过营销或高星装潢反击！',
    customerRateMult: 0.86,
  },
  {
    id: 'rival_2',
    name: '蓝鲸海景黑金自助',
    style: '奢华刺身日料厅',
    baseScore: 640,
    growthPerDay: 2.5,
    avgTicket: 438,
    eventTitle: '蓝鲸自助买单送波龙',
    eventDesc: '对手大打网红营销牌，近 2 周客流受到挤压（-12%）。',
    customerRateMult: 0.88,
  },
  {
    id: 'rival_3',
    name: '樱岚板前海鲜阁',
    style: '精致日料火锅',
    baseScore: 540,
    growthPerDay: 2.2,
    avgTicket: 358,
    eventTitle: '樱岚阁联名美食博主探店',
    eventDesc: '街区年轻客群涌向对面打卡，近 2 周客流 -10%。',
    customerRateMult: 0.9,
  },
  {
    id: 'rival_4',
    name: '金港湾蒸汽海鲜城',
    style: '活鲜蒸汽老字号',
    baseScore: 455,
    growthPerDay: 1.9,
    avgTicket: 298,
    eventTitle: '金港湾推出限时八折价格战',
    eventDesc: '同街区老字号降价抢客！近 2 周客流 -15%，建议开启团购或探店推广稳住客流。',
    customerRateMult: 0.85,
  },
  {
    id: 'rival_5',
    name: '南洋沸腾椰子鸡海鲜',
    style: '特色汤锅连锁',
    baseScore: 375,
    growthPerDay: 1.7,
    avgTicket: 248,
    eventTitle: '南洋汤锅新店开业发券',
    eventDesc: '街口新派连锁派发试吃券，近 2 周客流 -10%。',
    customerRateMult: 0.9,
  },
  {
    id: 'rival_6',
    name: '老码头生蚝烤炉馆',
    style: '夜宵铁板海鲜',
    baseScore: 305,
    growthPerDay: 1.5,
    avgTicket: 198,
    eventTitle: '老码头烤炉馆深夜促销',
    eventDesc: '平价烤生蚝吸引走一批夜宵客流（近 2 周客流 -12%）。',
    customerRateMult: 0.88,
  },
  {
    id: 'rival_7',
    name: '阿强平价虾贝自助',
    style: '街坊人气排档',
    baseScore: 240,
    growthPerDay: 1.2,
    avgTicket: 148,
    eventTitle: '阿强排档低价甩卖冻虾',
    eventDesc: '对面小馆压价抢生意，但口碑一般，仅造成轻微客流波动（-8%）。',
    customerRateMult: 0.92,
  },
  {
    id: 'rival_8',
    name: '海星小火锅便利店',
    style: '社区快餐锅',
    baseScore: 185,
    growthPerDay: 1.0,
    avgTicket: 118,
    eventTitle: '海星小锅推出午市特惠',
    eventDesc: '街坊客群略有分流（-6%）。',
    customerRateMult: 0.94,
  },
  {
    id: 'rival_9',
    name: '渔村砂锅粥大排档',
    style: '港边老摊位',
    baseScore: 135,
    growthPerDay: 0.7,
    avgTicket: 98,
    eventTitle: '渔村大排档夜市出摊',
    eventDesc: '对整体客流影响轻微（-5%）。',
    customerRateMult: 0.95,
  },
];

// ============================================================================
// 4. MARKETING CAMPAIGNS & EMERGENCY LOAN
// ============================================================================

export interface MarketingCampaignDef {
  id: MarketingCampaignId;
  name: string;
  cost: number; // negative means immediate cash inflow (prepaid)
  durationDays: number;
  customerRateMult: number;
  vipBonus: number;
  ticketDelta: number;
  reputationInstant: number;
  minReputation?: number;
  accentColor: string;
  summary: string;
  description: string;
}

export const MARKETING_CAMPAIGNS: MarketingCampaignDef[] = [
  {
    id: 'harbor_flyer',
    name: '码头商圈传单引流',
    cost: 120,
    durationDays: 2,
    customerRateMult: 1.24,
    vipBonus: 0.02,
    ticketDelta: 0,
    reputationInstant: 0,
    accentColor: '#38BDF8',
    summary: '2周 · 客流 +24% · 餐位不打折',
    description: '在港湾写字楼与码头广场发放试吃优惠单页，低成本快速拉升进店客流。',
  },
  {
    id: 'group_buy',
    name: '爆款限时团购冲量',
    cost: 180,
    durationDays: 2,
    customerRateMult: 1.42,
    vipBonus: 0,
    ticketDelta: -16,
    reputationInstant: 1,
    accentColor: '#FB923C',
    summary: '2周 · 客流 +42% · 餐位让利 ¥16',
    description: '上线全城热销海鲜自助团购券，薄利多销强势反击对手价格战，翻台收益暴涨！',
  },
  {
    id: 'food_blogger',
    name: '顶流食评达人探店',
    cost: 340,
    durationDays: 2,
    customerRateMult: 1.28,
    vipBonus: 0.14,
    ticketDelta: 0,
    reputationInstant: 4,
    accentColor: '#F472B6',
    summary: '2周 · 口碑 +4 · 客流 +28% · VIP +14%',
    description: '邀请全城百万粉丝美食探店博主直播沸锅与海鲜缸，立竿见影拉高口碑与高端客流！',
  },
  {
    id: 'vip_prepaid',
    name: '鎏金会员储值回笼',
    cost: -420,
    durationDays: 3,
    customerRateMult: 1.12,
    vipBonus: 0.06,
    ticketDelta: -18,
    reputationInstant: 0,
    minReputation: 60,
    accentColor: '#E8C97A',
    summary: '立得 +¥420 现金 · 3周每桌返利 ¥18',
    description: '向忠实熟客发售限量储值黑卡，瞬间回笼大笔现金周转，未来 3 周每桌略微让利返现。',
  },
];

// ============================================================================
// 5. FRONT-HALL INTERIOR DECOR THEMES (VISUALLY CHANGES CANVAS!)
// ============================================================================

export interface DecorThemeDef {
  id: DecorThemeId;
  name: string;
  cost: number;
  minShopLevel: number;
  ticketBonus: number;
  vipBonus: number;
  tipBonus: number;
  patienceReduction: number;
  rankScoreBonus: number;
  accentColor: string;
  description: string;
  perkSummary: string;
  // Visual palette hooks for renderer.ts
  floorTint: string;
  carpetFill: string;
  carpetTrim: string;
  beamFill: string;
  lanternGlowRgba: string;
  previewSwatches: [string, string, string];
}

export const DECOR_THEMES: DecorThemeDef[] = [
  {
    id: 'harbor_warm',
    name: '渔港红灯烟火风',
    cost: 0,
    minShopLevel: 1,
    ticketBonus: 0,
    vipBonus: 0,
    tipBonus: 0,
    patienceReduction: 0,
    rankScoreBonus: 0,
    accentColor: '#E8C97A',
    description: '经典的暖色原木地板、红毯迎宾道与摇曳红纸灯笼，满载质朴渔港沸腾烟火气。',
    perkSummary: '初始标配风格 · 温馨经典',
    floorTint: 'rgba(0,0,0,0)',
    carpetFill: '#5D1A1E',
    carpetTrim: '#C9953B',
    beamFill: '#6A3F25',
    lanternGlowRgba: 'rgba(255, 146, 62, 0.30)',
    previewSwatches: ['#4B2E20', '#7D1F23', '#E8C97A'],
  },
  {
    id: 'retro_mahogany',
    name: '南洋翡翠红木厅',
    cost: 680,
    minShopLevel: 2,
    ticketBonus: 14,
    vipBonus: 0.04,
    tipBonus: 0.05,
    patienceReduction: 0.08,
    rankScoreBonus: 35,
    accentColor: '#34D399',
    description: '深色老檀木地坪搭配孔雀翡翠雕花绒毯与琥珀铜灯，雅致舒心大幅安抚顾客情绪。',
    perkSummary: '餐位 +¥14 · 耐心损耗 -8% · 小费 +5% · 榜单 +35',
    floorTint: 'rgba(18, 36, 26, 0.22)',
    carpetFill: '#114A3B',
    carpetTrim: '#DFB660',
    beamFill: '#4C2A19',
    lanternGlowRgba: 'rgba(251, 191, 36, 0.34)',
    previewSwatches: ['#2E1C14', '#114A3B', '#DFB660'],
  },
  {
    id: 'obsidian_sushi',
    name: '黑金板前御膳殿',
    cost: 1480,
    minShopLevel: 3,
    ticketBonus: 32,
    vipBonus: 0.09,
    tipBonus: 0.1,
    patienceReduction: 0.1,
    rankScoreBonus: 75,
    accentColor: '#F59E0B',
    description: '玄黑大理石质感地坪与鎏金暗纹地毯，极具高定日料板前气场，贵宾流连忘返。',
    perkSummary: '餐位 +¥32 · VIP +9% · 小费 +10% · 榜单 +75',
    floorTint: 'rgba(10, 12, 22, 0.42)',
    carpetFill: '#241B15',
    carpetTrim: '#F5C443',
    beamFill: '#2B221E',
    lanternGlowRgba: 'rgba(245, 196, 67, 0.36)',
    previewSwatches: ['#1A1C26', '#2C221A', '#F5C443'],
  },
  {
    id: 'azure_luxury',
    name: '蔚蓝星海琉璃宫',
    cost: 2680,
    minShopLevel: 4,
    ticketBonus: 54,
    vipBonus: 0.14,
    tipBonus: 0.16,
    patienceReduction: 0.14,
    rankScoreBonus: 130,
    accentColor: '#38BDF8',
    description: '深海蓝绒毯、珍珠母贝镶边与海蓝琉璃光影，打造全城顶奢海上御膳地标！',
    perkSummary: '餐位 +¥54 · VIP +14% · 小费 +16% · 榜单 +130',
    floorTint: 'rgba(12, 34, 58, 0.36)',
    carpetFill: '#123354',
    carpetTrim: '#7DD3FC',
    beamFill: '#243B55',
    lanternGlowRgba: 'rgba(96, 216, 255, 0.34)',
    previewSwatches: ['#15283C', '#123354', '#7DD3FC'],
  },
];

export function getDecorThemeDef(id: DecorThemeId): DecorThemeDef {
  return DECOR_THEMES.find((t) => t.id === id) ?? DECOR_THEMES[0];
}

// ============================================================================
// 6. CROSS-RUN PERSISTENT ACHIEVEMENTS CATALOG
// ============================================================================

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  accentColor: string;
}

export const ACHIEVEMENTS_CATALOG: AchievementDef[] = [
  {
    id: 'ach_first_day',
    title: '初试沸鼎',
    description: '顺利完成首日营业并完成打烊结算。',
    accentColor: '#E8C97A',
  },
  {
    id: 'ach_clean_day',
    title: '明厨示范日',
    description: '单日实现零逃单且打烊时卫生 ≥ 90。',
    accentColor: '#34D399',
  },
  {
    id: 'ach_cash_3000',
    title: '海港小富翁',
    description: '门店流动资金首次突破 ¥3,000。',
    accentColor: '#FBBF24',
  },
  {
    id: 'ach_cash_10000',
    title: '万金沸鼎大亨',
    description: '门店流动资金首次突破 ¥10,000。',
    accentColor: '#F59E0B',
  },
  {
    id: 'ach_all_zones',
    title: '七大档口大满贯',
    description: '通过门店发展树完整扩建全部 7 大前场档口区域。',
    accentColor: '#38BDF8',
  },
  {
    id: 'ach_synergy_master',
    title: '绝配招牌宗师',
    description: '成功激活任意 2 个以上隐藏菜单组合加成。',
    accentColor: '#C084FC',
  },
  {
    id: 'ach_full_year',
    title: '春夏秋冬一轮回',
    description: '执掌门店历经完整四季，迈入第 2 年营业。',
    accentColor: '#6EE7B7',
  },
  {
    id: 'ach_top3_city',
    title: '全城前三名馆',
    description: '在全城海鲜自助排行榜中杀入前 3 名。',
    accentColor: '#FB923C',
  },
  {
    id: 'ach_rank_1',
    title: '全城第一海鲜王',
    description: '超越所有竞争对手，登顶全城海鲜自助榜首第 1 名！',
    accentColor: '#FDE047',
  },
  {
    id: 'ach_decor_collector',
    title: '殿堂级美学店长',
    description: '解锁并装潢过至少 2 套高端大厅主题风格。',
    accentColor: '#7DD3FC',
  },
  {
    id: 'ach_harbor_wedding',
    title: '红灯笼下的佳偶',
    description: '与一位特聘特殊店员步入婚姻殿堂。',
    accentColor: '#F472B6',
  },
  {
    id: 'ach_story_finale',
    title: '海上御膳传奇',
    description: '通关全部五章主线剧情并解锁命运终章结局。',
    accentColor: '#F6DA8D',
  },
];
