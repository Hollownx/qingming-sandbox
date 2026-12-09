import type { CameraMode, GameMode, QualityLevel } from '../types';
import { clearBests, isMahoragaTamed } from '../modes/bossMode';

const GESTURE_GUIDE = [
  { img: './gestures/sword-dragon.svg', title: '✌️ 剑指 · 游龙御剑', action: '食指+中指伸直并拢', effect: '百口飞剑聚成游龙随指尖穿梭破敌' },
  { img: './gestures/shield-fist.svg', title: '✊ 握拳 · 玄甲星盾', action: '五指紧握成拳，拇指外扣', effect: '张开六边形蜂巢护盾减免 75%+ 伤害' },
  { img: './gestures/lotus-palm.svg', title: '🖐️ 张掌 · 青莲归位', action: '五指自然张开面向镜头', effect: '飞剑收束为少女背后羽扇光环' },
  { img: './gestures/dageng-rock.svg', title: '🤘 道印 · 大庚金雷', action: '食指与小指伸出，余指内扣', effect: '主剑暴涨唤出金色辟邪神雷狂劈阵内' },
  { img: './gestures/cleave-pinch.svg', title: '🤏 捏合 · 一剑断山', action: '大拇指与食指指尖轻触捏合', effect: '瞬间斩出空间光刃劈碎星核与高塔' },
  { img: './gestures/beam-thumb.svg', title: '👍 竖指 · 翠绿光束', action: '四指蜷曲，大拇指竖起', effect: '机械腕炮发射高能翠绿等离子光束' },
];

export type MenuPage = 'main' | 'pause' | 'controls' | 'settings' | 'credits' | 'bosses' | 'result';

export interface MenuCallbacks {
  getMode: () => GameMode;
  getQuality: () => QualityLevel;
  getCameraMode: () => CameraMode;
  getMuted: () => boolean;
  onStartSandbox: () => void;
  onStartHands: () => void;
  onStartDuel: () => void;
  onResume: () => void;
  onResetWorld: () => void;
  onBackToTitle: () => void;
  onCycleQuality: () => void;
  onCycleCamera: () => void;
  onToggleMute: () => void;
  onOpenBosses: () => void;
}

export class LobbyMenu {
  readonly root: HTMLElement;
  page: MenuPage = 'main';
  visible = true;
  private focusIdx = 0;
  private colEl: HTMLElement;
  private pageEl: HTMLElement;
  private bodyEl: HTMLElement;
  private customMount: HTMLElement;

  constructor(host: HTMLElement, private cb: MenuCallbacks) {
    this.root = document.createElement('div');
    this.root.id = 'lobby';
    this.root.innerHTML = `
      <div class="lobby-col">
        <div class="lobby-brand">
          <div class="lobby-kicker">SMALL MAGIC : ECLIPSE × CYBER XIANXIA</div>
          <h1 class="lobby-title">青冥问剑 · 蚀日篇</h1>
          <div class="lobby-page-tag" id="lobby-page-tag"></div>
        </div>
        <div class="lobby-body" id="lobby-body"></div>
        <div class="lobby-foot" id="lobby-foot">W / S 或 ↑ / ↓ 移动 · Enter 选择 · Esc 返回</div>
      </div>
      <div class="lobby-wide" id="lobby-wide" hidden></div>
    `;
    host.appendChild(this.root);
    this.colEl = this.root.querySelector('.lobby-col')!;
    this.pageEl = this.root.querySelector('#lobby-page-tag')!;
    this.bodyEl = this.root.querySelector('#lobby-body')!;
    this.customMount = this.root.querySelector('#lobby-wide')!;
    this.render();
  }

  getWideMount(): HTMLElement {
    return this.customMount;
  }

  show(page: MenuPage): void {
    this.page = page;
    this.visible = true;
    this.focusIdx = 0;
    this.root.hidden = false;
    this.root.dataset.page = page;
    this.render();
  }

  hide(): void {
    this.visible = false;
    this.root.hidden = true;
    this.customMount.hidden = true;
  }

  handleKey(code: string): boolean {
    if (!this.visible) return false;
    if (this.page === 'bosses' || this.page === 'result') {
      if (code === 'Escape') {
        this.show(this.cb.getMode() === 'title' ? 'main' : 'pause');
        return true;
      }
      return false;
    }

    const items = this.bodyEl.querySelectorAll<HTMLButtonElement>('.m-choice:not(:disabled)');
    if (code === 'ArrowDown' || code === 'KeyS') {
      if (items.length > 0) this.setFocus((this.focusIdx + 1) % items.length, items);
      return true;
    }
    if (code === 'ArrowUp' || code === 'KeyW') {
      if (items.length > 0) this.setFocus((this.focusIdx - 1 + items.length) % items.length, items);
      return true;
    }
    if (code === 'Enter' || code === 'Space') {
      items[this.focusIdx]?.click();
      return true;
    }
    if (code === 'Escape') {
      this.goBack();
      return true;
    }
    return false;
  }

  private goBack(): void {
    if (this.page === 'main') return;
    if (this.page === 'pause') {
      this.cb.onResume();
      return;
    }
    this.show(this.cb.getMode() === 'title' ? 'main' : 'pause');
  }

  private setFocus(idx: number, items: NodeListOf<HTMLButtonElement>): void {
    this.focusIdx = idx;
    items.forEach((b, i) => b.classList.toggle('is-active', i === idx));
  }

  render(): void {
    const isWide = this.page === 'bosses' || this.page === 'result';
    this.colEl.hidden = isWide;
    this.customMount.hidden = !isWide;
    if (isWide) return;

    const titles: Record<string, string> = {
      main: '',
      pause: '停顿 · PAUSE',
      controls: '操作与手势 · CONTROLS',
      settings: '系统设置 · SETTINGS',
      credits: '制作与开源 · CREDITS',
    };
    this.pageEl.textContent = titles[this.page] ?? '';

    if (this.page === 'main') {
      this.renderChoices([
        { label: '自由沙盒', sub: '24 术式 · 御剑飞行 · 可破坏花海宗门', action: () => this.cb.onStartSandbox(), primary: true },
        { label: 'Boss 挑战', sub: '先驱零式 · 天劫神将 · 灰烬之王', action: () => this.cb.onOpenBosses() },
        { label: '剑道切磋 (AI 1v1)', sub: '五局三胜制 · 对战玄枢剑傀', action: () => this.cb.onStartDuel() },
        { label: '手势御剑', sub: 'MediaPipe 摄像头六式手印实时御剑', action: () => this.cb.onStartHands() },
        { label: '操作说明', sub: '键鼠按键与六式摄像头手印图鉴', action: () => this.show('controls') },
        { label: '系统设置', sub: '画质 · 视角 · 音效 · 存档管理', action: () => this.show('settings') },
        { label: '制作名单', sub: '架构致敬 · MIT 原创声明', action: () => this.show('credits') },
      ]);
      return;
    }

    if (this.page === 'pause') {
      this.renderChoices([
        { label: '继续游玩', sub: '回到当前战场', action: () => this.cb.onResume(), primary: true },
        { label: '重开 / 复原天地', sub: '重置山川草木、楼阁与 Boss (R)', action: () => { this.cb.onResetWorld(); this.cb.onResume(); } },
        { label: 'Boss 挑战', sub: '切换挑战三大魔神', action: () => this.cb.onOpenBosses() },
        { label: '操作说明', sub: '查看按键与手势图鉴', action: () => this.show('controls') },
        { label: '系统设置', sub: '调整画质、视角与声音', action: () => this.show('settings') },
        { label: '返回主菜单', sub: '退出当前模式并回到主界面', action: () => this.cb.onBackToTitle() },
      ]);
      return;
    }

    if (this.page === 'controls') {
      const gestureCards = GESTURE_GUIDE.map(
        (g) => `<div class="g-mini"><img src="${g.img}" alt="${g.title}" /><div><b>${g.title}</b><span>${g.action}：${g.effect}</span></div></div>`
      ).join('');
      this.bodyEl.innerHTML = `
        <div class="m-scroll">
          <div class="m-kv"><span>WASD / Space</span><em>移动 / 二段跳跃</em></div>
          <div class="m-kv"><span>E 或 双击 Space</span><em>御剑飞行（Boss / 决斗中禁用）</em></div>
          <div class="m-kv"><span>Shift / C</span><em>极速御剑 / 下降落剑</em></div>
          <div class="m-kv"><span>数字 1 - 9 / 滚轮</span><em>切换手牌 9 槽神通术式</em></div>
          <div class="m-kv"><span>左键（点击 / 长按 / 拖拽）</span><em>施放当前选中术式</em></div>
          <div class="m-kv"><span>右键 / 按住 Q</span><em>张开六边形蜂巢星盾</em></div>
          <div class="m-kv"><span>T / Tab / R / V</span><em>光阴静止 · 24式法典 · 重置 · 视角</em></div>
          <div class="m-section-lbl">六式摄像头手印</div>
          <div class="g-mini-grid">${gestureCards}</div>
        </div>
        <div class="m-actions"></div>
      `;
      this.appendChoices(this.bodyEl.querySelector('.m-actions')!, [
        { label: '返回', sub: 'Esc', action: () => this.goBack() },
      ]);
      return;
    }

    if (this.page === 'settings') {
      const camLabel: Record<CameraMode, string> = { third: '第三人称', shoulder: '越肩视角', first: '第一人称' };
      this.renderChoices([
        { label: '渲染画质', value: this.cb.getQuality().toUpperCase(), action: () => { this.cb.onCycleQuality(); this.render(); } },
        { label: '镜头视角 (V)', value: camLabel[this.cb.getCameraMode()], action: () => { this.cb.onCycleCamera(); this.render(); } },
        { label: '程序合成音效 (M)', value: this.cb.getMuted() ? '已静音' : '开启', action: () => { this.cb.onToggleMute(); this.render(); } },
        { label: '摩合罗迦助战印记', value: isMahoragaTamed() ? '已降伏解锁' : '未降伏', action: () => {} },
        { label: '清除本地战绩与降伏存档', value: '重置', action: () => { clearBests(); this.render(); } },
        { label: '返回', sub: 'Esc', action: () => this.goBack() },
      ]);
      return;
    }

    if (this.page === 'credits') {
      this.bodyEl.innerHTML = `
        <div class="m-scroll">
          <p class="m-para"><b>青冥问剑 · 蚀日篇 (Qingming Eclipse)</b> 为 100% 原创 MIT 开源 WebGL 项目，部署于 <code>moonai.loan</code>。</p>
          <p class="m-para"><b>玩法与结构致敬：</b>深度参考 <i>Small Magic: Eclipse</i> (blendi / oddava / 梦神汉化版架构)，独立重写 24 式仙箓、9 槽法盘、Feel 顿挫导演与三大 Boss 挑战系统。</p>
          <p class="m-para"><b>视觉与引擎：</b>Three.js 实时着色器草海 + 刚体可碎殿宇 + 第三人称赛博机甲少女 + 御剑飞行 + MediaPipe 实时手势识别。</p>
        </div>
        <div class="m-actions"></div>
      `;
      this.appendChoices(this.bodyEl.querySelector('.m-actions')!, [
        { label: '返回', sub: 'Esc', action: () => this.goBack() },
      ]);
    }
  }

  private renderChoices(list: { label: string; sub?: string; value?: string; action: () => void; primary?: boolean }[]): void {
    this.bodyEl.innerHTML = `<div class="m-list"></div>`;
    this.appendChoices(this.bodyEl.querySelector('.m-list')!, list);
  }

  private appendChoices(
    container: HTMLElement,
    list: { label: string; sub?: string; value?: string; action: () => void; primary?: boolean }[]
  ): void {
    list.forEach((item, idx) => {
      const btn = document.createElement('button');
      btn.className = `m-choice${idx === 0 ? ' is-active' : ''}${item.primary ? ' is-primary' : ''}`;
      btn.innerHTML = `
        <span class="m-dot"></span>
        <span class="m-label">${item.label}</span>
        ${item.value ? `<span class="m-val">${item.value}</span>` : item.sub ? `<span class="m-sub">${item.sub}</span>` : ''}
      `;
      btn.onmouseenter = () => {
        const all = this.bodyEl.querySelectorAll<HTMLButtonElement>('.m-choice:not(:disabled)');
        const pos = Array.from(all).indexOf(btn);
        if (pos >= 0) this.setFocus(pos, all);
      };
      btn.onclick = () => item.action();
      container.appendChild(btn);
    });
  }
}
