import { useState } from 'react';
import { Anchor, ArrowRight, ChevronLeft, Compass, Flame, Sparkles } from 'lucide-react';
import { STAFF_SKILL_TRAIT_META } from '../data/gameConfig';
import { getCharacterDef } from '../data/storyConfig';
import { GameWorld } from '../types/game';
import { sound } from '../utils/sound';

interface OpeningPrologueModalProps {
  world: GameWorld;
  onFinish: () => void;
}

export function OpeningPrologueModal({ world, onFinish }: OpeningPrologueModalProps) {
  const [step, setStep] = useState(0);
  const charDef = getCharacterDef(world.characterId);
  const startingTraits = world.player.traits ?? [];

  const beats: Array<{
    chapter: string;
    title: string;
    subtitle: string;
    paragraphs: string[];
    quote: string;
    highlightLabel: string;
    highlightText: string;
  }> = [
    {
      chapter: '序章 · 其一',
      title: '东海旧港，空阔潮声',
      subtitle: '晨雾未散的渔港一号仓外，卷帘门缓缓升起',
      paragraphs: [
        '潮水拍打着石堤，早班渔船刚刚靠岸。眼前这座曾红极一时的双层临海大堂如今空无一物，只余下斑驳的磨石子地坪、通往后场的三道拱门，以及西侧直通渔货码头的后场卸货后门。',
        `作为「${charDef.title}」，${charDef.name}手握最后一笔启动资金 ¥${Math.floor(world.cash).toLocaleString()}，接下了盘活「潮鲜沸鼎」的契约——从空地蓝图开始，亲手把这里打造成东海第一海鲜自助火锅殿堂。`,
      ],
      quote: `「${charDef.backstory}」`,
      highlightLabel: '启动资产',
      highlightText: `启动资金 ¥${Math.floor(world.cash).toLocaleString()} · 6 块初始后场房位 · 宽敞海景前厅`,
    },
    {
      chapter: '序章 · 其二',
      title: '百工齐备，人尽其才',
      subtitle: '前场档口、后场水电与三类岗位各司其职',
      paragraphs: [
        '开张之前，得先在筹备期规划前场餐桌、消毒柜、小料台与锅底台，并挑好首批档口；后场则需搭齐水电设备间、洗消间、仓库、办公室与宿舍，才能撑起全店运转。',
        '新店将员工划分为三大体系：可身兼多能的「服务员」、专守档口后方出品的「厨师」，以及迎宾、洗碗、维保、采购四类「独立岗位」。而身为店长，你自身也掌握实操特性，关键时刻可直接走上档口代班顶岗。',
      ],
      quote: '「先有规矩和动线，后有烟火与满座。」',
      highlightLabel: '店长初始代班特性',
      highlightText:
        startingTraits.length > 0
          ? startingTraits.map((t) => STAFF_SKILL_TRAIT_META[t].label).join(' · ')
          : '可在员工管理中随时研习岗位特性',
    },
    {
      chapter: '序章 · 其三',
      title: '三段节律，沸鼎开张',
      subtitle: '筹备建店 → 营业迎客 → 闭店收尾',
      paragraphs: [
        '每周分为三个清晰阶段：「开店前准备」负责备餐具、建建筑、配档口与招员工；「营业中」由迎宾引客入座、传菜员记锅上锅、厨师站档出菜、保洁收盘、洗碗工与维保员守住后场。',
        '待夜色降临进入「闭店收尾」，待最后几桌熟客尽兴离席后，厨师先行下班歇息，服务员与洗碗工彻底清理前场，店长则可在后场办公室招兼职、采买应季原材，迎接下一周的滚滚客潮！',
      ],
      quote: '「第一炉高汤已经烧开，请店长推门入店，亲自落子！」',
      highlightLabel: '首周开荒福利',
      highlightText: '第 1 周所有建造与布置均免停业，搭好基础布局后随时可挂牌开张！',
    },
  ];

  const current = beats[step];
  const isLast = step === beats.length - 1;

  const handleNext = () => {
    sound.playClick();
    if (isLast) {
      sound.playBell();
      onFinish();
    } else {
      setStep((s) => s + 1);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-[#0a0503]/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5">
      <div className="game-panel w-full max-w-[680px] rounded-2xl border-2 border-[#c9a45c]/85 shadow-[0_28px_80px_rgba(0,0,0,0.92)] overflow-hidden flex flex-col">
        {/* Top Banner */}
        <div className="relative px-5 sm:px-7 pt-5 pb-4 border-b border-[#5b3b24] bg-gradient-to-r from-[#24130b] via-[#2f1a10] to-[#1e120c]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-[#3b2314] border border-[#e8c97a]/75 flex items-center justify-center shrink-0">
                {step === 0 ? (
                  <Anchor className="w-4.5 h-4.5 text-[#F6DA8D]" />
                ) : step === 1 ? (
                  <Compass className="w-4.5 h-4.5 text-[#7DD3FC]" />
                ) : (
                  <Flame className="w-4.5 h-4.5 text-[#FB923C]" />
                )}
              </div>
              <div>
                <div className="text-[11px] font-mono-num font-bold tracking-widest text-[#E8C97A]">
                  {current.chapter}
                </div>
                <h2 className="font-display text-lg sm:text-xl font-black text-[#FFF6E5] leading-tight">
                  {current.title}
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onFinish();
              }}
              className="px-3 py-1.5 rounded-lg bg-[#1d110b] border border-[#6b472b] text-xs font-semibold text-[#C5AE92] hover:text-[#FFF6E5] hover:border-[#e8c97a] cursor-pointer whitespace-nowrap"
            >
              跳过剧情
            </button>
          </div>
          <p className="text-xs text-[#C5AE92] mt-2">{current.subtitle}</p>
        </div>

        {/* Story Body */}
        <div className="px-5 sm:px-7 py-5 space-y-4 bg-[#180e09]/92">
          <div className="space-y-3 text-sm text-[#EFE2D0] leading-relaxed">
            {current.paragraphs.map((p, idx) => (
              <p key={idx} className="indent-7">
                {p}
              </p>
            ))}
          </div>

          <blockquote className="rounded-xl bg-[#24150d] border-l-4 border-[#e8c97a] px-4 py-3 text-xs sm:text-sm italic text-[#F6DA8D] leading-relaxed">
            {current.quote}
          </blockquote>

          <div className="rounded-xl bg-[#1f130c] border border-[#6b472b]/80 px-4 py-3 flex items-center gap-3">
            <Sparkles className="w-4 h-4 text-[#F6DA8D] shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-[#E8C97A]">{current.highlightLabel}</div>
              <div className="text-xs text-[#FFF6E5] mt-0.5">{current.highlightText}</div>
            </div>
          </div>
        </div>

        {/* Footer Controls */}
        <div className="px-5 sm:px-7 py-3.5 border-t border-[#5b3b24] bg-[#21130c]/95 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {beats.map((_, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`切换到第 ${idx + 1} 页`}
                onClick={() => {
                  sound.playClick();
                  setStep(idx);
                }}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  idx === step ? 'w-7 bg-[#e8c97a]' : 'w-2 bg-[#6b472b] hover:bg-[#b6924d]'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-2">
            {step > 0 && (
              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  setStep((s) => Math.max(0, s - 1));
                }}
                className="px-3.5 py-2 rounded-lg bg-[#2b1910] border border-[#6b472b] text-xs font-bold text-[#DFCDB6] hover:text-[#FFF6E5] hover:border-[#e8c97a] inline-flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                上一页
              </button>
            )}
            <button
              type="button"
              onClick={handleNext}
              className="game-btn-gold px-5 py-2 min-h-[40px] rounded-lg text-xs sm:text-sm font-black inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>{isLast ? '推门入店 · 开始筹备' : '继续阅读'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
