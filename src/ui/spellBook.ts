import type { ArtId } from '../types';
import { ALL_ARTS, ARTS_MAP, artSigilSvg, artStudySvg } from '../arts/spellBank';

/**
 * Illuminated Dual-Page Parchment Spellbook (24 Xianxia Arts, 100% original HTML/CSS/SVG):
 * - Left Page: 24 procedural geometric medallions grouped chronologically like Eclipse's ledger
 * - Right Page: Study diagram + casting guide + handwritten margin note + 1-9 Hotbar assign strip
 */
export class SpellBook {
  readonly root: HTMLElement;
  private toastEl: HTMLElement;
  private toastTimer = 0;
  private selectedArt: ArtId = 'sword_dragon';
  open = false;

  constructor(
    host: HTMLElement,
    private getBar: () => ArtId[],
    private onAssignSlot: (slotIndex: number, artId: ArtId) => void,
    private onSelectPlayArt: (artId: ArtId) => void,
    private onClose: () => void
  ) {
    this.root = document.createElement('div');
    this.root.id = 'parchment-book';
    this.root.hidden = true;
    this.root.innerHTML = `<div class="pb-spread"></div>`;
    host.appendChild(this.root);

    this.toastEl = document.createElement('div');
    this.toastEl.id = 'book-seal-toast';
    this.toastEl.hidden = true;
    host.appendChild(this.toastEl);
  }

  toggle(sealed: boolean): boolean {
    if (sealed) {
      this.showToast('🔒 法典已封印 · Boss 试炼使用固定九式配置');
      return false;
    }
    this.open = !this.open;
    this.root.hidden = !this.open;
    if (this.open) this.render();
    return this.open;
  }

  close(): void {
    this.open = false;
    this.root.hidden = true;
  }

  step(dt: number): void {
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastEl.hidden = true;
    }
  }

  handleKey(code: string): boolean {
    if (!this.open) return false;
    if (code === 'Tab' || code === 'Escape') {
      this.close();
      this.onClose();
      return true;
    }
    if (code >= 'Digit1' && code <= 'Digit9') {
      const slotIdx = Number(code.slice(5)) - 1;
      this.onAssignSlot(slotIdx, this.selectedArt);
      this.render();
      return true;
    }
    return false;
  }

  private showToast(msg: string): void {
    this.toastEl.textContent = msg;
    this.toastEl.hidden = false;
    this.toastTimer = 2.4;
  }

  render(): void {
    const bar = this.getBar();
    const spread = this.root.querySelector('.pb-spread')!;
    const selected = ARTS_MAP[this.selectedArt] ?? ALL_ARTS[0];

    const gridItems = ALL_ARTS.map((art) => {
      const slotIdx = bar.indexOf(art.id);
      const badge = slotIdx >= 0 ? `<span class="pb-slot-num">${slotIdx + 1}</span>` : '';
      return `
        <button class="pb-cell ${art.id === this.selectedArt ? 'on' : ''}" data-art="${art.id}">
          ${artSigilSvg(art, 34)}
          <div class="pb-cell-name">${art.name}</div>
          ${badge}
        </button>
      `;
    }).join('');

    const slotButtons = bar
      .map((id, i) => {
        const a = ARTS_MAP[id];
        return `<button class="pb-assign-btn ${id === this.selectedArt ? 'eq' : ''}" data-slot="${i}" title="放入第 ${i + 1} 槽">
          <em>${i + 1}</em>${artSigilSvg(a, 20)}
        </button>`;
      })
      .join('');

    spread.innerHTML = `
      <div class="pb-page pb-left">
        <div class="pb-page-head">
          <h2>青冥仙箓 · 二十四式总纲</h2>
          <span>点击图腾查看注解 · 按 1–9 写入对应法槽</span>
        </div>
        <div class="pb-grid">${gridItems}</div>
      </div>
      <div class="pb-spine"></div>
      <div class="pb-page pb-right">
        <button class="pb-close" id="pb-close">✕ 合卷 (Tab)</button>
        <div class="pb-study-row">
          <div class="pb-study-img">${artStudySvg(selected)}</div>
          <div class="pb-study-meta">
            <div class="pb-en">${selected.enName}</div>
            <h3>${selected.name}</h3>
            <p class="pb-desc">${selected.desc}</p>
            <div class="pb-hint"><b>施法法门：</b>${selected.castHint}</div>
          </div>
        </div>
        <div class="pb-margin-note">「${selected.note}」 —— 青冥道人批注</div>
        <div class="pb-equip-zone">
          <div class="pb-equip-lbl">放入快捷法槽（点击槽位或按数字键 1-9）：</div>
          <div class="pb-assign-row">${slotButtons}</div>
        </div>
        <div class="pb-right-foot">
          <button class="t-btn primary" id="pb-cast-now">切入此式并合卷</button>
        </div>
      </div>
    `;

    spread.querySelectorAll<HTMLButtonElement>('.pb-cell').forEach((btn) => {
      btn.onclick = () => {
        this.selectedArt = btn.dataset.art as ArtId;
        this.render();
      };
    });
    spread.querySelectorAll<HTMLButtonElement>('.pb-assign-btn').forEach((btn) => {
      btn.onclick = () => {
        const slotIdx = Number(btn.dataset.slot);
        this.onAssignSlot(slotIdx, this.selectedArt);
        this.render();
      };
    });
    spread.querySelector('#pb-close')?.addEventListener('click', () => {
      this.close();
      this.onClose();
    });
    spread.querySelector('#pb-cast-now')?.addEventListener('click', () => {
      const idx = this.getBar().indexOf(this.selectedArt);
      if (idx < 0) this.onAssignSlot(0, this.selectedArt);
      this.onSelectPlayArt(this.selectedArt);
      this.close();
      this.onClose();
    });
  }
}
