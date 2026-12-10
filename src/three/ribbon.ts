import * as THREE from 'three';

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
varying vec3 vNormal;
varying float vU;
varying float vGrad;
void main() {
  vec3 p = aCenter + aSide + aB * aZ;
  vU = aU;
  vGrad = aGrad;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vNormal = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mv;
}
`;

// Faixa fosca no gradiente da marca, iluminada suavemente pela key: sem brilho, sem emissivo, sem glow.
const fragment = /* glsl */ `
uniform float uHead;
uniform float uTail;
uniform vec3 uCoral;
uniform vec3 uMagenta;
uniform vec3 uKeyDir;
uniform vec3 uKeyColor;
uniform vec3 uFillColor;
uniform float uAmbient;
varying vec3 vNormal;
varying float vU;
varying float vGrad;
void main() {
  if (vU > uHead || vU < uTail) discard;
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 base = mix(uCoral, uMagenta, smoothstep(0.0, 1.0, vGrad));
  float ndl = dot(N, normalize(uKeyDir));
  float wrap = clamp(ndl * 0.6 + 0.4, 0.0, 1.0);
  vec3 col = base * (uAmbient * uFillColor + uKeyColor * wrap * 1.05);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

export interface RibbonUniforms {
  uHead: { value: number };
  uTail: { value: number };
  uKeyDir: { value: THREE.Vector3 };
  uKeyColor: { value: THREE.Color };
  uFillColor: { value: THREE.Color };
}

export function createRibbonMaterial(shared: Pick<RibbonUniforms, 'uKeyDir' | 'uKeyColor' | 'uFillColor'>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    side: THREE.DoubleSide,
    uniforms: {
      uHead: { value: 0 },
      uTail: { value: -1e9 },
      uAmbient: { value: 0.85 },
      uCoral: { value: new THREE.Color('#F4614A') },
      uMagenta: { value: new THREE.Color('#E91E8C') },
      ...shared,
    },
  });
}
