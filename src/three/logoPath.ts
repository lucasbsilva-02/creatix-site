/**
 * Creatix symbol ("α"-like ribbon) reconstructed as a single continuous centerline.
 *
 * The brand manual only ships raster logos. The geometry below was fitted against the
 * alpha mask of the official symbol (IoU ≈ 0.956): both diagonals are 45°, the loop is a
 * semicircle with flat top/bottom runs, and both arm ends are cut horizontally.
 * Pixel space of the reference image: 461 × 308, y pointing down.
 */
export const LOGO_PX = {
  k: 26, // corner rounding length
  cy: 159.5, // loop center y
  r: 92, // loop radius (centerline)
  w: 49.5, // stroke width
  s: 448.5, // diagonal A: x + y = s
  d: 132, // diagonal B: x - y = d
  top: 43, // horizontal cut of the upper arm
  bot: 274, // horizontal cut of the lower arm
  cx: 128, // loop center x
} as const;

/** SVG path (pixel space) used by the static fallback and favicon. Clip to y∈[top, bot]. */
export const LOGO_SVG_PATH =
  'M 445.5 3 L 215.385 233.115 Q 197 251.5 171 251.5 L 128 251.5 A 92 92 0 0 1 128 67.5 L 173.5 67.5 Q 199.5 67.5 217.885 85.885 L 446 314';

/** Logo width in world units. */
export const LOGO_WIDTH = 3.2;
const BBOX = { x0: 11.25, x1: 440.6, y0: 43, y1: 274 };
export const PX_TO_UNIT = LOGO_WIDTH / (BBOX.x1 - BBOX.x0);
const CX = (BBOX.x0 + BBOX.x1) / 2;
const CY = (BBOX.y0 + BBOX.y1) / 2;

export interface Centerline {
  /** xy pairs, world units, y up, centered on the symbol bbox */
  points: Float32Array;
  /** unit tangent xy pairs (direction of travel) */
  tangents: Float32Array;
  /** cumulative arc length per point */
  arc: Float32Array;
  length: number;
  halfWidth: number;
  count: number;
}

type P = [number, number];

function toUnit([x, y]: P): P {
  return [(x - CX) * PX_TO_UNIT, -(y - CY) * PX_TO_UNIT];
}

function densePolyline(): P[] {
  const { k, cy, r, s, d, top, bot, cx } = LOGO_PX;
  const yb = cy + r;
  const yt = cy - r;
  const xb = s - yb;
  const xt = d + yt;
  const q = k / Math.SQRT2;
  const out: P[] = [];
  const line = (a: P, b: P, n: number) => {
    for (let i = 0; i < n; i++) {
      const t = i / n;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  };
  const quad = (a: P, c: P, b: P, n: number) => {
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const u = 1 - t;
      out.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]);
    }
  };
  const arc = (n: number) => {
    // bottom (angle 90° in y-down space) → left (180°) → top (270°)
    for (let i = 0; i < n; i++) {
      const a = Math.PI / 2 + (Math.PI * i) / n;
      out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  };
  const start: P = [s - top, top];
  const end: P = [d + bot, bot];
  line(start, [xb + q, yb - q], 200);
  quad([xb + q, yb - q], [xb, yb], [xb - k, yb], 30);
  line([xb - k, yb], [cx, yb], 30);
  arc(200);
  line([cx, yt], [xt - k, yt], 30);
  quad([xt - k, yt], [xt, yt], [xt + q, yt + q], 30);
  line([xt + q, yt + q], end, 200);
  out.push(end);
  return out.map(toUnit);
}

/** Uniformly resampled centerline. */
export function buildCenterline(count = 420): Centerline {
  const dense = densePolyline();
  const cum: number[] = [0];
  for (let i = 1; i < dense.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
  }
  const length = cum[cum.length - 1];
  const points = new Float32Array(count * 2);
  const tangents = new Float32Array(count * 2);
  const arc = new Float32Array(count);
  let j = 0;
  for (let i = 0; i < count; i++) {
    const target = (length * i) / (count - 1);
    while (j < cum.length - 2 && cum[j + 1] < target) j++;
    const segLen = cum[j + 1] - cum[j] || 1;
    const t = Math.min(1, Math.max(0, (target - cum[j]) / segLen));
    points[i * 2] = dense[j][0] + (dense[j + 1][0] - dense[j][0]) * t;
    points[i * 2 + 1] = dense[j][1] + (dense[j + 1][1] - dense[j][1]) * t;
    arc[i] = target;
  }
  for (let i = 0; i < count; i++) {
    const a = Math.max(0, i - 1);
    const b = Math.min(count - 1, i + 1);
    const tx = points[b * 2] - points[a * 2];
    const ty = points[b * 2 + 1] - points[a * 2 + 1];
    const l = Math.hypot(tx, ty) || 1;
    tangents[i * 2] = tx / l;
    tangents[i * 2 + 1] = ty / l;
  }
  return { points, tangents, arc, length, halfWidth: (LOGO_PX.w / 2) * PX_TO_UNIT, count };
}

/**
 * Arc positions (normalized 0..1) where the stroke passes through the central crossing:
 * first on the upper-right → lower-left diagonal, then on the loop-top → lower-right diagonal.
 */
export function crossingParams(c: Centerline): [number, number] {
  const { s, d } = LOGO_PX;
  const [cxu, cyu] = toUnit([(s + d) / 2, (s - d) / 2]);
  let best1 = 0, best2 = 0, d1 = Infinity, d2 = Infinity;
  for (let i = 0; i < c.count; i++) {
    const dist = Math.hypot(c.points[i * 2] - cxu, c.points[i * 2 + 1] - cyu);
    const u = c.arc[i] / c.length;
    if (u < 0.5 && dist < d1) { d1 = dist; best1 = u; }
    if (u >= 0.5 && dist < d2) { d2 = dist; best2 = u; }
  }
  return [best1, best2];
}

/** Brand gradient position (0 = coral, 1 = magenta) for a point in logo space. */
export function gradientAt(x: number, y: number): number {
  const g = (x + 0.35 - y * 0.15) / 1.6;
  return Math.min(1, Math.max(0, g));
}
