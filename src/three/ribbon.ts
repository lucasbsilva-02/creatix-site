import * as THREE from 'three';
import { createLightUniforms, type LightUniforms } from './lighting';

export interface Frame {
  c: THREE.Vector3; // center
  t: THREE.Vector3; // tangent
  n: THREE.Vector3; // width direction
  b: THREE.Vector3; // depth direction
  hw: number; // half width
  hd: number; // half depth
  zoff: number; // offset along b (weave)
  u: number; // arc-length coordinate for draw-on
  grad: number; // brand gradient 0 coral → 1 magenta
  /** horizontal end cut (logo arms): side offset becomes horizontal */
  cut?: boolean;
}

/**
 * Sweeps a rectangular section along frames. Positions are reconstructed in the vertex shader
 * (center + side + b · z · uDepth), so the extrusion depth can be animated without rebuilding.
 */
export function buildRibbonGeometry(frames: Frame[], caps: Frame[] = []): THREE.BufferGeometry {
  const center: number[] = [], side: number[] = [], bdir: number[] = [], z: number[] = [];
  const normal: number[] = [], u: number[] = [], grad: number[] = [];
  const index: number[] = [];
  let v = 0;
  const sideOf = (f: Frame, s: number) => {
    if (f.cut) {
      const sx = Math.sign(f.n.x) * s * f.hw * Math.SQRT2;
      return new THREE.Vector3(sx, 0, 0);
    }
    return f.n.clone().multiplyScalar(s * f.hw);
  };
  const push = (f: Frame, s: number, zs: number, nrm: THREE.Vector3) => {
    const sd = sideOf(f, s);
    center.push(f.c.x, f.c.y, f.c.z);
    side.push(sd.x, sd.y, sd.z);
    bdir.push(f.b.x, f.b.y, f.b.z);
    z.push(zs * f.hd + f.zoff);
    normal.push(nrm.x, nrm.y, nrm.z);
    u.push(f.u);
    grad.push(f.grad);
    return v++;
  };
  // strips: [sideA, zA, sideB, zB, normalFn]
  const strips: [number, number, number, number, (f: Frame) => THREE.Vector3][] = [
    [-1, 1, 1, 1, (f) => f.b.clone()],
    [1, -1, -1, -1, (f) => f.b.clone().negate()],
    [1, 1, 1, -1, (f) => f.n.clone()],
    [-1, -1, -1, 1, (f) => f.n.clone().negate()],
  ];
  for (const [sa, za, sb, zb, nf] of strips) {
    let prev: [number, number] | null = null;
    for (const f of frames) {
      const nrm = nf(f);
      const a = push(f, sa, za, nrm);
      const b = push(f, sb, zb, nrm);
      if (prev) index.push(prev[0], prev[1], a, a, prev[1], b);
      prev = [a, b];
    }
  }
  for (const f of caps) {
    {
      const dir = f.u <= frames[0].u + 1e-6 ? -1 : 1;
      const nrm = f.cut ? new THREE.Vector3(0, Math.sign(f.t.y) * dir, 0) : f.t.clone().multiplyScalar(dir);
      const a = push(f, -1, -1, nrm), b = push(f, 1, -1, nrm), c = push(f, 1, 1, nrm), d = push(f, -1, 1, nrm);
      index.push(a, b, c, a, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('aCenter', new THREE.Float32BufferAttribute(center, 3));
  // `position` mirrors the center so three can compute bounds
  g.setAttribute('position', new THREE.Float32BufferAttribute(center, 3));
  g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 3));
  g.setAttribute('aB', new THREE.Float32BufferAttribute(bdir, 3));
  g.setAttribute('aZ', new THREE.Float32BufferAttribute(z, 1));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('aU', new THREE.Float32BufferAttribute(u, 1));
  g.setAttribute('aGrad', new THREE.Float32BufferAttribute(grad, 1));
  g.setIndex(index);
  return g;
}

const vertex = /* glsl */ `
attribute vec3 aCenter;
attribute vec3 aSide;
attribute vec3 aB;
attribute float aZ;
attribute float aU;
attribute float aGrad;
uniform float uDepth;
varying vec3 vNormal;
varying vec3 vView;
varying vec3 vLocal;
varying float vU;
varying float vGrad;
varying float vFace;
void main() {
  vec3 p = aCenter + aSide + aB * aZ * uDepth;
  vLocal = p;
  vU = aU;
  vGrad = aGrad;
  // 1 nas faces frontal/traseira, 0 nas laterais da extrusão
  vFace = abs(dot(normal, aB));
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vView = -mv.xyz;
  vNormal = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mv;
}
`;

const fragment = /* glsl */ `
uniform float uHead;
uniform float uTail;
uniform float uHeadGlow;
uniform float uDissolve;
uniform float uTime;
uniform float uShade;
uniform vec3 uCoral;
uniform vec3 uMagenta;
uniform vec3 uClip;
uniform vec3 uKeyDir, uKeyColor, uRimDir, uRimColor, uFillDir, uFillColor, uBg;
uniform float uKeyInt, uRimInt, uFillInt, uAmbient, uRough, uMetal;
varying vec3 vNormal;
varying vec3 vView;
varying vec3 vLocal;
varying float vU;
varying float vGrad;
varying float vFace;

float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}

void main() {
  if (vU > uHead || vU < uTail) discard;
  // horizontal cuts of the two arms (logo only)
  if (vLocal.x > uClip.z && (vLocal.y > uClip.x + 1e-4 || vLocal.y < uClip.y - 1e-4)) discard;
  float edge = 0.0;
  if (uDissolve > 0.0) {
    float n = noise(vLocal * 5.0) * 0.65 + noise(vLocal * 13.0) * 0.35;
    float th = uDissolve * 1.08 - 0.04;
    if (n < th) discard;
    edge = 1.0 - smoothstep(0.0, 0.07, n - th);
  }
  vec3 N = normalize(vNormal);
  vec3 V = normalize(vView);
  vec3 Lk = normalize(uKeyDir);
  // Cor base = gradiente da marca. Nunca depende do tema.
  vec3 base = mix(uCoral, uMagenta, smoothstep(0.0, 1.0, vGrad));

  float ndl = max(dot(N, Lk), 0.0);
  float ndf = max(dot(N, normalize(uFillDir)), 0.0);
  float ndv = max(dot(N, V), 0.0);

  // Difuso: ambiente baixo nas laterais para a extrusão ler como sólido.
  float amb = mix(0.13, uAmbient, vFace);
  vec3 diff = base * (amb + uKeyColor * uKeyInt * ndl * 0.8 + uFillColor * uFillInt * ndf * 0.5);
  diff *= 1.0 - 0.1 * uMetal;

  // Especular: GGX simplificado (metal acetinado) + verniz nítido.
  vec3 H = normalize(Lk + V);
  float ndh = max(dot(N, H), 0.0);
  float a = uRough * uRough;
  float a2 = a * a;
  float dd = ndh * ndh * (a2 - 1.0) + 1.0;
  float D = min(a2 / (3.14159265 * dd * dd), 24.0);
  float fr = pow(1.0 - max(dot(H, V), 0.0), 5.0);
  vec3 specCol = mix(vec3(1.0), base, uMetal * 0.7);
  vec3 spec = specCol * (D * 0.035 * (0.35 + 0.65 * fr)) * uKeyColor * uKeyInt * step(0.0, ndl);
  spec += vec3(1.0) * pow(ndh, 180.0) * 0.9 * uKeyInt * step(0.0, ndl);

  // Rim: contorno quente que separa o objeto do fundo.
  float rimMask = smoothstep(-0.3, 0.7, dot(N, normalize(uRimDir)));
  vec3 rim = uRimColor * pow(1.0 - ndv, 3.0) * uRimInt * rimMask;

  vec3 col = diff + spec + rim;
  float glow = smoothstep(uHead - 0.35, uHead, vU) * uHeadGlow;
  col = mix(col, col * 1.25 + vec3(0.12, 0.06, 0.08), glow);
  col += edge * vec3(1.0, 0.78, 0.86) * 1.2;
  col = mix(uBg, col, uShade);
  gl_FragColor = vec4(min(col, vec3(1.0)), 1.0);
}
`;

export function createRibbonMaterial(lights: LightUniforms = createLightUniforms()): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    side: THREE.DoubleSide,
    uniforms: {
      uDepth: { value: 1 },
      uHead: { value: 1e9 },
      uTail: { value: -1e9 },
      uHeadGlow: { value: 0 },
      uDissolve: { value: 0 },
      uTime: { value: 0 },
      uShade: { value: 1 },
      uCoral: { value: new THREE.Vector3(244 / 255, 97 / 255, 74 / 255) },
      uClip: { value: new THREE.Vector3(1e9, -1e9, 1e9) },
      uMagenta: { value: new THREE.Vector3(233 / 255, 30 / 255, 140 / 255) },
      ...lights,
    },
  });
}
