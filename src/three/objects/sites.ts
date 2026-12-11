import * as THREE from 'three';
import type { SceneColors } from '../lighting';
import type { MatSet } from '../materials';
import { matrixOf, prep, rbox, slab, xf, cyl, type Built, type Inst, type Piece, type Quality } from './kit';
import { hexFlat } from './software';

/** Textura de canvas redesenhável. Em node (sem DOM) vira uma DataTexture 1x1 e o desenho é ignorado. */
function canvasTex(w: number, h: number) {
  if (typeof document === 'undefined') {
    const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    t.needsUpdate = true;
    return { tex: t as THREE.Texture, draw: (_f: (c: CanvasRenderingContext2D, w: number, h: number) => void) => undefined };
  }
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d')!;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { tex: tex as THREE.Texture, draw: (f: (c: CanvasRenderingContext2D, w: number, h: number) => void) => { ctx.clearRect(0, 0, w, h); f(ctx, w, h); tex.needsUpdate = true; } };
}

const css = (c: THREE.Color, a = 1) => `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`;
const toSrgb = (c: THREE.Color) => c.clone().convertLinearToSRGB();

function pill(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2);
  ctx.fill();
}

/**
 * 5 Sites: notebook aberto (~115 graus) com teclado instanciado, trackpad e dobradiça, mais um smartphone em pé.
 * A tela mostra uma landing page; hero, cards e CTA saem da tela em camadas de profundidade (as `parts`).
 */
export function buildSites(q: Quality): Built {
  const hi = q.tier === 'high';
  const mid = hi;
  const pieces: Piece[] = [];
  const insts: Inst[] = [];
  const add = (geo: THREE.BufferGeometry, mat: Piece['mat'], part: string, tint?: number, ownUV = false) => pieces.push({ geo, mat, part, tint, ownUV });

  const LW = 3.4, LD = 2.3, BT = 0.13, CX = -0.55, GY = -BT; // y = 0 é o topo da base
  const B = (x: number, y: number, z: number): [number, number, number] => [CX + x, y, z];

  /* ---- base ---- */
  add(xf(slab(LW, BT, LD, 0.03, 2), B(0, -BT / 2, 0)), 'alu', 'base');
  add(xf(slab(3.02, 0.02, 1.16, 0.006), B(0, 0.0, -0.22)), 'poly', 'base', 0.35); // fundo do teclado
  add(xf(slab(1.22, 0.014, 0.72, 0.02, 1), B(0, 0.004, 0.66)), 'alu', 'base', 0.9); // trackpad
  add(xf(rbox(1.3, 0.006, 0.8, 0.02, 1), B(0, 0.001, 0.66)), 'poly', 'base', 0.18); // fresta ao redor
  add(xf(rbox(0.16, 0.012, 0.045, 0.02, 1), B(0, 0.002, 1.1)), 'poly', 'base', 0.3); // reentrância para o dedo
  if (mid) for (const sx of [-1, 1]) {
    add(xf(rbox(0.3, 0.008, 1.1, 0.01, 1), B(sx * 1.57, 0.002, -0.22)), 'poly', 'base', 0.12);
    add(hexFlat(0.26, 1.04, B(sx * 1.57, 0.008, -0.22)), 'grille', 'base', 1, true);
  }
  // teclas instanciadas: 4 fileiras de 14 + fileira inferior com barra de espaço
  const keys: THREE.Matrix4[] = [];
  const pitch = 0.205;
  for (let r = 0; r < 5; r++) {
    const z = -0.78 + r * pitch;
    if (r < 4) {
      for (let c = 0; c < 14; c++) keys.push(matrixOf(B(-1.33 + c * pitch, 0.02, z), [0, 0, 0], [1, r === 0 ? 0.8 : 1, r === 0 ? 0.78 : 1]));
    } else {
      for (let c = 0; c < 3; c++) keys.push(matrixOf(B(-1.33 + c * pitch * 1.0, 0.02, z)));
      keys.push(matrixOf(B(0.0, 0.02, z), [0, 0, 0], [5.0, 1, 1]));
      for (let c = 0; c < 3; c++) keys.push(matrixOf(B(0.95 + c * pitch, 0.02, z)));
    }
  }
  insts.push({ geo: rbox(0.178, 0.05, 0.178, 0.022, hi ? 2 : 1), mat: 'poly', part: 'base', matrices: keys });

  // dobradiça (cilindro ao longo de x) e travas
  const hz = -LD / 2 + 0.07, hy = 0.04;
  add(xf(cyl(0.065, 0.065, 2.7, 20), B(0, hy, hz), [0, 0, Math.PI / 2]), 'alu', 'base', 0.8);
  for (const sx of [-1, 1]) add(xf(cyl(0.085, 0.085, 0.16, 20), B(sx * 1.35, hy, hz), [0, 0, Math.PI / 2]), 'alu', 'base');

  /* ---- tampa/tela (espaço da tampa: origem na dobradiça, y para cima, z para a frente) ---- */
  const LH = 2.2, lean = -0.436; // 115 graus: 25 graus além da vertical
  const lid = (g: THREE.BufferGeometry, x: number, y: number, z: number) => xf(xf(g, [x, y, z]), B(0, hy, hz), [lean, 0, 0]);
  add(lid(slab(LW, LH, 0.09, 0.03, 2), 0, LH / 2 + 0.03, 0), 'alu', 'lid');
  add(lid(rbox(LW - 0.1, LH - 0.1, 0.012, 0.03, 2), 0, LH / 2 + 0.03, 0.045), 'poly', 'lid', 0.22);
  const SW = 3.06, SH = 1.9, SY = LH / 2 + 0.03;
  add(lid(prep(new THREE.PlaneGeometry(SW, SH)), 0, SY - 0.02, 0.0525), 'screen', 'lid', 1, true);
  add(lid(rbox(0.05, 0.05, 0.012, 0.02, 1), 0, LH - 0.04, 0.05), 'poly', 'lid', 0.1); // câmera

  /* ---- camadas de interface que saem da tela ---- */
  const heroGeo = prep(new THREE.PlaneGeometry(1.45, 0.92));
  add(lid(heroGeo, -0.78, SY + 0.28, 0.1), 'ui', 'ui1', 1, true);
  if (mid) {
    for (let i = 0; i < 3; i++) {
      add(lid(rbox(0.86, 0.5, 0.04, 0.04, 2), -0.95 + i * 0.97, 0.56, 0.17), 'alu2', 'ui2');
      add(lid(rbox(0.5, 0.04, 0.012, 0.015, 1), -0.95 + i * 0.97 - 0.14, 0.7, 0.2), 'alu', 'ui2', 0.9);
      add(lid(rbox(0.7, 0.024, 0.012, 0.01, 1), -0.95 + i * 0.97, 0.57, 0.2), 'alu', 'ui2', 0.55);
    }
  }
  add(lid(rbox(0.56, 0.17, 0.05, 0.07, 3), -1.1, SY - 0.28, 0.28), 'accA', 'ui3'); // CTA

  /* ---- smartphone em pé sobre uma base ---- */
  const PW = 1.0, PH = 2.05, PD = 0.09, PXc = 2.35, PZc = 0.55, plean = -0.2;
  const dockTop = GY + 0.1;
  const ph = (g: THREE.BufferGeometry, x: number, y: number, z: number) => xf(xf(g, [x, y, z]), [PXc, dockTop, PZc], [plean, 0, 0]);
  add(xf(slab(1.3, 0.1, 0.86, 0.03, 2), [PXc, GY + 0.05, PZc]), 'alu', 'phone');
  add(xf(rbox(1.0, 0.05, 0.05, 0.02, 1), [PXc, dockTop + 0.015, PZc - 0.3]), 'poly', 'phone', 0.5);
  add(ph(rbox(PW, PH, PD, 0.12, hi ? 4 : 3), 0, PH / 2, 0), 'alu', 'phone');
  add(ph(rbox(PW - 0.06, PH - 0.06, 0.012, 0.1, 3), 0, PH / 2, PD / 2 + 0.001), 'poly', 'phone', 0.18);
  add(ph(prep(new THREE.PlaneGeometry(PW - 0.16, PH - 0.2)), 0, PH / 2, PD / 2 + 0.01), 'screenB', 'phone', 1, true);
  add(ph(rbox(0.26, 0.055, 0.012, 0.025, 1), 0, PH - 0.12, PD / 2 + 0.012), 'poly', 'phone', 0.08);
  if (hi) {
    add(ph(rbox(0.02, 0.28, 0.03, 0.008, 1), PW / 2 + 0.005, PH * 0.66, 0), 'alu', 'phone', 0.7);
    add(ph(rbox(0.02, 0.18, 0.03, 0.008, 1), PW / 2 + 0.005, PH * 0.48, 0), 'alu', 'phone', 0.7);
  }
  if (mid) add(ph(rbox(0.56, 0.14, 0.04, 0.06, 3), -0.0, 0.62, PD / 2 + 0.07), 'accB', 'phone'); // CTA flutuando

  /* ---- canvas das telas ---- */
  const lap = canvasTex(hi ? 1024 : 512, hi ? 640 : 320);
  const hero = canvasTex(hi ? 512 : 256, hi ? 320 : 160);
  const pho = canvasTex(hi ? 400 : 200, hi ? 800 : 400);
  let attached = false;
  const draw = (c: SceneColors) => {
    const dark = c.scheme === 'dark';
    const bg = toSrgb(dark ? c.base.clone().lerp(c.object2, 0.45) : c.base.clone().lerp(c.key, 0.5));
    const fg = toSrgb(dark ? c.key.clone() : c.object2.clone().multiplyScalar(0.7));
    const soft = css(fg, 0.55);
    const A = toSrgb(c.accentA), Bc = toSrgb(c.accentB);
    lap.draw((ctx, w, h) => {
      ctx.fillStyle = css(bg); ctx.fillRect(0, 0, w, h);
      // barra de navegação
      ctx.fillStyle = css(A); ctx.beginPath(); ctx.arc(w * 0.07, h * 0.075, h * 0.03, 0, 7); ctx.fill();
      for (let i = 0; i < 3; i++) pill(ctx, w * (0.58 + i * 0.1), h * 0.062, w * 0.07, h * 0.026, soft);
      pill(ctx, w * 0.87, h * 0.05, w * 0.09, h * 0.05, css(A));
      // imagem do hero (bloco com gradiente)
      const g = ctx.createLinearGradient(w * 0.56, h * 0.2, w * 0.94, h * 0.66);
      g.addColorStop(0, css(A)); g.addColorStop(1, css(Bc));
      ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(w * 0.56, h * 0.2, w * 0.38, h * 0.46, h * 0.03); ctx.fill();
      ctx.fillStyle = css(bg, 0.28); ctx.beginPath(); ctx.arc(w * 0.75, h * 0.43, h * 0.13, 0, 7); ctx.fill();
      // faixa de cards (guias)
      for (let i = 0; i < 3; i++) { ctx.strokeStyle = css(fg, 0.22); ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(w * (0.06 + i * 0.3), h * 0.72, w * 0.26, h * 0.22, 8); ctx.stroke(); }
    });
    hero.draw((ctx, w, h) => {
      pill(ctx, w * 0.02, h * 0.04, w * 0.28, h * 0.08, css(A, 0.9));
      for (let i = 0; i < 3; i++) pill(ctx, w * 0.02, h * (0.22 + i * 0.17), w * (i === 2 ? 0.55 : 0.92), h * 0.11, css(fg));
      for (let i = 0; i < 2; i++) pill(ctx, w * 0.02, h * (0.78 + i * 0.1), w * (i ? 0.5 : 0.8), h * 0.05, soft);
    });
    pho.draw((ctx, w, h) => {
      ctx.fillStyle = css(bg); ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = css(A); ctx.beginPath(); ctx.arc(w * 0.12, h * 0.07, w * 0.035, 0, 7); ctx.fill();
      for (let i = 0; i < 2; i++) pill(ctx, w * (0.78 + i * 0.09), h * 0.062, w * 0.05, h * 0.016, soft);
      const g = ctx.createLinearGradient(w * 0.08, h * 0.13, w * 0.92, h * 0.4);
      g.addColorStop(0, css(A)); g.addColorStop(1, css(Bc));
      ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(w * 0.08, h * 0.13, w * 0.84, h * 0.27, w * 0.04); ctx.fill();
      for (let i = 0; i < 3; i++) pill(ctx, w * 0.08, h * (0.46 + i * 0.045), w * (i === 2 ? 0.45 : 0.8), h * 0.026, i ? soft : css(fg));
      pill(ctx, w * 0.08, h * 0.62, w * 0.5, h * 0.06, css(Bc));
      for (let i = 0; i < 3; i++) { ctx.strokeStyle = css(fg, 0.25); ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(w * 0.08, h * (0.72 + i * 0.085), w * 0.84, h * 0.07, 8); ctx.stroke(); }
    });
  };

  return {
    pieces,
    insts,
    depth: { base: -0.35, lid: 0, ui1: 0.45, ui2: 0.75, ui3: 1, phone: 0.5 },
    base: new THREE.Euler(0.26, -0.5, 0),
    fitMode: 'hull',
    idle: (g, t, b) => g.rotation.set(b.x + Math.sin(t * 0.29) * 0.025, b.y + Math.sin(t * 0.22) * 0.06, 0),
    shadow: 1,
    onColors: (c: SceneColors, mats: MatSet) => {
      if (!attached) {
        attached = true;
        const s = mats.get('screen'); s.emissiveMap = lap.tex; s.needsUpdate = true;
        const sb = mats.get('screenB'); sb.emissiveMap = pho.tex; sb.needsUpdate = true;
        const u = mats.get('ui'); u.map = hero.tex; u.emissiveMap = hero.tex; u.needsUpdate = true;
      }
      draw(c);
    },
    dispose: () => { lap.tex.dispose(); hero.tex.dispose(); pho.tex.dispose(); },
  };
}
