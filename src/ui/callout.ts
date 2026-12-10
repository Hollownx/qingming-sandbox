/**
 * The short lines the game calls out as things happen — one toast each, the
 * newest at the bottom, the oldest pushed out.
 */

interface Entry {
  el: HTMLElement;
  life: number;
}

const MAX_SHOWN = 4;
const LIFE = 2.8;
/** The last half second is the fade. */
const FADE = 0.5;

export class Callouts {
  private readonly root: HTMLElement;
  private readonly entries: Entry[] = [];

  constructor(root: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'callouts';
    root.appendChild(this.root);
  }

  show(text: string, colour = '#f1d9a4'): void {
    const el = document.createElement('div');
    el.className = 'callout';
    el.textContent = text;
    el.style.setProperty('--c', colour);
    this.root.appendChild(el);
    this.entries.push({ el, life: LIFE });
    while (this.entries.length > MAX_SHOWN) this.entries.shift()?.el.remove();
  }

  update(dt: number): void {
    for (let i = this.entries.length - 1; i >= 0; i--) {
      const entry = this.entries[i];
      entry.life -= dt;
      if (entry.life <= 0) {
        entry.el.remove();
        this.entries.splice(i, 1);
        continue;
      }
      entry.el.style.opacity = Math.min(1, entry.life / FADE).toFixed(3);
    }
  }
}
