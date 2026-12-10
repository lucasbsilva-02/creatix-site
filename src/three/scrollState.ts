import { STATE_FORMATION } from './formations';

export const STATE_COUNT = 11; // 0 hero … 10 closing

export interface Anchor {
  state: number;
  scroll: number;
}

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/**
 * Continuous narrative state from the scroll position. Between two anchors the fraction is
 * eased with a plateau, so each section holds its composition while it is being read and the
 * transformation happens in the gap between sections. Fully reversible.
 */
export function stateFromScroll(scroll: number, anchors: Anchor[]): number {
  if (!anchors.length) return 0;
  const a = [...anchors].sort((p, q) => p.scroll - q.scroll);
  if (scroll <= a[0].scroll) return a[0].state;
  for (let i = 0; i < a.length - 1; i++) {
    const p = a[i], q = a[i + 1];
    if (scroll <= q.scroll) {
      const span = q.scroll - p.scroll;
      const f = span <= 0 ? 1 : (scroll - p.scroll) / span;
      return p.state + (q.state - p.state) * smoothstep(0.12, 0.88, f);
    }
  }
  return a[a.length - 1].state;
}

export interface Pose {
  x: number; // fração da largura visível em z = 0
  y: number; // fração da altura visível
  z: number; // unidades de mundo (negativo = atrás, positivo = primeiro plano)
  rx: number;
  ry: number;
  scale: number;
}

/**
 * Composição por estado (desktop). Objetos grandes, alguns sangrando para fora do quadro.
 * Visível a z = 0: altura ~6,3 u, largura ~10 u (16:10). A logo tem 3,2 u de largura em escala 1.
 */
const DESKTOP: Pose[] = [
  { x: 0, y: 0.17, z: 0, rx: 0.1, ry: -0.34, scale: 1.5 }, // 0 hero: logo enorme, centralizada
  { x: 0, y: 0, z: -3, rx: 0.3, ry: -0.6, scale: 2.5 }, // 1 propósito: logo ao fundo, atrás do texto
  { x: 0, y: 0, z: 0, rx: 0.12, ry: -0.2, scale: 2.4 }, // 2 serviços: nuvem ao redor do texto
  { x: 0.29, y: 0.02, z: 0, rx: 0.18, ry: -0.42, scale: 1.95 }, // 3 software: painéis à direita, sangrando
  { x: -0.13, y: 0, z: -1.5, rx: 0.1, ry: 0.3, scale: 2.0 }, // 4 IA: rede atrás do texto
  { x: -0.28, y: 0.02, z: 0, rx: 0.14, ry: 0.35, scale: 1.85 }, // 5 landing: browser à esquerda
  { x: 0.2, y: -0.14, z: 2.5, rx: 0, ry: 0.15, scale: 1.5 }, // 6 produto: cubo em primeiro plano
  { x: 0, y: -0.03, z: 0, rx: 0.1, ry: -0.1, scale: 2.6 }, // 7 processo: linha na largura toda
  { x: 0, y: 0.04, z: -4.5, rx: 0.1, ry: 0.35, scale: 1.7 }, // 8 parceria: atrás, entre as colunas
  { x: 0.24, y: 0, z: 0, rx: 0, ry: -0.2, scale: 1.1 }, // 9 projetos: órbita pequena
  { x: 0, y: 0.21, z: 0, rx: 0.08, ry: -0.3, scale: 1.5 }, // 10 encerramento: logo recomposta
];

/** Mobile: x = 0, objeto na metade de cima, texto abaixo (a coluna estreita tem ~2,9 u). */
const MOBILE: Pose[] = [
  { x: 0, y: 0.17, z: 0, rx: 0.07, ry: -0.2, scale: 0.8 },
  { x: 0, y: 0.2, z: -1.5, rx: 0.3, ry: -0.6, scale: 1.25 },
  { x: 0, y: 0.2, z: 0, rx: 0.12, ry: -0.2, scale: 1.0 },
  { x: 0, y: 0.24, z: 0, rx: 0.18, ry: -0.42, scale: 1.1 },
  { x: 0, y: 0.24, z: -1, rx: 0.1, ry: 0.3, scale: 1.2 },
  { x: 0, y: 0.24, z: 0, rx: 0.14, ry: 0.35, scale: 1.0 },
  { x: 0, y: 0.2, z: 0, rx: 0, ry: 0.15, scale: 1.0 },
  { x: 0, y: 0.26, z: 0, rx: 0.1, ry: -0.1, scale: 0.95 },
  { x: 0, y: 0.24, z: -1, rx: 0.1, ry: 0.35, scale: 1.1 },
  { x: 0, y: 0.24, z: 0, rx: 0, ry: -0.2, scale: 0.8 },
  { x: 0, y: 0.26, z: 0, rx: 0.05, ry: -0.12, scale: 0.8 },
];

export function poseAt(s: number, mobile: boolean): Pose {
  const keys = mobile ? MOBILE : DESKTOP;
  const i = Math.floor(clamp(s, 0, STATE_COUNT - 1));
  const j = Math.min(STATE_COUNT - 1, i + 1);
  const t = s - i;
  const A = keys[i], B = keys[j];
  const m = (a: number, b: number) => a + (b - a) * t;
  return { x: m(A.x, B.x), y: m(A.y, B.y), z: m(A.z, B.z), rx: m(A.rx, B.rx), ry: m(A.ry, B.ry), scale: m(A.scale, B.scale) };
}

const bump = (s: number, k: number, w0 = 0.3, w1 = 0.85) => 1 - smoothstep(w0, w1, Math.abs(s - k));

/** Quanto a logo mesh "recua" (mistura com o fundo) quando o texto passa sobre ela (estado 1). */
export function logoShade(s: number): number {
  return 1 - 0.4 * bump(s, 1);
}

/** Fator de brilho das partículas quando há texto sobre elas (estados 2, 4 e 8). */
export function textOverlap(s: number): number {
  return 1 - 0.4 * bump(s, 2) - 0.5 * bump(s, 4) - 0.72 * bump(s, 8);
}

export interface SceneParams {
  /** extrusion depth factor of the ribbon (2D → 3D) */
  depth: number;
  /** 0 = solid mesh, 1 = fully dissolved */
  dissolve: number;
  particleAlpha: number;
  from: number;
  to: number;
  mix: number;
}

export function sceneParams(s: number): SceneParams {
  const st = clamp(s, 0, STATE_COUNT - 1);
  const i = Math.min(STATE_COUNT - 2, Math.floor(st));
  const t = st - i;
  // já no hero a logo tem volume (0.75); a extrusão completa chega ao estado 1
  const depth = 0.75 + 0.25 * smoothstep(0, 1, st);
  const dissolveOut = smoothstep(1.02, 1.55, st);
  const dissolveIn = smoothstep(9.45, 9.92, st);
  const dissolve = st < 5 ? dissolveOut : 1 - dissolveIn;
  const particleAlpha = smoothstep(1.0, 1.18, st) * (1 - smoothstep(9.8, 10, st));
  return { depth, dissolve, particleAlpha, from: STATE_FORMATION[i], to: STATE_FORMATION[i + 1], mix: t };
}
