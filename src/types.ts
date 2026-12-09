import * as THREE from 'three';

export type SectId = 'sword' | 'thunder' | 'elements' | 'karma';

export type SwordForm = 'LOTUS' | 'DRAGON' | 'SHIELD' | 'DAGENG' | 'CLEAVE' | 'BEAM';

export type CameraMode = 'third' | 'shoulder' | 'first';

export type BossId = 'pioneer' | 'mahoraga' | 'ashking';

export type ArtId =
  | 'sword_dragon'
  | 'sword_dageng'
  | 'cleave_sky'
  | 'thunder_spear'
  | 'thunder_chain'
  | 'fire_talism'
  | 'frost_breath'
  | 'gather_seal'
  | 'gaze_weight'
  | 'nadir_drop'
  | 'time_karma'
  | 'sword_shield'
  | 'orbital_beam'
  | 'void_purple'
  | 'singularity'
  | 'domain_expand'
  | 'wind_tornado';

export interface ArtSpec {
  id: ArtId;
  key: string;
  sect: SectId;
  name: string;
  enName: string;
  color: string;
  castHint: string;
  desc: string;
  mode: 'hold' | 'tap' | 'toggle' | 'drag';
}

export const SECTS: Record<SectId, { name: string; title: string; color: string; summary: string }> = {
  sword: {
    name: '青冥剑修',
    title: '青竹蜂云剑 · 空间斩意',
    color: '#34f5a5',
    summary: '操控三百口青竹蜂云剑结游龙、青莲、剑盾与大庚剑阵，并以时停一剑断山劈楼。',
  },
  thunder: {
    name: '神霄雷修',
    title: '九霄雷枪 · 辟邪连锁',
    color: '#4eb3ff',
    summary: '凝练九霄雷枪贯地引爆天雷柱，并以瞬发辟邪连环电弧击碎建筑与阻断攻势。',
  },
  elements: {
    name: '青城符阵',
    title: '五行生克 · 聚岳镇印',
    color: '#ff822e',
    summary: '离火顺风焚林、玄冥冰魄冻湖灭火、聚灵八卦印拔起残垣碎石重压大地。',
  },
  karma: {
    name: '太初因果',
    title: '千钧法相 · 光阴逆转',
    color: '#ffd670',
    summary: '睁开天眼千钧镇压宗门，御空百米化星坠地，或以八卦光阴盘令废墟倒流复原。',
  },
};

export const ARTS: ArtSpec[] = [
  {
    id: 'sword_dragon',
    key: '1',
    sect: 'sword',
    name: '游龙御剑',
    enName: 'Dragon Swarm',
    color: '#34f5a5',
    castHint: '按住左键御剑齐射，松手散为青莲护体',
    desc: '三百口飞剑聚成游龙随准星破空穿梭，撞碎楼阁砖石并在草地犁出焦痕。',
    mode: 'hold',
  },
  {
    id: 'sword_dageng',
    key: '2',
    sect: 'sword',
    name: '大庚剑阵',
    enName: 'Dageng Array',
    color: '#ffe066',
    castHint: '长按结十层同心剑域与金雷法阵，松手万剑坠斩',
    desc: '镇派主剑居中放大六倍，百剑逆向旋转并迸发金色辟邪神雷，强力碾碎阵内建筑。',
    mode: 'hold',
  },
  {
    id: 'cleave_sky',
    key: '3',
    sect: 'sword',
    name: '一剑断山',
    enName: 'Sky Cleave',
    color: '#fff1c9',
    castHint: '点击时停，按住拖拽画线，松手斩断楼阁',
    desc: '凝滞时空划出剑气光痕，沿视平面精准劈开高塔与牌坊，上半截凌空崩飞。',
    mode: 'drag',
  },
  {
    id: 'thunder_spear',
    key: '4',
    sect: 'thunder',
    name: '九霄雷枪',
    enName: 'Thunder Spear',
    color: '#4eb3ff',
    castHint: '长按蓄力跃起，松手掷出雷枪引爆天雷',
    desc: '在掌心凝出电弧缠绕的巨型雷枪，插地后引动通天雷柱与环形气浪。',
    mode: 'hold',
  },
  {
    id: 'thunder_chain',
    key: '5',
    sect: 'thunder',
    name: '霹雳连雷',
    enName: 'Chain Bolt',
    color: '#9ee0ff',
    castHint: '点按瞬发雷弧劈向准星',
    desc: '零前摇天雷瞬击，可在高空飞剑与建筑间弹射，击飞碎石并点燃干草。',
    mode: 'tap',
  },
  {
    id: 'fire_talism',
    key: '6',
    sect: 'elements',
    name: '离火焚林',
    enName: 'Crimson Fire',
    color: '#ff7a1c',
    castHint: '长按蓄大炎符球，松手抛射引燃草木',
    desc: '火符落地炸开冲击波并引燃草地网格，火焰随风向草丛蔓烧，遇冰而熄。',
    mode: 'hold',
  },
  {
    id: 'frost_breath',
    key: '7',
    sect: 'elements',
    name: '玄冥冰魄',
    enName: 'Frost Surge',
    color: '#9fe6ff',
    castHint: '按住持续倾泻寒流，灭火冻湖',
    desc: '寒气覆白草地、瞬间扑灭烈焰、冻结溪流为可行冰面，并延缓 Boss 行动。',
    mode: 'hold',
  },
  {
    id: 'gather_seal',
    key: '8',
    sect: 'elements',
    name: '聚灵镇岳',
    enName: 'Gather Orb',
    color: '#f1d698',
    castHint: '按住拔起砖石聚为巨球，松手砸地炸坑',
    desc: '八卦引力珠悬空吸起倒塌砖瓦与山石凝成陨球，松手坠落炸出真实凹陷弹坑。',
    mode: 'hold',
  },
  {
    id: 'gaze_weight',
    key: '9',
    sect: 'karma',
    name: '千钧天眼',
    enName: 'Heavens Gaze',
    color: '#ff4242',
    castHint: '长按睁开虚空金目，强压领域内建筑',
    desc: '双目显化于天穹之上，地面亮起烈焰红阵，将范围内亭台塔楼逐层碾垮。',
    mode: 'hold',
  },
  {
    id: 'nadir_drop',
    key: '0',
    sect: 'karma',
    name: '星坠破空',
    enName: 'Nadir Descent',
    color: '#9fd6ff',
    castHint: '长按穿云升空，瞄准落点松手极速坠击',
    desc: '身化流光直上百米高空，穿透五道灵环极速俯冲砸地，掀翻全场砖石与Boss。',
    mode: 'hold',
  },
  {
    id: 'time_karma',
    key: 'T',
    sect: 'karma',
    name: '光阴逆转',
    enName: 'Time Rewind',
    color: '#ffd98a',
    castHint: '点按时停漫步，长按逆转时间复原废墟',
    desc: '30Hz 差分记录全图碎石与火焰，长按展开八卦时钟盘令坍塌宗门与焦土倒流复原。',
    mode: 'toggle',
  },
  {
    id: 'sword_shield',
    key: 'Q',
    sect: 'sword',
    name: '青莲剑盾',
    enName: 'Lotus Ward',
    color: '#63ffd4',
    castHint: '握拳手势 / 按住 Q 或右键张开 360° 飞剑护盾',
    desc: '所有飞剑回防周身形成半球护盾，可硬抗并弹反先驱机甲的等离火球与轨道光束。',
    mode: 'hold',
  },
  {
    id: 'orbital_beam',
    key: 'F',
    sect: 'sword',
    name: '翠绿光束',
    enName: 'Orbital Beam',
    color: '#34f5a5',
    castHint: '👍 竖拇指手势 / 按住 F 发射贯穿天地的翠绿光束',
    desc: '高能翠绿轨道灵能束斜贯大地，瞬间凿穿巨型凹坑、炸飞残垣并对机甲造成连续高伤。',
    mode: 'hold',
  },
  {
    id: 'void_purple',
    key: 'Z',
    sect: 'karma',
    name: '虚式茈',
    enName: 'Hollow Purple',
    color: '#c084fc',
    castHint: '点击释放蓝红双球对撞融合，轰出紫色湮灭巨球洞穿全场',
    desc: '苍蓝引力球与赫红斥力球在掌前螺旋对撞，坍缩为太虚紫极湮灭体直线摧毁沿途塔楼与机甲护甲。',
    mode: 'tap',
  },
  {
    id: 'singularity',
    key: 'X',
    sect: 'karma',
    name: '太初奇点',
    enName: 'Singularity',
    color: '#fb923c',
    castHint: '点击在准星处唤出黑洞吸积盘，卷聚碎石后白炽核坍爆',
    desc: '制造强引力黑洞吞噬方圆二十米砖瓦与残骸高速盘旋，3.6 秒后塌缩释放毁灭级时空冲击波。',
    mode: 'tap',
  },
  {
    id: 'domain_expand',
    key: 'U',
    sect: 'sword',
    name: '青冥领域',
    enName: 'Domain Expansion',
    color: '#818cf8',
    castHint: '点击以自身为中心展开 36m 星空剑域，自动斩击阵内一切',
    desc: '结界领域笼罩天地 9 秒，星辰结界内持续随机降下「空间断斩」与「天雷电弧」轰击强敌。',
    mode: 'tap',
  },
  {
    id: 'wind_tornado',
    key: 'N',
    sect: 'elements',
    name: '扶摇龙卷',
    enName: 'Skyrim Cyclone',
    color: '#67e8f9',
    castHint: '点击向前方呼出 26m 灵风巨型龙卷，卷飞砖瓦与山石',
    desc: '召唤直冲云霄的多层飓风龙卷沿路径推进 6 秒，将亭台石块统统掀上半空旋飞。',
    mode: 'tap',
  },
];

export type QualityLevel = 'high' | 'medium' | 'low';

export interface QualityProfile {
  name: QualityLevel;
  pixelRatio: number;
  grassCount: number;
  shadowSize: number;
  swordCount: number;
  particlesScale: number;
}

export const QUALITY_PROFILES: Record<QualityLevel, QualityProfile> = {
  high: { name: 'high', pixelRatio: 1.5, grassCount: 45000, shadowSize: 2048, swordCount: 300, particlesScale: 1 },
  medium: { name: 'medium', pixelRatio: 1.0, grassCount: 24000, shadowSize: 1024, swordCount: 200, particlesScale: 0.7 },
  low: { name: 'low', pixelRatio: 0.85, grassCount: 12000, shadowSize: 512, swordCount: 120, particlesScale: 0.45 },
};

export interface BlockSpec {
  pos: [number, number, number];
  half: [number, number, number];
  rot?: [number, number, number, number];
  color: string;
  kind: 'stone' | 'wood' | 'tile' | 'gold' | 'jade';
  fixed?: boolean;
  label?: string;
}

export interface WeldSpec {
  a: number;
  b: number;
  strength: number;
}

export interface SnapshotEntry {
  t: number;
  movedIdx: Uint16Array;
  pos: Float32Array;
  vel: Float32Array;
  rot: Float32Array;
  brokenWelds: number;
  burnt: Uint8Array;
  frozen: Uint8Array;
  heat: Float32Array;
  craterCount: number;
}

export interface PlayerHudState {
  hp: number;
  maxHp: number;
  qi: number;
  maxQi: number;
  activeArt: ArtId;
  charge: number;
  timeMode: 'run' | 'stop' | 'rewind';
  cleaveLines: number;
  swordForm: SwordForm;
  cameraMode: CameraMode;
  isFlying: boolean;
  altitude: number;
  handsEnabled: boolean;
  handsState: string;
  fps: number;
  quality: QualityLevel;
  bossHp: number;
  bossMaxHp: number;
  bossId: BossId;
  bossPosture: number;
  bossMaxPosture: number;
  bossName: string;
  bossPhase: string;
}

export interface RayHit {
  point: THREE.Vector3;
  normal: THREE.Vector3;
  distance: number;
  type: 'ground' | 'block' | 'boss';
  blockIndex?: number;
}
