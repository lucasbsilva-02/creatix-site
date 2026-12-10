import { buildCenterline, crossingParams, gradientAt, type Centerline } from './logoPath';

/** Full ribbon depth (z) in world units once the logo becomes volumetric. */
export const RIBBON_DEPTH = 0.3;

/** Over/under offset so the two passes through the crossing don't z-fight. */
export function weaveOffset(u: number, crossings: [number, number]): number {
  const b1 = Math.exp(-(((u - crossings[0]) / 0.035) ** 2));
  const b2 = Math.exp(-(((u - crossings[1]) / 0.035) ** 2));
  return (b2 - b1) * RIBBON_DEPTH * 0.6;
}

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Formation ids, in narrative order. */
export const F = {
  LOGO: 0,
  CLOUD: 1,
  SOFTWARE: 2,
  NETWORK: 3,
  LANDING: 4,
  PRODUCT: 5,
  PROCESS: 6,
  PARTNERSHIP: 7,
  ORBIT: 8,
} as const;
export const FORMATION_COUNT = 9;

export interface FormationSet {
  count: number;
  /** FORMATION_COUNT blocks of count × 4 floats (x, y, z, size factor) */
  data: Float32Array[];
  colors: Float32Array;
  rand: Float32Array;
  /** Centers of the five process nodes (local space), for highlighting the active step */
  processNodes: [number, number, number][];
}

type V3 = [number, number, number];
const CORAL: V3 = [244 / 255, 97 / 255, 74 / 255];
const MAGENTA: V3 = [233 / 255, 30 / 255, 140 / 255];
const LIGHT: V3 = [243 / 255, 244 / 255, 246 / 255];

function rotY(p: V3, a: number): V3 {
  const c = Math.cos(a), s = Math.sin(a);
  return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c];
}
function rotX(p: V3, a: number): V3 {
  const c = Math.cos(a), s = Math.sin(a);
  return [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c];
}
function sphere(rnd: () => number, r: number, surface = true): V3 {
  const u = rnd() * 2 - 1;
  const t = rnd() * Math.PI * 2;
  const s = Math.sqrt(1 - u * u);
  const rr = surface ? r : r * Math.cbrt(rnd());
  return [s * Math.cos(t) * rr, u * rr, s * Math.sin(t) * rr];
}
function lerp3(a: V3, b: V3, t: number): V3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
function jitter(rnd: () => number, p: V3, j: number): V3 {
  return [p[0] + (rnd() - 0.5) * j, p[1] + (rnd() - 0.5) * j, p[2] + (rnd() - 0.5) * j];
}

/** Sample a point on the volumetric logo ribbon (matches the mesh at depth = 1). */
export function sampleLogo(c: Centerline, crossings: [number, number], rnd: () => number): V3 {
  const i = Math.min(c.count - 1, Math.floor(rnd() * c.count));
  const x = c.points[i * 2], y = c.points[i * 2 + 1];
  const tx = c.tangents[i * 2], ty = c.tangents[i * 2 + 1];
  const nx = -ty, ny = tx;
  const u = c.arc[i] / c.length;
  const hd = RIBBON_DEPTH / 2;
  const face = rnd();
  let v: number, z: number;
  if (face < 0.74) {
    v = rnd() * 2 - 1;
    z = rnd() < 0.62 ? hd : -hd; // front face slightly favoured
  } else {
    v = rnd() < 0.5 ? -1 : 1;
    z = (rnd() * 2 - 1) * hd;
  }
  z += weaveOffset(u, crossings);
  return [x + nx * v * c.halfWidth, y + ny * v * c.halfWidth, z];
}

export function buildFormations(count: number, seed = 7): FormationSet {
  const rnd = mulberry32(seed);
  const center = buildCenterline(420);
  const crossings = crossingParams(center);
  const data = Array.from({ length: FORMATION_COUNT }, () => new Float32Array(count * 4));
  const colors = new Float32Array(count * 3);
  const rand = new Float32Array(count * 4);
  const logo: V3[] = [];

  const set = (f: number, i: number, p: V3, size = 1) => {
    const o = i * 4;
    data[f][o] = p[0]; data[f][o + 1] = p[1]; data[f][o + 2] = p[2]; data[f][o + 3] = size;
  };

  // F0 — the logo itself. Every other formation derives part placement from here.
  for (let i = 0; i < count; i++) {
    const p = sampleLogo(center, crossings, rnd);
    logo.push(p);
    set(F.LOGO, i, p, 1);
    const g = gradientAt(p[0], p[1]);
    const light = rnd() < 0.09;
    const col = light ? LIGHT : lerp3(CORAL, MAGENTA, g);
    colors[i * 3] = col[0]; colors[i * 3 + 1] = col[1]; colors[i * 3 + 2] = col[2];
    rand[i * 4] = rnd(); rand[i * 4 + 1] = rnd(); rand[i * 4 + 2] = rnd(); rand[i * 4 + 3] = light ? 1 : 0;
  }

  // Ordering by the original x lets formations assign "parts" while keeping colors coherent.
  const byX = Array.from({ length: count }, (_, i) => i).sort((a, b) => logo[a][0] - logo[b][0]);
  const rankX = new Float32Array(count);
  byX.forEach((idx, r) => (rankX[idx] = r / (count - 1)));

  // F1 — fragmentation: an orbiting disc around the former logo.
  for (let i = 0; i < count; i++) {
    const p = logo[i];
    const a = Math.atan2(p[1], p[0]) + (rnd() - 0.5) * 1.4;
    const R = 1.25 + 1.5 * Math.pow(rnd(), 0.75);
    let q: V3 = [Math.cos(a) * R, p[1] * 0.35 + (rnd() - 0.5) * 0.35, Math.sin(a) * R * 0.85];
    q = rotX(q, 0.42);
    set(F.CLOUD, i, q, 0.85 + rnd() * 0.4);
  }

  // F2 — software: three layered interface panels with code lines.
  {
    const panels = [
      { o: [-0.55, 0.55, -0.7] as V3, w: 2.3, h: 1.45, share: 0.22 },
      { o: [-0.15, 0.12, -0.25] as V3, w: 2.3, h: 1.45, share: 0.3 },
      { o: [0.3, -0.35, 0.25] as V3, w: 2.3, h: 1.45, share: 0.48 },
    ];
    const lines = Array.from({ length: 9 }, () => ({ indent: Math.floor(rnd() * 3), len: 0.35 + rnd() * 1.1 }));
    for (let i = 0; i < count; i++) {
      const r = rankX[i];
      const pi = r < panels[0].share ? 0 : r < panels[0].share + panels[1].share ? 1 : 2;
      const P = panels[pi];
      const k = rnd();
      let x: number, y: number, size = 1;
      const x0 = -P.w / 2, y0 = -P.h / 2;
      if (k < 0.24) {
        // outline
        const per = 2 * (P.w + P.h);
        let t = rnd() * per;
        if (t < P.w) { x = x0 + t; y = y0; }
        else if ((t -= P.w) < P.h) { x = x0 + P.w; y = y0 + t; }
        else if ((t -= P.h) < P.w) { x = x0 + P.w - t; y = y0 + P.h; }
        else { t -= P.w; x = x0; y = y0 + P.h - t; }
      } else if (k < 0.34) {
        // title bar: line + three dots
        if (rnd() < 0.55) { x = x0 + rnd() * P.w; y = y0 + P.h - 0.22; size = 0.8; }
        else {
          const dI = Math.floor(rnd() * 3);
          const dp = sphere(rnd, 0.045, false);
          x = x0 + 0.14 + dI * 0.12 + dp[0]; y = y0 + P.h - 0.11 + dp[1]; size = 1.3;
        }
      } else {
        // code lines
        const li = Math.floor(rnd() * lines.length);
        const L = lines[li];
        x = x0 + 0.18 + L.indent * 0.16 + rnd() * Math.min(L.len, P.w - 0.5 - L.indent * 0.16);
        y = y0 + P.h - 0.4 - li * 0.12 + (rnd() - 0.5) * 0.03;
        size = 0.9;
      }
      let p: V3 = [x + P.o[0], y + P.o[1], P.o[2] + (rnd() - 0.5) * 0.02];
      set(F.SOFTWARE, i, p, size);
    }
  }

  // F3 — AI & automation: a network of agents around a core.
  {
    const nodes: V3[] = [[0, 0, 0]];
    const n = 13;
    for (let j = 0; j < n; j++) {
      const y = 1 - (2 * (j + 0.5)) / n;
      const r = Math.sqrt(1 - y * y);
      const a = j * 2.399963;
      const R = 1.45 + (rnd() - 0.5) * 0.35;
      nodes.push([Math.cos(a) * r * R * 1.15, y * R * 0.95, Math.sin(a) * r * R]);
    }
    const edges: [number, number][] = [];
    for (let j = 1; j < nodes.length; j++) {
      if (j % 2 === 1) edges.push([0, j]);
      const dists = nodes
        .map((p, idx) => ({ idx, d: idx === j || idx === 0 ? Infinity : Math.hypot(p[0] - nodes[j][0], p[1] - nodes[j][1], p[2] - nodes[j][2]) }))
        .sort((a, b) => a.d - b.d);
      for (const e of dists.slice(0, 2)) if (!edges.some(([a, b]) => (a === j && b === e.idx) || (b === j && a === e.idx))) edges.push([j, e.idx]);
    }
    for (let i = 0; i < count; i++) {
      const k = rnd();
      if (k < 0.12) {
        set(F.NETWORK, i, sphere(rnd, 0.26), 1.4);
      } else if (k < 0.36) {
        const nd = nodes[1 + Math.floor(rnd() * n)];
        const s = sphere(rnd, 0.09);
        set(F.NETWORK, i, [nd[0] + s[0], nd[1] + s[1], nd[2] + s[2]], 1.35);
      } else {
        const [a, b] = edges[Math.floor(rnd() * edges.length)];
        set(F.NETWORK, i, jitter(rnd, lerp3(nodes[a], nodes[b], rnd()), 0.02), 0.7);
      }
    }
  }

  // F4 — landing page: a browser wireframe with hero, CTA and columns.
  {
    const W = 3.0, H = 2.0, x0 = -W / 2, y0 = -H / 2;
    const rectOutline = (cx: number, cy: number, w: number, h: number): [number, number] => {
      const per = 2 * (w + h);
      let t = rnd() * per;
      if (t < w) return [cx - w / 2 + t, cy - h / 2];
      if ((t -= w) < h) return [cx + w / 2, cy - h / 2 + t];
      if ((t -= h) < w) return [cx + w / 2 - t, cy + h / 2];
      t -= w;
      return [cx - w / 2, cy + h / 2 - t];
    };
    for (let i = 0; i < count; i++) {
      const k = rnd();
      let xy: [number, number];
      let size = 1, z = 0;
      if (k < 0.18) xy = rectOutline(0, 0, W, H);
      else if (k < 0.24) xy = [x0 + rnd() * W, y0 + H - 0.2];
      else if (k < 0.28) {
        const d = Math.floor(rnd() * 3);
        const s = sphere(rnd, 0.04, false);
        xy = [x0 + 0.14 + d * 0.11 + s[0], y0 + H - 0.1 + s[1]]; size = 1.3;
      } else if (k < 0.47) {
        // headline: two thick bars
        const row = rnd() < 0.55 ? 0 : 1;
        xy = [x0 + 0.25 + rnd() * (row ? 1.05 : 1.45), y0 + H - 0.5 - row * 0.2 + (rnd() - 0.5) * 0.11];
        z = 0.12; size = 1.1;
      } else if (k < 0.55) {
        xy = [x0 + 0.25 + rnd() * 1.2, y0 + H - 0.85 + Math.floor(rnd() * 2) * -0.08];
        size = 0.7;
      } else if (k < 0.64) {
        // CTA pill (filled)
        xy = [x0 + 0.25 + rnd() * 0.6, y0 + H - 1.12 + (rnd() - 0.5) * 0.13];
        z = 0.2; size = 1.35;
      } else if (k < 0.74) {
        // visual block on the right: a ring (brand)
        const a = rnd() * Math.PI * 2;
        const r = 0.34 + (rnd() - 0.5) * 0.06;
        xy = [x0 + W - 0.75 + Math.cos(a) * r, y0 + H - 0.75 + Math.sin(a) * r];
        z = 0.16; size = 1.1;
      } else {
        // three content columns
        const c = Math.floor(rnd() * 3);
        const cx = x0 + 0.55 + c * 0.95;
        if (rnd() < 0.62) xy = rectOutline(cx, y0 + 0.42, 0.8, 0.55);
        else xy = [cx - 0.3 + rnd() * 0.5, y0 + 0.5 - Math.floor(rnd() * 3) * 0.1];
        z = 0.06; size = 0.85;
      }
      set(F.LANDING, i, [xy[0], xy[1], z + (rnd() - 0.5) * 0.02], size);
    }
  }

  // F5 — digital product: a solid core inside a structural cube (brand "tecnologia" mark).
  {
    const corners: V3[] = [];
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) corners.push([x, y, z]);
    const cubeEdges: [number, number][] = [];
    for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) {
      const diff = Math.abs(corners[a][0] - corners[b][0]) + Math.abs(corners[a][1] - corners[b][1]) + Math.abs(corners[a][2] - corners[b][2]);
      if (diff === 2) cubeEdges.push([a, b]);
    }
    const S = 0.95, s = 0.48;
    for (let i = 0; i < count; i++) {
      const k = rnd();
      let p: V3;
      let size = 1;
      if (k < 0.46) {
        const ax = Math.floor(rnd() * 3);
        const sign = rnd() < 0.5 ? -1 : 1;
        const a = (rnd() * 2 - 1) * s, b = (rnd() * 2 - 1) * s;
        p = ax === 0 ? [sign * s, a, b] : ax === 1 ? [a, sign * s, b] : [a, b, sign * s];
        size = 1.05;
      } else if (k < 0.88) {
        const [a, b] = cubeEdges[Math.floor(rnd() * cubeEdges.length)];
        p = jitter(rnd, lerp3(corners[a], corners[b], rnd()).map((v) => v * S) as V3, 0.02);
        size = 0.8;
      } else {
        const c = corners[Math.floor(rnd() * 8)];
        const sp = sphere(rnd, 0.075);
        p = [c[0] * S + sp[0], c[1] * S + sp[1], c[2] * S + sp[2]];
        size = 1.3;
      }
      p = rotX(rotY(p, 0.62), -0.42);
      set(F.PRODUCT, i, p, size);
    }
  }

  // F6 — process: gently ascending, near-horizontal line (spans the viewport width) with five growing nodes (brand "progresso constante").
  const processNodes: V3[] = [];
  {
    const a: V3 = [-1.55, -0.32, 0];
    const b: V3 = [1.55, 0.32, 0];
    const curve = (t: number): V3 => {
      const p = lerp3(a, b, t);
      return [p[0], p[1] + Math.sin(t * Math.PI * 2) * 0.12, Math.sin(t * Math.PI) * 0.35];
    };
    const radii = [0.13, 0.16, 0.19, 0.23, 0.28];
    for (let j = 0; j < 5; j++) processNodes.push(curve(j / 4));
    for (let i = 0; i < count; i++) {
      const k = rnd();
      if (k < 0.52) {
        const j = Math.min(4, Math.floor(rnd() * 5));
        const sp = sphere(rnd, radii[j], rnd() < 0.7);
        const c = processNodes[j];
        set(F.PROCESS, i, [c[0] + sp[0], c[1] + sp[1], c[2] + sp[2]], 1.2);
      } else {
        const t = rnd();
        set(F.PROCESS, i, jitter(rnd, curve(t), 0.045), 0.75);
      }
    }
  }

  // F7 — partnership: two interlocking rings (brand "parceria" mark), split by original side.
  {
    const R = 0.95, r = 0.11;
    for (let i = 0; i < count; i++) {
      const left = rankX[i] < 0.5;
      const a = rnd() * Math.PI * 2;
      const b = rnd() * Math.PI * 2;
      let p: V3 = [(R + r * Math.cos(b)) * Math.cos(a), (R + r * Math.cos(b)) * Math.sin(a), r * Math.sin(b)];
      if (left) p = [p[0] - 0.55, p[1], p[2]];
      else { p = rotX(p, 1.05); p = [p[0] + 0.55, p[1], p[2]]; }
      set(F.PARTNERSHIP, i, p, 1);
    }
  }

  // F8 — projects: core with an open orbit and two satellites (brand "conexão e evolução").
  {
    for (let i = 0; i < count; i++) {
      const k = rnd();
      let p: V3;
      let size = 1;
      if (k < 0.4) { p = sphere(rnd, 0.5, rnd() < 0.75); size = 1.1; }
      else if (k < 0.84) {
        const a = (0.35 + rnd() * 0.78) * Math.PI * 2;
        const R = 1.35 + (rnd() - 0.5) * 0.08;
        p = [Math.cos(a) * R, Math.sin(a) * R, (rnd() - 0.5) * 0.06];
        size = 0.8;
      } else {
        const big = rnd() < 0.6;
        const c: V3 = big ? [1.05, 0.85, 0] : [-1.1, -0.75, 0];
        const sp = sphere(rnd, big ? 0.2 : 0.14);
        p = [c[0] + sp[0], c[1] + sp[1], c[2] + sp[2]];
        size = 1.25;
      }
      p = rotX(p, 0.5);
      set(F.ORBIT, i, p, size);
    }
  }

  return { count, data, colors, rand, processNodes: processNodes.map((p) => [...p] as [number, number, number]) };
}

/** Which formation is shown at each narrative state (0…10). Logo at both ends. */
export const STATE_FORMATION = [F.LOGO, F.LOGO, F.CLOUD, F.SOFTWARE, F.NETWORK, F.LANDING, F.PRODUCT, F.PROCESS, F.PARTNERSHIP, F.ORBIT, F.LOGO];
