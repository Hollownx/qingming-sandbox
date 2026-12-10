/**
 * The game cannot start. Say why on the page: a silent black screen is the one
 * failure a player cannot act on. The shipped game does the same when the
 * browser has no hardware acceleration.
 */
export function showFatal(root: HTMLElement, reason: string, detail?: string): void {
  const el = document.createElement('div');
  el.className = 'fatal';

  const title = document.createElement('h1');
  title.textContent = '无法启动 · Cannot start';
  const body = document.createElement('p');
  body.textContent = reason;
  el.append(title, body);

  if (detail) {
    const pre = document.createElement('pre');
    pre.textContent = detail;
    el.append(pre);
  }

  root.append(el);
}

/** WebGL2 is what three.js needs; without it nothing can be drawn. */
export function hasWebGL2(): boolean {
  try {
    return document.createElement('canvas').getContext('webgl2') !== null;
  } catch {
    return false;
  }
}
