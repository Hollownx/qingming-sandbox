import type { ArtId, ArtSpec } from '../types';

const BAR_STORAGE_KEY = 'qingming.bar.v1';

/**
 * 24 Xianxia Cultivation Arts modeled cleanly on Small Magic: Eclipse's 24-spell bank.
 * Original MIT data & procedural SVG sigil generators.
 */
export const ALL_ARTS: ArtSpec[] = [
  {
    id: 'sword_dragon', sect: 'sword', name: '游龙御剑', enName: 'Dragon Swarm', color: '#34f5a5', sides: 3, mode: 'hold',
    castHint: '按住左键御剑齐射，松手散为青莲护体',
    desc: '三百口青竹蜂云剑聚成游龙随准星破空穿梭，撞碎楼阁砖石并在草地犁出焦痕。',
    note: '剑气若游龙，三百口并出则金石皆裂。',
  },
  {
    id: 'fire_talism', sect: 'elements', name: '离火焚天', enName: 'Blazing Talism', color: '#ff7a1c', sides: 3, mode: 'hold',
    castHint: '按住蓄聚炎阳火球，松手抛射焚林爆裂',
    desc: '掷出离火灵符引燃木构殿宇与花海草地，若遇霜冻目标将引爆「热震」重创。',
    note: '火借风势，烈焰过处，再以玄冰骤冷，最易崩碎强敌护甲。',
  },
  {
    id: 'frost_breath', sect: 'elements', name: '玄冥冰魄', enName: 'Frost Pour', color: '#9fe6ff', sides: 6, mode: 'hold',
    castHint: '按住持续喷涌寒霜流，冻结地火与江面',
    desc: '寒气覆地成霜、熄灭烈火，冻结目标后接火可瞬间激发高额热震反应。',
    note: '极寒可定炎毒，亦能凝虚影之足。',
  },
  {
    id: 'wind_gust', sect: 'elements', name: '疾风破阵', enName: 'Gale Surge', color: '#dffff0', sides: 4, mode: 'hold',
    castHint: '长按蓄聚宽域灵风，松手掀翻残垣并推动烈焰',
    desc: '呼出半月青冥风刃，吹散飞沙碎瓦并将烈火推向远方敌阵。',
    note: '风虽无形，破阵最利。',
  },
  {
    id: 'spring_growth', sect: 'elements', name: '青帝长生', enName: 'Spring Bloom', color: '#7dff5a', sides: 5, mode: 'hold',
    castHint: '按住泼洒生机甘霖，熄灭焦火并回复气血',
    desc: '乙木青帝术令枯萎焦土重绽芳华，清除炎冻创痕并为机甲少女续航回血。',
    note: '杀伐之余，尤需一线生机守心。',
  },
  {
    id: 'sword_dageng', sect: 'sword', name: '大庚剑阵', enName: 'Dageng Array', color: '#ffe066', sides: 8, mode: 'hold', great: true,
    castHint: '长按结十层同心剑域与金雷法阵，松手万剑坠斩',
    desc: '镇派主剑居中暴涨数倍，百剑逆旋并发金色辟邪神雷，碾碎阵内一切楼阁。',
    note: '十层同心剑轮成，天雷随之而下。',
  },
  {
    id: 'singularity', sect: 'karma', name: '太初奇点', enName: 'Singularity', color: '#a06bff', sides: 7, mode: 'tap',
    castHint: '点击在准星处唤出黑洞吸积盘，卷聚碎石后坍爆',
    desc: '强引力奇点黑洞吞噬方圆二十米残骸高速旋舞，3.6 秒后白炽核坍缩抛飞万物。',
    note: '万物归墟于一粟，闭目刹那即崩天。',
  },
  {
    id: 'wind_tornado', sect: 'elements', name: '扶摇龙卷', enName: 'Skyrim Cyclone', color: '#67e8f9', sides: 9, mode: 'tap',
    castHint: '点击向前方呼出 26m 灵风巨型龙卷，卷飞砖瓦山石',
    desc: '召唤直冲云霄的多层飓风龙卷沿路径推进 6 秒，将亭台石块掀上半空旋飞。',
    note: '扶摇直上九万里，尘沙木石皆入彀中。',
  },
  {
    id: 'time_karma', sect: 'karma', name: '光阴静止', enName: 'Chrono Stasis', color: '#ffcf4a', sides: 12, mode: 'toggle', great: true,
    castHint: '按 T 定格或解除时停；按住左键令万象时空倒带',
    desc: '静止除己身外的一切轨迹，Boss 战中时停期间所有大招冷却亦将同步冻结。',
    note: '世界静默之刻，唯有剑光仍可积蓄。',
  },
  {
    id: 'cleave_sky', sect: 'sword', name: '一剑断山', enName: 'Sky Cleave', color: '#fff1c9', sides: 2, mode: 'drag',
    castHint: '按下凝滞时空划出剑线，松手沿视平面一剑断山',
    desc: '在视野凌空划下太虚银痕，精准切断高塔牌坊与 Boss 射来的星核日球。',
    note: '一线分阴阳，星核日轮亦可迎刃而破。',
  },
  {
    id: 'void_purple', sect: 'sword', name: '虚式 · 茈', enName: 'Void Purple', color: '#c084fc', sides: 11, mode: 'tap', great: true,
    castHint: '点击凝顺转苍青与反转赫红于一体，轰出毁灭紫极',
    desc: '阴阳对撞融为无限紫极光球，贯通沿途楼阁大地犁出焦黑深沟并炸碎强敌架势。',
    note: '顺转苍青与反转赫红相撞，方成虚式茈。',
  },
  {
    id: 'nova_within', sect: 'karma', name: '内爆新星', enName: 'Nova Within', color: '#b45cff', sides: 12, mode: 'hold', great: true,
    castHint: '长按将灵能收束护盾之内，松手令周身一切化为齑粉',
    desc: '将磅礴太虚灵压压缩于六边形护罩内侧，骤然引爆清空方圆三十米山石瓦砾。',
    note: '守而后发，穹顶之外寸草不留。',
  },
  {
    id: 'summon_mahoraga', sect: 'karma', name: '摩合罗迦', enName: 'Mahoraga Ritual', color: '#e6d6ae', sides: 8, mode: 'tap',
    castHint: '沙盒点击召唤天劫神将；若已降伏则唤为助战护法',
    desc: '唤出背负八辐黄金法轮的「摩合罗迦型」神将，每承受同系法术即转动法轮适应抗性。',
    note: '八握剑轮每转一格，便看破一脉神通。',
  },
  {
    id: 'domain_expand', sect: 'sword', name: '无量空处', enName: 'Unlimited Void', color: '#7fb0ff', sides: 6, mode: 'tap', great: true,
    castHint: '点击展开 36m 星空剑域 9 秒，天雷与空间斩持续轰落',
    desc: '黑色无量星空结界合拢，域内敌酋陷入无穷信息洪流，持续遭空间断斩与神雷镇压。',
    note: '域成之时，万法皆入无穷信息海。',
  },
  {
    id: 'shrine_cleave', sect: 'sword', name: '伏魔剑狱', enName: 'Malevolent Shrine', color: '#ff3b3b', sides: 5, mode: 'tap', great: true,
    castHint: '点击降下绯红魔剑结界，对域内建筑与强敌高频狂斩',
    desc: '赤红鸟居与万千空间斩意覆盖方圆 24 米，每隔 0.35 秒向阵内一切立物降下交叉解斩。',
    note: '但凡立于红幕之内者，皆受百斩千裂。',
  },
  {
    id: 'summon_ashking', sect: 'karma', name: '灰烬之王', enName: 'Ashen King Seal', color: '#ff7a2a', sides: 7, mode: 'tap',
    castHint: '沙盒破除灼热王冠残片封印，召奥凡踏烬降临',
    desc: '解开焚城残冠的封印，召唤傲慢而敏锐的「灰烬之王 · 奥凡」入场与一切为敌。',
    note: '王冠碎裂之日，灰烬王庭重临花海。',
  },
  {
    id: 'gather_seal', sect: 'elements', name: '聚岳镇山', enName: 'Tectonic Seal', color: '#f1e6c8', sides: 11, mode: 'hold',
    castHint: '长按吸聚四方碎石悬浮结阵，松手化陨星砸落',
    desc: '催动聚灵八卦印吸摄方圆碎岩高悬于空，松手重重轰落引发地震破防。',
    note: '移山填海，莫过于聚石成星。',
  },
  {
    id: 'nadir_drop', sect: 'karma', name: '天坠星陨', enName: 'Zenith Meteor', color: '#ffb42a', sides: 6, mode: 'hold',
    castHint: '长按蓄力御风升入百米高空，松手化彗星砸裂地面',
    desc: '裹挟烈焰升空悬停俯瞰宗门，随即化作赤金流星直坠大地炸出深坑。',
    note: '身化天星，直落九幽。',
  },
  {
    id: 'doom_edict', sect: 'karma', name: '终焉天劫', enName: 'Doom Edict', color: '#e8262a', sides: 13, mode: 'tap', great: true,
    castHint: '点击号令九天撕裂苍穹，赤红光柱横扫前方焦土',
    desc: '禁咒落音之际天穹裂开黑洞巨隙，毁灭天火光柱横扫大地焚尽山石与强敌。',
    note: '一字既出，天罚无从挽回。',
  },
  {
    id: 'gaze_weight', sect: 'karma', name: '千钧天眼', enName: 'Abyssal Gaze', color: '#ff3d3d', sides: 10, mode: 'hold',
    castHint: '按住左键在准星上方睁开天眼，重力碾碎下方一切',
    desc: '天眼垂眸释放无穷重力波，将下方建筑连同地皮一寸寸压垮碾成平地。',
    note: '神明垂目之处，山岳亦要折腰。',
  },
  {
    id: 'thunder_spear', sect: 'thunder', name: '九霄雷枪', enName: 'Thunder Spear', color: '#3a9cff', sides: 7, mode: 'hold',
    castHint: '按住凝结长枪于头顶，松手掷出引爆九天雷柱',
    desc: '掷出的等离子雷枪钉入大地或敌躯半秒后，引动漫天紫蓝雷瀑轰击目标。',
    note: '长枪钉地，天雷方才倾泻。',
  },
  {
    id: 'sword_shield', sect: 'sword', name: '玄甲星盾', enName: 'Lotus Ward', color: '#8fe8ff', sides: 6, mode: 'hold',
    castHint: '长按左键、按住 Q / 右键或握拳张开六边形护盾',
    desc: '激活全息六边形蜂巢星盾包裹机甲少女，硬抗强敌星核弹幕并大幅减免伤害。',
    note: '蜂巢光幕立起，方能伺机反制。',
  },
  {
    id: 'orbital_beam', sect: 'thunder', name: '翠绿光束', enName: 'Orbital Beam', color: '#10b981', sides: 8, mode: 'hold',
    castHint: '按住左键或竖起大拇指，机械腕炮持续喷吐轨道激光',
    desc: '与先驱零式同源的高能等离子腕炮持续灼穿楼阁并重创敌方装甲。',
    note: '机甲腕炮所指，金石皆化熔浆。',
  },
  {
    id: 'thunder_chain', sect: 'thunder', name: '辟邪神雷', enName: 'Chain Lightning', color: '#7dd3fc', sides: 4, mode: 'tap',
    castHint: '点击瞬发青色闪电弧，在砖瓦与 Boss 间高频跳跃',
    desc: '瞬发高频辟邪雷弧轰击目标，并向邻近可破坏构件弹射多次二次电击。',
    note: '快如鬼魅，最宜打断敌酋前摇。',
  },
];

export const ARTS_MAP: Record<ArtId, ArtSpec> = Object.fromEntries(ALL_ARTS.map((a) => [a.id, a])) as Record<ArtId, ArtSpec>;

export const DEFAULT_SANDBOX_BAR: ArtId[] = [
  'sword_dragon',
  'fire_talism',
  'frost_breath',
  'cleave_sky',
  'sword_dageng',
  'void_purple',
  'singularity',
  'time_karma',
  'domain_expand',
];

export function loadSandboxBar(): ArtId[] {
  try {
    const raw = localStorage.getItem(BAR_STORAGE_KEY);
    if (!raw) return [...DEFAULT_SANDBOX_BAR];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length !== 9) return [...DEFAULT_SANDBOX_BAR];
    return parsed.map((id, idx) => (ARTS_MAP[id as ArtId] ? (id as ArtId) : DEFAULT_SANDBOX_BAR[idx]));
  } catch {
    return [...DEFAULT_SANDBOX_BAR];
  }
}

export function saveSandboxBar(bar: ArtId[]): void {
  try {
    localStorage.setItem(BAR_STORAGE_KEY, JSON.stringify(bar.slice(0, 9)));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

/** Generate a crisp procedural geometric polygon + Xianxia Bagua SVG medallion */
export function artSigilSvg(art: ArtSpec, size = 34): string {
  const n = Math.max(3, Math.min(13, art.sides));
  const c = 20;
  const r = 14.5;
  const pts: string[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    pts.push(`${(c + Math.cos(a) * r).toFixed(1)},${(c + Math.sin(a) * r).toFixed(1)}`);
  }
  const innerPts: string[] = [];
  const step = n >= 7 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const idx = (i * step) % n;
    const a = (idx / n) * Math.PI * 2 - Math.PI / 2;
    innerPts.push(`${(c + Math.cos(a) * (r * 0.68)).toFixed(1)},${(c + Math.sin(a) * (r * 0.68)).toFixed(1)}`);
  }
  return `<svg width="${size}" height="${size}" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="20" cy="20" r="17.5" stroke="${art.color}" stroke-opacity="0.45" stroke-width="1.2" stroke-dasharray="${art.great ? '3 2' : 'none'}"/>
    <polygon points="${pts.join(' ')}" stroke="${art.color}" stroke-width="1.6" fill="${art.color}" fill-opacity="0.13"/>
    <polygon points="${innerPts.join(' ')}" stroke="${art.color}" stroke-opacity="0.72" stroke-width="1.05" fill="none"/>
    <circle cx="20" cy="20" r="3" fill="${art.color}" fill-opacity="0.9"/>
  </svg>`;
}

/** Generate an illuminated ink-sketch study diagram for the Parchment Spellbook right page */
export function artStudySvg(art: ArtSpec): string {
  const n = Math.max(3, Math.min(13, art.sides));
  const c = 80;
  const outer: string[] = [];
  const star: string[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    outer.push(`${(c + Math.cos(a) * 58).toFixed(1)},${(c + Math.sin(a) * 58).toFixed(1)}`);
    const b = (((i * (n >= 5 ? 2 : 1)) % n) / n) * Math.PI * 2 - Math.PI / 2;
    star.push(`${(c + Math.cos(b) * 42).toFixed(1)},${(c + Math.sin(b) * 42).toFixed(1)}`);
  }
  return `<svg viewBox="0 0 160 160" width="144" height="144" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <radialGradient id="inkGlow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="${art.color}" stop-opacity="0.28"/>
        <stop offset="100%" stop-color="${art.color}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <circle cx="80" cy="80" r="72" fill="url(#inkGlow)"/>
    <circle cx="80" cy="80" r="68" stroke="#3c2a1a" stroke-opacity="0.48" stroke-width="1.4" stroke-dasharray="4 3" fill="none"/>
    <circle cx="80" cy="80" r="58" stroke="#3c2a1a" stroke-opacity="0.72" stroke-width="1.5" fill="none"/>
    <polygon points="${outer.join(' ')}" stroke="#2f1f12" stroke-width="1.6" fill="none"/>
    <polygon points="${star.join(' ')}" stroke="${art.color}" stroke-width="2" fill="${art.color}" fill-opacity="0.14"/>
    <line x1="12" y1="80" x2="148" y2="80" stroke="#3c2a1a" stroke-opacity="0.24" stroke-width="1"/>
    <line x1="80" y1="12" x2="80" y2="148" stroke="#3c2a1a" stroke-opacity="0.24" stroke-width="1"/>
    <circle cx="80" cy="80" r="11" stroke="#2f1f12" stroke-width="1.5" fill="#fff8e8" fill-opacity="0.7"/>
    <text x="80" y="84" text-anchor="middle" font-size="11" font-family="Songti SC, Georgia, serif" fill="#2b190d" font-weight="700">${art.sides}</text>
  </svg>`;
}
