import * as THREE from 'three';
import { DZ_NOISE_GLSL } from './dissolve';
import type { SceneColors } from './lighting';
import { LOGO_K, SYM_CX, SYM_CY, type LogoUniforms } from './logo3d';
import { mulberry32, type FlowSet } from './sampling';
import { FLOW, FRONT_FULL, HOVER_V7 } from './flow';
import type { FormationId } from './scrollState';

/**
 * Matéria v7 (PLAN-v7 §2): UMA população persistente de N partículas, desenhada por um único THREE.Points.
 *
 * Cada partícula tem um id fixo e, por objeto, uma amostra de superfície (posição local, normal, papel de cor, "bordosidade")
 * ordenada pela mesma chave espacial (topo → base, esquerda → direita; ver `orderFlow`). A cadeia é
 * reservatório → 6 objetos → reservatório; a coordenada `uC` (soma dos parâmetros g_j dos vãos, vindos das timelines do DOM)
 * diz em que vão a população está. Em cada vão a partícula sai de A em gL (de cima para baixo), segue uma bezier
 * analítica (normal de A → curva para baixo → normal de B, sobre as posições AO VIVO de A e B, vindas das matrizes dos objetos)
 * e pousa em B em gR (contornos primeiro, depois de baixo para cima). Tudo é função analítica de uC: reversível, sem estado.
 * O trabalho de CPU por quadro é O(1): matrizes e escalares em uniformes; nenhum laço por partícula.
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


const N_OBJ = MATTER_FORMATIONS.length;

const VERT = /* glsl */ `
uniform float uC, uCount;
uniform mat4 uM[${N_OBJ}];
/* x = y de mundo da base, y = 1 / altura, z = raio local, w = raio de mundo */
uniform vec4 uYR[${N_OBJ}];
/* x = semente do ruído, y = frequência do ruído, z = frente da malha (0 … FF), w = força do clique */
uniform vec4 uCS[${N_OBJ}];
uniform vec3 uCen[${N_OBJ}];
/* centro local do hover (xyz) e força 0..1 (w) */
uniform vec4 uHov[${N_OBJ}];
/* reservatório: x = centro, y = topo (y de mundo), z = largura, w = profundidade */
uniform vec4 uRes;

const float BAND = ${FLOW.band.toFixed(4)};
const float RISE = ${FLOW.rise.toFixed(4)};
const float JIT = ${FLOW.jitter.toFixed(4)};
const float FF = ${FRONT_FULL.toFixed(4)};
const float GA = ${FLOW.a.toFixed(4)};
const float MINF = ${FLOW.minFlight.toFixed(4)};
const float PION = ${FLOW.pioneers.toFixed(4)};
const float BANDS = ${FLOW.bands.toFixed(1)};
const float H_R = ${HOVER_V7.radius.toFixed(4)};
const float H_SHARE = ${HOVER_V7.share.toFixed(4)};
const float H_LIFT = ${HOVER_V7.lift.toFixed(4)};

vec3 bez(vec3 a, vec3 b, vec3 c, vec3 d, float t) {
  float u = 1.0 - t;
  return u * u * u * a + 3.0 * u * u * t * b + 3.0 * u * t * t * c + t * t * t * d;
}
// desacelera no fim (easeOutCubic misturado com smoothstep)
float flowEase(float q) { return mix(q * q * (3.0 - 2.0 * q), 1.0 - pow(1.0 - q, 3.0), 0.7); }

void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = 1.0;
  vA = 0.0;

  float idx = position.y * uSide + position.x;
  float hr = idx / uCount;                                  // 0 topo … 1 base (chave espacial comum)
  float bs = uCount / BANDS;
  float xr = (idx - floor(idx / bs) * bs) / bs;            // 0 esquerda … 1 direita dentro da faixa
  float c = uC;
  int j = int(clamp(floor(c + 1e-4), 0.0, 6.0));
  float g = clamp(c - float(j), 0.0, 1.0);
  bool aObj = j >= 1;
  bool bObj = j <= 5;
  int la = max(j - 1, 0);
  int lb = min(j, ${N_OBJ - 1});
  float a = j == 0 ? 0.0 : GA;

  // reservatório (abaixo da viewport): mesma chave espacial (topo → base, esquerda → direita)
  vec3 wRes = vec3(uRes.x + (xr - 0.5) * uRes.z, uRes.y - hr * uRes.w, (aRand.z - 0.7) * uRes.z * 0.05);

  // ---- A (origem)
  vec3 lpA = vec3(0.0), nA = vec3(0.0, 1.0, 0.0), wA = wRes, nWA = vec3(0.0, 1.0, 0.0);
  float roleA = -1.0, hA = 1.0 - hr;
  if (aObj) {
    vec4 p4 = fetchP(la); vec4 q4 = fetchN(la);
    lpA = p4.xyz; nA = normalize(q4.xyz * 2.0 - 1.0); roleA = q4.w * 4.0;
    mat4 M = uM[la];
    wA = (M * vec4(lpA, 1.0)).xyz; nWA = normalize(mat3(M) * nA);
    hA = clamp((wA.y - uYR[la].x) * uYR[la].y, 0.0, 1.0);
  }
  // ---- B (destino)
  vec3 lpB = vec3(0.0), nB = vec3(0.0, 1.0, 0.0), wB = wRes, nWB = vec3(0.0, 1.0, 0.0);
  float roleB = -1.0, hB = 1.0 - hr, edgeB = 0.0;
  if (bObj) {
    vec4 p4 = fetchP(lb); vec4 q4 = fetchN(lb);
    lpB = p4.xyz; nB = normalize(q4.xyz * 2.0 - 1.0); roleB = q4.w * 4.0; edgeB = p4.w;
    mat4 M = uM[lb];
    wB = (M * vec4(lpB, 1.0)).xyz; nWB = normalize(mat3(M) * nB);
    hB = clamp((wB.y - uYR[lb].x) * uYR[lb].y, 0.0, 1.0);
  }

  // ---- agenda da partícula neste vão: sai de A em gL (de cima para baixo), chega a B em gR (contornos, depois base → topo)
  float gL = a * ((1.0 - hA / FF) * RISE + aRand.x * JIT);
  float ta = mix(0.3 + 0.56 * (hB * 0.82 + aRand.y * 0.18), 0.1 + 0.34 * aRand.w, clamp(edgeB, 0.0, 1.0));
  if (!bObj) ta = 0.3 + 0.6 * aRand.y;
  if (aRand.z < PION) ta = 0.02 + 0.2 * (aRand.z / PION);
  float gR = min(1.0, max(gL + MINF * (0.9 + 0.3 * aRand.x), a + (1.0 - a) * ta));
  float tau = clamp((g - gL) / max(1e-5, gR - gL), 0.0, 1.0);
  bool restA = g <= gL;
  bool restB = g >= gR;
  if ((restA && !aObj) || (restB && !bObj)) return;

  vec3 wp;
  vec3 col;
  vec3 Nw;
  float al = 1.0;
  float rW = bObj ? uYR[lb].w : (aObj ? uYR[la].w : 1.0);
  float lift = 0.0;

  if (restA || restB) {
    // pousada numa superfície (A antes de sair, ou B depois de chegar)
    int l = restA ? la : lb;
    vec3 lp0 = restA ? lpA : lpB;
    vec3 n = restA ? nA : nB;
    float h = restA ? hA : hB;
    float role = restA ? roleA : roleB;
    mat4 M = uM[l];
    vec4 yr = uYR[l];
    vec4 cs = uCS[l];
    vec4 hv = uHov[l];
    float fr = cs.z;
    al = smoothstep(fr - BAND, fr, h);
    vec3 lp = lp0;
    vec3 depthW = vec3(0.0);
    if (cs.w > 0.002) {
      // clique: o objeto inteiro vira partículas onde a malha global já sumiu e elas se expandem a partir da superfície
      vec3 rel = lp0 - uCen[l];
      float rl = length(rel);
      vec3 rd = rl > 1e-4 ? rel / rl : n;
      float k = dzHoverK(lp0, cs.y, cs.x, h);
      float thr = dzHoverThr(cs.w);
      al = smoothstep(thr - 0.09, thr, k);
      float sp = clamp(cs.w * 1.2 - 0.2 * (1.0 - k), 0.0, 1.0);
      vec3 ref = abs(n.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
      vec3 tu = normalize(cross(n, ref));
      vec3 tv = cross(n, tu);
      float dv = 0.55 + 0.9 * dzHashS(vec3(aRand.x * 91.0, aRand.z * 53.0, 1.0), 5.0);
      float ang = uTime * (1.0 - uReduced) * (0.45 + 0.5 * aRand.z) + aRand.x * 6.2831;
      vec3 swirl = (tu * cos(ang) + tv * sin(ang)) * yr.z * 0.05 * sp;
      lp = lp0 + n * (0.22 * yr.z * sp * dv) + rd * (0.12 * yr.z * sp * (0.5 + aRand.y)) + swirl;
      depthW = vec3(0.0, 0.0, yr.w * 0.12 * sp * (aRand.w * 2.0 - 0.6));
    } else if (hv.w > 0.002 && aRand.y < H_SHARE) {
      // hover: poucas partículas locais se levantam da superfície em volta do ponto sob o cursor
      float d = distance(lp0, hv.xyz) / max(1e-4, H_R * yr.z);
      float w = hv.w * (1.0 - smoothstep(0.0, 1.0, d));
      lift = w;
      lp = lp0 + n * (H_LIFT * yr.z * w * (0.5 + aRand.x));
      al = max(al, w);
    }
    if (al < 0.01) return;
    wp = (M * vec4(lp, 1.0)).xyz + depthW;
    Nw = restA ? nWA : nWB;
    col = shade(roleColor(role, lp0), Nw, aRand.x);
  } else {
    // em trânsito: bezier de A (saindo pela normal) até B (entrando pela normal), curvando para baixo
    float e = flowEase(tau);
    vec3 dn = vec3(0.0, -1.0, 0.0);
    float L = length(wB - wA);
    float rA = aObj ? uYR[la].w : uRes.z * 0.04;
    float rB = bObj ? uYR[lb].w : uRes.z * 0.04;
    // controles coerentes (a ordem espacial das amostras mantém o fluxo organizado): pouca variação por partícula
    vec3 P1 = wA + nWA * rA * (0.4 + 0.12 * aRand.x) + dn * L * (0.3 + 0.06 * aRand.y);
    vec3 P2 = wB + nWB * rB * (0.55 + 0.12 * aRand.w);
    wp = bez(wA, P1, P2, wB, e);
    wp.z += sin(e * 3.14159) * (aRand.z - 0.5) * rW * 0.22;
    Nw = normalize(mix(nWA, nWB, e));
    vec3 cA = aObj ? shade(roleColor(roleA, lpA), nWA, aRand.x) : vec3(0.0);
    vec3 cB = bObj ? shade(roleColor(roleB, lpB), nWB, aRand.x) : vec3(0.0);
    col = !aObj ? cB : (!bObj ? cA : mix(cA, cB, e));
  }

  vColor = col;
  // faces viradas para longe da câmera ficam discretas (a forma lê pela face visível)
  al *= 0.4 + 0.6 * smoothstep(-0.3, 0.3, (viewMatrix * vec4(Nw, 0.0)).z);
  vA = al;
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  mv.z += 0.006 * rW;
  gl_Position = projectionMatrix * mv;
  float near = clamp(10.0 / max(-mv.z, 1.0), 0.8, 1.25);
  gl_PointSize = uSize * uPx * (0.82 + 0.36 * aRand.y) * near * (1.0 + 0.25 * lift);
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

/** O que a cena entrega por quadro para cada objeto da cadeia (tudo uniformes: nenhum laço por partícula). */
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
  /** frente de construção da malha (a mesma enviada ao material) */
  front: number;
  /** força do clique (fragmentação) 0..1 (mesma `uDzHG` da malha) */
  click: number;
  /** hover localizado: centro no espaço local do grupo e força 0..1 */
  hover?: { x: number; y: number; z: number; w: number };
}

export interface MatterOptions {
  count: number;
  /** diâmetro do disco em px CSS */
  px: number;
  /** campo de visão vertical (graus) e distância da câmera (compatibilidade) */
  fov?: number;
  camZ?: number;
}

export class Matter {
  readonly group = new THREE.Group();
  readonly count: number;
  readonly side: number;
  readonly points: THREE.Points;
  private posTex: THREE.DataTexture;
  private nrmTex: THREE.DataTexture;
  private posData: Float32Array;
  private nrmData: Uint8Array;
  private geo = new THREE.BufferGeometry();
  private mat: THREE.ShaderMaterial;
  private centers: THREE.Vector3[] = [];
  private ready = new Set<FormationId>();
  private shared: Record<string, { value: unknown }>;
  private on: boolean[] = [];
  private chain = 0;
  private interact = false;
  /** 1 se o conjunto foi desenhado no último quadro (compatibilidade com a depuração) */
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

    const arr = <T,>(f: () => T) => Array.from({ length: F }, f);
    for (let k = 0; k < F; k++) { this.centers.push(new THREE.Vector3()); this.on.push(false); }
    this.shared = {
      uPos: { value: this.posTex },
      uNrm: { value: this.nrmTex },
      uSide: { value: this.side },
      uCount: { value: o.count },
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
      uC: { value: 0 },
      uM: { value: arr(() => new THREE.Matrix4()) },
      uYR: { value: arr(() => new THREE.Vector4(0, 1, 1, 1)) },
      uCS: { value: arr(() => new THREE.Vector4(0, 2.4, FRONT_FULL, 0)) },
      uCen: { value: this.centers },
      uHov: { value: arr(() => new THREE.Vector4(0, 0, 0, 0)) },
      uRes: { value: new THREE.Vector4(0, -10, 10, 4) },
    };
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: true,
      depthWrite: true,
      blending: THREE.NormalBlending,
      uniforms: this.shared,
      vertexShader: `${COMMON}\n${VERT}`,
      fragmentShader: FRAG,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 2;
    this.points.visible = false;
    this.points.name = 'matter-flow';
    this.group.add(this.points);
    this.group.visible = false;
  }

  static layer(id: FormationId) {
    return MATTER_FORMATIONS.indexOf(id);
  }

  /** Há amostras gravadas para esta formação? */
  hasFormation(id: FormationId) {
    return this.ready.has(id);
  }

  /**
   * Grava as amostras de um objeto (já ordenadas pela chave espacial comum e com a bordosidade: `orderFlow`). A partícula i
   * recebe a amostra i; o `w` da posição guarda a bordosidade (contorno = 1).
   */
  setFormation(id: FormationId, set: FlowSet) {
    const f = Matter.layer(id);
    if (f < 0 || set.count <= 0) return;
    const base = f * this.side * this.side;
    const n = set.count;
    for (let i = 0; i < this.count; i++) {
      const s = Math.min(n - 1, Math.floor((i * n) / this.count));
      const o = (base + i) * 4;
      this.posData[o] = set.pos[s * 3];
      this.posData[o + 1] = set.pos[s * 3 + 1];
      this.posData[o + 2] = set.pos[s * 3 + 2];
      this.posData[o + 3] = set.edge[s];
      this.nrmData[o] = Math.round((set.nrm[s * 3] * 0.5 + 0.5) * 255);
      this.nrmData[o + 1] = Math.round((set.nrm[s * 3 + 1] * 0.5 + 0.5) * 255);
      this.nrmData[o + 2] = Math.round((set.nrm[s * 3 + 2] * 0.5 + 0.5) * 255);
      this.nrmData[o + 3] = Math.round((set.role[s] / 4) * 255);
    }
    this.posTex.needsUpdate = true;
    this.nrmTex.needsUpdate = true;
    this.centers[f].copy(set.min).add(set.max).multiplyScalar(0.5);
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

  /** Relógio e densidade de pixels (comuns a todas as partículas); chamar uma vez por quadro, antes dos `setObject`. */
  beginFrame(time: number, px: number, reduced: boolean) {
    this.shared.uTime.value = time;
    this.shared.uPx.value = px;
    this.shared.uReduced.value = reduced ? 1 : 0;
    this.active = 0;
    this.interact = false;
  }

  /** Reservatório (mundo, z = 0): centro x, topo (y), largura e profundidade; fica logo abaixo da viewport. */
  setReservoir(cx: number, yTop: number, width: number, depth: number) {
    (this.shared.uRes.value as THREE.Vector4).set(cx, yTop, width, depth);
  }

  /** Posiciona (ou apaga, com `null`) um objeto da cadeia. Sem amostras, a partícula fica no centro e a malha entra sozinha. */
  setObject(id: FormationId, d: ObjectDraw | null) {
    const k = Matter.layer(id);
    if (k < 0) return;
    const M = (this.shared.uM.value as THREE.Matrix4[])[k];
    const YR = (this.shared.uYR.value as THREE.Vector4[])[k];
    const CS = (this.shared.uCS.value as THREE.Vector4[])[k];
    const HV = (this.shared.uHov.value as THREE.Vector4[])[k];
    this.on[k] = !!d;
    if (!d) { CS.set(0, 2.4, FRONT_FULL, 0); HV.set(0, 0, 0, 0); return; }
    M.copy(d.matrix);
    YR.set(d.y0, 1 / Math.max(1e-4, d.y1 - d.y0), d.radius, d.radiusWorld);
    CS.set(d.seed, d.noiseK, d.front, d.click);
    if (d.hover) HV.set(d.hover.x, d.hover.y, d.hover.z, d.hover.w); else HV.set(0, 0, 0, 0);
    if (d.click > 0.002 || (d.hover && d.hover.w > 0.002)) this.interact = true;
  }

  /** Coordenada da cadeia (soma dos g dos vãos): 0 = tudo no reservatório de entrada, 7 = tudo no de saída. */
  setChain(c: number) {
    this.chain = c;
    this.shared.uC.value = c;
    const frac = c - Math.round(c);
    const inTransit = Math.abs(frac) > 1e-4 && c > 1e-4 && c < 7 - 1e-4;
    this.points.visible = inTransit || this.interact;
    this.active = this.points.visible ? 1 : 0;
  }

  /** Instantâneo dos uniformes (depuração e testes de reversibilidade). */
  dumpState(out: Record<string, unknown>) {
    const CS = this.shared.uCS.value as THREE.Vector4[];
    out.flow = { visible: this.points.visible, c: this.chain, fronts: CS.map((v) => v.z), clicks: CS.map((v) => v.w) };
  }

  activeIds() {
    return this.points.visible ? ['flow'] : [];
  }

  /** A população está desenhada (em trânsito ou em interação)? */
  get anyVisible() {
    return this.points.visible;
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.posTex.dispose();
    this.nrmTex.dispose();
  }
}
