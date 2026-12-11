import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MatKey, MatSet } from '../materials';
import type { SceneColors } from '../lighting';

/** Qualidade por tier (PLAN-v4 §4: texturas de 512 px no high, 256 no mobile). */
export interface Quality {
  /** segmentos de esferas/toros */
  seg: number;
  /** segmentos dos cantos arredondados */
  round: number;
  /** resolução radial dos tubos */
  tube: number;
  /** tamanho das texturas procedurais compartilhadas */
  tex: number;
  tier: 'high' | 'mobile' | 'low';
}

/** Escala global de segmentos de bevel/cantos (1 = high). O montador ajusta por tier antes de construir. */
let SEG_SCALE = 1;
export function setDetail(scale: number) { SEG_SCALE = scale; }
const segOf = (n: number) => Math.max(1, Math.round(n * SEG_SCALE));

/** Peça de geometria posicionada no espaço do objeto. `part` é a sub-montagem (parallax interno). */
export interface Piece {
  geo: THREE.BufferGeometry;
  mat: MatKey;
  part: string;
  /** multiplicador de albedo 0..1 (frestas, furos, gravações); padrão 1 */
  tint?: number;
  /** a geometria já traz UV próprio (não aplicar projeção em caixa) */
  ownUV?: boolean;
}

/** Repetição instanciada de uma geometria (teclas, pinos...). Entra no `surface` com as matrizes aplicadas. */
export interface Inst {
  geo: THREE.BufferGeometry;
  mat: MatKey;
  part: string;
  matrices: THREE.Matrix4[];
  tint?: number;
}

export interface Built {
  pieces: Piece[];
  insts?: Inst[];
  /** profundidade de cada sub-montagem, -1 (atrás) .. 1 (à frente) */
  depth: Record<string, number>;
  base: THREE.Euler;
  fitMode: 'sphere' | 'hull';
  idle?: (g: THREE.Group, t: number, base: THREE.Euler) => void;
  /** sub-montagens cujo Object3D interno se move (ex.: degraus): devolve o grupo interno de cada uma */
  lift?: Record<string, number>;
  /** sub-montagens que continuam separadas nos tiers mobile/low (as demais viram uma só, sem parallax) */
  keepParts?: string[];
  highlight?: (n: number) => void;
  /** progresso 0..1 de uma animação interna do objeto (ex.: aproximação do elo B); `snap` pula a suavização */
  progress?: (p: number, snap?: boolean) => void;
  tick?: (dt: number, inner: Map<string, THREE.Group>, mats: MatSet) => void;
  onColors?: (c: SceneColors, mats: MatSet) => void;
  dispose?: () => void;
  /** escala da sombra de contato (1 = pegada da caixa); 0 desliga */
  shadow?: number;
  /** y da sombra relativo ao mínimo do objeto */
  shadowGap?: number;
}

/* ---------------------------------------------------------------------------------------- transformações */

export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function xf(g: THREE.BufferGeometry, pos: [number, number, number] = [0, 0, 0], rot?: [number, number, number] | THREE.Euler, scale?: [number, number, number] | number): THREE.BufferGeometry {
  const e = rot instanceof THREE.Euler ? rot : rot ? new THREE.Euler(rot[0], rot[1], rot[2]) : new THREE.Euler();
  const s = typeof scale === 'number' ? [scale, scale, scale] : scale ?? [1, 1, 1];
  g.applyMatrix4(new THREE.Matrix4().compose(V(...pos), new THREE.Quaternion().setFromEuler(e), V(s[0], s[1], s[2])));
  return g;
}

export function matrixOf(pos: [number, number, number], rot: [number, number, number] = [0, 0, 0], scale: [number, number, number] | number = 1): THREE.Matrix4 {
  const s = typeof scale === 'number' ? [scale, scale, scale] : scale;
  return new THREE.Matrix4().compose(V(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), V(s[0], s[1], s[2]));
}

/** Deixa só position/normal/uv, sem índice (mesclagem uniforme). */
export function prep(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k);
  if (!n.getAttribute('normal')) n.computeVertexNormals();
  if (!n.getAttribute('uv')) n.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n.getAttribute('position').count * 2), 2));
  return n;
}

/* ---------------------------------------------------------------------------------------- primitivas */

/** Caixa de cantos arredondados (bevel suave, pega o brilho). Centrada. */
export function rbox(w: number, h: number, d: number, r: number, seg = 3): THREE.BufferGeometry {
  return prep(new RoundedBoxGeometry(w, h, d, segOf(seg), Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4)));
}

/** Chapa com chanfro/bevel real (extrusão com bevel), centrada; `b` = largura do bevel, `bseg` = segmentos. */
export function slab(w: number, h: number, d: number, b: number, bseg0 = 1): THREE.BufferGeometry {
  const bseg = segOf(bseg0);
  b = Math.min(b, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3);
  const s = new THREE.Shape();
  const hw = w / 2 - b, hh = h / 2 - b;
  s.moveTo(-hw, -hh); s.lineTo(hw, -hh); s.lineTo(hw, hh); s.lineTo(-hw, hh); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: 0, bevelSegments: bseg, curveSegments: 1 });
  g.translate(0, 0, -(d - 2 * b) / 2);
  return prep(toCreasedNormals(prep(g), 0.62));
}

/** Contorno arredondado (corner radius) como Shape, centrado, no plano XY. */
export function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  r = Math.min(r, w / 2, h / 2);
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

/** Extrusão de um Shape com bevel, centrada em z. */
export function extrude(shape: THREE.Shape, depth: number, bevel = 0, bseg = 1, curveSeg = 8): THREE.BufferGeometry {
  const d = Math.max(0.001, depth - 2 * bevel);
  const g = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel * 0, bevelSegments: bseg, curveSegments: curveSeg });
  g.translate(0, 0, -d / 2);
  return prep(toCreasedNormals(prep(g), 0.7));
}

/** Cilindro (eixo Y), `seg` lados. */
export function cyl(rTop: number, rBot: number, h: number, seg = 24): THREE.BufferGeometry {
  return prep(new THREE.CylinderGeometry(rTop, rBot, h, Math.max(8, Math.round(seg * (0.5 + SEG_SCALE / 2))), 1));
}

/** Cilindro com tampa chanfrada via Lathe (eixo Y, base em y=0). */
export function puck(r: number, h: number, ch: number, seg = 32): THREE.BufferGeometry {
  const c = Math.min(ch, h * 0.45, r * 0.45);
  const pts = [V(0, 0, 0), V(r - c, 0, 0), V(r, c, 0), V(r, h - c, 0), V(r - c, h, 0), V(0, h, 0)].map((p) => new THREE.Vector2(p.x, p.y));
  return prep(toCreasedNormals(prep(new THREE.LatheGeometry(pts, seg)), 0.7));
}

export function lathe(pts: [number, number][], seg = 32, crease = 0.7): THREE.BufferGeometry {
  return prep(toCreasedNormals(prep(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg)), crease));
}

/** Tira plana (cabo flat) varrida ao longo de uma curva; a largura segue `side`, a espessura segue a normal da fita. */
export function ribbonStrip(curve: THREE.Curve<THREE.Vector3>, width: number, thick: number, n: number, side = V(0, 0, 1)): THREE.BufferGeometry {
  const frames: { p: THREE.Vector3; nrm: THREE.Vector3; sd: THREE.Vector3 }[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t).normalize();
    const sd = side.clone().sub(tan.clone().multiplyScalar(side.dot(tan))).normalize();
    const nrm = new THREE.Vector3().crossVectors(tan, sd).normalize();
    frames.push({ p, nrm, sd });
  }
  const pos: number[] = [];
  const nor: number[] = [];
  const corners: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const ring = (f: (typeof frames)[number]) => corners.map(([a, b]) => f.p.clone().addScaledVector(f.sd, (a * width) / 2).addScaledVector(f.nrm, (b * thick) / 2));
  for (let i = 0; i < n; i++) {
    const A = ring(frames[i]), B = ring(frames[i + 1]);
    for (let k = 0; k < 4; k++) {
      const k2 = (k + 1) % 4;
      const tri = [A[k], A[k2], B[k2], A[k], B[k2], B[k]];
      const nm = new THREE.Vector3().subVectors(A[k2], A[k]).cross(new THREE.Vector3().subVectors(B[k], A[k])).normalize();
      for (const p of tri) { pos.push(p.x, p.y, p.z); nor.push(nm.x, nm.y, nm.z); }
    }
  }
  // tampas
  const cap = (f: (typeof frames)[number], flip: boolean) => {
    const R = ring(f);
    const nm = new THREE.Vector3().crossVectors(f.sd, f.nrm).multiplyScalar(flip ? -1 : 1);
    const idx = flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
    for (const i of idx) { pos.push(R[i].x, R[i].y, R[i].z); nor.push(nm.x, nm.y, nm.z); }
  };
  cap(frames[0], true); cap(frames[n], false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return prep(g);
}

/** Varredura de um perfil 2D fechado (coordenadas n,b) ao longo de uma curva fechada ou aberta, com normais suaves. */
export function sweep(
  path: THREE.Curve<THREE.Vector3>, profile: { p: [number, number]; n: [number, number] }[], segs: number, closed: boolean,
  up: THREE.Vector3, scaleAt?: (t: number) => number,
): THREE.BufferGeometry {
  const rows: { pos: THREE.Vector3[]; nor: THREE.Vector3[] }[] = [];
  const N = closed ? segs : segs + 1;
  for (let i = 0; i < N; i++) {
    const t = i / segs;
    const p = path.getPointAt(t % 1);
    const tan = path.getTangentAt(t % 1).normalize();
    const b = up.clone().sub(tan.clone().multiplyScalar(up.dot(tan))).normalize(); // eixo da espessura
    const nn = new THREE.Vector3().crossVectors(b, tan).normalize(); // eixo radial
    const sc = scaleAt ? scaleAt(t) : 1;
    rows.push({
      pos: profile.map((q) => p.clone().addScaledVector(nn, q.p[0] * sc).addScaledVector(b, q.p[1] * sc)),
      nor: profile.map((q) => nn.clone().multiplyScalar(q.n[0]).addScaledVector(b, q.n[1]).normalize()),
    });
  }
  const pos: number[] = [];
  const nor: number[] = [];
  const M = profile.length;
  const rowsN = closed ? segs : segs;
  for (let i = 0; i < rowsN; i++) {
    const A = rows[i], B = rows[(i + 1) % rows.length];
    for (let k = 0; k < M; k++) {
      const k2 = (k + 1) % M;
      const quad = [[A, k], [B, k], [B, k2], [A, k], [B, k2], [A, k2]] as const;
      for (const [r, kk] of quad) {
        pos.push(r.pos[kk].x, r.pos[kk].y, r.pos[kk].z);
        nor.push(r.nor[kk].x, r.nor[kk].y, r.nor[kk].z);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return prep(g);
}

/** Perfil de retângulo arredondado (w x h, raio r) com normais analíticas, no sentido anti-horário. */
export function roundedRectProfile(w: number, h: number, r: number, perCorner = 4): { p: [number, number]; n: [number, number] }[] {
  const out: { p: [number, number]; n: [number, number] }[] = [];
  const cx = [w / 2 - r, -(w / 2 - r), -(w / 2 - r), w / 2 - r];
  const cy = [h / 2 - r, h / 2 - r, -(h / 2 - r), -(h / 2 - r)];
  for (let c = 0; c < 4; c++) {
    for (let i = 0; i <= perCorner; i++) {
      const a = (c * Math.PI) / 2 + (i / perCorner) * (Math.PI / 2);
      const nx = Math.cos(a), ny = Math.sin(a);
      out.push({ p: [cx[c] + nx * r, cy[c] + ny * r], n: [nx, ny] });
    }
  }
  return out;
}

/* ---------------------------------------------------------------------------------------- UV e cor */

/** Projeção em caixa em unidades de mundo (u segue x nas faces frontal/superior, para as estrias do escovado). */
export function boxUV(g: THREE.BufferGeometry, scale: number) {
  const p = g.getAttribute('position'), n = g.getAttribute('normal');
  let uv = g.getAttribute('uv') as THREE.BufferAttribute;
  if (!uv || uv.count !== p.count) { uv = new THREE.BufferAttribute(new Float32Array(p.count * 2), 2); g.setAttribute('uv', uv); }
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u: number, v: number;
    if (az >= ax && az >= ay) { u = p.getX(i); v = p.getY(i); }
    else if (ay >= ax) { u = p.getX(i); v = p.getZ(i); }
    else { u = p.getZ(i); v = p.getY(i); }
    uv.setXY(i, u * scale, v * scale);
  }
  uv.needsUpdate = true;
}

export function setTint(g: THREE.BufferGeometry, v: number) {
  const c = g.getAttribute('position').count;
  const a = new Float32Array(c * 3).fill(v);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
}
