import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LOGO_GRADIENT, SYMBOL_CENTERLINES, SYMBOL_PATHS, SYMBOL_VIEWBOX } from '../brand/logo';
import { bindDissolve, patchDissolve, type DissolveUniforms } from './dissolve';

/** Largura da logo em unidades de mundo (a escala real vem do encaixe no palco). */
export const LOGO_W = 4;
const [VB_X, VB_Y, VB_W, VB_H] = SYMBOL_VIEWBOX;
export const LOGO_K = LOGO_W / VB_W;
export const LOGO_H = VB_H * LOGO_K;
/** Centro do viewBox em unidades do símbolo: a malha é centrada na origem. */
export const SYM_CX = VB_X + VB_W / 2;
export const SYM_CY = VB_Y + VB_H / 2;
/** Profundidade total ≈ 9% da largura (inclui o chanfro). */
export const LOGO_DEPTH = 0.09 * LOGO_W;
export const LOGO_BEVEL = 0.012 * LOGO_W;

/* ------------------------------------------------------------------------------------------------ path */

/** Achata o `d` do vetor oficial (M, L, C, Z absolutos) em contornos poligonais, em unidades do símbolo. */
export function flattenPath(d: string, curveSegments = 8): [number, number][][] {
  const tok = d.match(/[MLCZ]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? [];
  const contours: [number, number][][] = [];
  let cur: [number, number][] = [];
  let i = 0;
  let cmd = '';
  let x = 0, y = 0;
  const num = () => parseFloat(tok[i++]);
  while (i < tok.length) {
    if (/[MLCZ]/i.test(tok[i])) cmd = tok[i++].toUpperCase();
    if (cmd === 'M') {
      if (cur.length) contours.push(cur);
      x = num(); y = num();
      cur = [[x, y]];
      cmd = 'L';
    } else if (cmd === 'L') {
      x = num(); y = num();
      cur.push([x, y]);
    } else if (cmd === 'C') {
      const x1 = num(), y1 = num(), x2 = num(), y2 = num(), x3 = num(), y3 = num();
      for (let s = 1; s <= curveSegments; s++) {
        const t = s / curveSegments, u = 1 - t;
        cur.push([
          u * u * u * x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3,
          u * u * u * y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3,
        ]);
      }
      x = x3; y = y3;
    } else if (cmd === 'Z') {
      if (cur.length) contours.push(cur);
      cur = [];
      cmd = '';
    } else i++;
  }
  if (cur.length) contours.push(cur);
  return contours;
}

/** Ramer–Douglas–Peucker sobre um contorno fechado (iterativo). */
export function simplifyClosed(pts: [number, number][], tol: number): [number, number][] {
  if (pts.length < 8) return pts;
  // remove o ponto final duplicado
  const p = pts.slice();
  const f = p[0], l = p[p.length - 1];
  if (Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-6) p.pop();
  // divide o contorno em duas metades pelos pontos mais distantes entre si (âncoras estáveis)
  let far = 1, best = -1;
  for (let i = 1; i < p.length; i++) {
    const dd = (p[i][0] - p[0][0]) ** 2 + (p[i][1] - p[0][1]) ** 2;
    if (dd > best) { best = dd; far = i; }
  }
  const rdp = (a: number, b: number, arr: [number, number][], keep: boolean[]) => {
    const stack: [number, number][] = [[a, b]];
    while (stack.length) {
      const [s, e] = stack.pop()!;
      let dmax = 0, idx = -1;
      const [sx, sy] = arr[s % arr.length], [ex, ey] = arr[e % arr.length];
      const dx = ex - sx, dy = ey - sy;
      const len2 = dx * dx + dy * dy || 1e-12;
      for (let k = s + 1; k < e; k++) {
        const [px, py] = arr[k % arr.length];
        const t = Math.max(0, Math.min(1, ((px - sx) * dx + (py - sy) * dy) / len2));
        const dist = Math.hypot(px - (sx + t * dx), py - (sy + t * dy));
        if (dist > dmax) { dmax = dist; idx = k; }
      }
      if (dmax > tol && idx >= 0) {
        keep[idx % arr.length] = true;
        stack.push([s, idx], [idx, e]);
      }
    }
  };
  const keep = new Array(p.length).fill(false);
  keep[0] = true; keep[far] = true;
  rdp(0, far, p, keep);
  rdp(far, p.length, p, keep);
  return p.filter((_, i) => keep[i]);
}

/* ------------------------------------------------------------------------------------------------ geometria */

export interface LogoBuildOptions {
  bevelSegments: number;
  /** tolerância de simplificação, em unidades do símbolo */
  tolerance: number;
}

/** Caixa justa do contorno oficial (unidades do símbolo): [minX, minY, maxX, maxY]. */
export function symbolPathBounds(): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of SYMBOL_PATHS) for (const c of flattenPath(p.d, 12)) for (const [x, y] of c) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
}

const toWorld = (px: number, py: number): [number, number] => [(px - SYM_CX) * LOGO_K, -(py - SYM_CY) * LOGO_K];

function makeShapes(tol: number): THREE.Shape[] {
  const shapes: THREE.Shape[] = [];
  for (const p of SYMBOL_PATHS) {
    for (const c of flattenPath(p.d, 8)) {
      const s = simplifyClosed(c, tol).map(([x, y]) => toWorld(x, y));
      shapes.push(new THREE.Shape(s.map(([x, y]) => new THREE.Vector2(x, y))));
    }
  }
  return shapes;
}

/**
 * Extrusão do contorno oficial. A geometria vem em duas versões de mesma topologia: com chanfro (A) e sem
 * deslocamento do chanfro (B = contorno oficial exato). O vertex shader mistura A→B quando a profundidade
 * vai a zero, então a logo plana coincide com o SVG sem anel de chanfro.
 */
export function buildLogoGeometry(opts: LogoBuildOptions): THREE.BufferGeometry {
  const shapes = makeShapes(opts.tolerance);
  const bevelThickness = LOGO_BEVEL;
  const depth = Math.max(0.001, LOGO_DEPTH - 2 * bevelThickness);
  const common = { depth, bevelEnabled: true, bevelThickness, bevelSegments: opts.bevelSegments, steps: 1, curveSegments: 1 };
  const A = new THREE.ExtrudeGeometry(shapes, { ...common, bevelSize: LOGO_BEVEL });
  const B = new THREE.ExtrudeGeometry(shapes, { ...common, bevelSize: 0 });
  A.translate(0, 0, -depth / 2);
  B.translate(0, 0, -depth / 2);
  const g = toCreasedNormals(A, 0.21);
  g.setAttribute('aFlat', B.getAttribute('position').clone());
  g.deleteAttribute('uv');
  A.dispose();
  B.dispose();
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

/* ------------------------------------------------------------------------------------------------ campo do traço */

export const FIELD_W = 512;
export const FIELD_H = Math.round((FIELD_W * VB_H) / VB_W);

/** Comprimento total das duas linhas-centro (a segunda continua depois da primeira). */
export function centerlineLength(): number {
  let total = 0;
  for (const c of SYMBOL_CENTERLINES) for (let i = 1; i < c.points.length; i++) total += Math.hypot(c.points[i][0] - c.points[i - 1][0], c.points[i][1] - c.points[i - 1][1]);
  return total;
}

/** Ponto (em unidades do símbolo) no parâmetro u ∈ [0,1] ao longo das linhas-centro concatenadas. */
export function centerlinePointAt(u: number): { x: number; y: number; hw: number; tx: number; ty: number } {
  let target = Math.min(1, Math.max(0, u)) * centerlineLength();
  for (const c of SYMBOL_CENTERLINES) {
    for (let i = 1; i < c.points.length; i++) {
      const dx = c.points[i][0] - c.points[i - 1][0], dy = c.points[i][1] - c.points[i - 1][1];
      const l = Math.hypot(dx, dy);
      if (target <= l || (c === SYMBOL_CENTERLINES[SYMBOL_CENTERLINES.length - 1] && i === c.points.length - 1)) {
        const t = l > 0 ? Math.min(1, target / l) : 0;
        return {
          x: c.points[i - 1][0] + dx * t, y: c.points[i - 1][1] + dy * t,
          hw: c.halfWidth[i - 1] + (c.halfWidth[i] - c.halfWidth[i - 1]) * t,
          tx: l ? dx / l : 1, ty: l ? dy / l : 0,
        };
      }
      target -= l;
    }
  }
  const c = SYMBOL_CENTERLINES[0];
  return { x: c.points[0][0], y: c.points[0][1], hw: c.halfWidth[0], tx: 1, ty: 0 };
}

/**
 * Textura (meia precisão, filtragem linear) com a posição normalizada do ponto mais próximo da linha-centro,
 * para cada ponto do símbolo. Alimenta o desenho progressivo da abertura (uHead) sem depender da
 * triangulação da malha. Linha 0 do array = topo do símbolo (v = y / altura).
 */
export function buildCenterlineField(): THREE.DataTexture {
  const segs: number[] = []; // x0 y0 x1 y1 u0 u1
  const total = centerlineLength();
  let acc = 0;
  for (const c of SYMBOL_CENTERLINES) {
    for (let i = 1; i < c.points.length; i++) {
      const [x0, y0] = c.points[i - 1], [x1, y1] = c.points[i];
      const l = Math.hypot(x1 - x0, y1 - y0);
      segs.push(x0, y0, x1, y1, acc / total, (acc + l) / total);
      acc += l;
    }
  }
  const n = segs.length / 6;
  const data = new Uint16Array(FIELD_W * FIELD_H);
  for (let j = 0; j < FIELD_H; j++) {
    const py = VB_Y + ((j + 0.5) * VB_H) / FIELD_H;
    for (let i = 0; i < FIELD_W; i++) {
      const px = VB_X + ((i + 0.5) * VB_W) / FIELD_W;
      let best = Infinity, bu = 0;
      for (let k = 0; k < n; k++) {
        const o = k * 6;
        const dx = segs[o + 2] - segs[o], dy = segs[o + 3] - segs[o + 1];
        const len2 = dx * dx + dy * dy || 1e-9;
        let t = ((px - segs[o]) * dx + (py - segs[o + 1]) * dy) / len2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = segs[o] + t * dx - px, ey = segs[o + 1] + t * dy - py;
        const d2 = ex * ex + ey * ey;
        if (d2 < best) { best = d2; bu = segs[o + 4] + (segs[o + 5] - segs[o + 4]) * t; }
      }
      data[j * FIELD_W + i] = THREE.DataUtils.toHalfFloat(bu);
    }
  }
  const tex = new THREE.DataTexture(data, FIELD_W, FIELD_H, THREE.RedFormat, THREE.HalfFloatType);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/* ------------------------------------------------------------------------------------------------ material */

export interface LogoUniforms {
  uCollapse: { value: number };
  uFlat: { value: number };
  uHead: { value: number };
  uSoft: { value: number };
  uField: { value: THREE.Texture };
  uGradP: { value: THREE.Vector4 };
  uStopC: { value: THREE.Vector3[] };
  uStopO: { value: number[] };
  uDebug: { value: number };
}

const srgb = (hex: string) => {
  const c = new THREE.Color().set(hex);
  c.convertLinearToSRGB();
  return new THREE.Vector3(c.r, c.g, c.b);
};

export function createLogoUniforms(field: THREE.Texture): LogoUniforms {
  const g = LOGO_GRADIENT;
  const stops = g.stops.slice(0, 8);
  while (stops.length < 8) stops.push(stops[stops.length - 1]);
  return {
    uCollapse: { value: 0 },
    uFlat: { value: 0 },
    uHead: { value: 2 },
    uSoft: { value: 0.003 },
    uField: { value: field },
    uGradP: { value: new THREE.Vector4(g.x1, g.y1, g.x2 - g.x1, g.y2 - g.y1) },
    uStopC: { value: stops.map((s) => srgb(s.color)) },
    uStopO: { value: stops.map((s) => s.offset) },
    uDebug: { value: 0 },
  };
}

const GRAD_GLSL = /* glsl */ `
uniform float uCollapse, uFlat, uHead, uSoft, uDebug;
varying vec3 vObjN;
uniform sampler2D uField;
uniform vec4 uGradP;
uniform vec3 uStopC[8];
uniform float uStopO[8];
varying vec2 vSym;
varying vec3 vFlatPos;
// Gradiente oficial avaliado no espaço do símbolo (idêntico ao <linearGradient> do SVG; interpolação em sRGB).
vec3 logoSrgb(vec2 p) {
  vec2 d = uGradP.zw;
  float t = clamp(dot(p - uGradP.xy, d) / dot(d, d), 0.0, 1.0);
  vec3 c = uStopC[0];
  for (int i = 1; i < 8; i++) {
    float a = uStopO[i - 1], b = uStopO[i];
    c = mix(c, uStopC[i], clamp((t - a) / max(b - a, 1e-5), 0.0, 1.0));
  }
  return c;
}
`;

const VERT_COMMON = /* glsl */ `
attribute vec3 aFlat;
uniform float uCollapse;
varying vec3 vObjN;
varying vec2 vSym;
varying vec3 vFlatPos;
`;
const SYM = /* glsl */ `
vSym = vec2(aFlat.x / ${LOGO_K.toFixed(8)} + ${SYM_CX.toFixed(4)}, -aFlat.y / ${LOGO_K.toFixed(8)} + ${SYM_CY.toFixed(4)});
vFlatPos = aFlat;
vObjN = normal;
`;

/** Material da logo: MeshStandardMaterial acetinado + gradiente oficial + modo plano exato + desenho progressivo. */
export function createLogoMaterial(u: LogoUniforms, dz: DissolveUniforms) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.38, metalness: 0.04, envMapIntensity: 1 });
  mat.alphaToCoverage = true;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    patchDissolve(shader, dz, true);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_COMMON}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\n transformed.xy = mix(transformed.xy, aFlat.xy, uCollapse);\n ${SYM}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${GRAD_GLSL}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         diffuseColor.rgb = sRGBTransferEOTF(vec4(logoSrgb(vSym), 1.0)).rgb;
         {
           float uu = texture2D(uField, vec2(vSym.x / ${VB_W.toFixed(2)}, vSym.y / ${VB_H.toFixed(2)})).r;
           float a = clamp((uHead - uu) / uSoft + 0.5, 0.0, 1.0);
           if (a <= 0.002) discard;
           diffuseColor.a = a;
         }`,
      )
      .replace(
        '#include <tonemapping_fragment>',
        `#if defined( TONE_MAPPING )
           gl_FragColor.rgb = mix(toneMapping(gl_FragColor.rgb), gl_FragColor.rgb, uFlat);
         #endif
         if (uDebug > 0.5) {
           float az = abs(vObjN.z);
           gl_FragColor.rgb = az > 0.92 ? vec3(1.0, 0.0, 0.0) : (az > 0.3 ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0));
         }`,
      )
      .replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
         gl_FragColor.rgb = mix(gl_FragColor.rgb, sRGBTransferEOTF(vec4(logoSrgb(vSym), 1.0)).rgb, uFlat);`,
      );
  };
  mat.customProgramCacheKey = () => 'logo3d';
  return mat;
}

export function createLogoDepthMaterial(u: LogoUniforms, dz: DissolveUniforms) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uCollapse = u.uCollapse;
    shader.uniforms.uHead = u.uHead;
    bindDissolve(shader, dz);
    patchDissolve(shader, dz, false);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec3 aFlat;\nuniform float uCollapse;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n transformed.xy = mix(transformed.xy, aFlat.xy, uCollapse);`);
  };
  m.customProgramCacheKey = () => 'logo3d-depth';
  return m;
}
