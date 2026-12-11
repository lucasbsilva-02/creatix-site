import * as THREE from 'three';
import { HEX_R } from '../materials';
import { cyl, extrude, rbox, roundedRectShape, slab, xf, type Built, type Piece, type Quality } from './kit';

/** Plano com UV de hexágonos (u = x / 3r, v = y / (sqrt(3) r)), no plano XY, centrado. */
export function hexPlane(w: number, h: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.getAttribute('uv');
  const p = g.getAttribute('position');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / (3 * HEX_R), p.getY(i) / (Math.sqrt(3) * HEX_R));
  const n = g.index ? g.toNonIndexed() : g;
  return n;
}

/** Grade hexagonal horizontal (plano XZ, normal +Y) em w x d, deslocada para `pos`. */
export function hexFlat(w: number, d: number, pos: [number, number, number]): THREE.BufferGeometry {
  const g = hexPlane(w, d);
  g.rotateX(-Math.PI / 2);
  g.translate(pos[0], pos[1], pos[2]);
  return g;
}

/**
 * 3 Software: três servidores de rack (2U, 1U, 2U), levemente desalinhados em profundidade.
 * Frente de alumínio escovado com grade hexagonal perfurada, baias de disco com puxadores, orelhas com furos,
 * LEDs de status, frestas de painel e tampa de chapa dobrada.
 */
export function buildSoftware(q: Quality): Built {
  const pieces: Piece[] = [];
  const hi = q.tier === 'high';
  const UNIT = 0.5, GAP = 0.05;
  const WB = 4.0, WF = 4.5, D = 2.6;
  const rowsU = [
    { U: 2, z: 0.0, part: 's0' },
    { U: 1, z: 0.2, part: 's1' },
    { U: 2, z: -0.08, part: 's2' },
  ];
  const heights = rowsU.map((r) => r.U * UNIT - 0.04);
  const total = heights.reduce((a, b) => a + b, 0) + GAP * 2;
  let yCursor = -total / 2;
  rowsU.forEach((row, idx) => {
    const H = heights[idx];
    const yc = yCursor + H / 2;
    yCursor += H + GAP;
    const part = q.tier === 'high' ? row.part : idx === 0 ? 's0' : 's12';
    const add = (geo: THREE.BufferGeometry, mat: Piece['mat'], tint?: number, p = part) => pieces.push({ geo, mat, part: p, tint });
    const zf = row.z; // plano frontal do chassi
    const z0 = zf + 0.1; // face da frente da chapa

    // chassi (polímero fosco) e tampa de chapa dobrada (alumínio objeto 2)
    add(xf(rbox(WB, H * 0.94, D, 0.025, 2), [0, yc - 0.01, zf - D / 2 + 0.01]), 'poly');
    add(xf(slab(WB - 0.04, 0.04, D - 0.3, 0.014), [0, yc + H * 0.47 + 0.012, zf - (D + 0.3) / 2 + 0.02]), 'alu2');
    for (const sx of [-1, 1]) add(xf(slab(0.03, H * 0.46, D - 0.3, 0.008), [sx * (WB / 2 - 0.005), yc + H * 0.47 - H * 0.22, zf - (D + 0.3) / 2 + 0.02]), 'alu2');
    if (hi) for (let i = 0; i < 9; i++) add(xf(rbox(0.5, 0.012, 0.05, 0.005, 1), [-1.4 + i * 0.0 + (i % 3) * 0.95 - 0.0, yc + H * 0.47 + 0.036, zf - 0.7 - Math.floor(i / 3) * 0.55]), 'alu2', 0.14);

    // chapa frontal com orelhas de rack (bevel real) e fresta entre chapa e chassi
    add(xf(slab(WF, H, 0.1, 0.02, 1), [0, yc, zf + 0.05]), 'alu');
    add(xf(rbox(WB + 0.02, H * 0.9, 0.012, 0.005, 1), [0, yc, zf + 0.002]), 'alu', 0.1);
    for (const sx of [-1, 1]) {
      const ex = sx * (WF / 2 - 0.13);
      const holes = row.U === 2 ? [yc - H * 0.28, yc + H * 0.28] : [yc];
      for (const hy of holes) add(xf(extrude(roundedRectShape(0.13, 0.065, 0.032), 0.012), [ex, hy, z0 + 0.002]), 'alu', 0.1);
      add(xf(rbox(0.012, H * 0.92, 0.006, 0.003, 1), [sx * (WB / 2 + 0.005), yc, z0 + 0.001]), 'alu', 0.15); // dobra da orelha
      if (hi && row.U === 2) add(xf(cyl(0.042, 0.042, 0.024, 12), [ex, yc + H * 0.28, z0 + 0.012], [Math.PI / 2, 0, 0]), 'alu2');
    }

    // baias de disco (esquerda/centro)
    const cols = 4;
    const bayX0 = -1.5, bayW = 0.58;
    const rows = row.U === 2 ? 2 : 1;
    const bayH = (H - 0.14 - (rows - 1) * 0.03) / rows;
    for (let r = 0; r < rows; r++) {
      const by = yc + H / 2 - 0.07 - bayH / 2 - r * (bayH + 0.03);
      for (let c = 0; c < cols; c++) {
        const bx = bayX0 + bayW / 2 + c * (bayW + 0.025);
        add(xf(rbox(bayW + 0.02, bayH + 0.02, 0.012, 0.006, 1), [bx, by, z0 + 0.003]), 'alu', 0.1); // moldura escura
        add(xf(rbox(bayW - 0.03, bayH - 0.03, 0.045, 0.012, 2), [bx, by, z0 + 0.02]), 'poly'); // gaveta
        add(xf(rbox(bayW - 0.2, 0.038, 0.034, 0.014, 2), [bx - 0.02, by - bayH * 0.22, z0 + 0.052]), 'alu'); // puxador
        add(xf(rbox(0.012, bayH * 0.5, 0.012, 0.004, 1), [bx + bayW / 2 - 0.07, by + 0.02, z0 + 0.046]), 'alu', 0.2); // trava
      }
    }

    // grade hexagonal perfurada (direita) com fundo escuro
    const gw = 0.95, gh = H - 0.16;
    const gx = WB / 2 - 0.1 - gw / 2 + 0.0;
    add(xf(rbox(gw + 0.07, gh + 0.07, 0.014, 0.01, 1), [gx, yc, z0 + 0.004]), 'alu', 0.5);
    add(xf(rbox(gw, gh, 0.01, 0.004, 1), [gx, yc, z0 + 0.012]), 'poly', 0.18);
    pieces.push({ geo: xf(hexPlane(gw - 0.02, gh - 0.02), [gx, yc, z0 + 0.019]), mat: 'grille', part, ownUV: true });

    // comandos: botão, LEDs, etiqueta
    const cx = -WB / 2 + 0.17 - 0.0;
    add(xf(cyl(0.085, 0.085, 0.035, 24), [cx, yc + (row.U === 2 ? H * 0.2 : 0.0), z0 + 0.016], [Math.PI / 2, 0, 0]), 'alu2');
    add(xf(cyl(0.056, 0.056, 0.04, 24), [cx, yc + (row.U === 2 ? H * 0.2 : 0.0), z0 + 0.018], [Math.PI / 2, 0, 0]), 'alu', 0.25);
    const led = (x: number, y: number, m: 'ledA') => add(xf(cyl(0.022, 0.022, 0.018, 10), [x, y, z0 + 0.01], [Math.PI / 2, 0, 0]), m);
    const ly = row.U === 2 ? yc - H * 0.12 : yc - 0.0;
    if (row.U === 2) {
      led(cx - 0.05, ly, idx === 0 ? 'ledA' : 'ledA'); led(cx + 0.05, ly, 'ledA');
      add(xf(rbox(0.3, 0.06, 0.008, 0.004, 1), [cx, yc - H * 0.34, z0 + 0.004]), 'alu', 0.45); // etiqueta de serviço
    } else {
      led(cx + 0.14, yc + 0.08, 'ledA'); led(cx + 0.14, yc - 0.08, 'ledA');
    }
    // LED de atividade nas gavetas (um por baia, alguns acesos)
    if (hi) for (let c = 0; c < cols; c += 1) {
      if ((c + idx) % 2 === 0) add(xf(cyl(0.014, 0.014, 0.014, 8), [bayX0 + bayW / 2 + c * (bayW + 0.025) + bayW / 2 - 0.1, yc + H / 2 - 0.07 - 0.04, z0 + 0.046], [Math.PI / 2, 0, 0]), (c + idx) % 4 === 0 ? 'ledA' : 'ledA');
    }
  });

  const depth: Record<string, number> = q.tier === 'high' ? { s0: -0.55, s1: 0.1, s2: 0.6 } : { s0: -0.5, s12: 0.5 };
  return {
    pieces,
    depth,
    base: new THREE.Euler(0.38, -0.52, 0),
    fitMode: 'hull',
    idle: (g, t, b) => { g.rotation.set(b.x + Math.sin(t * 0.31) * 0.025, b.y + Math.sin(t * 0.23) * 0.06, 0); },
    shadow: 1,
  };
}
