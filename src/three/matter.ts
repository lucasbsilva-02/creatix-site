import * as THREE from 'three';
import { DZ_NOISE_GLSL } from './dissolve';
import type { SceneColors } from './lighting';
import { LOGO_K, SYM_CX, SYM_CY, type LogoUniforms } from './logo3d';
import { mulberry32, orderByHeight, type SurfaceSet } from './sampling';
import { BUILD, frontArriving, frontLeaving, FRONT_FULL, transitionAt, type FormationId } from './scrollState';

/**
 * Matéria v5 (PLAN-v5 §4): um THREE.Points global com um modelo por partícula.
 *
 * Cada partícula i guarda, por formação, uma amostra de superfície (posição local, normal, papel de cor). Numa
 * transição ela tem: origem (amostra em A, ou o reservatório abaixo da viewport), destino (amostra em B, ou o
 * reservatório), uma trajetória (bezier cúbica que SAI de A pela normal e CHEGA em B pela normal, vinda de fora, com
 * uma curvatura comum a todas = fluxo coeso, e um funil que aperta o fluxo no meio do voo), um tempo de chegada
 * (t = h·0,85 + jitter·0,15, com h a altura normalizada em y de mundo) e um estado: formando (voando), formada (a
 * malha a cobre por uma frente ascendente), dispersando (a frente desce e solta as partículas por camadas).
 * Tudo é função analítica de `s` (sem integração, sem ruído que inverta a direção): rolar para trás é exatamente o
 * caminho inverso. Nos platôs e na seção 2 não há partícula alguma (alfa 0 e `visible = false`).
 */

/** Combinações de quantidade × tamanho comparadas no estudo de parâmetros (PLAN-v5 §4). */
export const MATTER_COMBOS = {
  A: { count: 90000, px: 1.5 },
  B: { count: 40000, px: 2.4 },
  C: { count: 22000, px: 3.2 },
  D: { count: 12000, px: 4.2 },
} as const;
export type ComboId = keyof typeof MATTER_COMBOS;

/** Escolha final por tier (ver o estudo no relatório da trilha M). */
export const MATTER_COUNT = { high: 40000, mobile: 22000, low: 12000 } as const;
/** Tamanho do disco em px CSS (o DPR entra no shader). */
export const MATTER_PX = { high: 2.4, mobile: 3.2, low: 4.2 } as const;

/** Camadas de textura: só objetos com amostras (o reservatório é procedural). */
export const MATTER_FORMATIONS: FormationId[] = ['logo', 'software', 'ia', 'sites', 'produtos', 'processo', 'modelos'];
/** Paridade da ordenação por altura ao longo da cadeia (alterna: a esteira não se cruza). */
const ORDER_DIR: Partial<Record<FormationId, 1 | -1>> = { logo: 1, software: -1, ia: 1, sites: -1, produtos: 1, processo: -1, modelos: 1 };

export interface Placement {
  matrix: THREE.Matrix4;
  /** raio em unidades de mundo */
  radius: number;
  /** centro do objeto em mundo */
  center: THREE.Vector3;
  /** y de mundo da base e do topo (eixo vertical de tela) */
  y0: number;
  y1: number;
  /** semente e frequência do ruído (as do material da malha) */
  seed?: number;
  noiseK?: number;
}

const COMMON = /* glsl */ `
uniform sampler2D uPos;
uniform sampler2D uNrm;
uniform float uSide;
uniform float uTime, uPx, uReduced, uSize;
uniform vec3 uRole[4];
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
// cor do papel do material; papel 4 = logo (gradiente oficial). Sem papel branco.
vec3 roleColor(float role, vec3 lp) {
  if (role > 3.5) return srgbToLin(logoSrgb(vec2(lp.x / ${LOGO_K.toFixed(8)} + ${SYM_CX.toFixed(4)}, -lp.y / ${LOGO_K.toFixed(8)} + ${SYM_CY.toFixed(4)})));
  int r = int(clamp(role + 0.5, 0.0, 3.0));
  return uRole[r];
}
// lambert pela normal da amostra (com envoltura leve) + ambiente do tema
vec3 shade(vec3 base, vec3 N, float seed) {
  float ndl = dot(N, normalize(uKeyDir));
  float wrap = clamp(ndl * 0.6 + 0.4, 0.0, 1.0);
  float amb = uAmb * (0.9 + 0.2 * seed);
  return base * (amb * uFillColor + uKeyColor * wrap * 1.05);
}
`;

const VERT_MAIN = /* glsl */ `
uniform int uFrom, uTo;
uniform mat4 uMA, uMB;
uniform float uM, uFlight, uBendSign, uEdgeK, uCamZ;
uniform vec2 uWinA, uWinB, uYA, uYB, uRad;
uniform float uFrontA, uFrontB;
uniform vec3 uCA, uCB;
uniform vec4 uRes;

const float BAND = ${BUILD.band.toFixed(4)};
const float RISE = ${BUILD.rise.toFixed(4)};
const float JIT = ${BUILD.jitter.toFixed(4)};
const float FF = ${FRONT_FULL.toFixed(4)};

vec3 bez(vec3 a, vec3 b, vec3 c, vec3 d, float t) {
  float u = 1.0 - t;
  return u * u * u * a + 3.0 * u * u * t * b + 3.0 * u * t * t * c + t * t * t * d;
}
// desacelera no fim (easeOutCubic) e solta suave na saída
float flowEase(float q) { return mix(q * q * (3.0 - 2.0 * q), 1.0 - pow(1.0 - q, 3.0), 0.7); }

void main() {
  bool aObj = uFrom >= 0, bObj = uTo >= 0;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = 1.0;
  vA = 0.0;

  vec4 pa4 = fetchP(max(uFrom, 0)); vec4 qa4 = fetchN(max(uFrom, 0));
  vec4 pb4 = fetchP(max(uTo, 0));   vec4 qb4 = fetchN(max(uTo, 0));
  // reservatório: logo abaixo da borda inferior da viewport, na profundidade própria da partícula
  float zs = uRes.z + (aRand.z - 0.5) * 2.0;
  vec3 slot = vec3(uRes.x + (aRand.x * 2.0 - 1.0) * uRes.w, -(uEdgeK * (uCamZ - zs) + 0.55 + aRand.w * 1.1), zs);
  vec3 wa = aObj ? (uMA * vec4(pa4.xyz, 1.0)).xyz : slot;
  vec3 wb = bObj ? (uMB * vec4(pb4.xyz, 1.0)).xyz : slot;
  vec3 nwa = aObj ? normalize(mat3(uMA) * (qa4.xyz * 2.0 - 1.0)) : vec3(0.0, 1.0, 0.0);
  vec3 nwb = bObj ? normalize(mat3(uMB) * (qb4.xyz * 2.0 - 1.0)) : vec3(0.0, 1.0, 0.0);

  // alturas normalizadas (eixo vertical de tela) e tempos de saída/chegada
  float hA = aObj ? clamp((wa.y - uYA.x) * uYA.y, 0.0, 1.0) : 0.0;
  float hB = bObj ? clamp((wb.y - uYB.x) * uYB.y, 0.0, 1.0) : 0.0;
  float tA = (1.0 - hA / FF) * RISE + aRand.x * JIT;
  float tB = hB / FF * RISE + aRand.y * JIT;
  float fl = uFlight * (0.9 + 0.2 * aRand.w);
  float dep = 0.0, arr = 0.0;
  float tFree = aObj ? mix(uWinA.x, uWinA.y, tA) : 0.0;
  if (bObj) arr = mix(uWinB.x, uWinB.y, tB);
  // sai quando a malha de A já recuou (fantasma de partículas) e a tempo de chegar em B no seu momento
  dep = aObj ? (bObj ? max(arr - fl, tFree) : tFree) : arr - fl;
  if (!bObj) arr = dep + fl;
  float q = clamp((uM - dep) / max(arr - dep, 1e-3), 0.0, 1.0);

  // estado: formando (voo) / formada (a malha a cobre) / dispersando (a malha de A recua de cima para baixo)
  float a = 1.0;
  if (aObj) a *= smoothstep(uFrontA - BAND, uFrontA, hA);
  if (bObj) a *= smoothstep(uFrontB - BAND, uFrontB, hB);
  if (!aObj && q <= 0.0) a = 0.0;
  if (!bObj && q >= 1.0) a = 0.0;
  if (a < 0.01) return;

  // espinha do fluxo: de A a B, com uma curvatura comum (todas as partículas dobram para o mesmo lado)
  vec3 d = uCB - uCA;
  float dl = max(length(d), 1e-3);
  vec3 dir = d / dl;
  vec3 side = cross(dir, vec3(0.0, 0.0, 1.0));
  side = length(side) < 1e-3 ? vec3(1.0, 0.0, 0.0) : normalize(side);
  vec3 bend = (side * 0.22 * uBendSign + vec3(0.0, 0.0, 0.08)) * dl;
  vec3 sA = uCA + dir * (aObj ? uRad.x * 0.9 : 0.0);
  vec3 sB = uCB - dir * (bObj ? uRad.y * 0.9 : 0.0);

  float e = flowEase(q);
  float lo = aObj ? uRad.x * (0.35 + 0.4 * aRand.z) : 1.2;
  float li = bObj ? uRad.y * (0.35 + 0.4 * aRand.w) : 1.2;
  // sai de A pela normal; chega em B pela normal, vindo de fora
  vec3 p0 = wa, p1 = wa + nwa * lo, p2 = wb + nwb * li, p3 = wb;
  float bw = sin(3.14159265 * e); bw *= bw;
  vec3 p = bez(p0, p1, p2, p3, e) + bend * bw * (0.7 + 0.6 * aRand.z);
  // funil: aperta o fluxo em torno da espinha no meio do voo (zero perto das superfícies)
  vec3 sp = mix(sA, sB, e) + bend * bw;
  float sq = 1.0 - 0.62 * smoothstep(0.2, 0.5, e) * (1.0 - smoothstep(0.62, 0.9, e));
  p = sp + (p - sp) * sq;

  float cb = smoothstep(0.3, 0.7, e);
  vec3 colA = aObj ? roleColor(qa4.w * 4.0, pa4.xyz) : roleColor(qb4.w * 4.0, pb4.xyz);
  vec3 colB = bObj ? roleColor(qb4.w * 4.0, pb4.xyz) : colA;
  vec3 nA = aObj ? nwa : nwb, nB = bObj ? nwb : nwa;
  vec3 N = normalize(mix(nA, nB, cb));
  vColor = shade(mix(colA, colB, cb), N, aRand.x);
  // faces viradas para longe da câmera ficam discretas (a forma lê pela face visível)
  a *= 0.4 + 0.6 * smoothstep(-0.3, 0.3, (viewMatrix * vec4(N, 0.0)).z);
  vA = a;

  vec4 mv = viewMatrix * vec4(p, 1.0);
  mv.z += 0.006 * max(uRad.x, uRad.y);
  gl_Position = projectionMatrix * mv;
  float near = clamp(10.0 / max(-mv.z, 1.0), 0.8, 1.25);
  gl_PointSize = uSize * uPx * (0.82 + 0.36 * aRand.y) * near;
}
`;

const VERT_HOVER = /* glsl */ `
uniform int uHF;
uniform mat4 uMH;
uniform vec3 uHC;
uniform float uHR, uHS, uHAmp, uHSeed, uHK;
void main() {
  float seed = aRand.x;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = 1.0;
  vA = 0.0;
  vec4 p4 = fetchP(uHF); vec4 q4 = fetchN(uHF);
  vec3 n = q4.xyz * 2.0 - 1.0;
  vec3 rel = p4.xyz - uHC;
  float d = length(rel);
  // borda orgânica da região (sem furo na malha: a malha fica inteira)
  float hr = uHR * (0.88 + 0.28 * dzNoiseS(p4.xyz * uHK * 1.7, uHSeed + 3.0));
  if (d >= hr || uHS < 0.002) return;
  float k = d / hr;
  float prof = exp(-(k / 0.55) * (k / 0.55)) * (1.0 - smoothstep(0.7, 1.0, k));
  float motion = 1.0 - uReduced;
  float S = uHS;
  // base tangente em torno da normal
  vec3 ref = abs(n.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 tu = normalize(cross(n, ref));
  vec3 tv = cross(n, tu);
  vec3 tang = rel - n * dot(rel, n);
  float tl = length(tang);
  vec3 radial = tl > 1e-5 ? tang / tl : vec3(0.0);
  // duas instâncias por amostra, com variação de profundidade
  float inst = float(gl_InstanceID);
  float depthVar = 0.5 + 0.55 * dzHashS(vec3(seed * 91.0, inst, 1.0), 5.0) + 0.45 * inst;
  float lift = uHAmp * S * prof * depthVar * (0.8 + 0.4 * seed);
  float spread = uHAmp * 0.30 * S * prof * (0.5 + seed);
  // movimento secundário lento: órbita pequena em torno da normal
  float ang = uTime * motion * (0.55 + 0.6 * aRand.z) + seed * 6.2831 + inst * 2.1;
  vec3 swirl = (tu * cos(ang) + tv * sin(ang)) * uHAmp * 0.16 * S * prof;
  vec3 lp = p4.xyz + n * lift + radial * spread + swirl;
  vec3 wp = (uMH * vec4(lp, 1.0)).xyz;
  vec3 nw = normalize(mat3(uMH) * n);
  vColor = shade(roleColor(q4.w * 4.0, p4.xyz), nw, seed) * 1.08;
  vA = smoothstep(0.0, 0.25, S) * (1.0 - smoothstep(0.78, 1.0, k));
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  mv.z += 0.006 * uHAmp * 3.0;
  gl_Position = projectionMatrix * mv;
  float near = clamp(10.0 / max(-mv.z, 1.0), 0.8, 1.25);
  gl_PointSize = uSize * uPx * (0.9 + 0.4 * aRand.y) * near;
}
`;

// disco suave com borda definida
const FRAG = /* glsl */ `
varying vec3 vColor;
varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = (1.0 - smoothstep(0.6, 1.0, d)) * vA;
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

export interface MatterOptions {
  count: number;
  /** diâmetro do disco em px CSS */
  px: number;
  /** campo de visão vertical (graus) e distância da câmera: definem a borda inferior da viewport */
  fov?: number;
  camZ?: number;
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
  private ready = new Set<FormationId>();
  private shared: Record<string, { value: unknown }>;
  private edgeK: number;
  private camZ: number;
  /** estatística do último update, para as medições */
  visibleFraction = 0;

  constructor(count: number | MatterOptions, logoU: Pick<LogoUniforms, 'uGradP' | 'uStopC' | 'uStopO'>) {
    const o: MatterOptions = typeof count === 'number' ? { count, px: 2.4 } : count;
    this.count = o.count;
    this.edgeK = Math.tan(((o.fov ?? 35) * Math.PI) / 360);
    this.camZ = o.camZ ?? 10;
    this.side = Math.ceil(Math.sqrt(o.count));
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
    const ref = new Float32Array(o.count * 3);
    const rand = new Float32Array(o.count * 4);
    const rng = mulberry32(77);
    for (let i = 0; i < o.count; i++) {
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
      uSize: { value: o.px },
      uReduced: { value: 0 },
      uRole: { value: [0, 1, 2, 3].map(() => new THREE.Color('#CF9AB0')) },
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
      uM: { value: 0 }, uFlight: { value: BUILD.flightRes }, uBendSign: { value: 1 },
      uEdgeK: { value: this.edgeK }, uCamZ: { value: this.camZ },
      uWinA: { value: new THREE.Vector2() }, uWinB: { value: new THREE.Vector2() },
      uYA: { value: new THREE.Vector2(0, 1) }, uYB: { value: new THREE.Vector2(0, 1) }, uRad: { value: new THREE.Vector2(1, 1) },
      uFrontA: { value: FRONT_FULL }, uFrontB: { value: 0 },
      uCA: { value: new THREE.Vector3() }, uCB: { value: new THREE.Vector3() }, uRes: { value: new THREE.Vector4(0, 0, 0.5, 1) },
    });
    this.hoverMat = mk(VERT_HOVER, {
      uHF: { value: 1 }, uMH: { value: I.clone() }, uHC: { value: new THREE.Vector3() },
      uHR: { value: 0.3 }, uHS: { value: 0 }, uHAmp: { value: 0.2 }, uHSeed: { value: 0 }, uHK: { value: 2.4 },
    });
    this.points = new THREE.Points(this.geo, this.mat);
    const hg = new THREE.InstancedBufferGeometry();
    hg.setAttribute('position', this.geo.getAttribute('position'));
    hg.setAttribute('aRand', this.geo.getAttribute('aRand'));
    hg.instanceCount = 2;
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

  /** Há amostras gravadas para esta formação? (o reservatório 'cloud' é sempre "pronto") */
  hasFormation(id: FormationId) {
    return id === 'cloud' || this.ready.has(id);
  }

  /**
   * Grava as amostras de uma formação ordenadas pela altura no eixo `up` (espaço local); a paridade da ordem alterna
   * ao longo da cadeia de objetos. A partícula i recebe a amostra i mod n.
   */
  setFormation(id: FormationId, set: SurfaceSet, up: THREE.Vector3 = new THREE.Vector3(0, 1, 0)) {
    const f = Matter.layer(id);
    if (f < 0 || set.count <= 0) return;
    const sorted = orderByHeight(set, up, ORDER_DIR[id] ?? 1, 11 + f).set;
    const base = f * this.side * this.side;
    const n = sorted.count;
    for (let i = 0; i < this.count; i++) {
      const s = Math.min(n - 1, Math.floor((i * n) / this.count));
      const o = (base + i) * 4;
      this.posData[o] = sorted.pos[s * 3];
      this.posData[o + 1] = sorted.pos[s * 3 + 1];
      this.posData[o + 2] = sorted.pos[s * 3 + 2];
      this.posData[o + 3] = sorted.rank[s];
      this.nrmData[o] = Math.round((sorted.nrm[s * 3] * 0.5 + 0.5) * 255);
      this.nrmData[o + 1] = Math.round((sorted.nrm[s * 3 + 1] * 0.5 + 0.5) * 255);
      this.nrmData[o + 2] = Math.round((sorted.nrm[s * 3 + 2] * 0.5 + 0.5) * 255);
      this.nrmData[o + 3] = Math.round((sorted.role[s] / 4) * 255);
    }
    this.posTex.needsUpdate = true;
    this.nrmTex.needsUpdate = true;
    this.ready.add(id);
  }

  /** Atualiza a posição de uma formação (chamar a cada frame para as visíveis). */
  setPlacement(id: FormationId, p: Placement) {
    this.place.set(id, p);
  }

  setColors(c: SceneColors) {
    const r = this.shared.uRole.value as THREE.Color[];
    r[0].copy(c.object); r[1].copy(c.object2); r[2].copy(c.accentA); r[3].copy(c.accentB);
    (this.shared.uKeyColor.value as THREE.Color).copy(c.key);
    (this.shared.uFillColor.value as THREE.Color).copy(c.fill);
    // as partículas precisam parecer a malha sob a luz do tema: um pouco mais escuras no esquema escuro
    this.shared.uAmb.value = c.scheme === 'light' ? 0.62 : 0.5;
  }

  setLight(keyDirWorld: THREE.Vector3) {
    (this.shared.uKeyDir.value as THREE.Vector3).copy(keyDirWorld);
  }

  setSize(px: number) {
    this.shared.uSize.value = px;
  }

  /** O que a transição de `s` precisa e se está pronto (objetos sem amostras entram sem partículas). */
  private plan(s: number) {
    const tr = transitionAt(s);
    const on = !tr.none && tr.m > 0.0008 && tr.m < 0.9992;
    if (!on) return null;
    const aObj = tr.from !== 'cloud', bObj = tr.to !== 'cloud';
    if ((aObj && !this.ready.has(tr.from)) || (bObj && !this.ready.has(tr.to))) return null;
    const a = aObj ? this.place.get(tr.from) : undefined, b = bObj ? this.place.get(tr.to) : undefined;
    if ((aObj && !a) || (bObj && !b)) return null;
    return { tr, a, b, aObj, bObj };
  }

  /** Atualiza o estado contínuo `s` (sem estado interno além do relógio). */
  update(s: number, time: number, px: number, reduced: boolean) {
    const u = this.mat.uniforms;
    this.shared.uTime.value = time;
    this.shared.uPx.value = px;
    this.shared.uReduced.value = reduced ? 1 : 0;
    const pl = this.plan(s);
    this.points.visible = !!pl;
    this.visibleFraction = pl ? 1 : 0;
    if (!pl) return;
    const { tr, a, b, aObj, bObj } = pl;
    const m = tr.m;
    u.uFrom.value = aObj ? Matter.layer(tr.from) : -1;
    u.uTo.value = bObj ? Matter.layer(tr.to) : -1;
    u.uM.value = m;
    u.uFlight.value = aObj && bObj ? BUILD.flightObj : BUILD.flightRes;
    u.uWinA.value.set(tr.plan.leave[0], tr.plan.leave[1]);
    u.uWinB.value.set(tr.plan.arrive[0], tr.plan.arrive[1]);
    u.uFrontA.value = aObj ? frontLeaving(m, tr.plan.leave) : FRONT_FULL;
    u.uFrontB.value = bObj ? frontArriving(m, tr.plan.arrive) : 0;
    if (a) { u.uMA.value.copy(a.matrix); u.uYA.value.set(a.y0, 1 / Math.max(1e-4, a.y1 - a.y0)); }
    if (b) { u.uMB.value.copy(b.matrix); u.uYB.value.set(b.y0, 1 / Math.max(1e-4, b.y1 - b.y0)); }
    u.uRad.value.set(a?.radius ?? 1, b?.radius ?? 1);
    // reservatório: abaixo da viewport, na coluna do objeto que está na outra ponta
    const obj = (a ?? b)!;
    const resY = -(this.edgeK * (this.camZ - 0.5) + 1.4);
    u.uRes.value.set(obj.center.x, resY, 0.5, obj.radius * 0.5);
    u.uCA.value.copy(a ? a.center : new THREE.Vector3(obj.center.x, resY, 0.5));
    u.uCB.value.copy(b ? b.center : new THREE.Vector3(obj.center.x, resY, 0.5));
    u.uBendSign.value = tr.index % 2 === 0 ? 1 : -1;
  }

  /**
   * Réplica em CPU do alfa do shader: quantas partículas estão visíveis (alfa ≥ 0,5) em `s`. Serve para as medições
   * (seção 2 = 0; pico de cada transição).
   */
  visibleCount(s: number): number {
    const pl = this.plan(s);
    if (!pl) return 0;
    const { tr, a, b, aObj, bObj } = pl;
    const m = tr.m;
    const ss = (e0: number, e1: number, x: number) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
    const fa = aObj ? frontLeaving(m, tr.plan.leave) : FRONT_FULL;
    const fb = bObj ? frontArriving(m, tr.plan.arrive) : 0;
    const rand = (this.geo.getAttribute('aRand') as THREE.BufferAttribute).array as Float32Array;
    const stride = this.side * this.side * 4;
    const e = new THREE.Vector3();
    const hOf = (layer: number, i: number, M: THREE.Matrix4, y0: number, y1: number) => {
      const o = layer * stride + i * 4;
      e.set(this.posData[o], this.posData[o + 1], this.posData[o + 2]).applyMatrix4(M);
      return Math.min(1, Math.max(0, (e.y - y0) / Math.max(1e-4, y1 - y0)));
    };
    const la = aObj ? Matter.layer(tr.from) : 0, lb = bObj ? Matter.layer(tr.to) : 0;
    let count = 0;
    for (let i = 0; i < this.count; i++) {
      const r0 = rand[i * 4], r1 = rand[i * 4 + 1], r3 = rand[i * 4 + 3];
      const hA = aObj ? hOf(la, i, a!.matrix, a!.y0, a!.y1) : 0;
      const hB = bObj ? hOf(lb, i, b!.matrix, b!.y0, b!.y1) : 0;
      const tA = (1 - hA / FRONT_FULL) * BUILD.rise + r0 * BUILD.jitter;
      const tB = (hB / FRONT_FULL) * BUILD.rise + r1 * BUILD.jitter;
      const fl = (aObj && bObj ? BUILD.flightObj : BUILD.flightRes) * (0.9 + 0.2 * r3);
      let dep = 0, arr = 0;
      const tFree = aObj ? tr.plan.leave[0] + (tr.plan.leave[1] - tr.plan.leave[0]) * tA : 0;
      if (bObj) arr = tr.plan.arrive[0] + (tr.plan.arrive[1] - tr.plan.arrive[0]) * tB;
      dep = aObj ? (bObj ? Math.max(arr - fl, tFree) : tFree) : arr - fl;
      if (!bObj) arr = dep + fl;
      const q = Math.min(1, Math.max(0, (m - dep) / Math.max(arr - dep, 1e-3)));
      let al = 1;
      if (aObj) al *= ss(fa - BUILD.band, fa, hA);
      if (bObj) al *= ss(fb - BUILD.band, fb, hB);
      if (!aObj && q <= 0) al = 0;
      if (!bObj && q >= 1) al = 0;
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
    if (!p || !this.ready.has(h.formation)) { this.hoverPoints.visible = false; return; }
    m.uniforms.uHF.value = Matter.layer(h.formation);
    m.uniforms.uMH.value.copy(p.matrix);
    m.uniforms.uHC.value.copy(h.center);
    m.uniforms.uHR.value = h.radius;
    m.uniforms.uHS.value = h.strength;
    m.uniforms.uHAmp.value = h.amp;
    m.uniforms.uHSeed.value = p.seed ?? 0;
    m.uniforms.uHK.value = p.noiseK ?? 2.4;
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
