import * as THREE from 'three';
import { roundedRectProfile, sweep, V, xf, type Built, type Piece, type Quality } from './kit';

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

/* ---------------------------------------------------------------------------------------- geometria dos elos */

/** Medidas dos elos (unidades do objeto). Reta S entre dois semicírculos de raio R; perfil W (radial) x T (espessura). */
export const LINK = { S: 0.85, R: 0.74, W: 0.32, T: 0.28, CR: 0.08, GAP: 0.04 } as const;
/** Distância entre centros no repouso: a barra da ponta de cada elo toca a do outro com folga GAP (corrente esticada). */
export const LINK_D = LINK.S + 2 * LINK.R - LINK.W - LINK.GAP;
/** Ponto de articulação: centro da ponta (barra curva) do elo A, por onde passa o elo B. Em coordenadas do objeto (antes de centrar). */
export const LINK_PIVOT = new THREE.Vector3(-LINK_D / 2 + LINK.S / 2 + LINK.R, 0, 0);

/** Distância assinada (aprox.) de um ponto, no referencial do elo (plano XY, centrado), ao sólido do elo. < 0 = dentro. */
export function linkSD(x: number, y: number, z: number): number {
  const { S, R, W, T, CR } = LINK;
  const r = Math.abs(x) <= S / 2 ? Math.abs(y) - R : Math.hypot(Math.abs(x) - S / 2, y) - R;
  const qx = Math.abs(r) - (W / 2 - CR);
  const qy = Math.abs(z) - (T / 2 - CR);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - CR;
}

/**
 * Aproximação do elo B, p em [0,1]. p = 1 é o repouso (entrelaçado, corrente esticada).
 * Elos fechados não podem ser enfiados de fora (invariância do entrelaçamento): B já nasce passando pelo vão de A,
 * pendurado na ponta de A com o plano girado 90° (corpo para trás, em profundidade), e gira em torno do eixo da
 * barra de A (eixo y pela ponta) até deitar ao lado de A, enquanto escorrega para fora até esticar.
 * Devolve o giro (rad) e o recuo (para dentro de A) de B em relação ao repouso.
 */
export function linkApproach(p: number): { phi: number; slack: number } {
  const t = Math.min(1, Math.max(0, p));
  const sw = t * t * t * (t * (6 * t - 15) + 10); // smootherstep
  const pull = Math.min(1, Math.max(0, (t - 0.5) / 0.5));
  return { phi: (Math.PI / 2) * (1 - sw), slack: 0.3 * (1 - pull * pull * (3 - 2 * pull)) };
}

/** Transformação de B em relação ao repouso (referencial do objeto antes de centrar): gira em torno do eixo y pela ponta de A. */
export function linkPoseB(p: number, out = new THREE.Matrix4()): THREE.Matrix4 {
  const { phi, slack } = linkApproach(p);
  const pv = LINK_PIVOT;
  return out
    .makeTranslation(pv.x, 0, 0)
    .multiply(new THREE.Matrix4().makeRotationY(phi))
    .multiply(new THREE.Matrix4().makeTranslation(-pv.x - slack, 0, 0));
}

/**
 * 8 Modelos: dois elos de corrente, só geometria (sem pino, luva ou peça extra). Perfil retangular arredondado varrido
 * numa pista oval. Elo A em cerâmica fosca (sob demanda), elo B em anodizado com acento (parceria). O elo B passa pelo
 * vão de A, a 90°: a barra curva de cada um fica dentro da abertura do outro, com folga LINK.GAP no repouso.
 */
export function buildModelos(q: Quality): Built {
  const hi = q.tier === 'high';
  const pieces: Piece[] = [];
  const add = (geo: THREE.BufferGeometry, mat: Piece['mat'], part: string, tint?: number) => pieces.push({ geo, mat, part, tint });
  const { S, R, W, T, CR } = LINK;
  const path = new Stadium(S, R);
  const profile = roundedRectProfile(W, T, CR, hi ? 5 : 3);
  const segs = hi ? 128 : 64;

  // elo A (cerâmica): plano XY
  add(xf(sweep(path, profile, segs, true, V(0, 0, 1)), [-LINK_D / 2, 0, 0]), 'ceramic', 'a');
  // elo B (anodizado): plano XZ (o plano XY gira 90° em torno de x)
  {
    const g = sweep(path, profile, segs, true, V(0, 0, 1));
    g.applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2));
    add(xf(g, [LINK_D / 2, 0, 0]), 'anod', 'b');
  }

  // o montador centraliza a geometria no bbox; o pivô da animação precisa do mesmo deslocamento
  const bb = new THREE.Box3();
  for (const pc of pieces) bb.union(new THREE.Box3().setFromBufferAttribute(pc.geo.getAttribute('position') as THREE.BufferAttribute));
  const center = bb.getCenter(new THREE.Vector3());
  const shiftIn = new THREE.Matrix4().makeTranslation(center.x, center.y, center.z);
  const shiftOut = new THREE.Matrix4().makeTranslation(-center.x, -center.y, -center.z);
  const pose = new THREE.Matrix4();
  const tmp = new THREE.Matrix4();

  let target = 1;
  let cur = 1;
  let applied = -1;
  const apply = () => {
    if (Math.abs(cur - applied) < 1e-5) return;
    applied = cur;
    // matriz do holder (referencial já centrado) = T(-c) · pose · T(c)
    tmp.copy(shiftOut).multiply(linkPoseB(cur, pose)).multiply(shiftIn);
    holder?.matrix.copy(tmp);
    if (holder) holder.matrixWorldNeedsUpdate = true;
  };
  let holder: THREE.Group | undefined;

  return {
    pieces,
    depth: { a: -0.4, b: 0.5 },
    lift: { b: 1 },
    keepParts: ['a', 'b'],
    base: new THREE.Euler(0.55, -0.5, 0.12),
    fitMode: 'hull',
    idle: (g, t, b) => g.rotation.set(b.x + Math.sin(t * 0.24) * 0.04, b.y + Math.sin(t * 0.2) * 0.3, b.z),
    shadow: 0.8,
    shadowGap: 0.2,
    progress(p, snap = false) {
      target = Math.min(1, Math.max(0, p));
      if (snap) cur = target;
    },
    tick(dt, inner) {
      if (!holder) {
        holder = inner.get('b');
        if (holder) holder.matrixAutoUpdate = false;
      }
      if (cur !== target) cur += (target - cur) * (1 - Math.exp(-dt * 9));
      if (Math.abs(cur - target) < 1e-4) cur = target;
      apply();
    },
  };
}
