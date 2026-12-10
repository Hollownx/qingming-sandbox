import type { SpellKey, SpellSpec } from '../types';

const SANDBOX_BAR_KEY = 'qingming.bar.sandbox';
const BOSS_BAR_KEY = 'qingming.bar.boss';

/**
 * The spell registry, transcribed from the shipped bundle's registry array.
 * `colour`, `pour`, `sides`, `sandbox`, `says` and `cast` are the original values;
 * `zh`/`saysZh`/`castZh` are this project's display layer.
 */
export const SPELLS: SpellSpec[] = [
  {
    key: 'fire', name: 'Fire', zh: '离火符', colour: '#ff7a1c', pour: false, sides: 3, sandbox: true,
    says: 'A bolt that bursts where it lands, and sets light to what will burn.',
    saysZh: '掷出即爆的火符，落地引燃草木砖木。',
    cast: 'Hold for a ball of it, let go to throw',
    castZh: '按住蓄成火球，松手掷出',
  },
  {
    key: 'frost', name: 'Frost', zh: '玄冥霜息', colour: '#9fe6ff', pour: true, sides: 6, sandbox: true,
    says: 'Cold that whitens the grass, puts out fire, and freezes water hard enough to walk on.',
    saysZh: '寒霜覆草、扑灭烈焰，冻水成冰可履。',
    cast: 'Hold to pour it',
    castZh: '按住持续喷涌',
  },
  {
    key: 'wind', name: 'Wind', zh: '扶摇风', colour: '#dffff0', pour: false, sides: 4, sandbox: true,
    says: 'A gust that lays the grass flat, strips the leaves, and drives fire on.',
    saysZh: '一阵狂风压平草浪、卷尽枝叶，并助火势蔓延。',
    cast: 'Hold for a wider one, let go to throw',
    castZh: '按住蓄得更宽，松手推出',
  },
  {
    key: 'growth', name: 'Growth', zh: '乙木春生', colour: '#7dff5a', pour: true, sides: 5, sandbox: true,
    says: 'What was burnt or frozen comes back, and more: long grass, and flowers where there were none.',
    saysZh: '焦土冻土尽复旧观，且更胜从前：长草、开花。',
    cast: 'Hold to pour it',
    castZh: '按住泼洒',
  },
  {
    key: 'explosion', name: 'Explosion', zh: '聚岳爆阵', colour: '#ff4a1c', pour: false, sides: 8, sandbox: true,
    says: 'Circles gather in the sky over a place, and then nothing is left standing there.',
    saysZh: '符阵在目标上空层层叠起，阵成则片瓦不留。',
    cast: 'Hold until it goes; let go sooner and it comes to nothing',
    castZh: '按住直到引爆；提前松手则前功尽弃',
    great: true,
  },
  {
    key: 'singularity', name: 'Singularity', zh: '太初奇点', colour: '#a06bff', pour: false, sides: 7, sandbox: true,
    says: 'A black hole, held open over a place. It takes in whatever is near, and throws it all out as it shuts.',
    saysZh: '悬于目标之上的黑洞，吞尽周遭，合拢时尽数抛出。',
    cast: 'Hold it open, let go to shut it',
    castZh: '按住张开，松手闭合',
  },
  {
    key: 'tornado', name: 'Tornado', zh: '扶摇龙卷', colour: '#8fe0e4', pour: false, sides: 9, sandbox: true,
    says: 'A whirlwind called down over a place, and led about by where the staff points.',
    saysZh: '一道旋风自天而降，随杖尖所指而行。',
    cast: 'Hold to lead it, let go to leave it',
    castZh: '按住牵引，松手任其自去',
  },
  {
    key: 'time', name: 'Time', zh: '光阴因果', colour: '#ffd98a', pour: false, sides: 12, sandbox: true,
    says: 'Everything stops where it is, and you walk on. Wound back, what was broken mends.',
    saysZh: '万象凝滞，唯你独行；倒卷光阴，碎者复完。',
    cast: 'Press to stop it, hold to wind it back, press again to let it go',
    castZh: '按一下定住，按住倒卷，再按放开',
    great: true,
  },
  {
    key: 'cleave', name: 'Cleave', zh: '虚空断山', colour: '#fff1c9', pour: false, sides: 2, sandbox: true,
    says: 'A line drawn across the view. Everything it crosses comes apart along it, the hill too.',
    saysZh: '横空划一线，所过之处尽断，山丘亦然。',
    cast: {
      keys: 'Click to stop time, drag up to three lines, tap to cut',
      pad: 'Press to stop time, hold and sweep up to three lines, tap to cut',
    },
    castZh: {
      keys: '点击定住时间，拖出至多三道线，点按斩下',
      pad: '按下定住时间，按住扫出至多三道线，点按斩下',
    },
  },
  {
    key: 'gather', name: 'Gather', zh: '聚岳吞日', colour: '#f1e6c8', pour: false, sides: 11, sandbox: true,
    says: 'A dark bead goes up before the sun, and the meadow goes up to it: stones, trees, the land. Then it falls.',
    saysZh: '一粒黑珠升起挡住日光，草原随之升腾：石、木、大地，尽入其中。然后坠落。',
    cast: 'Hold, facing the sun; let go to drop it',
    castZh: '面向太阳按住，松手令其坠落',
    great: true,
  },
  {
    key: 'zenith', name: 'Zenith', zh: '蚀日天顶', colour: '#ffb42a', pour: false, sides: 6, sandbox: true,
    says: 'A sun made over the staff. It carries you up into the sky under it, and is thrown at where you look.',
    saysZh: '杖顶凝成一轮小日，托你升入高空，掷向你目光所向。',
    cast: 'Hold, and it lifts you; look where it should go; let go to throw it',
    castZh: '按住托升，瞄准去处，松手掷出',
    great: true,
  },
  {
    key: 'doom', name: 'Doom', zh: '终焉天劫', colour: '#e8262a', pour: false, sides: 13, sandbox: true,
    says: 'One word, said as if it were nothing. Then a hole opens in the sky and takes everything: the meadow, the other wizard, and you.',
    saysZh: '轻描淡写吐出一字。随后天穹裂开，吞尽一切：草原、对手、还有你。',
    cast: 'Press once. There is no stopping it',
    castZh: '只按一次，无可阻挡',
    great: true,
  },
  {
    key: 'domain', name: 'Shrine', zh: '伏魔剑狱', colour: '#ff3b3b', pour: false, sides: 5, sandbox: true,
    says: 'A dome of dark red closes over everything near, and all that stands in it is cut, over and over.',
    saysZh: '暗红穹顶笼罩四近，其中立者被反复斩切。',
    cast: {
      keys: 'Hold, then press 1 for the slow one, 2 for the fast',
      pad: 'Hold, then a shoulder or the d-pad: left for the slow one, right for the fast',
    },
    castZh: {
      keys: '按住后按 1 选慢斩，按 2 选快斩',
      pad: '按住后按肩键或十字键：左慢右快',
    },
    great: true,
  },
  {
    key: 'gaze', name: 'Gaze', zh: '千钧天眼', colour: '#ff3d3d', pour: false, sides: 10, sandbox: true,
    says: 'A pair of great eyes opens over a place. What stands under them is pressed down, a storey to a beat, and the ground with it.',
    saysZh: '一双巨目在目标上空睁开，其下万物随节拍一层层压塌，连大地亦然。',
    cast: 'Hold, and they open where you point; let go, and they shut. A quick press is one blow',
    castZh: '按住则睁于所指，松手闭合；轻按为一击',
  },
  {
    key: 'smite', name: "Zeus's Spear", zh: '九霄雷枪', colour: '#3a9cff', pour: false, sides: 7, sandbox: true,
    says: 'A spear of lightning, grown over your head and thrown. It plants itself where it lands; then the sky comes down it, with far more than was called for.',
    saysZh: '头顶凝出雷霆之枪，掷出后插在落点，随后天雷顺枪而下，远超所求。',
    cast: 'Hold to grow the spear; let go to throw it where you look. The longer held, the worse it is',
    castZh: '按住蓄枪，松手掷向目光所向；蓄得越久越凶',
  },
  {
    key: 'constellation', name: 'Constellation', zh: '星宿剑阵', colour: '#c9a8ff', pour: false, sides: 8, sandbox: false,
    says: 'Circles written in the air, and from each a shot that turns after what it was aimed at.',
    saysZh: '在空中画圈，每圈射出一枚追着目标转的飞弹。',
    cast: 'Hold and draw circles, let go to fire',
    castZh: '按住画圈，松手齐射',
  },
  {
    key: 'vermilion', name: 'Vermilion', zh: '朱砂追魂', colour: '#ff3b2f', pour: false, sides: 9, sandbox: false,
    says: 'A small red light for each press, eleven before a short wait. It goes after them.',
    saysZh: '每按一次添一点朱红，十一为满，稍候再起。它们会追上去。',
    cast: 'Press, and press again',
    castZh: '按下，再按',
  },
  {
    key: 'earth', name: 'Earth', zh: '地脉石柱', colour: '#d9933f', pour: false, sides: 3, sandbox: false,
    says: 'Circles written on the ground, and out of each a pillar of rock that goes after them.',
    saysZh: '在地上画圈，每个圈里升起一根追着目标走的石柱。',
    cast: 'Hold and look over the ground, let go to raise them',
    castZh: '按住扫视地面，松手升起石柱',
  },
  {
    key: 'ward', name: 'Ward', zh: '玄甲护盾', colour: '#8fe8ff', pour: false, sides: 6, sandbox: false,
    says: 'A ward drawn in the air, cell by cell. It stops what is small, and stands a while.',
    saysZh: '在空中一格一格画出护盾，能挡下细小之物，并立一段时间。',
    cast: 'Hold and draw it, let go to set it',
    castZh: '按住绘制，松手立盾',
  },
];

export const SPELL_MAP: Record<SpellKey, SpellSpec> = Object.fromEntries(
  SPELLS.map((s) => [s.key, s]),
) as Record<SpellKey, SpellSpec>;

/** The fifteen spells the sandbox book lists. */
export const SANDBOX_BOOK: SpellKey[] = SPELLS.filter((s) => s.sandbox).map((s) => s.key);

/** The nine spells Hyperion's fight puts on keys 1 to 9. */
export const BOSS_BOOK: SpellKey[] = [
  'cleave', 'constellation', 'vermilion', 'smite', 'zenith', 'domain', 'gaze', 'explosion', 'time',
];

/** The bar the game boots with in the sandbox: Gaze, Zeus's Spear, Shrine, Doom, … Zenith. */
export const DEFAULT_SANDBOX_BAR: SpellKey[] = [
  'gaze', 'smite', 'domain', 'doom', 'tornado', 'time', 'cleave', 'gather', 'zenith',
];

export const DEFAULT_BOSS_BAR: SpellKey[] = [...BOSS_BOOK];

export const BAR_SLOTS = 9;

function readBar(key: string, allowed: SpellKey[], fallback: SpellKey[]): SpellKey[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [...fallback];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length !== BAR_SLOTS) return [...fallback];
    const out: SpellKey[] = [];
    for (let i = 0; i < BAR_SLOTS; i++) {
      const k = parsed[i] as SpellKey;
      out.push(allowed.includes(k) ? k : fallback[i]);
    }
    return out;
  } catch {
    return [...fallback];
  }
}

function writeBar(key: string, bar: SpellKey[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(bar.slice(0, BAR_SLOTS)));
  } catch {
    /* storage unavailable: the layout simply is not remembered */
  }
}

export function loadSandboxBar(): SpellKey[] {
  return readBar(SANDBOX_BAR_KEY, SANDBOX_BOOK, DEFAULT_SANDBOX_BAR);
}

export function saveSandboxBar(bar: SpellKey[]): void {
  writeBar(SANDBOX_BAR_KEY, bar);
}

export function loadBossBar(): SpellKey[] {
  return readBar(BOSS_BAR_KEY, BOSS_BOOK, DEFAULT_BOSS_BAR);
}

export function saveBossBar(bar: SpellKey[]): void {
  writeBar(BOSS_BAR_KEY, bar);
}

/** Procedural medallion: an `sides`-gon in the spell's colour. */
export function spellSigilSvg(spell: SpellSpec, size = 34): string {
  const n = Math.max(3, Math.min(13, spell.sides));
  const c = 20;
  const r = 14;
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
    <circle cx="20" cy="20" r="17.5" stroke="${spell.colour}" stroke-opacity="0.45" stroke-width="1.2" stroke-dasharray="${spell.great ? '3 2' : 'none'}"/>
    <polygon points="${pts.join(' ')}" stroke="${spell.colour}" stroke-width="1.6" fill="${spell.colour}" fill-opacity="0.13"/>
    <polygon points="${innerPts.join(' ')}" stroke="${spell.colour}" stroke-opacity="0.72" stroke-width="1.05" fill="none"/>
    <circle cx="20" cy="20" r="3" fill="${spell.colour}" fill-opacity="0.9"/>
  </svg>`;
}

/** Ink study for the right page of the book. */
export function spellStudySvg(spell: SpellSpec): string {
  const n = Math.max(3, Math.min(13, spell.sides));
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
        <stop offset="0%" stop-color="${spell.colour}" stop-opacity="0.28"/>
        <stop offset="100%" stop-color="${spell.colour}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <circle cx="80" cy="80" r="72" fill="url(#inkGlow)"/>
    <circle cx="80" cy="80" r="68" stroke="#3c2a1a" stroke-opacity="0.48" stroke-width="1.4" stroke-dasharray="4 3" fill="none"/>
    <circle cx="80" cy="80" r="58" stroke="#3c2a1a" stroke-opacity="0.72" stroke-width="1.5" fill="none"/>
    <polygon points="${outer.join(' ')}" stroke="#2f1f12" stroke-width="1.6" fill="none"/>
    <polygon points="${star.join(' ')}" stroke="${spell.colour}" stroke-width="2" fill="${spell.colour}" fill-opacity="0.14"/>
    <line x1="12" y1="80" x2="148" y2="80" stroke="#3c2a1a" stroke-opacity="0.24" stroke-width="1"/>
    <line x1="80" y1="12" x2="80" y2="148" stroke="#3c2a1a" stroke-opacity="0.24" stroke-width="1"/>
    <circle cx="80" cy="80" r="11" stroke="#2f1f12" stroke-width="1.5" fill="#fff8e8" fill-opacity="0.7"/>
    <text x="80" y="84" text-anchor="middle" font-size="11" font-family="Songti SC, Georgia, serif" fill="#2b190d" font-weight="700">${spell.sides}</text>
  </svg>`;
}
