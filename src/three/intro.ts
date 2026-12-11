import * as THREE from 'three';
import { LOCKUP_VIEWBOX, LOGO_GRADIENT, SYMBOL_BOX_IN_LOCKUP, SYMBOL_PATHS, WORDMARK_BOX, WORDMARK_PATH, SYMBOL_VIEWBOX } from '../brand/logo';
import { centerlinePointAt } from './logo3d';
import { buildPhaseTable, FLOW, helixRadius, landingEnd, landingTime, phaseAt, s0, SnakePath, SNAKE_CONTROLS, type PathSample } from './ribbon';
import { mulberry32 } from './sampling';
import type { Rect } from './fit';

/**
 * Abertura v5 (PLAN-v5 §2), relógio em segundos. Um único sistema de partículas: nascimento gradual (P1), espiral
 * (P2), serpente pelo spline (P3), formação do lockup oficial (P4) e, só então, o SVG plano assume e o FLIP leva o
 * lockup ao lugar do hero (P5). O relógio pausa em `holdAt` enquanto o carregamento crítico não terminou.
 */
export const INTRO = {
  /** a última partícula pousa */
  landEnd: landingEnd(),
  /** a formação para em ~85% (a partir daqui espera o criticalReady) */
  holdAt: landingTime(0.85, 0.93),
  /** tempo máximo extra de espera pelo carregamento */
  holdMax: 6,
  /** o SVG plano entra por baixo (fade rápido) e as partículas encolhem para dentro dele */
  solidStart: landingEnd() + 0.05,
  solidFadeEnd: landingEnd() + 0.3,
  shrinkEnd: landingEnd() + 0.45,
  /** brilho especular diagonal (0,8 s), 0,5 s depois da logo completa */
  glintStart: landingEnd() + 0.45 + 0.5,
  glintEnd: landingEnd() + 0.45 + 0.5 + 0.8,
  /** FLIP do retângulo de abertura para o do hero (1,2 s), 0,3 s depois do brilho */
  flipStart: landingEnd() + 0.45 + 0.5 + 0.8 + 0.3,
  flipEnd: landingEnd() + 0.45 + 0.5 + 0.8 + 0.3 + 1.2,
  /** entrega para a página (intro-out): header e texto do hero entram */
  done: landingEnd() + 0.45 + 0.5 + 0.8 + 0.3 + 1.2,
};

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** Chegada suave: arranque calmo, desaceleração longa. */
export function ease(t: number) {
  t = clamp01(t);
  const cubic = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const sine = -(Math.cos(Math.PI * t) - 1) / 2;
  return cubic * 0.5 + sine * 0.5;
}
export const easeInOutCubic = (t: number) => {
  t = clamp01(t);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
const easeInOutSine = (t: number) => -(Math.cos(Math.PI * clamp01(t)) - 1) / 2;
const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Estado do DOM do lockup durante a abertura, função só do relógio. */
export interface IntroDomState {
  /** opacidade do lockup SVG plano (por cima das partículas) */
  lockup: number;
  /** progresso do brilho (0..1) ou -1 fora da janela */
  glint: number;
  /** progresso do FLIP 0..1 já com easeInOutCubic (0 = retângulo de abertura, 1 = hero) */
  flip: number;
  /** partículas: escala de encolhimento (1 → 0) */
  shrink: number;
}

export function introDomState(t: number): IntroDomState {
  return {
    lockup: smoothstep(INTRO.solidStart, INTRO.solidFadeEnd, t),
    glint: t >= INTRO.glintStart && t <= INTRO.glintEnd ? (t - INTRO.glintStart) / (INTRO.glintEnd - INTRO.glintStart) : -1,
    flip: easeInOutCubic((t - INTRO.flipStart) / (INTRO.flipEnd - INTRO.flipStart)),
    shrink: 1 - easeInOutSine((t - INTRO.solidStart - 0.05) / (INTRO.shrinkEnd - INTRO.solidStart - 0.05)),
  };
}

/** Retângulo do lockup de abertura (maior e centrado), a partir do retângulo natural do hero. */
export function openingRect(hero: Rect, vw: number, vh: number): Rect {
  const ar = hero.w > 0 && hero.h > 0 ? hero.w / hero.h : LOCKUP_VIEWBOX[2] / LOCKUP_VIEWBOX[3];
  const w = Math.max(hero.w, Math.min(vw * 0.88, 920, hero.w * 1.7));
  const h = w / ar;
  return { x: (vw - w) / 2, y: (vh - h) / 2, w, h };
}

/** Gradiente oficial (sRGB 0..1) em coordenadas do símbolo. */
export function gradientAt(x: number, y: number): [number, number, number] {
  const g = LOGO_GRADIENT;
  const dx = g.x2 - g.x1, dy = g.y2 - g.y1;
  const t = clamp01(((x - g.x1) * dx + (y - g.y1) * dy) / (dx * dx + dy * dy));
  const col = (h: string) => { const c = new THREE.Color().set(h).convertLinearToSRGB(); return [c.r, c.g, c.b]; };
  let c = col(g.stops[0].color);
  for (let i = 1; i < g.stops.length; i++) {
    const a = g.stops[i - 1].offset, b = g.stops[i].offset;
    const k = clamp01((t - a) / Math.max(b - a, 1e-5));
    const n = col(g.stops[i].color);
    c = c.map((v, j) => v + (n[j] - v) * k);
  }
  return [c[0], c[1], c[2]];
}

/* ---------------------------------------------------------------------------- amostras do lockup */

export interface LockupSamples {
  count: number;
  /** posição normalizada no lockup (0..1 em x e y) */
  u: Float32Array;
  v: Float32Array;
  isWord: Uint8Array;
  /** ordem de pouso (0 = primeiro): linha-centro do símbolo e depois o wordmark da esquerda para a direita */
  rank: Float32Array;
  /** cor (linear 0..1) do gradiente oficial; o wordmark continua o gradiente ao longo de sua largura */
  color: Float32Array;
}

/** Máscaras (alfa) do símbolo e do wordmark nas unidades do lockup, mais um canvas combinado para o brilho. */
export interface LockupMasks {
  w: number;
  h: number;
  sym: Uint8Array;
  word: Uint8Array;
  canvas: HTMLCanvasElement | null;
}

export function rasterizeLockup(scale = 1): LockupMasks | null {
  if (typeof document === 'undefined') return null;
  const [, , lw, lh] = LOCKUP_VIEWBOX;
  const w = Math.round(lw * scale), h = Math.round(lh * scale);
  const draw = (paint: (ctx: CanvasRenderingContext2D) => void) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.scale(scale, scale);
    ctx.fillStyle = '#fff';
    paint(ctx);
    return { c, data: ctx.getImageData(0, 0, w, h).data };
  };
  const sym = draw((ctx) => {
    ctx.translate(SYMBOL_BOX_IN_LOCKUP.x, SYMBOL_BOX_IN_LOCKUP.y);
    for (const p of SYMBOL_PATHS) ctx.fill(new Path2D(p.d), 'evenodd');
  });
  const word = draw((ctx) => ctx.fill(new Path2D(WORDMARK_PATH), 'evenodd'));
  if (!sym || !word) return null;
  const a = (d: Uint8ClampedArray) => { const o = new Uint8Array(w * h); for (let i = 0; i < o.length; i++) o[i] = d[i * 4 + 3]; return o; };
  const both = document.createElement('canvas');
  both.width = w; both.height = h;
  const bctx = both.getContext('2d');
  if (bctx) { bctx.drawImage(sym.c, 0, 0); bctx.drawImage(word.c, 0, 0); }
  return { w, h, sym: a(sym.data), word: a(word.data), canvas: bctx ? both : null };
}

/** Pontos aleatórios (sem repetição) dentro das áreas cobertas por uma máscara. */
export function sampleMask(mask: Uint8Array, w: number, count: number, rng: () => number): { x: Float32Array; y: Float32Array } {
  const idx: number[] = [];
  for (let i = 0; i < mask.length; i++) if (mask[i] > 127) idx.push(i);
  for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = idx[i]; idx[i] = idx[j]; idx[j] = t; }
  const x = new Float32Array(count), y = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const p = idx[i % Math.max(1, idx.length)] ?? 0;
    x[i] = (p % w) + rng();
    y[i] = Math.floor(p / w) + rng();
  }
  return { x, y };
}

const CL_RES = 260;

export function sampleLockup(masks: LockupMasks, count: number, seed = 5309): LockupSamples {
  const rng = mulberry32(seed);
  let aSym = 0, aWord = 0;
  for (let i = 0; i < masks.sym.length; i++) { if (masks.sym[i] > 127) aSym++; if (masks.word[i] > 127) aWord++; }
  const nSym = Math.max(1, Math.round((count * aSym) / Math.max(1, aSym + aWord)));
  const nWord = count - nSym;
  const S = sampleMask(masks.sym, masks.w, nSym, rng);
  const Wd = sampleMask(masks.word, masks.w, nWord, rng);
  const [, , LW, LH] = LOCKUP_VIEWBOX;
  const sc = masks.w / LW;

  // linha-centro do símbolo (unidades do símbolo = unidades do lockup, deslocamento SYMBOL_BOX_IN_LOCKUP)
  const cx = new Float32Array(CL_RES + 1), cy = new Float32Array(CL_RES + 1);
  for (let i = 0; i <= CL_RES; i++) { const q = centerlinePointAt(i / CL_RES); cx[i] = q.x; cy[i] = q.y; }

  const u = new Float32Array(count), v = new Float32Array(count), isWord = new Uint8Array(count);
  const key = new Float32Array(count), color = new Float32Array(count * 3);
  const lin = new THREE.Color();
  const put = (i: number, xl: number, yl: number, word: boolean, k: number, gx: number, gy: number) => {
    u[i] = xl / LW; v[i] = yl / LH; isWord[i] = word ? 1 : 0; key[i] = k + rng() * 0.004;
    const [r, g, b] = gradientAt(gx, gy);
    lin.setRGB(r, g, b, THREE.SRGBColorSpace);
    color[i * 3] = lin.r; color[i * 3 + 1] = lin.g; color[i * 3 + 2] = lin.b;
  };
  for (let i = 0; i < nSym; i++) {
    const xs = S.x[i] / sc - SYMBOL_BOX_IN_LOCKUP.x, ys = S.y[i] / sc - SYMBOL_BOX_IN_LOCKUP.y;
    let best = Infinity, bi = 0;
    for (let k = 0; k <= CL_RES; k++) { const d = (cx[k] - xs) ** 2 + (cy[k] - ys) ** 2; if (d < best) { best = d; bi = k; } }
    put(i, S.x[i] / sc, S.y[i] / sc, false, bi / CL_RES, xs, ys);
  }
  const wb = WORDMARK_BOX;
  for (let j = 0; j < nWord; j++) {
    const xl = Wd.x[j] / sc, yl = Wd.y[j] / sc;
    const f = clamp01((xl - wb.x) / wb.w);
    // o wordmark continua o gradiente oficial ao longo da sua largura
    put(nSym + j, xl, yl, true, 1 + f, SYMBOL_VIEWBOX[0] + 9 + f * (SYMBOL_VIEWBOX[2] - 20), 150);
  }
  const order = Array.from({ length: count }, (_, i) => i).sort((a, b) => key[a] - key[b]);
  const rank = new Float32Array(count);
  for (let r = 0; r < count; r++) rank[order[r]] = r / Math.max(1, count - 1);
  return { count, u, v, isWord, rank, color };
}

/* ----------------------------------------------------------------------------- partículas */

export const INTRO_COUNT = { high: 30000, mobile: 16000, low: 9000 } as const;

const VERT = /* glsl */ `
attribute vec3 aCol;
attribute vec2 aDyn;
attribute float aSize;
varying vec3 vC;
varying float vA;
void main() {
  vC = aCol * aDyn.y;
  vA = aDyn.x;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize;
  if (aDyn.x < 0.01 || aSize < 0.05) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;
const FRAG = /* glsl */ `
varying vec3 vC;
varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = (1.0 - smoothstep(0.7, 1.0, d)) * vA;
  if (a < 0.02) discard;
  gl_FragColor = vec4(vC, a);
  #include <colorspace_fragment>
}
`;

export interface IntroEnv {
  vw: number;
  vh: number;
  /** retângulo do lockup de abertura (px CSS) */
  rect: Rect;
  dpr: number;
  /** unidades de mundo por px CSS em z = 0 */
  wpp: number;
  /** 0..1: amplitude da respiração durante a espera do carregamento */
  breath: number;
  /** relógio de parede para a respiração (continua mesmo com o relógio da abertura parado) */
  wall: number;
}

const OMEGA = 1.4;

/**
 * Todas as partículas da abertura. A posição de cada uma é função contínua e analítica do tempo `t`:
 * σ_i(t) = S0(t − δ_i) no spline da serpente + hélice; depois se acomoda numa amostra do lockup oficial.
 * Cores: só o gradiente oficial da marca (o wordmark tende à cor do wordmark no fim do pouso).
 */
export class IntroMatter {
  readonly points: THREE.Points;
  readonly count: number;
  readonly samples: LockupSamples;
  /** posições em px CSS (x, y) do quadro mais recente (para medições) */
  readonly px: Float32Array;
  private geo = new THREE.BufferGeometry();
  private mat: THREE.ShaderMaterial;
  private pos: Float32Array;
  private dyn: Float32Array;
  private size: Float32Array;
  // estáticos por partícula
  private delta: Float32Array;
  private tb: Float32Array;
  private dF: Float32Array;
  private p0x: Float32Array;
  private p0y: Float32Array;
  private th0: Float32Array;
  private rad: Float32Array;
  private bend: Float32Array;
  private bendL: Float32Array;
  private base: Float32Array;
  private ph: Float32Array;
  private path: SnakePath | null = null;
  private pathKey = '';
  private phase: Float32Array = new Float32Array(0);
  private smp: PathSample = { x: 0, y: 0, tx: 1, ty: 0 };

  constructor(quality: 'high' | 'mobile' | 'low', masks: LockupMasks) {
    const N = INTRO_COUNT[quality];
    this.count = N;
    this.samples = sampleLockup(masks, N);
    const sm = this.samples;
    const rng = mulberry32(8123);
    this.delta = new Float32Array(N);
    this.tb = new Float32Array(N);
    this.dF = new Float32Array(N);
    this.p0x = new Float32Array(N);
    this.p0y = new Float32Array(N);
    this.th0 = new Float32Array(N);
    this.rad = new Float32Array(N);
    this.bend = new Float32Array(N);
    this.bendL = new Float32Array(N);
    this.base = new Float32Array(N);
    this.ph = new Float32Array(N);
    this.px = new Float32Array(N * 2);
    this.pos = new Float32Array(N * 3);
    this.dyn = new Float32Array(N * 2);
    this.size = new Float32Array(N);
    const gather = SNAKE_CONTROLS[1];
    for (let i = 0; i < N; i++) {
      this.delta[i] = FLOW.spread * sm.rank[i];
      this.tb[i] = FLOW.birthStart + FLOW.birthSpan * Math.pow(rng(), 1.15);
      this.dF[i] = 1.1 + rng() * 0.7;
      // nascem esparsas, "rio acima" do ponto de reunião (à esquerda e acima), para o fluxo de entrada
      // já apontar no sentido em que a serpente depois segue
      let px = 0, py = 0;
      for (let k = 0; k < 8; k++) {
        // nuvem gaussiana truncada (sem bordas retas), centrada à esquerda e um pouco abaixo da reunião
        const g1 = rng() + rng() + rng() - 1.5, g2 = rng() + rng() + rng() - 1.5;
        px = gather.x - 0.11 + g1 * 0.2;
        py = gather.y + 0.06 + g2 * 0.3;
        if (px > 0.02 && py > 0.03 && py < 0.97) break;
      }
      this.p0x[i] = Math.max(0.02, px);
      this.p0y[i] = Math.min(0.97, Math.max(0.03, py));
      // seção da hélice: 3 fios (fase em múltiplos de 2π/3) com espessura
      this.th0[i] = Math.floor(rng() * 3) * ((Math.PI * 2) / 3) + (rng() - 0.5) * 0.42;
      this.rad[i] = 0.78 + 0.34 * rng();
      this.bend[i] = rng() * 2 - 1;
      this.bendL[i] = rng() * 2 - 1;
      this.base[i] = 1.5 + rng() * 0.7;
      this.ph[i] = rng() * Math.PI * 2;
    }
    const col = new Float32Array(N * 3).fill(0);
    col.set(sm.color);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
    this.geo.setAttribute('aDyn', new THREE.BufferAttribute(this.dyn, 2).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.NormalBlending,
      vertexShader: VERT,
      fragmentShader: FRAG,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
  }

  private ensurePath(env: IntroEnv) {
    const key = `${env.vw}x${env.vh}:${env.rect.x.toFixed(1)},${env.rect.y.toFixed(1)}`;
    if (key === this.pathKey && this.path) return;
    this.pathKey = key;
    const ctrl = SNAKE_CONTROLS.map((p, i, a) =>
      i === a.length - 1
        ? { x: env.rect.x + env.rect.w * 0.5, y: env.rect.y + env.rect.h * 0.5 }
        : { x: p.x * env.vw, y: p.y * env.vh });
    this.path = new SnakePath(ctrl);
    this.phase = buildPhaseTable(this.path.length / Math.min(env.vw, env.vh));
  }

  update(t: number, env: IntroEnv) {
    this.ensurePath(env);
    const path = this.path!;
    const { vw, vh, rect, wpp, dpr } = env;
    const md = Math.min(vw, vh);
    const N = this.count;
    const sm = this.samples;
    const smp = this.smp;
    const dom = introDomState(t);
    const shrink = dom.shrink;
    const br = env.breath;
    const wall = env.wall;
    const cxv = vw / 2, cyv = vh / 2;
    for (let i = 0; i < N; i++) {
      // --- fluxo: posição na serpente
      const sig = s0(t - this.delta[i]);
      path.at(sig, smp);
      const Rr = helixRadius(sig) * md * this.rad[i];
      const th = phaseAt(this.phase, sig) + this.th0[i] - OMEGA * t;
      const c = Math.cos(th), s = Math.sin(th);
      const nx = -smp.ty, ny = smp.tx;
      const fx = smp.x + nx * Rr * c;
      const fy = smp.y + ny * Rr * c;
      const fz = Rr * s;

      // --- nascimento: voo curvo do ponto de origem até a vaga na serpente
      const u = clamp01((t - this.tb[i]) / this.dF[i]);
      const e = easeInOutSine(u);
      const bx = this.p0x[i] * vw, by = this.p0y[i] * vh;
      let dx = fx - bx, dy = fy - by;
      const dl = Math.hypot(dx, dy) || 1;
      const arc = 0.2 * this.bend[i] * Math.sin(Math.PI * e) * (1 - clamp01((sig - 0.05) / 0.3));
      let x = bx + dx * e + (-dy / dl) * dl * arc;
      let y = by + dy * e + (dx / dl) * dl * arc;
      let z = fz * e;

      // --- pouso: das vagas da serpente para a amostra do lockup
      const q = clamp01((sig - FLOW.landFrom) / (1 - FLOW.landFrom));
      const qe = ease(q);
      const tx = rect.x + sm.u[i] * rect.w, ty = rect.y + sm.v[i] * rect.h;
      dx = tx - x; dy = ty - y;
      const al = 0.22 * this.bendL[i] * Math.sin(Math.PI * qe);
      x += dx * qe + -dy * al;
      y += dy * qe + dx * al;
      z *= 1 - qe;

      // --- respiração (espera do carregamento): deslocamento pequeno e lento, só em partículas que já pousaram
      if (br > 0) {
        const a = br * (0.5 + 0.5 * qe);
        x += Math.sin(wall * 1.9 + this.ph[i]) * 1.1 * a;
        y += Math.cos(wall * 1.6 + this.ph[i] * 1.3) * 1.1 * a;
      }
      this.px[i * 2] = x; this.px[i * 2 + 1] = y;

      // --- aparência
      const born = smoothstep(this.tb[i], this.tb[i] + 0.4, t);
      const depth = 0.5 + 0.5 * s;
      const shade = (0.74 + 0.26 * depth) * (1 - qe) + qe;
      let sz = this.base[i] * ((0.82 + 0.3 * depth) * (1 - qe) + 1.5 * qe) * shrink;
      if (br > 0) sz *= 1 + 0.1 * br * qe * Math.sin(wall * 2.2 + this.ph[i]);
      this.pos[i * 3] = (x - cxv) * wpp;
      this.pos[i * 3 + 1] = -(y - cyv) * wpp;
      this.pos[i * 3 + 2] = z * wpp;
      this.dyn[i * 2] = born;
      this.dyn[i * 2 + 1] = shade;
      this.size[i] = sz * dpr;
    }
    (this.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.getAttribute('aDyn') as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.getAttribute('aSize') as THREE.BufferAttribute).needsUpdate = true;
    this.points.visible = shrink > 0.002;
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
  }
}

/** viewBox do símbolo, para quem precisa do centro. */
export const SYMBOL_CENTER = [SYMBOL_VIEWBOX[0] + SYMBOL_VIEWBOX[2] / 2, SYMBOL_VIEWBOX[1] + SYMBOL_VIEWBOX[3] / 2] as const;
