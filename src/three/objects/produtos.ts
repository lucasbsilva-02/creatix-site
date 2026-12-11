import * as THREE from 'three';
import { cyl, rbox, slab, xf, type Built, type Piece, type Quality } from './kit';
import { hexFlat } from './software';

/**
 * 6 Produtos: dispositivo modular. Quatro módulos chanfrados com frestas e pinos de encaixe montam um produto único
 * sobre uma base; um módulo (cerâmica) está levemente deslocado, a meio caminho de encaixar.
 */
export function buildProdutos(q: Quality): Built {
  const hi = q.tier === 'high';
  const pieces: Piece[] = [];
  const add = (geo: THREE.BufferGeometry, mat: Piece['mat'], part: string, tint?: number, ownUV = false) => pieces.push({ geo, mat, part, tint, ownUV });
  const MW = 1.3, MH = 0.82, PIT = 1.34, BASE_W = 3.5, BASE_D = 3.5;
  const grid = (ix: number, iz: number): [number, number] => [ix * PIT / 2, iz * PIT / 2];

  /* ---- base ---- */
  add(xf(slab(BASE_W, 0.22, BASE_D, 0.05, 2), [0, -0.11, 0]), 'alu2', 'base');
  add(xf(rbox(BASE_W - 0.3, 0.03, BASE_D - 0.3, 0.02, 1), [0, 0.003, 0]), 'poly', 'base', 0.3); // leito escuro entre módulos
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    add(xf(cyl(0.12, 0.14, 0.05, 20), [sx * (BASE_W / 2 - 0.25), -0.245, sz * (BASE_D / 2 - 0.25)]), 'poly', 'base', 0.3); // pés
    add(xf(cyl(0.065, 0.065, 0.025, 14), [sx * (BASE_W / 2 - 0.12), 0.012, sz * (BASE_D / 2 - 0.12)]), 'alu', 'base'); // parafusos
    add(xf(rbox(0.09, 0.008, 0.014, 0.003, 1), [sx * (BASE_W / 2 - 0.12), 0.027, sz * (BASE_D / 2 - 0.12)], [0, sx * 0.7, 0]), 'poly', 'base', 0.1);
  }
  // furos de encaixe sob o módulo deslocado (anéis escuros) e guias de canto
  const [dx, dz] = grid(1, 1);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    add(xf(cyl(0.085, 0.085, 0.02, 16), [dx + sx * 0.42, 0.018, dz + sz * 0.42]), 'poly', 'base', 0.06);
    add(xf(rbox(0.12, 0.24, 0.12, 0.025, 2), [dx + sx * (MW / 2 + 0.06), 0.12, dz + sz * (MW / 2 + 0.06)]), 'alu', 'base');
  }
  for (const [ix, iz] of [[-1, -1], [1, -1], [-1, 1]] as const) {
    const [x, z] = grid(ix, iz);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(xf(cyl(0.05, 0.05, 0.012, 14), [x + sx * 0.42, 0.018, z + sz * 0.42]), 'copper', 'base', 0.9); // pinos de contato
  }
  // pequena placa de identificação gravada
  add(xf(rbox(0.9, 0.02, 0.22, 0.01, 1), [-0.4, 0.008 - 0.11, BASE_D / 2 - 0.02 + 0.0]).translate(0, 0, 0), 'poly', 'base', 0.25);

  /* ---- módulos A, B, C montados ---- */
  const mod = (ix: number, iz: number, mat: Piece['mat'], part: string, lift = 0, off = 0, hgt = MH) => {
    const [x, z] = grid(ix, iz);
    const c: [number, number, number] = [x + off, hgt / 2 + 0.015 + lift, z];
    add(xf(slab(MW, hgt, MW, 0.1, 3), c), mat, part);
    // frestas de painel: sulco horizontal nas faces frontal e lateral + soquetes de encaixe no topo
    for (const side of [0, 1]) {
      const g = rbox(side ? 0.012 : MW - 0.26, 0.016, side ? MW - 0.26 : 0.012, 0.004, 1);
      add(xf(g, [c[0] + (side ? MW / 2 : 0), c[1] - 0.12, c[2] + (side ? 0 : MW / 2)]), 'poly', part, 0.1);
    }
    if (lift === 0) for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(xf(cyl(0.045, 0.045, 0.012, 14), [c[0] + sx * 0.42, c[1] + hgt / 2 + 0.002, c[2] + sz * 0.42]), 'poly', part, 0.08);
    // fresta/chanfro inferior escuro (junta com a base)
    add(xf(rbox(MW - 0.08, 0.03, MW - 0.08, 0.01, 1), [c[0], c[1] - hgt / 2 + 0.01, c[2]]), 'poly', part, 0.12);
    return c;
  };
  // A: alumínio com grade hexagonal de ventilação no topo
  {
    const HA = 1.05;
    const c = mod(-1, -1, 'alu', 'core', 0, 0, HA);
    add(xf(rbox(0.96, 0.012, 0.96, 0.02, 1), [c[0], c[1] + HA / 2 + 0.002, c[2]]), 'poly', 'core', 0.1);
    add(hexFlat(0.88, 0.88, [c[0], c[1] + HA / 2 + 0.012, c[2]]), 'grille', 'core', 1, true);
    add(xf(rbox(0.5, 0.07, 0.012, 0.01, 1), [c[0], c[1] - 0.15, c[2] + MW / 2 + 0.002]), 'poly', 'core', 0.3); // etiqueta
  }
  // B: polímero fosco, botão giratório no topo
  {
    const HB = 0.66;
    const c = mod(1, -1, 'alu2', 'core', 0, 0, HB);
    add(xf(cyl(0.38, 0.4, 0.04, hi ? 40 : 24), [c[0], c[1] + HB / 2 + 0.015, c[2]]), 'alu2', 'core', 0.6);
    add(xf(cyl(0.3, 0.32, 0.08, hi ? 40 : 24), [c[0], c[1] + HB / 2 + 0.06, c[2]]), 'alu', 'core');
    add(xf(rbox(0.04, 0.012, 0.2, 0.004, 1), [c[0], c[1] + HB / 2 + 0.102, c[2] - 0.12]), 'poly', 'core', 0.15); // marca do botão
    if (hi) for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      add(xf(rbox(0.012, 0.012, 0.05, 0.003, 1), [c[0] + Math.cos(a) * 0.35, c[1] + HB / 2 + 0.04, c[2] + Math.sin(a) * 0.35], [0, -a + Math.PI / 2, 0]), 'poly', 'core', 0.15);
    }
  }
  // C: anodizado (acento A) com barra de LED
  {
    const c = mod(-1, 1, 'accA', 'core');
    add(xf(rbox(0.8, 0.045, 0.02, 0.012, 1), [c[0], c[1] + 0.12, c[2] + MW / 2 + 0.004]), 'ledA', 'core');
    for (const sx of [-1, 1]) add(xf(cyl(0.035, 0.035, 0.02, 12), [c[0] + sx * 0.5, c[1] - 0.22, c[2] + MW / 2 + 0.004], [Math.PI / 2, 0, 0]), 'alu', 'core');
    add(xf(rbox(0.86, 0.012, 0.3, 0.01, 1), [c[0], c[1] + MH / 2 + 0.002, c[2] + 0.2]), 'poly', 'core', 0.12);
  }

  /* ---- módulo D (cerâmica): deslocado, encaixando ---- */
  const lift = 0.85, offx = 0.1;
  {
    const c = mod(1, 1, 'ceramic', 'mod', lift, offx);
    add(xf(rbox(0.96, 0.014, 0.2, 0.01, 1), [c[0], c[1] + MH / 2 + 0.003, c[2] - 0.2]), 'accB', 'mod'); // faixa de laca
    add(xf(rbox(0.6, 0.3, 0.014, 0.02, 2), [c[0], c[1] + 0.06, c[2] + MW / 2 + 0.002]), 'poly', 'mod', 0.1); // janela escura (display)
    add(xf(cyl(0.022, 0.022, 0.016, 10), [c[0] + 0.4, c[1] - 0.25, c[2] + MW / 2 + 0.004], [Math.PI / 2, 0, 0]), 'ledA', 'mod');
    // pinos de encaixe (cobre-rosado) que descem ao furo da base
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      add(xf(cyl(0.04, 0.04, 0.46, 12), [c[0] + sx * 0.42, c[1] - MH / 2 - 0.2, c[2] + sz * 0.42]), 'copper', 'mod');
      add(xf(cyl(0.065, 0.065, 0.03, 14), [c[0] + sx * 0.42, c[1] - MH / 2 + 0.0, c[2] + sz * 0.42]), 'poly', 'mod', 0.15);
    }
  }

  return {
    pieces,
    depth: { base: -0.6, core: 0.05, mod: 0.9 },
    base: new THREE.Euler(0.6, -0.62, 0),
    fitMode: 'hull',
    idle: (g, t, b) => g.rotation.set(b.x + Math.sin(t * 0.3) * 0.03, b.y + Math.sin(t * 0.2) * 0.07, 0),
    shadow: 0.9,
  };
}
