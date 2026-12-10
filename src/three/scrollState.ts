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
  x: number; // fraction of visible width at z = 0
  y: number; // fraction of visible height
  rx: number;
  ry: number;
  scale: number;
}

const DESKTOP: Pose[] = [
  { x: 0, y: 0.2, rx: 0, ry: 0, scale: 0.92 }, // 0 hero
  { x: 0.2, y: 0, rx: 0.32, ry: -0.72, scale: 1.0 }, // 1 logo 3D, right
  { x: 0.2, y: 0.02, rx: 0.12, ry: -0.2, scale: 1.0 }, // 2 fragmentation
  { x: 0.205, y: 0, rx: 0.18, ry: -0.42, scale: 1.0 }, // 3 software
  { x: 0.205, y: 0, rx: 0.1, ry: 0.3, scale: 0.95 }, // 4 AI network
  { x: 0.205, y: 0, rx: 0.14, ry: -0.36, scale: 1.0 }, // 5 landing
  { x: 0.205, y: 0, rx: 0, ry: 0.15, scale: 1.0 }, // 6 product
  { x: 0.205, y: 0, rx: 0.12, ry: -0.3, scale: 1.0 }, // 7 process
  { x: 0.22, y: 0.08, rx: 0.1, ry: 0.35, scale: 0.85 }, // 8 partnership
  { x: 0.205, y: 0, rx: 0, ry: -0.2, scale: 1.0 }, // 9 projects
  { x: 0, y: 0.17, rx: 0, ry: 0, scale: 0.95 }, // 10 closing
];

const MOBILE: Pose[] = DESKTOP.map((p, i) => ({
  ...p,
  x: 0,
  y: i === 0 ? 0.16 : i === 10 ? 0.24 : 0.25,
  scale: i === 0 ? 0.72 : i === 10 ? 0.62 : 0.6,
}));

export function poseAt(s: number, mobile: boolean): Pose {
  const keys = mobile ? MOBILE : DESKTOP;
  const i = Math.floor(clamp(s, 0, STATE_COUNT - 1));
  const j = Math.min(STATE_COUNT - 1, i + 1);
  const t = s - i;
  const A = keys[i], B = keys[j];
  const m = (a: number, b: number) => a + (b - a) * t;
  return { x: m(A.x, B.x), y: m(A.y, B.y), rx: m(A.rx, B.rx), ry: m(A.ry, B.ry), scale: m(A.scale, B.scale) };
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
  const depth = 0.1 + 0.9 * smoothstep(0, 1, st);
  const dissolveOut = smoothstep(1.02, 1.55, st);
  const dissolveIn = smoothstep(9.45, 9.92, st);
  const dissolve = st < 5 ? dissolveOut : 1 - dissolveIn;
  const particleAlpha = smoothstep(1.0, 1.18, st) * (1 - smoothstep(9.8, 10, st));
  return { depth, dissolve, particleAlpha, from: STATE_FORMATION[i], to: STATE_FORMATION[i + 1], mix: t };
}
