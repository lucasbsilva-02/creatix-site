import * as THREE from 'three';
import { centerlinePointAt, LOGO_K, SYM_CX, SYM_CY } from './logo3d';

/**
 * Trajetórias das faixas da abertura (v4). Não há malha: este módulo só gera as curvas (centro, tangente, largura,
 * espessura, gradiente) que o IntroMatter (intro.ts) percorre com partículas. Cada faixa é uma hélice que desce da
 * profundidade e termina escrevendo a linha-centro oficial do símbolo (SYMBOL_CENTERLINES) a partir do parâmetro
 * `cStart`. Tudo em unidades locais da logo.
 */
export interface RibbonSpec {
  seed: number;
  dir: 1 | -1;
  radius: number;
  turns: number;
  zStart: number;
  /** meia-largura da faixa na hélice */
  halfWidth: number;
  /** meia-espessura (profundidade) máxima na hélice */
  halfDepth: number;
  /** onde, ao longo da linha-centro (0..1), a faixa começa a escrever */
  cStart: number;
  /** tempos (s): início da cabeça, cabeça chega ao símbolo, cabeça termina o desenho */
  t0: number;
  tMid: number;
  tEnd: number;
  /** comprimento da faixa em fração do caminho */
  bandLen: number;
  /** parcela das partículas */
  share: number;
  main?: boolean;
}

export interface RibbonPath {
  spec: RibbonSpec;
  /** amostras por caminho */
  M: number;
  /** 12 floats por amostra: c.xyz hw | n.xyz hd | b.xyz grad */
  frames: Float32Array;
  length: number;
  /** parâmetro (0..1) onde o caminho entra na linha-centro */
  ps: number;
}

export const PATH_SAMPLES = 640;

/** Faixas por tier: a principal carrega ~55% da matéria; as secundárias são mais finas. */
export function ribbonSpecs(quality: 'high' | 'mobile' | 'low'): RibbonSpec[] {
  const specs: RibbonSpec[] = [
    { seed: 0.4, dir: 1, radius: 9.5, turns: 1.15, zStart: -17, halfWidth: 0.52, halfDepth: 0.30, cStart: 0.0, t0: 1.15, tMid: 4.1, tEnd: 5.7, bandLen: 0.30, share: 0.56, main: true },
    { seed: 1.9, dir: -1, radius: 11.5, turns: 0.95, zStart: -16, halfWidth: 0.2, halfDepth: 0.1, cStart: 0.28, t0: 1.4, tMid: 4.2, tEnd: 5.4, bandLen: 0.2, share: 0.17 },
    { seed: 3.1, dir: 1, radius: 8.2, turns: 1.3, zStart: -18, halfWidth: 0.16, halfDepth: 0.09, cStart: 0.52, t0: 1.65, tMid: 4.3, tEnd: 5.55, bandLen: 0.2, share: 0.15 },
  ];
  if (quality !== 'low') specs.push({ seed: 4.6, dir: -1, radius: 13, turns: 0.8, zStart: -15, halfWidth: 0.13, halfDepth: 0.08, cStart: 0.74, t0: 1.3, tMid: 4.35, tEnd: 5.5, bandLen: 0.18, share: 0.12 });
  const sum = specs.reduce((a, s) => a + s.share, 0);
  for (const s of specs) s.share /= sum;
  return specs;
}

const toLocal = (x: number, y: number, z = 0) => new THREE.Vector3((x - SYM_CX) * LOGO_K, -(y - SYM_CY) * LOGO_K, z);

function helixPoints(spec: RibbonSpec, n: number, end: THREE.Vector3, endBlend: number): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  const a0 = spec.seed * 2.4;
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    const q = Math.pow(1 - s, 1.35);
    const ang = a0 + spec.dir * q * spec.turns * Math.PI * 2;
    const r = 0.5 + q * spec.radius;
    const z = spec.zStart * q;
    const p = new THREE.Vector3(Math.cos(ang) * r, Math.sin(ang) * r * 0.78, z);
    const w = Math.pow(Math.min(1, Math.max(0, (s - (1 - endBlend)) / endBlend)), 2);
    p.lerp(end, w);
    pts.push(p);
  }
  return pts;
}

/** Gera o caminho (hélice + linha-centro) de uma faixa, reamostrado em PATH_SAMPLES pontos por comprimento de arco. */
export function buildRibbonPath(spec: RibbonSpec): RibbonPath {
  const M = PATH_SAMPLES;
  // trecho da linha-centro de cStart a 1 (em unidades locais), com tangente e meia-largura
  const CL_N = 220;
  const cl: { p: THREE.Vector3; t: THREE.Vector3; hw: number; c: number }[] = [];
  for (let i = 0; i <= CL_N; i++) {
    const c = spec.cStart + (1 - spec.cStart) * (i / CL_N);
    const q = centerlinePointAt(c);
    cl.push({ p: toLocal(q.x, q.y, 0.004), t: new THREE.Vector3(q.tx, -q.ty, 0).normalize(), hw: q.hw * LOGO_K, c });
  }
  const start = cl[0].p.clone();
  const into = cl[0].t.clone();
  const endH = start.clone().addScaledVector(into, -2.0).setZ(-0.8);
  const lead: THREE.Vector3[] = [
    start.clone().addScaledVector(into, -1.0).setZ(-0.3),
    start.clone().addScaledVector(into, -0.4).setZ(-0.06),
    start.clone().setZ(0.004),
  ];
  const hel = [...helixPoints(spec, 44, endH, 0.3), ...lead];
  const curve = new THREE.CatmullRomCurve3(hel, false, 'centripetal');
  const L1 = curve.getLength();
  let L2 = 0;
  for (let i = 1; i < cl.length; i++) L2 += cl[i].p.distanceTo(cl[i - 1].p);
  const total = L1 + L2;
  const M1 = Math.max(16, Math.round((M * L1) / total));
  const hs = curve.getSpacedPoints(M1 - 1);
  const frames = new Float32Array(M * 12);
  const Z = new THREE.Vector3(0, 0, 1);
  const tmpN = new THREE.Vector3(), tmpB = new THREE.Vector3();
  const put = (i: number, c: THREE.Vector3, n: THREE.Vector3, b: THREE.Vector3, hw: number, hd: number, grad: number) => {
    frames.set([c.x, c.y, c.z, hw, n.x, n.y, n.z, hd, b.x, b.y, b.z, grad], i * 12);
  };
  for (let i = 0; i < M1; i++) {
    const p = hs[i];
    const tan = hs[Math.min(M1 - 1, i + 1)].clone().sub(hs[Math.max(0, i - 1)]).normalize();
    const n0 = new THREE.Vector3().crossVectors(Z, tan);
    if (n0.lengthSq() < 1e-6) n0.set(1, 0, 0);
    n0.normalize();
    const b0 = new THREE.Vector3().crossVectors(tan, n0).normalize();
    const s = i / (M1 - 1);
    const twist = Math.pow(1 - s, 3) * Math.PI * (spec.main ? 2.2 : 3) * spec.dir;
    tmpN.copy(n0).multiplyScalar(Math.cos(twist)).addScaledVector(b0, Math.sin(twist));
    tmpB.crossVectors(tan, tmpN).normalize();
    // largura e profundidade variam ao longo da faixa (ondulação lenta + afunilamento na chegada)
    const wob = 1 + 0.32 * Math.sin(s * 19 + spec.seed * 5) + 0.18 * Math.sin(s * 47 + spec.seed * 2);
    const join = Math.pow(s, 6);
    const strokeHw = cl[0].hw;
    const hw = THREE.MathUtils.lerp(spec.halfWidth * wob * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, s * 1.1))), strokeHw, join);
    const hd = THREE.MathUtils.lerp(spec.halfDepth * (0.75 + 0.45 * Math.sin(s * 13 + spec.seed)), 0.018, join);
    put(i, p, tmpN, tmpB, Math.max(0.01, hw), Math.max(0.006, hd), spec.main ? 0.05 + 0.5 * s : 0.1 + 0.7 * Math.abs(Math.sin(s * Math.PI * 1.4 + spec.seed)));
  }
  const M2 = M - M1;
  const n2 = new THREE.Vector3();
  for (let k = 0; k < M2; k++) {
    // reamostra a linha-centro por índice (passo constante em u, o que equivale a comprimento de arco nas linhas)
    const f = (k / Math.max(1, M2 - 1)) * (cl.length - 1);
    const i0 = Math.floor(f), i1 = Math.min(cl.length - 1, i0 + 1), fr = f - i0;
    const p = cl[i0].p.clone().lerp(cl[i1].p, fr);
    const t = cl[i0].t.clone().lerp(cl[i1].t, fr).normalize();
    n2.set(-t.y, t.x, 0);
    put(M1 + k, p, n2, Z, THREE.MathUtils.lerp(cl[i0].hw, cl[i1].hw, fr), 0.018, 0.55 + 0.45 * (k / Math.max(1, M2 - 1)));
  }
  return { spec, M, frames, length: total, ps: (M1 - 1) / (M - 1) };
}

/** Textura das trajetórias: 3 linhas por faixa (RGBA32F), largura PATH_SAMPLES. */
export function pathTexture(paths: RibbonPath[]): THREE.DataTexture {
  const W = PATH_SAMPLES;
  const data = new Float32Array(W * paths.length * 3 * 4);
  paths.forEach((p, r) => {
    for (let i = 0; i < W; i++) for (let k = 0; k < 3; k++) {
      const dst = ((r * 3 + k) * W + i) * 4;
      for (let c = 0; c < 4; c++) data[dst + c] = p.frames[i * 12 + k * 4 + c];
    }
  });
  const tex = new THREE.DataTexture(data, W, paths.length * 3, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** Curva de chegada da cabeça (igual no shader): a cabeça sobe a hélice e depois escreve o símbolo. */
export function easeIO(t: number) {
  t = Math.min(1, Math.max(0, t));
  const cubic = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const sine = -(Math.cos(Math.PI * t) - 1) / 2;
  return cubic * 0.5 + sine * 0.5;
}
const mixLin = (t: number) => 0.5 * t + 0.5 * easeIO(t);

/** Posição da cabeça (0..1 do caminho) no instante t. */
export function headParam(spec: RibbonSpec, ps: number, t: number): number {
  if (t <= spec.t0) return 0;
  if (t < spec.tMid) return ps * mixLin((t - spec.t0) / (spec.tMid - spec.t0));
  return ps + (1 - ps) * mixLin((t - spec.tMid) / (spec.tEnd - spec.tMid));
}

/** Inverso de mixLin (bisseção): instante em que a cabeça, na fase de escrita, cobre a fração x do trecho. */
export function writeTime(spec: RibbonSpec, x: number): number {
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (mixLin(mid) < x) lo = mid; else hi = mid;
  }
  return spec.tMid + ((lo + hi) / 2) * (spec.tEnd - spec.tMid);
}
