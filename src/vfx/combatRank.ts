const RANKS: { min: number; letter: string; title: string; color: string }[] = [
  { min: 450, letter: 'SSS', title: '太初无双', color: '#fde047' },
  { min: 300, letter: 'SS', title: '剑压九州', color: '#c084fc' },
  { min: 190, letter: 'S', title: '破云惊雷', color: '#38bdf8' },
  { min: 110, letter: 'A', title: '御剑凌霄', color: '#34f5a5' },
  { min: 55, letter: 'B', title: '气贯长虹', color: '#86efac' },
  { min: 20, letter: 'C', title: '初窥门径', color: '#cbd5e1' },
  { min: 0, letter: 'D', title: '静心养剑', color: '#94a3b8' },
];

/**
 * Eclipse Combat Rank (D -> SSS) & Callout Feed (inspired by Small Magic: Eclipse):
 * - Builds score from multi-sect combos, cleaves, orbital beams, and posture breaks
 * - Emits stylized Chinese callout banners (架势崩解 / 热冲击 / 领域展开 / 法轮旋转)
 */
export class CombatRankSystem {
  private score = 0;
  private wrap: HTMLElement;
  private rankEl: HTMLElement;
  private titleEl: HTMLElement;
  private fillEl: HTMLElement;
  private feedEl: HTMLElement;
  private callouts: { el: HTMLElement; ttl: number }[] = [];

  constructor(host: HTMLElement) {
    this.wrap = document.createElement('div');
    this.wrap.id = 'combat-rank-box';
    this.wrap.hidden = true;
    this.wrap.innerHTML = `
      <div class="cr-head">
        <span class="cr-letter" id="cr-letter">D</span>
        <div>
          <div class="cr-title" id="cr-title">静心养剑</div>
          <div class="cr-bar"><div id="cr-fill"></div></div>
        </div>
      </div>
      <div id="cr-feed"></div>
    `;
    host.appendChild(this.wrap);
    this.rankEl = document.getElementById('cr-letter')!;
    this.titleEl = document.getElementById('cr-title')!;
    this.fillEl = document.getElementById('cr-fill')!;
    this.feedEl = document.getElementById('cr-feed')!;
  }

  addScore(points: number): void {
    this.score = Math.min(540, this.score + points);
  }

  callout(text: string, color = '#fde047'): void {
    const el = document.createElement('div');
    el.className = 'cr-callout';
    el.style.borderLeftColor = color;
    el.style.color = color;
    el.textContent = text;
    this.feedEl.prepend(el);
    this.callouts.push({ el, ttl: 2.6 });
    while (this.feedEl.children.length > 4) {
      this.feedEl.lastElementChild?.remove();
    }
  }

  update(dt: number, inTitle: boolean): void {
    this.score = Math.max(0, this.score - dt * (10 + this.score * 0.04));
    this.wrap.hidden = inTitle || (this.score < 5 && this.callouts.length === 0);

    const tier = RANKS.find((r) => this.score >= r.min) ?? RANKS[RANKS.length - 1];
    this.rankEl.textContent = tier.letter;
    this.rankEl.style.color = tier.color;
    this.titleEl.textContent = tier.title;
    this.fillEl.style.background = tier.color;
    this.fillEl.style.width = `${Math.min(100, (this.score / 480) * 100)}%`;

    for (let i = this.callouts.length - 1; i >= 0; i--) {
      this.callouts[i].ttl -= dt;
      if (this.callouts[i].ttl <= 0) {
        this.callouts[i].el.remove();
        this.callouts.splice(i, 1);
      }
    }
  }
}
