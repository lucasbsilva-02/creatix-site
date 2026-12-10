/**
 * Encaixe de objetos 3D nas caixas de palco do DOM. Funções puras (sem THREE, sem DOM), testáveis em node.
 * Câmera: perspectiva em (0, 0, z) olhando para -z. Retângulos em px CSS, origem no canto superior esquerdo.
 */
export interface Vec3 { x: number; y: number; z: number }
export interface Rect { x: number; y: number; w: number; h: number }
export interface Viewport { w: number; h: number }
/** fov vertical em graus, câmera em (0, 0, z) */
export interface CamParams { fov: number; z: number }

const RAD = Math.PI / 180;
const tanHalf = (c: CamParams) => Math.tan((c.fov * RAD) / 2);

/** px CSS → plano z = planeZ do mundo. */
export function unprojectPx(px: number, py: number, planeZ: number, vp: Viewport, cam: CamParams): Vec3 {
  const ndcX = (px / vp.w) * 2 - 1;
  const ndcY = 1 - (py / vp.h) * 2;
  const th = tanHalf(cam);
  const d = cam.z - planeZ;
  return { x: ndcX * th * (vp.w / vp.h) * d, y: ndcY * th * d, z: planeZ };
}

/** ponto do mundo → px CSS (NaN se estiver atrás da câmera). */
export function projectPx(p: Vec3, vp: Viewport, cam: CamParams): { x: number; y: number } {
  const d = cam.z - p.z;
  if (d <= 1e-6) return { x: NaN, y: NaN };
  const th = tanHalf(cam);
  const ndcX = p.x / (th * (vp.w / vp.h) * d);
  const ndcY = p.y / (th * d);
  return { x: ((ndcX + 1) / 2) * vp.w, y: ((1 - ndcY) / 2) * vp.h };
}

/** Largura (e altura) em unidades de mundo de 1 px CSS no plano z = planeZ. */
export function worldPerPx(planeZ: number, vp: Viewport, cam: CamParams): number {
  return (2 * tanHalf(cam) * (cam.z - planeZ)) / vp.h;
}

/**
 * Caixa exata (em px) da silhueta de uma esfera. Os extremos em x e y são dados pelos planos tangentes
 * que passam pelo olho e contêm o eixo y (ou x): vale tan(φ ± δ) com sin δ = R / dist.
 */
export function projectSphereBounds(c: Vec3, radius: number, vp: Viewport, cam: CamParams): Rect {
  const d = cam.z - c.z;
  const th = tanHalf(cam);
  const aspect = vp.w / vp.h;
  const ext = (lateral: number, tanScale: number): [number, number] => {
    const dist = Math.hypot(lateral, d);
    if (radius >= dist * 0.999) return [-Infinity, Infinity];
    const phi = Math.atan2(lateral, d);
    const delta = Math.asin(radius / dist);
    if (phi + delta >= Math.PI / 2 - 1e-4 || phi - delta <= -Math.PI / 2 + 1e-4) return [-Infinity, Infinity];
    return [Math.tan(phi - delta) / tanScale, Math.tan(phi + delta) / tanScale];
  };
  const [x0, x1] = ext(c.x, th * aspect);
  const [y0, y1] = ext(c.y, th);
  return { x: ((x0 + 1) / 2) * vp.w, y: ((1 - y1) / 2) * vp.h, w: ((x1 - x0) / 2) * vp.w, h: ((y1 - y0) / 2) * vp.h };
}

export interface Fit {
  position: Vec3;
  /** multiplicador a aplicar ao objeto (raio ou pontos locais) */
  scale: number;
  /** caixa projetada resultante (px) */
  projected: Rect;
}

const inside = (r: Rect, outer: Rect, eps = 1e-6) =>
  r.x >= outer.x - eps && r.y >= outer.y - eps && r.x + r.w <= outer.x + outer.w + eps && r.y + r.h <= outer.y + outer.h + eps;

function bisect(ok: (s: number) => boolean, hi: number): number {
  let lo = 0;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (ok(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Procura o maior `scale` tal que `measure(center, scale)` caiba no retângulo, recentrando a caixa projetada. */
function fitGeneric(
  rect: Rect,
  vp: Viewport,
  cam: CamParams,
  planeZ: number,
  maxScale: number,
  measure: (c: Vec3, s: number) => Rect,
): Fit {
  const rcx = rect.x + rect.w / 2;
  const rcy = rect.y + rect.h / 2;
  const base = unprojectPx(rcx, rcy, planeZ, vp, cam);
  const c: Vec3 = { ...base };
  for (let it = 0; it < 4; it++) {
    const s = bisect((v) => inside(measure(c, v), rect), maxScale);
    const b = measure(c, s);
    const dx = rcx - (b.x + b.w / 2);
    const dy = rcy - (b.y + b.h / 2);
    if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) break;
    const moved = unprojectPx(rcx + dx, rcy + dy, planeZ, vp, cam);
    c.x += moved.x - base.x;
    c.y += moved.y - base.y;
  }
  const scale = bisect((v) => inside(measure(c, v), rect), maxScale);
  return { position: c, scale, projected: measure(c, scale) };
}

/**
 * Esfera de raio `radius` (mundo, escala 1) no plano z = planeZ: devolve a posição e o maior multiplicador
 * tal que a silhueta projetada cabe no retângulo.
 */
export function fitSphereToRect(radius: number, rect: Rect, vp: Viewport, cam: CamParams, planeZ = 0): Fit {
  const maxScale = ((cam.z - planeZ) * 0.98) / radius;
  return fitGeneric(rect, vp, cam, planeZ, maxScale, (c, s) => projectSphereBounds(c, radius * s, vp, cam));
}

/** Nuvem de pontos (já rotacionados, relativos ao centro do objeto) escalada por `s` e posta em `c`. */
export function projectPointsBounds(pts: ArrayLike<number>, c: Vec3, s: number, vp: Viewport, cam: CamParams): Rect {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < pts.length; i += 3) {
    const p = projectPx({ x: c.x + pts[i] * s, y: c.y + pts[i + 1] * s, z: c.z + pts[i + 2] * s }, vp, cam);
    if (!(p.x === p.x)) return { x: -Infinity, y: -Infinity, w: Infinity, h: Infinity };
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
    y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Como fitSphereToRect, mas para uma nuvem de pontos (ex.: 8 cantos da caixa do objeto já rotacionada). */
export function fitPointsToRect(pts: ArrayLike<number>, rect: Rect, vp: Viewport, cam: CamParams, planeZ = 0): Fit {
  let maxR = 1e-6;
  for (let i = 0; i < pts.length; i += 3) maxR = Math.max(maxR, Math.hypot(pts[i], pts[i + 1], pts[i + 2]));
  const maxScale = ((cam.z - planeZ) * 0.95) / maxR;
  return fitGeneric(rect, vp, cam, planeZ, maxScale, (c, s) => projectPointsBounds(pts, c, s, vp, cam));
}

/** Retângulo de segurança (40% centrado) quando o palco não existe ou tem tamanho zero. */
export function fallbackRect(vp: Viewport): Rect {
  return { x: vp.w * 0.3, y: vp.h * 0.3, w: vp.w * 0.4, h: vp.h * 0.4 };
}

export function validRect(r: Rect | null | undefined): r is Rect {
  return !!r && r.w > 1 && r.h > 1 && Number.isFinite(r.x) && Number.isFinite(r.y);
}

/**
 * Mapeia o viewBox de um SVG (preserveAspectRatio meet, centrado) para o retângulo da tela.
 * Devolve o centro (px) e a escala em px por unidade do viewBox.
 */
export function mapViewBoxToRect(vb: [number, number, number, number], rect: Rect) {
  const k = Math.min(rect.w / vb[2], rect.h / vb[3]);
  return { cx: rect.x + rect.w / 2, cy: rect.y + rect.h / 2, k };
}
