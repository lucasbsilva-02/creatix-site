import * as THREE from 'three';
import { DZ_NOISE_GLSL } from './dissolve';
import type { SceneColors } from './lighting';
import { LOGO_K, SYM_CX, SYM_CY, type LogoUniforms } from './logo3d';
import { mulberry32, type SurfaceSet } from './sampling';
import { solidArriving, solidLeaving, transitionAt, type FormationId } from './scrollState';

/**
 * Sistema único de "matéria" (PLAN-v4 §3): um THREE.Points global, shader próprio. Cada partícula tem, por formação,
 * uma amostra de superfície (posição local + normal + rank + papel de cor) guardada em texturas; durante uma
 * transição ela sai da superfície de origem (junto com a máscara de revelação da malha), migra numa curva em S,
 * chega ao destino por rank (contorno primeiro, depois o interior) e some sob a malha que se solidifica.
 * Nos platôs o alfa é 0 (o modo hover desenha só as amostras dentro da região).
 */
export const MATTER_COUNT = { high: 90000, mobile: 36000, low: 16000 } as const;
export const MATTER_FORMATIONS: FormationId[] = ['logo', 'software', 'ia', 'sites', 'produtos', 'processo', 'modelos', 'cloud'];

export interface Placement {
  matrix: THREE.Matrix4;
  /** raio em unidades de mundo (escala do deslocamento) */
  radius: number;
  /** semente e frequência do ruído de revelação (iguais às do material da malha) */
  seed: number;
  noiseK: number;
}

const COMMON = /* glsl */ `
uniform sampler2D uPos;
uniform sampler2D uNrm;
uniform float uSide;
uniform float uTime, uPx, uReduced;
uniform vec3 uRole[5];
uniform vec3 uKeyDir, uKeyColor, uFillColor;
uniform float uAmb;
uniform vec4 uGradP;
uniform vec3 uStopC[8];
uniform float uStopO[8];
attribute vec4 aRand;
varying vec3 vColor;
varying float vA;
${DZ_NOISE_GLSL}
vec4 fetchP(int layer) { return texelFetch(uPos, ivec2(int(position.x), int(position.y) + layer * int(uSide)), 0); }
vec4 fetchN(int layer) { return texelFetch(uNrm, ivec2(int(position.x), int(position.y) + layer * int(uSide)), 0); }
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
vec3 srgbToLin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 roleColor(float role, vec3 lp) {
  if (role > 3.5) return srgbToLin(logoSrgb(vec2(lp.x / ${LOGO_K.toFixed(8)} + ${SYM_CX.toFixed(4)}, -lp.y / ${LOGO_K.toFixed(8)} + ${SYM_CY.toFixed(4)})));
  int r = int(role + 0.5);
  return uRole[r];
}
vec3 shade(vec3 base, vec3 N, float seed) {
  float ndl = dot(N, normalize(uKeyDir));
  float wrap = clamp(ndl * 0.6 + 0.4, 0.0, 1.0);
  float amb = uAmb * (0.9 + 0.2 * seed);
  return base * (amb * uFillColor + uKeyColor * wrap * 1.05);
}
vec3 curl3(vec3 p) {
  float e = 0.35;
  vec3 a = vec3(dzNoiseS(p + vec3(0, e, 0), 1.0) - dzNoiseS(p - vec3(0, e, 0), 1.0), dzNoiseS(p + vec3(0, 0, e), 2.0) - dzNoiseS(p - vec3(0, 0, e), 2.0), dzNoiseS(p + vec3(e, 0, 0), 3.0) - dzNoiseS(p - vec3(e, 0, 0), 3.0));
  vec3 b = vec3(dzNoiseS(p + vec3(0, 0, e), 4.0) - dzNoiseS(p - vec3(0, 0, e), 4.0), dzNoiseS(p + vec3(e, 0, 0), 5.0) - dzNoiseS(p - vec3(e, 0, 0), 5.0), dzNoiseS(p + vec3(0, e, 0), 6.0) - dzNoiseS(p - vec3(0, e, 0), 6.0));
  return (a - b) * 1.6;
}
// campo de deriva analítico e barato (as partículas de transição são dezenas de milhares)
vec3 swirl(vec3 p) {
  return vec3(sin(p.y * 1.7 + p.z * 0.9) + cos(p.z * 1.3 - p.y * 0.7), sin(p.z * 1.9 - p.x * 0.8) + cos(p.x * 1.1 + p.z * 0.6), sin(p.x * 1.5 + p.y * 0.8) + cos(p.y * 1.2 - p.x * 0.5)) * 0.5;
}
float easeQuint(float t) { return t < 0.5 ? 16.0 * t * t * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 5.0) / 2.0; }
`;

const VERT_MAIN = /* glsl */ `
uniform int uFrom, uTo;
uniform mat4 uMA, uMB;
uniform float uM, uSolA, uSolB;
uniform float uSeedA, uSeedB, uKA, uKB, uRA, uRB, uCloudA, uCloudB;
void main() {
  float seed = aRand.x;
  vec4 pa = fetchP(uFrom);  vec4 qa = fetchN(uFrom);
  vec4 pb = fetchP(uTo);    vec4 qb = fetchN(uTo);
  vec3 na = qa.xyz * 2.0 - 1.0, nb = qb.xyz * 2.0 - 1.0;
  vec3 wa = (uMA * vec4(pa.xyz, 1.0)).xyz;
  vec3 wb = (uMB * vec4(pb.xyz, 1.0)).xyz;
  vec3 nwa = normalize(mat3(uMA) * na);
  vec3 nwb = normalize(mat3(uMB) * nb);
  float motion = 1.0 - uReduced;

  // soltar: a partícula só existe onde a máscara da malha de origem já recuou
  float lv; float aIn;
  if (uCloudA > 0.5) { lv = 1.0; aIn = smoothstep(0.0, 0.18, uM); }
  else {
    float thrA = dzThr(pa.w, pa.xyz, uKA, uSeedA);
    float xA = uSolA * 1.25 - 0.12;
    lv = clamp((thrA - xA) / 0.22, 0.0, 1.0);
    aIn = smoothstep(0.0, 0.35, lv);
  }
  // alfa: só enquanto solta/voa/espera; some sob a malha que se solidifica (ou vira poeira na nuvem)
  float a = aIn;
  if (uCloudB > 0.5) a *= 1.0 - smoothstep(0.72, 1.0, uM);
  else {
    float thrB = dzThr(pb.w, pb.xyz, uKB, uSeedB);
    float xB = uSolB * 1.25 - 0.12;
    a *= 1.0 - smoothstep(0.0, 0.10, xB - thrB);
  }
  vA = a;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = 1.0;
  if (a < 0.01) return;

  // migrar / contornar / preencher: o destino chega por rank (contorno primeiro)
  float tEnd = (uCloudB > 0.5) ? 0.62 + 0.26 * aRand.w : mix(0.58, 0.80, smoothstep(0.0, 1.0, pb.w)) + (seed - 0.5) * 0.04;
  float tStart = 0.12 + 0.2 * seed;
  float qr = clamp((uM - tStart) / max(0.05, tEnd - tStart), 0.0, 1.0);
  float q = easeQuint(qr) * smoothstep(0.35, 1.0, lv);

  float lift = lv * (0.03 + 0.10 * seed) * uRA;
  vec3 cu = swirl(wa * (1.4 / max(uRA, 0.01)) + vec3(0.0, uTime * 0.5 * motion, seed * 9.0));
  vec3 p0 = wa + nwa * lift + cu * uRA * 0.16 * lv * motion;
  vec3 p3 = wb;
  vec3 d = p3 - p0;
  float dl = max(length(d), 1e-4);
  vec3 dir = d / dl;
  vec3 side = cross(dir, vec3(0.0, 0.0, 1.0));
  side = length(side) < 1e-3 ? vec3(1.0, 0.0, 0.0) : normalize(side);
  float sg = (aRand.z * 2.0 - 1.0);
  float zz = dl * 0.28 * (0.4 + aRand.y);
  vec3 c1 = p0 + d * 0.22 + side * dl * 0.20 * sg + vec3(0.0, 0.0, zz);
  vec3 c2 = p3 - d * 0.22 - side * dl * 0.20 * sg - vec3(0.0, 0.0, zz * 0.6);
  float iq = 1.0 - q;
  vec3 p = iq * iq * iq * p0 + 3.0 * iq * iq * q * c1 + 3.0 * iq * q * q * c2 + q * q * q * p3;
  p += cu * uRA * 0.05 * sin(3.14159265 * q) * motion;

  float cb = smoothstep(0.3, 0.7, q);
  vec3 base = mix(roleColor(qa.w * 4.0, pa.xyz), roleColor(qb.w * 4.0, pb.xyz), cb);
  vec3 N = normalize(mix(nwa, nwb, cb));
  vColor = shade(base, N, seed);
  vA = a;

  vec4 mv = viewMatrix * vec4(p, 1.0);
  mv.z += 0.004 * max(uRA, uRB);
  gl_Position = projectionMatrix * mv;
  float near = clamp(10.0 / max(-mv.z, 1.0), 0.8, 1.25);
  gl_PointSize = (1.2 + 0.8 * aRand.y) * uPx * near;
}
`;

const VERT_HOVER = /* glsl */ `
uniform int uHF;
uniform mat4 uMH;
uniform vec3 uHC;
uniform float uHR, uHS, uHAmp, uHSeed, uHK;
void main() {
  float seed = aRand.x;
  vec4 p4 = fetchP(uHF); vec4 q4 = fetchN(uHF);
  vec3 n = q4.xyz * 2.0 - 1.0;
  float d = distance(p4.xyz, uHC);
  float hn = dzNoiseS(p4.xyz * uHK * 1.7, uHSeed + 3.0);
  float hr = uHR * uHS * (0.75 + 0.5 * hn);
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = 1.0;
  vA = 0.0;
  if (d >= hr || uHS < 0.002) return;
  float k = 1.0 - d / hr;
  float motion = 1.0 - uReduced;
  vec3 cu = curl3(p4.xyz * uHK * 1.3 + vec3(0.0, uTime * 0.25 * motion, seed * 7.0));
  // 3 instâncias por amostra: cada fragmento vira um pequeno enxame (densidade legível na região)
  vec3 jit = vec3(dzHashS(vec3(seed * 91.0, float(gl_InstanceID), 1.0), 5.0), dzHashS(vec3(seed * 53.0, float(gl_InstanceID), 2.0), 6.0), dzHashS(vec3(seed * 37.0, float(gl_InstanceID), 3.0), 7.0)) - 0.5;
  vec3 lp = p4.xyz + jit * uHR * 0.16 * uHS * float(gl_InstanceID) + n * uHAmp * k * k * uHS * (0.6 + 0.8 * seed) * (1.0 + 0.35 * float(gl_InstanceID)) + cu * uHAmp * 0.22 * k * uHS * motion;
  vec3 wp = (uMH * vec4(lp, 1.0)).xyz;
  vec3 nw = normalize(mat3(uMH) * n);
  vColor = shade(roleColor(q4.w * 4.0, p4.xyz), nw, seed) * 1.12;
  vA = smoothstep(0.0, 0.2, uHS) * (1.0 - smoothstep(0.82, 1.0, d / hr));
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  mv.z += 0.004 * uHAmp * 4.0;
  gl_Position = projectionMatrix * mv;
  float near = clamp(10.0 / max(-mv.z, 1.0), 0.8, 1.25);
  gl_PointSize = (1.5 + 1.0 * aRand.y) * uPx * near;
}
`;

const FRAG = /* glsl */ `
varying vec3 vColor;
varying float vA;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  float a = (1.0 - smoothstep(0.7, 1.0, d)) * vA;
  if (a < 0.02) discard;
  gl_FragColor = vec4(vColor, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface HoverState {
  formation: FormationId;
  /** centro local da região */
  center: THREE.Vector3;
  radius: number;
  strength: number;
  amp: number;
}

export class Matter {
  readonly points: THREE.Points;
  readonly hoverPoints: THREE.Points;
  readonly count: number;
  readonly side: number;
  private posTex: THREE.DataTexture;
  private nrmTex: THREE.DataTexture;
  private posData: Float32Array;
  private nrmData: Uint8Array;
  private geo = new THREE.BufferGeometry();
  private hoverGeo: THREE.InstancedBufferGeometry;
  private mat: THREE.ShaderMaterial;
  private hoverMat: THREE.ShaderMaterial;
  private place = new Map<FormationId, Placement>();
  private shared: Record<string, { value: unknown }>;
  /** estatística do último update, para as medições */
  visibleFraction = 0;

  constructor(count: number, logoU: Pick<LogoUniforms, 'uGradP' | 'uStopC' | 'uStopO'>) {
    this.count = count;
    this.side = Math.ceil(Math.sqrt(count));
    const F = MATTER_FORMATIONS.length;
    const texels = this.side * this.side * F;
    this.posData = new Float32Array(texels * 4);
    this.nrmData = new Uint8Array(texels * 4);
    this.posTex = new THREE.DataTexture(this.posData, this.side, this.side * F, THREE.RGBAFormat, THREE.FloatType);
    this.nrmTex = new THREE.DataTexture(this.nrmData, this.side, this.side * F, THREE.RGBAFormat, THREE.UnsignedByteType);
    for (const t of [this.posTex, this.nrmTex]) {
      t.minFilter = t.magFilter = THREE.NearestFilter;
      t.generateMipmaps = false;
      t.needsUpdate = true;
    }
    const ref = new Float32Array(count * 3);
    const rand = new Float32Array(count * 4);
    const rng = mulberry32(77);
    for (let i = 0; i < count; i++) {
      ref.set([i % this.side, Math.floor(i / this.side), rng()], i * 3);
      rand.set([rng(), rng(), rng(), rng()], i * 4);
    }
    this.geo.setAttribute('position', new THREE.BufferAttribute(ref, 3));
    this.geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 4));

    this.shared = {
      uPos: { value: this.posTex },
      uNrm: { value: this.nrmTex },
      uSide: { value: this.side },
      uTime: { value: 0 },
      uPx: { value: 1 },
      uReduced: { value: 0 },
      uRole: { value: [0, 1, 2, 3, 4].map(() => new THREE.Color('#CF9AB0')) },
      uKeyDir: { value: new THREE.Vector3(-0.4, 0.5, 0.8) },
      uKeyColor: { value: new THREE.Color('#FFEDE3') },
      uFillColor: { value: new THREE.Color('#E88AA6') },
      uAmb: { value: 0.5 },
      uGradP: logoU.uGradP,
      uStopC: logoU.uStopC,
      uStopO: logoU.uStopO,
    };
    const mk = (vertex: string, extra: Record<string, { value: unknown }>) =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthTest: true,
        depthWrite: true,
        blending: THREE.NormalBlending,
        uniforms: { ...this.shared, ...extra },
        vertexShader: `${COMMON}\n${vertex}`,
        fragmentShader: FRAG,
      });
    const I = new THREE.Matrix4();
    this.mat = mk(VERT_MAIN, {
      uFrom: { value: 0 }, uTo: { value: 1 }, uMA: { value: I.clone() }, uMB: { value: I.clone() },
      uM: { value: 0 }, uSolA: { value: 1 }, uSolB: { value: 0 },
      uSeedA: { value: 0 }, uSeedB: { value: 0 }, uKA: { value: 1 }, uKB: { value: 1 }, uRA: { value: 1 }, uRB: { value: 1 },
      uCloudA: { value: 0 }, uCloudB: { value: 0 },
    });
    this.hoverMat = mk(VERT_HOVER, {
      uHF: { value: 1 }, uMH: { value: I.clone() }, uHC: { value: new THREE.Vector3() },
      uHR: { value: 0.3 }, uHS: { value: 0 }, uHAmp: { value: 0.2 }, uHSeed: { value: 0 }, uHK: { value: 2.4 },
    });
    this.points = new THREE.Points(this.geo, this.mat);
    const hg = new THREE.InstancedBufferGeometry();
    hg.setAttribute('position', this.geo.getAttribute('position'));
    hg.setAttribute('aRand', this.geo.getAttribute('aRand'));
    hg.instanceCount = 3;
    this.hoverGeo = hg;
    this.hoverPoints = new THREE.Points(hg, this.hoverMat);
    for (const p of [this.points, this.hoverPoints]) {
      p.frustumCulled = false;
      p.renderOrder = 2;
      p.visible = false;
    }
  }

  static layer(id: FormationId) {
    return MATTER_FORMATIONS.indexOf(id);
  }

  /** Grava as amostras de uma formação (a partícula i recebe a amostra i mod n). */
  setFormation(id: FormationId, set: SurfaceSet) {
    const f = Matter.layer(id);
    if (f < 0) return;
    const base = f * this.side * this.side;
    const n = set.count;
    for (let i = 0; i < this.count; i++) {
      const s = i % n;
      const o = (base + i) * 4;
      this.posData[o] = set.pos[s * 3];
      this.posData[o + 1] = set.pos[s * 3 + 1];
      this.posData[o + 2] = set.pos[s * 3 + 2];
      this.posData[o + 3] = set.rank[s];
      this.nrmData[o] = Math.round((set.nrm[s * 3] * 0.5 + 0.5) * 255);
      this.nrmData[o + 1] = Math.round((set.nrm[s * 3 + 1] * 0.5 + 0.5) * 255);
      this.nrmData[o + 2] = Math.round((set.nrm[s * 3 + 2] * 0.5 + 0.5) * 255);
      this.nrmData[o + 3] = Math.round((set.role[s] / 4) * 255);
    }
    this.posTex.needsUpdate = true;
    this.nrmTex.needsUpdate = true;
  }

  /** Atualiza a posição de uma formação (chamar a cada frame para as visíveis). */
  setPlacement(id: FormationId, p: Placement) {
    this.place.set(id, p);
  }

  setColors(c: SceneColors) {
    const r = this.shared.uRole.value as THREE.Color[];
    r[0].copy(c.object); r[1].copy(c.object2); r[2].copy(c.accentA); r[3].copy(c.accentB); r[4].set(0xffffff);
    (this.shared.uKeyColor.value as THREE.Color).copy(c.key);
    (this.shared.uFillColor.value as THREE.Color).copy(c.fill);
    // as partículas precisam parecer a malha sob a luz do tema: um pouco mais escuras no esquema escuro
    this.shared.uAmb.value = c.scheme === 'light' ? 0.62 : 0.5;
  }

  setLight(keyDirWorld: THREE.Vector3) {
    (this.shared.uKeyDir.value as THREE.Vector3).copy(keyDirWorld);
  }

  /** Atualiza o estado do estado contínuo `s`. Devolve a fração de partículas potencialmente visíveis (0..1). */
  update(s: number, time: number, px: number, reduced: boolean) {
    const u = this.mat.uniforms;
    this.shared.uTime.value = time;
    this.shared.uPx.value = px;
    this.shared.uReduced.value = reduced ? 1 : 0;
    const tr = transitionAt(s);
    const on = !tr.none && tr.m > 0.0008 && tr.m < 0.9992;
    this.points.visible = on;
    this.visibleFraction = on ? 1 : 0;
    if (!on) return;
    const a = this.place.get(tr.from), b = this.place.get(tr.to);
    if (!a || !b) { this.points.visible = false; return; }
    u.uFrom.value = Matter.layer(tr.from);
    u.uTo.value = Matter.layer(tr.to);
    u.uMA.value.copy(a.matrix);
    u.uMB.value.copy(b.matrix);
    u.uM.value = tr.m;
    u.uSolA.value = solidLeaving(tr.m);
    u.uSolB.value = solidArriving(tr.m);
    u.uSeedA.value = a.seed; u.uSeedB.value = b.seed;
    u.uKA.value = a.noiseK; u.uKB.value = b.noiseK;
    u.uRA.value = a.radius; u.uRB.value = b.radius;
    u.uCloudA.value = tr.from === 'cloud' ? 1 : 0;
    u.uCloudB.value = tr.to === 'cloud' ? 1 : 0;
  }

  /**
   * Réplica em CPU do alfa do shader (mesma máscara de revelação): quantas partículas estão visíveis (alfa ≥ 0,5)
   * em s. Serve para as verificações de densidade (pico de cada transição > 60% do tier).
   */
  visibleCount(s: number): number {
    const tr = transitionAt(s);
    if (tr.none || tr.m <= 0.0008 || tr.m >= 0.9992) return 0;
    const a = this.place.get(tr.from), b = this.place.get(tr.to);
    if (!a || !b) return 0;
    const fa = Matter.layer(tr.from), fb = Matter.layer(tr.to);
    const solA = solidLeaving(tr.m), solB = solidArriving(tr.m);
    const ss = (e0: number, e1: number, x: number) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
    const fract = (x: number) => x - Math.floor(x);
    const hash = (x: number, y: number, z: number, seed: number) => {
      let px = fract(x * 0.3183099 + 0.1 + seed), py = fract(y * 0.3183099 + 0.1 + seed), pz = fract(z * 0.3183099 + 0.1 + seed);
      px *= 17; py *= 17; pz *= 17;
      return fract(px * py * pz * (px + py + pz));
    };
    const noise = (x: number, y: number, z: number, seed: number) => {
      const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
      let fx = x - ix, fy = y - iy, fz = z - iz;
      fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
      const h = (dx: number, dy: number, dz: number) => hash(ix + dx, iy + dy, iz + dz, seed);
      const l = (u: number, v: number, t: number) => u + (v - u) * t;
      return l(l(l(h(0, 0, 0), h(1, 0, 0), fx), l(h(0, 1, 0), h(1, 1, 0), fx), fy), l(l(h(0, 0, 1), h(1, 0, 1), fx), l(h(0, 1, 1), h(1, 1, 1), fx), fy), fz);
    };
    const thr = (rank: number, x: number, y: number, z: number, k: number, seed: number) => {
      const n = noise(x * k, y * k, z * k, seed) * 0.6 + noise(x * k * 2.7, y * k * 2.7, z * k * 2.7, seed) * 0.4;
      return Math.min(1, Math.max(0, rank * 0.72 + n * 0.28));
    };
    const stride = this.side * this.side * 4;
    let count = 0;
    for (let i = 0; i < this.count; i++) {
      const oa = fa * stride + i * 4, ob = fb * stride + i * 4;
      let al: number;
      if (tr.from === 'cloud') al = ss(0, 0.18, tr.m);
      else {
        const t = thr(this.posData[oa + 3], this.posData[oa], this.posData[oa + 1], this.posData[oa + 2], a.noiseK, a.seed);
        al = ss(0, 0.35, Math.min(1, Math.max(0, (t - (solA * 1.25 - 0.12)) / 0.22)));
      }
      if (tr.to === 'cloud') al *= 1 - ss(0.72, 1, tr.m);
      else {
        const t = thr(this.posData[ob + 3], this.posData[ob], this.posData[ob + 1], this.posData[ob + 2], b.noiseK, b.seed);
        al *= 1 - ss(0, 0.1, solB * 1.25 - 0.12 - t);
      }
      if (al >= 0.5) count++;
    }
    return count;
  }

  /** Região de hover/pulso numa formação (strength 0 desliga). */
  setHover(h: HoverState | null) {
    const m = this.hoverMat;
    if (!h || h.strength < 0.002) {
      this.hoverPoints.visible = false;
      m.uniforms.uHS.value = 0;
      return;
    }
    const p = this.place.get(h.formation);
    if (!p) { this.hoverPoints.visible = false; return; }
    m.uniforms.uHF.value = Matter.layer(h.formation);
    m.uniforms.uMH.value.copy(p.matrix);
    m.uniforms.uHC.value.copy(h.center);
    m.uniforms.uHR.value = h.radius;
    m.uniforms.uHS.value = h.strength;
    m.uniforms.uHAmp.value = h.amp;
    m.uniforms.uHSeed.value = p.seed;
    m.uniforms.uHK.value = p.noiseK;
    this.hoverPoints.visible = true;
  }

  dispose() {
    this.geo.dispose();
    this.hoverGeo.dispose();
    this.mat.dispose();
    this.hoverMat.dispose();
    this.posTex.dispose();
    this.nrmTex.dispose();
  }
}

/** Nuvem larga em [-0.5, 0.5]³ como conjunto de amostras (a matriz da formação a escala para a viewport). */
export function cloudSet(count: number, seed = 31): SurfaceSet {
  const rng = mulberry32(seed);
  const pos = new Float32Array(count * 3), nrm = new Float32Array(count * 3), rank = new Float32Array(count), role = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = rng() - 0.5; pos[i * 3 + 1] = rng() - 0.5; pos[i * 3 + 2] = rng() - 0.5;
    const z = rng() * 2 - 1, a = rng() * Math.PI * 2, r = Math.sqrt(1 - z * z);
    nrm[i * 3] = Math.cos(a) * r; nrm[i * 3 + 1] = Math.sin(a) * r; nrm[i * 3 + 2] = z;
    rank[i] = rng();
    role[i] = rng() < 0.18 ? 2 + (rng() < 0.5 ? 0 : 1) : rng() < 0.5 ? 0 : 1;
  }
  return { count, pos, nrm, rank, role, min: new THREE.Vector3(-0.5, -0.5, -0.5), max: new THREE.Vector3(0.5, 0.5, 0.5), radius: 0.9, edgeShare: 0, edgeAngle: 0 };
}
