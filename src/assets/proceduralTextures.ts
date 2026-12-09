import * as THREE from 'three';

export interface MechaTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
}

const armorCache = new Map<string, MechaTextureSet>();
let faceTexCache: THREE.CanvasTexture | null = null;
let laceTexCache: THREE.CanvasTexture | null = null;

function makeCanvas(size = 512): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTex(canvas: HTMLCanvasElement, srgb: boolean, repeat = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates high-detail mecha armor PBR maps:
 * - brushed titanium base + micro hex-weave
 * - crisp panel seam lines & corner rivets in bumpMap
 * - razor-thin glowing energy slits only inside recessed vents (emissiveMap)
 */
export function createMechaArmorTextures(accentHex: string, emblem = 'P-01'): MechaTextureSet {
  const key = `${accentHex}:${emblem}`;
  const cached = armorCache.get(key);
  if (cached) return cached;

  const S = 512;
  const [cAlbedo, gA] = makeCanvas(S);
  const [cBump, gB] = makeCanvas(S);
  const [cEmis, gE] = makeCanvas(S);

  // Base brushed metal
  const grad = gA.createLinearGradient(0, 0, S, S);
  grad.addColorStop(0, '#cfd8e3');
  grad.addColorStop(0.5, '#e2e8f0');
  grad.addColorStop(1, '#bcc8d6');
  gA.fillStyle = grad;
  gA.fillRect(0, 0, S, S);

  gB.fillStyle = '#808080';
  gB.fillRect(0, 0, S, S);

  gE.fillStyle = '#000000';
  gE.fillRect(0, 0, S, S);

  // Micro brushed grain & subtle hexagonal carbon weave
  gA.strokeStyle = 'rgba(30, 41, 59, 0.08)';
  gA.lineWidth = 1;
  for (let y = 0; y < S; y += 8) {
    gA.beginPath();
    gA.moveTo(0, y);
    gA.lineTo(S, y);
    gA.stroke();
  }

  // Geometric armor panel seams (both albedo darkening + crisp bump groove)
  const panels: [number, number, number, number][] = [
    [16, 16, 224, 224],
    [256, 16, 240, 148],
    [256, 180, 240, 152],
    [16, 256, 224, 240],
    [256, 348, 240, 148],
  ];
  for (const [x, y, w, h] of panels) {
    gA.strokeStyle = 'rgba(15, 23, 42, 0.45)';
    gA.lineWidth = 3;
    gA.strokeRect(x, y, w, h);

    gA.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    gA.lineWidth = 1;
    gA.strokeRect(x + 2, y + 2, w - 4, h - 4);

    gB.strokeStyle = '#202020';
    gB.lineWidth = 4;
    gB.strokeRect(x, y, w, h);

    // Corner rivets
    for (const [rx, ry] of [
      [x + 12, y + 12],
      [x + w - 12, y + 12],
      [x + 12, y + h - 12],
      [x + w - 12, y + h - 12],
    ]) {
      gA.fillStyle = '#475569';
      gA.beginPath();
      gA.arc(rx, ry, 3, 0, Math.PI * 2);
      gA.fill();
      gB.fillStyle = '#d8d8d8';
      gB.beginPath();
      gB.arc(rx, ry, 3, 0, Math.PI * 2);
      gB.fill();
    }
  }

  // Caution diagonal stripe band
  gA.save();
  gA.beginPath();
  gA.rect(28, 438, 196, 22);
  gA.clip();
  gA.fillStyle = '#1e293b';
  gA.fillRect(28, 438, 196, 22);
  gA.fillStyle = '#eab308';
  for (let i = -24; i < 220; i += 24) {
    gA.beginPath();
    gA.moveTo(28 + i, 460);
    gA.lineTo(40 + i, 438);
    gA.lineTo(52 + i, 438);
    gA.lineTo(40 + i, 460);
    gA.fill();
  }
  gA.restore();

  // Stenciled mecha serial emblem
  gA.fillStyle = 'rgba(30, 41, 59, 0.65)';
  gA.font = 'bold 26px ui-monospace, Consolas, monospace';
  gA.fillText(emblem, 278, 60);
  gA.font = '600 13px ui-monospace, Consolas, monospace';
  gA.fillText('CYBER-UNIT // MK.II', 278, 82);

  // Ultra-thin recessed glowing cooling slits (strictly inside seams)
  gE.fillStyle = accentHex;
  gE.fillRect(42, 206, 172, 6);
  gE.fillRect(280, 314, 192, 6);
  gE.fillRect(280, 470, 96, 5);
  gA.fillStyle = '#0f172a';
  gA.fillRect(42, 205, 172, 8);
  gA.fillRect(280, 313, 192, 8);
  gB.fillStyle = '#101010';
  gB.fillRect(42, 205, 172, 8);
  gB.fillRect(280, 313, 192, 8);

  const set: MechaTextureSet = {
    map: finalizeTex(cAlbedo, true),
    bumpMap: finalizeTex(cBump, false),
    emissiveMap: finalizeTex(cEmis, true),
  };
  armorCache.set(key, set);
  return set;
}

/** Porcelain anime maiden face texture with natural catchlight eyes (non-emissive) */
export function createAnimeFaceTexture(): THREE.CanvasTexture {
  if (faceTexCache) return faceTexCache;
  const S = 512;
  const [c, ctx] = makeCanvas(S);

  // Skin gradient
  const skin = ctx.createRadialGradient(256, 250, 40, 256, 260, 260);
  skin.addColorStop(0, '#fdeee5');
  skin.addColorStop(1, '#efd3c4');
  ctx.fillStyle = skin;
  ctx.fillRect(0, 0, S, S);

  // Soft cheek tint
  for (const cx of [175, 337]) {
    const blush = ctx.createRadialGradient(cx, 310, 4, cx, 310, 38);
    blush.addColorStop(0, 'rgba(244, 143, 155, 0.25)');
    blush.addColorStop(1, 'rgba(244, 143, 155, 0)');
    ctx.fillStyle = blush;
    ctx.fillRect(cx - 40, 270, 80, 80);
  }

  // Detailed non-glowing anime eyes centered on front UV (around u=0.5)
  for (const side of [-1, 1]) {
    const ex = 256 + side * 56;
    const ey = 266;
    // Sclera
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.ellipse(ex, ey, 24, 19, 0, 0, Math.PI * 2);
    ctx.fill();
    // Deep slate-cyan iris
    const iris = ctx.createLinearGradient(ex, ey - 16, ex, ey + 16);
    iris.addColorStop(0, '#0f172a');
    iris.addColorStop(0.55, '#0369a1');
    iris.addColorStop(1, '#38bdf8');
    ctx.fillStyle = iris;
    ctx.beginPath();
    ctx.ellipse(ex, ey + 1, 14, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    // Pupil + crisp top catchlight
    ctx.fillStyle = '#090d16';
    ctx.beginPath();
    ctx.arc(ex, ey + 2, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 5, ey - 6, 4, 0, Math.PI * 2);
    ctx.fill();
    // Upper lash & brow
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(ex, ey + 4, 24, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();

    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(ex - 20, ey - 26);
    ctx.quadraticCurveTo(ex, ey - 31, ex + 20, ey - 26);
    ctx.stroke();
  }

  // Subtle nose & rose lips
  ctx.fillStyle = 'rgba(190, 125, 115, 0.45)';
  ctx.beginPath();
  ctx.arc(256, 314, 2.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#d9848c';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(243, 354);
  ctx.quadraticCurveTo(256, 360, 269, 354);
  ctx.stroke();

  faceTexCache = finalizeTex(c, true);
  return faceTexCache;
}

/** Pearl-silver pleated silk fabric with cyber border trim */
export function createSilkLaceTexture(): THREE.CanvasTexture {
  if (laceTexCache) return laceTexCache;
  const S = 512;
  const [c, ctx] = makeCanvas(S);

  const grad = ctx.createLinearGradient(0, 0, 0, S);
  grad.addColorStop(0, '#d8e2ef');
  grad.addColorStop(0.7, '#eef3f9');
  grad.addColorStop(1, '#94a3b8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  // Vertical pleat shadows
  for (let x = 0; x < S; x += 32) {
    const p = ctx.createLinearGradient(x, 0, x + 32, 0);
    p.addColorStop(0, 'rgba(30, 41, 59, 0.16)');
    p.addColorStop(0.5, 'rgba(255, 255, 255, 0.12)');
    p.addColorStop(1, 'rgba(30, 41, 59, 0.16)');
    ctx.fillStyle = p;
    ctx.fillRect(x, 0, 32, S);
  }

  // Cyber-lace trim along bottom hem
  ctx.strokeStyle = '#0ea5e9';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, S - 46);
  ctx.lineTo(S, S - 46);
  ctx.stroke();

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2;
  for (let x = 0; x < S; x += 24) {
    ctx.beginPath();
    ctx.moveTo(x, S - 46);
    ctx.lineTo(x + 12, S - 16);
    ctx.lineTo(x + 24, S - 46);
    ctx.stroke();
  }

  laceTexCache = finalizeTex(c, true, 2);
  return laceTexCache;
}
