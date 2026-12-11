import * as THREE from 'three';
import { DZ_NOISE_GLSL } from './dissolve';
import type { SceneColors } from './lighting';
import { LOGO_K, SYM_CX, SYM_CY, type LogoUniforms } from './logo3d';
import { mulberry32, orderByHeight, type SurfaceSet } from './sampling';
import { BUILD, formTime, fragTime, FRONT_FULL, type FormationId } from './scrollState';

/**
 * Matéria v6 (PLAN-v6 §3): UM conjunto de partículas por objeto (THREE.Points com um modelo por partícula; só os
 * conjuntos ativos são desenhados).
 *
 * Cada partícula i guarda, por objeto, uma amostra de superfície (posição local, normal, papel de cor). Tudo é função
 * analítica de (pForm, pFrag, hover) do objeto, sem integração nem ruído que inverta a direção:
 *   - formação: a partícula parte de um ponto de origem FORA da geometria (normal + radial + viés para baixo, ≈ 0,6–1,0 R),
 *     chega pela própria normal por uma bezier, na ordem de baixo para cima (t = h·0,85 + jitter·0,15); a malha é revelada
 *     por uma frente ascendente logo atrás (mesma altura de mundo no shader da malha);
 *   - fragmentação: a frente desce e as partículas deixam a superfície pela normal com expansão radial e perdem alfa
 *     no fim do voo; como são calculadas no espaço local e multiplicadas pela matriz do objeto, acompanham o objeto;
 *   - hover: as partículas ficam nas posições da superfície onde a malha já sumiu (dissolução global, mesmo campo `k`)
 *     e se expandem: normal ≈ 0,22 R + radial ≈ 0,12 R + profundidade + movimento secundário lento.
 * Nos platôs (objeto inteiro), na seção 2 e fora da tela não há partícula alguma (`visible = false`).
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
export const MATTER_FORMATIONS: FormationId[] = ['software', 'ia', 'sites', 'produtos', 'processo', 'modelos'];
/** Paridade da ordenação por altura ao longo da cadeia (alterna: a esteira não se cruza). */
const ORDER_DIR: Partial<Record<FormationId, 1 | -1>> = { software: -1, ia: 1, sites: -1, produtos: 1, processo: -1, modelos: 1 };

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

const VERT_OBJ = /* glsl */ `
uniform int uF;
uniform mat4 uM;
uniform float uTf, uTg, uFront, uHS, uMode;
uniform vec2 uY;
uniform float uR, uRW, uSeed, uK;
uniform vec3 uCL, uUp;

const float BAND = ${BUILD.band.toFixed(4)};
const float RISE = ${BUILD.rise.toFixed(4)};
const float JIT = ${BUILD.jitter.toFixed(4)};
const float FLT = ${BUILD.flight.toFixed(4)};
const float FF = ${FRONT_FULL.toFixed(4)};

vec3 bez(vec3 a, vec3 b, vec3 c, vec3 d, float t) {
  float u = 1.0 - t;
  return u * u * u * a + 3.0 * u * u * t * b + 3.0 * u * t * t * c + t * t * t * d;
}
// desacelera no fim (easeOutCubic) e solta suave na saída
float flowEase(float q) { return mix(q * q * (3.0 - 2.0 * q), 1.0 - pow(1.0 - q, 3.0), 0.7); }

void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = 1.0;
  vA = 0.0;

  vec4 p4 = fetchP(uF); vec4 q4 = fetchN(uF);
  vec3 lp0 = p4.xyz;
  vec3 n = normalize(q4.xyz * 2.0 - 1.0);
  vec3 ws = (uM * vec4(lp0, 1.0)).xyz;
  float h = clamp((ws.y - uY.x) * uY.y, 0.0, 1.0);
  vec3 rel = lp0 - uCL;
  float rl = length(rel);
  vec3 rd = rl > 1e-4 ? rel / rl : n;
  float a = 1.0;
  vec3 lp = lp0;
  vec3 depthW = vec3(0.0);
  float fl = FLT * (0.9 + 0.2 * aRand.w);

  if (uHS > 0.002) {
    // hover: o objeto inteiro vira partículas onde a malha global já sumiu
    float k = dzHoverK(lp0, uK, uSeed, h);
    float thr = dzHoverThr(uHS);
    a = smoothstep(thr - 0.09, thr, k);
    if (a < 0.01) return;
    float sp = clamp(uHS * 1.2 - 0.2 * (1.0 - k), 0.0, 1.0);
    vec3 ref = abs(n.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 tu = normalize(cross(n, ref));
    vec3 tv = cross(n, tu);
    float dv = 0.55 + 0.9 * dzHashS(vec3(aRand.x * 91.0, aRand.z * 53.0, 1.0), 5.0);
    float ang = uTime * (1.0 - uReduced) * (0.45 + 0.5 * aRand.z) + aRand.x * 6.2831;
    vec3 swirl = (tu * cos(ang) + tv * sin(ang)) * uR * 0.05 * sp;
    lp = lp0 + n * (0.22 * uR * sp * dv) + rd * (0.12 * uR * sp * (0.5 + aRand.y)) + swirl;
    depthW = vec3(0.0, 0.0, uRW * 0.12 * sp * (aRand.w * 2.0 - 0.6));
  } else if (uMode < 0.5) {
    // formação: origem fora da geometria, chega pela normal
    float tB = h / FF * RISE + aRand.y * JIT;
    float q = clamp((uTf - (tB - fl)) / fl, 0.0, 1.0);
    a *= smoothstep(uFront - BAND, uFront, h);
    if (q <= 0.0 || a < 0.01) return;
    float e = flowEase(q);
    vec3 side = normalize(cross(rd, uUp) + vec3(1e-4));
    vec3 o = lp0 + n * uR * (0.6 + 0.4 * aRand.z) + rd * uR * 0.35 * (0.4 + aRand.x) - uUp * uR * (0.25 + 0.3 * aRand.w);
    vec3 p2 = lp0 + n * uR * (0.3 + 0.4 * aRand.w);
    vec3 p1 = mix(o, p2, 0.35) + side * uR * 0.5 * (aRand.x - 0.5);
    lp = bez(o, p1, p2, lp0, e);
  } else {
    // fragmentação: a frente desce e as partículas deixam a superfície pela normal, com expansão radial
    float t0 = (1.0 - h / FF) * RISE + aRand.x * JIT;
    float q = clamp((uTg - t0) / fl, 0.0, 1.0);
    a *= smoothstep(uFront - BAND, uFront, h);
    if (a < 0.01) return;
    float e = flowEase(q);
    float lo = uR * (0.35 + 0.4 * aRand.z);
    vec3 p1 = lp0 + n * lo;
    vec3 p2 = lp0 + n * lo * 1.8 + rd * uR * 0.35 * (0.5 + aRand.x);
    vec3 p3 = lp0 + n * uR * (0.7 + 0.5 * aRand.w) + rd * uR * (0.45 + 0.4 * aRand.y) + uUp * uR * 0.1;
    lp = bez(lp0, p1, p2, p3, e);
    a *= 1.0 - smoothstep(0.5, 1.0, q);
    if (a < 0.01) return;
  }

  vec3 Nw = normalize(mat3(uM) * n);
  vColor = shade(roleColor(q4.w * 4.0, lp0), Nw, aRand.x);
  // faces viradas para longe da câmera ficam discretas (a forma lê pela face visível)
  a *= 0.4 + 0.6 * smoothstep(-0.3, 0.3, (viewMatrix * vec4(Nw, 0.0)).z);
  vA = a;

  vec3 wp = (uM * vec4(lp, 1.0)).xyz + depthW;
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  mv.z += 0.006 * uRW;
  gl_Position = projectionMatrix * mv;
  float near = clamp(10.0 / max(-mv.z, 1.0), 0.8, 1.25);
  gl_PointSize = uSize * uPx * (0.82 + 0.36 * aRand.y) * near;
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

/** O que a cena entrega por quadro para desenhar o conjunto de partículas de um objeto. */
export interface ObjectDraw {
  /** local do objeto → mundo */
  matrix: THREE.Matrix4;
  /** raio local (espaço do grupo) e em mundo */
  radius: number;
  radiusWorld: number;
  /** y de mundo da base e do topo (eixo vertical de tela): a altura h das frentes */
  y0: number;
  y1: number;
  /** semente e frequência do ruído (as do material da malha) */
  seed: number;
  noiseK: number;
  pForm: number;
  pFrag: number;
  /** frente de construção da malha (a mesma enviada ao material) */
  front: number;
  /** força do hover 0..1 (mesma `uDzHG` da malha) */
  hover: number;
}

export interface MatterOptions {
  count: number;
  /** diâmetro do disco em px CSS */
  px: number;
  /** campo de visão vertical (graus) e distância da câmera (compatibilidade) */
  fov?: number;
  camZ?: number;
}

interface LayerInfo {
  center: THREE.Vector3;
  up: THREE.Vector3;
}

export class Matter {
  readonly group = new THREE.Group();
  readonly count: number;
  readonly side: number;
  private posTex: THREE.DataTexture;
  private nrmTex: THREE.DataTexture;
  private posData: Float32Array;
  private nrmData: Uint8Array;
  private geo = new THREE.BufferGeometry();
  private sets = new Map<FormationId, { points: THREE.Points; mat: THREE.ShaderMaterial }>();
  private info = new Map<FormationId, LayerInfo>();
  private ready = new Set<FormationId>();
  private shared: Record<string, { value: unknown }>;
  /** conjuntos desenhados no último quadro */
  active = 0;

  constructor(count: number | MatterOptions, logoU: Pick<LogoUniforms, 'uGradP' | 'uStopC' | 'uStopO'>) {
    const o: MatterOptions = typeof count === 'number' ? { count, px: 2.4 } : count;
    this.count = o.count;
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
    for (const id of MATTER_FORMATIONS) {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthTest: true,
        depthWrite: true,
        blending: THREE.NormalBlending,
        uniforms: {
          ...this.shared,
          uF: { value: Matter.layer(id) }, uM: { value: new THREE.Matrix4() },
          uTf: { value: 0 }, uTg: { value: 0 }, uFront: { value: FRONT_FULL }, uHS: { value: 0 }, uMode: { value: 0 },
          uY: { value: new THREE.Vector2(0, 1) }, uR: { value: 1 }, uRW: { value: 1 }, uSeed: { value: 0 }, uK: { value: 2.4 },
          uCL: { value: new THREE.Vector3() }, uUp: { value: new THREE.Vector3(0, 1, 0) },
        },
        vertexShader: `${COMMON}\n${VERT_OBJ}`,
        fragmentShader: FRAG,
      });
      const points = new THREE.Points(this.geo, mat);
      points.frustumCulled = false;
      points.renderOrder = 2;
      points.visible = false;
      points.name = `matter-${id}`;
      this.group.add(points);
      this.sets.set(id, { points, mat });
    }
    this.group.visible = false;
  }

  static layer(id: FormationId) {
    return MATTER_FORMATIONS.indexOf(id);
  }

  /** Há amostras gravadas para esta formação? (o reservatório 'cloud' é sempre "pronto") */
  hasFormation(id: FormationId) {
    return id === 'cloud' || this.ready.has(id);
  }

  /**
   * Grava as amostras de um objeto ordenadas pela altura no eixo `up` (espaço local). A partícula i recebe a amostra
   * i mod n. Guarda o centro local e o `up` (origem das partículas de formação e direção radial).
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
    this.info.set(id, { center: set.min.clone().add(set.max).multiplyScalar(0.5), up: up.clone().normalize() });
    this.ready.add(id);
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

  /** Relógio e densidade de pixels (comuns a todos os conjuntos); chamar uma vez por quadro, antes dos `setObject`. */
  beginFrame(time: number, px: number, reduced: boolean) {
    this.shared.uTime.value = time;
    this.shared.uPx.value = px;
    this.shared.uReduced.value = reduced ? 1 : 0;
    this.active = 0;
  }

  /** O conjunto do objeto está ativo (parcialmente formado/desfeito ou em hover)? */
  static isActive(d: Pick<ObjectDraw, 'pForm' | 'pFrag' | 'hover'>) {
    return d.hover > 0.002 || (d.pForm > 0 && d.pForm < 1) || (d.pFrag > 0 && d.pFrag < 1);
  }

  /** Posiciona e liga (ou desliga, com `null`) o conjunto de partículas de um objeto. Sem amostras, não desenha. */
  setObject(id: FormationId, d: ObjectDraw | null) {
    const set = this.sets.get(id);
    if (!set) return;
    const inf = this.info.get(id);
    if (!d || !inf || !this.ready.has(id) || !Matter.isActive(d)) {
      set.points.visible = false;
      return;
    }
    const u = set.mat.uniforms;
    u.uM.value.copy(d.matrix);
    u.uY.value.set(d.y0, 1 / Math.max(1e-4, d.y1 - d.y0));
    u.uR.value = d.radius;
    u.uRW.value = d.radiusWorld;
    u.uSeed.value = d.seed;
    u.uK.value = d.noiseK;
    u.uCL.value.copy(inf.center);
    u.uUp.value.copy(inf.up);
    u.uFront.value = d.front;
    u.uHS.value = d.hover;
    const frag = d.pFrag > 0;
    u.uMode.value = frag ? 1 : 0;
    u.uTf.value = formTime(d.pForm);
    u.uTg.value = fragTime(d.pFrag);
    set.points.visible = true;
    this.active++;
  }

  activeIds() {
    const out: string[] = [];
    for (const [id, set] of this.sets) if (set.points.visible) out.push(id);
    return out;
  }

  /** Conjuntos desenhados: some a seção 2 e os platôs (0). */
  get anyVisible() {
    return this.active > 0;
  }

  dispose() {
    this.geo.dispose();
    for (const s of this.sets.values()) s.mat.dispose();
    this.posTex.dispose();
    this.nrmTex.dispose();
  }
}
