import * as THREE from 'three';
import { cyl, extrude, matrixOf, rbox, ribbonStrip, roundedRectShape, V, xf, type Built, type Inst, type Piece, type Quality } from './kit';

/** Placa de circuito: contorno arredondado com furos de fixação, extrudada (espessura `t`), face frontal em z = t/2. */
function board(w: number, h: number, t: number, holeInset = 0.16, r = 0.07): THREE.BufferGeometry {
  const s = roundedRectShape(w, h, 0.09);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const hole = new THREE.Path();
    hole.absarc(sx * (w / 2 - holeInset), sy * (h / 2 - holeInset), r, 0, Math.PI * 2, true);
    s.holes.push(hole);
  }
  return extrude(s, t, 0.006, 1, 10);
}

/**
 * 4 IA: módulo de computação (placa vinho com trilhas em relevo, SoC com dissipador aletado, 4 memórias, capacitores,
 * conector de borda cobre-rosado) + 2 módulos satélites (sensor e I/O) ligados por cabos flat curvos.
 */
export function buildIA(q: Quality): Built {
  const hi = q.tier === 'high';
  const pieces: Piece[] = [];
  const insts: Inst[] = [];
  const T = 0.07;
  const aluMat = (m: Piece['mat']): Piece['mat'] => (hi ? m : m === 'alu2' ? 'alu' : m);
  const PM = 'main', PT = hi ? 'top' : 'main', PS = 'sats', PC = 'cables';
  const add = (geo: THREE.BufferGeometry, mat: Piece['mat'], part: string, tint?: number) => pieces.push({ geo, mat: aluMat(mat), part, tint });

  /* ---- placa principal em (-0.4, -0.2, 0) ---- */
  const MW = 3.2, MH = 2.3;
  const M = V(-0.4, -0.2, 0);
  const L = (x: number, y: number, z = 0): [number, number, number] => [M.x + x, M.y + y, M.z + z];
  const zf = T / 2;
  add(xf(board(MW, MH, T), L(0, 0)), 'pcb', PM);

  // conector de borda (dedos de cobre-rosado) na base, com ranhura de polarização
  for (let i = 0; i < 26; i++) {
    const x = -1.35 + i * 0.07 + (i > 13 ? 0.22 : 0);
    add(xf(rbox(0.045, 0.26, T + 0.008, 0.004, 1), L(x, -MH / 2 + 0.17)), 'copper', PM);
  }
  // pads de fixação (anéis de cobre) nos furos
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) add(xf(cyl(0.105, 0.105, T + 0.01, 16), L(sx * (MW / 2 - 0.16), sy * (MH / 2 - 0.16)), [Math.PI / 2, 0, 0]), 'copper', PM, 0.8);

  /* ---- SoC com dissipador (esquerda/centro) ---- */
  const S = [-0.55, 0.12];
  add(xf(rbox(1.0, 1.0, 0.07, 0.03, 2), L(S[0], S[1], zf + 0.035)), 'poly', PT, 0.7);
  add(xf(rbox(0.92, 0.92, 0.045, 0.014, 2), L(S[0], S[1], zf + 0.095)), 'alu', PT); // base do dissipador
  const nF = hi ? 15 : 11;
  const fw = 0.03, pitch = 0.86 / (nF - 1);
  for (let i = 0; i < nF; i++) add(xf(rbox(fw, 0.9, 0.33, 0.006, 1), L(S[0] - 0.43 + i * pitch, S[1], zf + 0.12 + 0.165)), 'alu', PT);
  add(xf(rbox(0.96, 0.07, 0.05, 0.015, 2), L(S[0], S[1] + 0.06, zf + 0.5)), 'alu2', PT); // presilha
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) add(xf(cyl(0.04, 0.04, 0.09, 10), L(S[0] + sx * 0.5, S[1] + sy * 0.5, zf + 0.12), [Math.PI / 2, 0, 0]), 'alu2', PT);

  /* ---- 4 chips de memória ---- */
  for (const [x, y] of [[0.62, 0.75], [1.12, 0.75], [0.62, 0.22], [1.12, 0.22]] as const) {
    add(xf(rbox(0.44, 0.34, 0.05, 0.014, 2), L(x, y, zf + 0.025)), 'poly', PT, 0.55);
    if (hi) {
      add(xf(rbox(0.2, 0.045, 0.006, 0.002, 1), L(x - 0.07, y + 0.05, zf + 0.052)), 'alu2', PT, 0.9);
      add(xf(cyl(0.018, 0.018, 0.008, 8), L(x + 0.16, y + 0.11, zf + 0.052), [Math.PI / 2, 0, 0]), 'copper', PT);
    }
  }

  /* ---- indutores e capacitores eletrolíticos ---- */
  for (let i = 0; i < 3; i++) add(xf(rbox(0.26, 0.26, 0.13, 0.03, 2), L(-1.35 + i * 0.34 + 0.0, 0.88, zf + 0.065)), 'alu2', PT, 0.8);
  for (let i = 0; i < 4; i++) {
    const cx = -1.3 + i * 0.26, cy = -0.7;
    add(xf(cyl(0.09, 0.09, 0.2, 20), L(cx, cy, zf + 0.1), [Math.PI / 2, 0, 0]), 'poly', PT, 0.45);
    add(xf(cyl(0.082, 0.082, 0.012, 20), L(cx, cy, zf + 0.202), [Math.PI / 2, 0, 0]), 'alu', PT);
    if (hi) add(xf(rbox(0.012, 0.11, 0.004, 0.001, 1), L(cx, cy, zf + 0.21)), 'alu', PT, 0.3);
  }
  // capacitores SMD instanciados (cobre-rosado)
  const smd: THREE.Matrix4[] = [];
  const rows = hi ? 7 : 3;
  for (let r = 0; r < rows; r++) for (let c = 0; c < 6; c++) {
    if ((r * 7 + c * 3) % 5 === 0) continue;
    smd.push(matrixOf(L(0.4 + c * 0.17, -0.55 - r * 0.0 + (r % 2) * 0.0 - r * 0.07 + 0.2, zf + 0.015), [0, 0, r % 2 ? Math.PI / 2 : 0]));
  }
  insts.push({ geo: rbox(0.1, 0.05, 0.03, 0.01, 1), mat: 'copper', part: PT, matrices: smd });
  // cabeçotes dos cabos flat (borda direita)
  const hdr = (y: number) => {
    add(xf(rbox(0.16, 0.5, 0.11, 0.02, 2), L(MW / 2 - 0.2, y, zf + 0.055)), 'poly', PT, 0.4);
    add(xf(rbox(0.03, 0.46, 0.04, 0.008, 1), L(MW / 2 - 0.13, y, zf + 0.125)), 'alu', PT);
  };
  hdr(0.62); hdr(-0.32);

  /* ---- satélites ---- */
  // cilindros precisam do eixo em z: helper próprio
  const zCyl = (r1: number, r2: number, h: number, seg = 28) => xf(cyl(r1, r2, h, seg), [0, 0, 0], [Math.PI / 2, 0, 0]);

  const placeSat = (c: [number, number, number], yaw: number) => {
    const rot = new THREE.Euler(0, yaw, 0);
    return (g: THREE.BufferGeometry, x: number, y: number, z: number) => {
      xf(g, [x, y, z]);
      return xf(g, c, rot);
    };
  };
  const SA = placeSat([2.05, 1.5, -0.6], -0.28);
  const SB = placeSat([2.25, -1.0, 0.6], -0.38);
  const sw = 1.3, sh = 1.0;
  for (const [P, k] of [[SA, 'sensor'], [SB, 'io']] as const) {
    add(P(board(sw, sh, T, 0.13, 0.05), 0, 0, 0), 'pcb', PS);
    for (let i = 0; i < 12; i++) add(P(rbox(0.04, 0.16, T + 0.008, 0.004, 1), -0.32 + i * 0.065 + (i > 6 ? 0.1 : 0), -sh / 2 + 0.11, 0), 'copper', PS);
    if (k === 'sensor') {
      add(P(zCyl(0.3, 0.3, 0.12), 0.05, 0.07, zf + 0.06), 'alu2', PS); // corpo do módulo de câmera
      add(P(zCyl(0.235, 0.235, 0.16), 0.05, 0.07, zf + 0.08), 'alu', PS); // barril
      add(P(zCyl(0.27, 0.27, 0.03), 0.05, 0.07, zf + 0.15), 'accA', PS); // anel anodizado
      add(P(zCyl(0.165, 0.165, 0.03), 0.05, 0.07, zf + 0.17), 'poly', PS, 0.12); // lente (escura, fosca)
      add(P(zCyl(0.07, 0.07, 0.012), 0.05, 0.07, zf + 0.186), 'alu', PS, 0.25);
      add(P(rbox(0.3, 0.17, 0.05, 0.012, 2), -0.38, -0.3, zf + 0.025), 'poly', PS, 0.5);
      add(P(rbox(0.22, 0.14, 0.04, 0.012, 2), 0.42, -0.3, zf + 0.02), 'poly', PS, 0.5);
    } else {
      add(P(rbox(0.62, 0.38, 0.46, 0.03, 2), 0.0, 0.25, zf + 0.23), 'alu', PS); // carcaça do conector
      for (const px of [-0.14, 0.14]) add(P(rbox(0.2, 0.09, 0.02, 0.012, 1), px, 0.25, zf + 0.46), 'poly', PS, 0.08);
      add(P(rbox(0.34, 0.2, 0.05, 0.012, 2), -0.35, -0.22, zf + 0.025), 'poly', PS, 0.5);
      for (let i = 0; i < 4; i++) add(P(rbox(0.014, 0.014, 0.12, 0.004, 1), 0.2 + i * 0.07, -0.25, zf + 0.06), 'copper', PS);
      add(P(rbox(0.3, 0.07, 0.09, 0.012, 1), 0.34, -0.25, zf + 0.045), 'poly', PS, 0.4);
      add(P(zCyl(0.025, 0.025, 0.02, 10), 0.5, 0.3, zf + 0.01), 'ledA', PS);
    }
    // cabeçote flat do lado esquerdo
    add(P(rbox(0.14, 0.5, 0.1, 0.02, 2), -sw / 2 + 0.17, 0.12, zf + 0.05), 'poly', PS, 0.4);
  }

  /* ---- cabos flat curvos entre a placa principal e os satélites ---- */
  const cable = (a: THREE.Vector3, b: THREE.Vector3, c1: THREE.Vector3, c2: THREE.Vector3) =>
    add(ribbonStrip(new THREE.CubicBezierCurve3(a, c1, c2, b), 0.4, 0.022, hi ? 40 : 22, V(0, 1, 0)), 'flex', PC);
  const aTop = V(M.x + MW / 2 - 0.1, M.y + 0.62, zf + 0.135);
  const aBot = V(M.x + MW / 2 - 0.1, M.y - 0.32, zf + 0.135);
  const toA = V(2.05 - 0.45, 1.5 + 0.12 - 0.0, -0.6 + 0.12 - 0.0).add(V(0.12, 0, 0.12 * Math.sin(0.28)));
  const toB = V(2.25 - 0.55, -1.0 + 0.12, 0.6 + 0.12 + 0.0).add(V(0.0, 0, 0.12 * Math.sin(0.38) * 0));
  cable(aTop, toA, aTop.clone().add(V(1.5, 0.4, 0.8)), toA.clone().add(V(-0.9, 0.3, 0.9)));
  cable(aBot, toB, aBot.clone().add(V(1.2, -0.2, 0.9)), toB.clone().add(V(-0.9, 0.0, 0.7)));
  // alívio de tensão (luvas) nas pontas
  for (const p of [aTop, aBot]) add(xf(rbox(0.12, 0.48, 0.06, 0.015, 2), [p.x - 0.02, p.y, p.z]), 'poly', PC, 0.4);

  return {
    pieces,
    insts,
    depth: hi ? { main: 0, top: 0.55, sats: -0.65, cables: 0.2 } : { main: 0.2, sats: -0.65, cables: 0.1 },
    base: new THREE.Euler(0.2, -0.46, 0.04),
    fitMode: 'hull',
    idle: (g, t, b) => g.rotation.set(b.x + Math.sin(t * 0.27) * 0.03, b.y + Math.sin(t * 0.21) * 0.07, b.z),
    shadow: 0.85,
  };
}
