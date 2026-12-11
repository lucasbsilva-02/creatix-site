import * as THREE from 'three';
import type { SceneColors } from '../lighting';
import { cyl, puck, rbox, slab, xf, type Built, type Piece, type Quality } from './kit';

export const PROCESS_STEPS = 5;

const sstep = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * 7 Processo: trilho usinado com 5 estações (discos fresados com 1 a 5 marcas gravadas). A etapa ativa
 * (setHighlight(n), n contínuo) sobe e vira anodizado de acento; as demais ficam em alumínio tingido.
 */
export function buildProcesso(q: Quality): Built {
  const hi = q.tier === 'high';
  const pieces: Piece[] = [];
  const add = (geo: THREE.BufferGeometry, mat: Piece['mat'], part: string, tint?: number) => pieces.push({ geo, mat, part, tint });
  const RL = 7.4, RD = 1.55, GAP = 1.38, R_COLLAR = 0.62;
  const xs = [0, 1, 2, 3, 4].map((i) => (i - 2) * GAP);

  /* ---- trilho ---- */
  add(xf(slab(RL, 0.32, RD, 0.07, 2), [0, -0.16, 0]), 'alu', 'rail');
  for (const sx of [-1, 1]) add(xf(slab(0.22, 0.36, RD + 0.06, 0.05, 2), [sx * (RL / 2 - 0.02), -0.17, 0]), 'alu2', 'rail');
  add(xf(rbox(RL - 0.6, 0.014, 0.12, 0.005, 1), [0, 0.003, RD / 2 - 0.16]), 'poly', 'rail', 0.12); // ranhura de fixação (frente)
  add(xf(rbox(RL - 0.6, 0.014, 0.12, 0.005, 1), [0, 0.003, -RD / 2 + 0.16]), 'poly', 'rail', 0.12);
  for (const sz of [-1, 1]) for (let i = 0; i < 6; i++) {
    const x = -RL / 2 + 0.55 + (i * (RL - 1.1)) / 5;
    add(xf(cyl(0.05, 0.05, 0.02, 12), [x, 0.005, sz * (RD / 2 - 0.08)]), 'poly', 'rail', 0.1);
  }
  if (hi) for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(xf(cyl(0.12, 0.14, 0.06, 16), [sx * (RL / 2 - 0.5), -0.34, sz * (RD / 2 - 0.3)]), 'poly', 'rail', 0.3);
  // coroas (sedes) de cada estação e escala graduada na frente
  xs.forEach((x) => {
    add(xf(cyl(R_COLLAR, R_COLLAR, 0.02, hi ? 48 : 28), [x, 0.008, 0]), 'poly', 'rail', 0.1);
    add(xf(rbox(0.012, 0.012, 0.09, 0.003, 1), [x, 0.004, RD / 2 - 0.045]), 'poly', 'rail', 0.1);
    if (hi) for (let k = 0; k < 5; k++) add(xf(rbox(0.006, 0.01, 0.045, 0.002, 1), [x - 0.16 + k * 0.08, 0.004, RD / 2 - 0.12]), 'poly', 'rail', 0.1);
  });

  /* ---- estações (discos fresados) ---- */
  const seg = hi ? 48 : 28;
  xs.forEach((x, i) => {
    const part = `p${i}`;
    const mat = part as Piece['mat'];
    add(xf(puck(0.52, 0.26, 0.045, seg), [x, 0.01, 0]), mat, part);
    add(xf(puck(0.57, 0.07, 0.025, seg), [x, 0.01, 0]), mat, part, 0.9); // anel inferior
    add(xf(cyl(0.2, 0.2, 0.03, hi ? 32 : 20), [x, 0.28, 0]), mat, part);
    add(xf(cyl(0.12, 0.12, 0.012, 20), [x, 0.294, 0]), mat, part, 0.35); // rebaixo central
    add(xf(cyl(0.1, 0.1, 0.5, 16), [x, -0.24, 0]), mat, part, 0.7); // haste (aparece quando sobe)
    // gravação: i+1 marcas radiais na face superior
    const n = i + 1;
    for (let k = 0; k < n; k++) {
      const a = Math.PI / 2 + (k - (n - 1) / 2) * 0.42;
      add(xf(rbox(0.045, 0.012, 0.15, 0.004, 1), [x + Math.cos(a) * 0.36, 0.272, -Math.sin(a) * 0.36 + 0.0], [0, a - Math.PI / 2 + Math.PI / 2 * 0 + 0, 0]), mat, part, 0.1);
    }
    // serrilha na lateral
    if (hi) for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      add(xf(rbox(0.02, 0.07, 0.02, 0.004, 1), [x + Math.cos(a) * 0.525, 0.14, Math.sin(a) * 0.525], [0, -a, 0]), mat, part, 0.55);
    }
  });

  const state = { n: -1, hi: new Float32Array(5), colObj: new THREE.Color(), colAcc: new THREE.Color(), key: new THREE.Color() };
  const lift: Record<string, number> = {};
  const depth: Record<string, number> = { rail: -0.7 };
  xs.forEach((_, i) => { lift[`p${i}`] = 1; depth[`p${i}`] = 0.1 + i * 0.06; });
  const tmp = new THREE.Color();

  return {
    pieces,
    depth,
    lift,
    keepParts: ['p0', 'p1', 'p2', 'p3', 'p4'],
    base: new THREE.Euler(0.36, -0.22, 0),
    fitMode: 'hull',
    idle: (g, t, b) => g.rotation.set(b.x + Math.sin(t * 0.3) * 0.02, b.y + Math.sin(t * 0.22) * 0.05, 0),
    highlight: (n) => { state.n = n; },
    tick: (dt, inner, mats) => {
      for (let i = 0; i < 5; i++) {
        const target = state.n < -0.5 ? 0 : sstep(0, 1, 1 - Math.abs(state.n - i));
        state.hi[i] += (target - state.hi[i]) * (1 - Math.exp(-dt * 7));
        const g = inner.get(`p${i}`);
        if (g) g.position.y = state.hi[i] * 0.34;
        const m = mats.get(`p${i}` as Piece['mat']);
        m.color.copy(state.colObj).lerp(state.colAcc, state.hi[i]);
        m.metalness = 0.8 - 0.2 * state.hi[i];
      }
      void tmp;
    },
    onColors: (c: SceneColors) => {
      state.colObj.copy(c.object).lerp(c.key, 0.4);
      state.colAcc.copy(c.accentA);
    },
    shadow: 1,
  };
}
