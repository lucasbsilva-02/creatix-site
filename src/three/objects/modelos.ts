import * as THREE from 'three';
import { cyl, rbox, roundedRectProfile, sweep, V, xf, type Built, type Piece, type Quality } from './kit';

/** Pista oval (stadium) no plano XY: reta de comprimento S entre dois semicírculos de raio R. Parâmetro u em [0,1). */
class Stadium extends THREE.Curve<THREE.Vector3> {
  constructor(private S: number, private R: number) { super(); }
  getPoint(u: number, target = new THREE.Vector3()) {
    const { S, R } = this;
    const per = 2 * S + 2 * Math.PI * R;
    let s = ((u % 1) + 1) % 1 * per;
    if (s < S) return target.set(-S / 2 + s, -R, 0);
    s -= S;
    if (s < Math.PI * R) { const a = -Math.PI / 2 + s / R; return target.set(S / 2 + Math.cos(a) * R, Math.sin(a) * R, 0); }
    s -= Math.PI * R;
    if (s < S) return target.set(S / 2 - s, R, 0);
    s -= S;
    const a = Math.PI / 2 + s / R;
    return target.set(-S / 2 + Math.cos(a) * R, Math.sin(a) * R, 0);
  }
}

/**
 * 8 Modelos: dois elos de corrente entrelaçados. Perfil retangular arredondado varrido numa pista oval: um elo em
 * cerâmica fosca (sob demanda) e outro em metal anodizado com acento (parceria), cada um com pino e luva de aço.
 */
export function buildModelos(q: Quality): Built {
  const hi = q.tier === 'high';
  const pieces: Piece[] = [];
  const add = (geo: THREE.BufferGeometry, mat: Piece['mat'], part: string, tint?: number) => pieces.push({ geo, mat, part, tint });
  const S = 0.85, R = 0.74, W = 0.32, T = 0.28;
  const path = new Stadium(S, R);
  const profile = roundedRectProfile(W, T, 0.065, hi ? 4 : 3);
  const D = S + 2 * R - W + 0.06; // distância entre centros: cada elo atravessa o furo do outro
  const segs = hi ? 120 : 64;
  const sleeve = (t: number) => 1 + 0.2 * sstep(0.5, 0.512, t) * (1 - sstep(0.62, 0.632, t));

  // elo A (cerâmica): plano XY, pino atravessando a espessura (eixo z)
  {
    const g = sweep(path, profile, segs, true, V(0, 0, 1));
    add(xf(g, [-D / 2, 0, 0]), 'ceramic', 'a');
    add(xf(cyl(0.065, 0.065, T + 0.05, 16), [-D / 2 + 0.0, R, 0], [Math.PI / 2, 0, 0]), 'alu', 'a');
    for (const sz of [-1, 1]) add(xf(cyl(0.1, 0.1, 0.03, 20), [-D / 2, R, sz * (T / 2 + 0.02)], [Math.PI / 2, 0, 0]), 'alu', 'a');
  }
  // elo B (anodizado com acento): plano XZ (eixo de espessura y), luva de aço na reta
  {
    const g = sweep(path, profile, segs, true, V(0, 0, 1), sleeve);
    // gira 90 graus em torno de x: o plano XY vira XZ
    g.applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2));
    add(xf(g, [D / 2, 0, 0]), 'accA', 'b');
    // luva: anel de aço ao redor da reta inferior do elo
    add(xf(cyl(0.065, 0.065, T * 1.2 + 0.05, 16), [D / 2, 0, R]), 'alu', 'b');
    for (const sy of [-1, 1]) add(xf(cyl(0.1, 0.1, 0.03, 20), [D / 2, sy * (T * 0.6 + 0.02), R]), 'alu', 'b');
    // marcas gravadas a laser ao longo da reta
    if (hi) for (let k = 0; k < 8; k++) add(xf(rbox(0.012, 0.006, 0.13, 0.003, 1), [D / 2 + (k - 3.5) * 0.085 + 0.0, T * 0.6 + 0.002, R]), 'accA', 'b', 0.1);
  }

  return {
    pieces,
    depth: { a: -0.4, b: 0.5 },
    base: new THREE.Euler(0.55, -0.5, 0.12),
    fitMode: 'hull',
    idle: (g, t, b) => g.rotation.set(b.x + Math.sin(t * 0.24) * 0.04, b.y + Math.sin(t * 0.2) * 0.3, b.z),
    shadow: 0.8,
    shadowGap: 0.2,
  };
}

function sstep(a: number, b: number, v: number) { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }
