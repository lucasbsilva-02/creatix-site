import * as THREE from 'three';

/**
 * Máscara de revelação da malha (v4), injetada via onBeforeCompile em qualquer material padrão (e no material
 * de profundidade das sombras).
 *
 * A malha NÃO some por fade: cada ponto tem um limiar `thr = rank·0,72 + ruído·0,28`, onde `rank` é a distância
 * normalizada à aresta mais próxima (0 = aresta, 1 = interior; vem de um volume 3D pré-calculado a partir das
 * amostras de superfície, em coordenadas locais do objeto) e o ruído é um valor 3D em unidades do raio do objeto.
 * Com a solidez `sol = 1 - uDissolve`, o ponto aparece quando `sol·1,25 - 0,12 > thr`. Resultado: ao solidificar,
 * a malha cresce a partir das arestas e silhuetas; ao soltar, o interior descasca primeiro. É a mesma função que o
 * shader das partículas (matter.ts) usa, então a região que some libera exatamente as partículas dali.
 *
 * v5 (PLAN-v5 §4): segundo modo, `uDzMode = 1`, a FRENTE DE CONSTRUÇÃO. A malha é revelada por uma frente que sobe
 * (ou desce) no eixo vertical de tela do objeto: o fragmento aparece se `h < frente − banda·ruído`, com `h` a altura
 * normalizada em y de mundo entre `uDzY.x` e `uDzY.x + 1/uDzY.y`. O shader das partículas (matter.ts) usa a mesma
 * altura e a mesma frente, então o que pousa acima da frente é partícula e abaixo dela é material sólido.
 *
 * Hover (v6 §5): o objeto inteiro vira partículas. `uDzHG` (0..1) é a dissolução GLOBAL da malha: o fragmento some
 * quando `k ≥ (1 − uDzHG)·1,12 − 0,06`, com `k = ruído·0,45 + altura·0,55` (borda com ruído; o topo some primeiro e,
 * na volta, a malha reaparece de baixo para cima). O shader das partículas (matter.ts) usa o mesmo `k`.
 */
export interface DissolveUniforms {
  /** 0 = sólido, 1 = sumiu */
  uDissolve: { value: number };
  uDzCenter: { value: THREE.Vector3 };
  uDzInvR: { value: number };
  uDzEdge: { value: THREE.Color };
  uDzSeed: { value: number };
  /** mundo → local do objeto (atualizada a cada frame pela cena) */
  uDzInv: { value: THREE.Matrix4 };
  /** volume R8 do rank (0 aresta … 1 interior) */
  uDzRank: { value: THREE.Data3DTexture };
  uDzVolMin: { value: THREE.Vector3 };
  uDzVolInv: { value: THREE.Vector3 };
  /** frequência do ruído em unidades locais (≈ 2,4 / raio) */
  uDzNoiseK: { value: number };
  /** xyz = centro local da região de hover; w = força 0..1 */
  uDzHover: { value: THREE.Vector4 };
  uDzHoverR: { value: number };
  /** dissolução global do hover (0 = inteira, 1 = sumiu por completo) */
  uDzHG: { value: number };
  /** 0 = máscara por rank (abertura/legado), 1 = frente de construção */
  uDzMode: { value: number };
  /** altura da frente (0 … FRONT_FULL) e espessura da banda */
  uDzFront: { value: number };
  uDzBand: { value: number };
  /** x = y de mundo da base do objeto, y = 1 / altura */
  uDzY: { value: THREE.Vector2 };
  /** casca de contorno (PLAN-v7 §3): alfa 0..1 da malha em fresnel/arestas acima da frente de preenchimento */
  uDzShell: { value: number };
  /** amplitude (unidades locais do objeto) do deslocamento de vértices do hover localizado */
  uDzHoverAmp: { value: number };
}

let blank: THREE.Data3DTexture | null = null;
function blankVolume() {
  if (!blank) {
    blank = new THREE.Data3DTexture(new Uint8Array([140]), 1, 1, 1);
    blank.format = THREE.RedFormat;
    blank.type = THREE.UnsignedByteType;
    blank.minFilter = blank.magFilter = THREE.LinearFilter;
    blank.unpackAlignment = 1;
    blank.needsUpdate = true;
  }
  return blank;
}

export function createDissolve(seed = 0): DissolveUniforms {
  return {
    uDissolve: { value: 0 },
    uDzCenter: { value: new THREE.Vector3() },
    uDzInvR: { value: 1 },
    uDzEdge: { value: new THREE.Color('#E6007E') },
    uDzSeed: { value: seed },
    uDzInv: { value: new THREE.Matrix4() },
    uDzRank: { value: blankVolume() },
    uDzVolMin: { value: new THREE.Vector3(-1, -1, -1) },
    uDzVolInv: { value: new THREE.Vector3(0.5, 0.5, 0.5) },
    uDzNoiseK: { value: 2.4 },
    uDzHover: { value: new THREE.Vector4(0, 0, 0, 0) },
    uDzHoverR: { value: 0.3 },
    uDzHG: { value: 0 },
    uDzMode: { value: 0 },
    uDzFront: { value: 9 },
    uDzBand: { value: 0.05 },
    uDzY: { value: new THREE.Vector2(0, 1) },
    uDzShell: { value: 0 },
    uDzHoverAmp: { value: 0 },
  };
}

/** Liga a frente de construção de um objeto: altura de mundo [y0, y1] e valor da frente (0 … FRONT_FULL). */
export function setBuildFront(u: DissolveUniforms, front: number, y0: number, y1: number) {
  u.uDzMode.value = 1;
  u.uDzFront.value = front;
  u.uDzY.value.set(y0, 1 / Math.max(1e-4, y1 - y0));
}

/** Liga o volume de rank de um objeto (calculado em matter.ts) aos uniformes de dissolução dele. */
export function applyRankVolume(u: DissolveUniforms, vol: { tex: THREE.Data3DTexture; min: THREE.Vector3; size: THREE.Vector3 }, radius: number) {
  u.uDzRank.value = vol.tex;
  u.uDzVolMin.value.copy(vol.min);
  u.uDzVolInv.value.set(1 / vol.size.x, 1 / vol.size.y, 1 / vol.size.z);
  u.uDzNoiseK.value = 2.4 / Math.max(1e-3, radius);
}

/** Ruído de valor e limiar de revelação, compartilhados com o shader das partículas. */
export const DZ_NOISE_GLSL = /* glsl */ `
float dzHashS(vec3 p, float seed) { p = fract(p * 0.3183099 + 0.1 + seed); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float dzNoiseS(vec3 x, float seed) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(dzHashS(i, seed), dzHashS(i + vec3(1,0,0), seed), f.x), mix(dzHashS(i + vec3(0,1,0), seed), dzHashS(i + vec3(1,1,0), seed), f.x), f.y),
             mix(mix(dzHashS(i + vec3(0,0,1), seed), dzHashS(i + vec3(1,0,1), seed), f.x), mix(dzHashS(i + vec3(0,1,1), seed), dzHashS(i + vec3(1,1,1), seed), f.x), f.y), f.z);
}
// campo de limiar do hover global (a mesma conta no shader das partículas)
float dzHoverK(vec3 lp, float k, float seed, float h) {
  float n = dzNoiseS(lp * k * 2.0, seed + 2.0) * 0.65 + dzNoiseS(lp * k * 5.3, seed + 4.0) * 0.35;
  return n * 0.45 + h * 0.55;
}
float dzHoverThr(float hg) { return (1.0 - hg) * 1.12 - 0.06; }
float dzThr(float rank, vec3 lp, float k, float seed) {
  vec3 q = lp * k;
  float n = dzNoiseS(q, seed) * 0.6 + dzNoiseS(q * 2.7, seed) * 0.4;
  return clamp(rank * 0.72 + n * 0.28, 0.0, 1.0);
}
`;

const PARS = /* glsl */ `
uniform float uDissolve;
uniform vec3 uDzCenter;
uniform float uDzInvR;
uniform vec3 uDzEdge;
uniform float uDzSeed;
uniform mat4 uDzInv;
uniform highp sampler3D uDzRank;
uniform vec3 uDzVolMin;
uniform vec3 uDzVolInv;
uniform float uDzNoiseK;
uniform vec4 uDzHover;
uniform float uDzHoverR;
uniform float uDzMode, uDzFront, uDzBand, uDzHG;
uniform vec2 uDzY;
uniform float uDzShell;
varying vec3 vDzP;
${DZ_NOISE_GLSL}
`;

/** Vertex: o hover localizado desloca os vértices pela normal num disco pequeno em volta do ponto sob o cursor. */
const VERT_PARS = /* glsl */ `
uniform vec4 uDzHover;
uniform float uDzHoverR, uDzHoverAmp;
uniform mat4 uDzInv;
varying vec3 vDzP;
`;
const VERT_BUMP = /* glsl */ `
#include <begin_vertex>
if (uDzHover.w > 0.001) {
  vec4 dzB = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  dzB = instanceMatrix * dzB;
  #endif
  vec3 dzBl = (uDzInv * (modelMatrix * dzB)).xyz;
  float dzBd = distance(dzBl, uDzHover.xyz) / max(1e-4, uDzHoverR);
  float dzBf = 1.0 - smoothstep(0.0, 1.0, dzBd);
  transformed += normalize(normal) * (uDzHoverAmp * uDzHover.w * dzBf * dzBf);
}
`;

const VERT_POS = /* glsl */ `
{
  vec4 dzw = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  dzw = instanceMatrix * dzw;
  #endif
  vDzP = (modelMatrix * dzw).xyz;
}
`;

const FRAG_DISCARD = /* glsl */ `
float dzEdge = 0.0;
float dzShellMask = 0.0;
float dzHov = 0.0;
bool dzBuild = uDzMode > 0.5;
if ((dzBuild ? uDzFront < ${(1.06).toFixed(3)} : uDissolve > 0.001) || uDzHover.w > 0.001 || uDzHG > 0.001) {
  vec3 dzLp = (uDzInv * vec4(vDzP, 1.0)).xyz;
  if (dzBuild) {
    if (uDzFront < ${(1.06).toFixed(3)}) {
      float dzH = clamp((vDzP.y - uDzY.x) * uDzY.y, 0.0, 1.0);
      float dzN = dzNoiseS(dzLp * uDzNoiseK * 2.0, uDzSeed + 2.0) * 0.65 + dzNoiseS(dzLp * uDzNoiseK * 5.3, uDzSeed + 4.0) * 0.35;
      float dzLim = uDzFront - uDzBand * dzN;
      if (dzH >= dzLim) {
        DZ_SHELL
      }
      dzEdge = 1.0 - smoothstep(0.0, uDzBand * 0.7, dzLim - dzH);
    }
  } else if (uDissolve > 0.001) {
    vec3 dzVc = clamp((dzLp - uDzVolMin) * uDzVolInv, 0.0, 1.0);
    float dzRk = texture(uDzRank, dzVc).r;
    float dzTh = dzThr(dzRk, dzLp, uDzNoiseK, uDzSeed);
    float dzX = (1.0 - uDissolve) * 1.25 - 0.12;
    if (dzX < dzTh) discard;
    dzEdge = 1.0 - smoothstep(0.0, 0.035, dzX - dzTh);
  }
  if (uDzHG > 0.001) {
    float dzHh = clamp((vDzP.y - uDzY.x) * uDzY.y, 0.0, 1.0);
    float dzHk = dzHoverK(dzLp, uDzNoiseK, uDzSeed, dzHh);
    float dzHt = dzHoverThr(uDzHG);
    if (dzHk >= dzHt) discard;
    dzEdge = max(dzEdge, 1.0 - smoothstep(0.0, 0.06, dzHt - dzHk));
  }
  if (uDzHover.w > 0.001) {
    // recuo de luminância (sem furo): perfil gaussiano em torno do ponto de impacto
    float dzHd = distance(dzLp, uDzHover.xyz) / max(1e-4, uDzHoverR * 0.62);
    dzHov = uDzHover.w * exp(-dzHd * dzHd);
  }
}
`;

/** Casca de contorno: acima da frente a malha vira só fresnel/arestas, pontilhada (baixo alfa); some sem casca (sombras). */
const SHELL_COLOR = /* glsl */ `
        #ifdef FLAT_SHADED
        vec3 dzSn = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
        #else
        vec3 dzSn = normalize(vNormal);
        #endif
        float dzFr = 1.0 - abs(dot(dzSn, normalize(vViewPosition)));
        float dzEd = length(fwidth(dzSn));
        float dzMask = max(smoothstep(0.5, 0.92, dzFr), smoothstep(0.05, 0.22, dzEd));
        float dzRn = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
        if (uDzShell < 0.004 || dzRn >= uDzShell * dzMask * 2.2) discard;
        dzShellMask = dzMask;
`;

export function bindDissolve(shader: { uniforms: Record<string, { value: unknown }> }, u: DissolveUniforms) {
  for (const k of Object.keys(u) as (keyof DissolveUniforms)[]) shader.uniforms[k] = u[k] as { value: unknown };
}

/** Aplica a máscara ao shader de um MeshStandardMaterial (cor) ou MeshDepthMaterial (sombra). */
export function patchDissolve(
  shader: { uniforms: Record<string, { value: unknown }>; vertexShader: string; fragmentShader: string },
  u: DissolveUniforms,
  withEdge: boolean,
) {
  bindDissolve(shader, u);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
    .replace('#include <begin_vertex>', VERT_BUMP)
    .replace('#include <project_vertex>', `#include <project_vertex>\n${VERT_POS}`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${PARS}`)
    .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${FRAG_DISCARD.replace('DZ_SHELL', withEdge ? SHELL_COLOR : 'discard;')}`);
  if (withEdge) {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `outgoingLight += uDzEdge * max(dzEdge, dzShellMask * 1.6) * 0.22;\noutgoingLight *= 1.0 - 0.15 * dzHov;\n#include <opaque_fragment>`,
    );
  }
}

/** Material padrão com a máscara + o material de profundidade equivalente (sombras que também revelam). */
export function dissolvable<T extends THREE.MeshStandardMaterial>(mat: T, u: DissolveUniforms) {
  mat.onBeforeCompile = (shader) => patchDissolve(shader, u, true);
  mat.customProgramCacheKey = () => 'dz-std7';
  return mat;
}

export function dissolveDepthMaterial(u: DissolveUniforms) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (shader) => patchDissolve(shader, u, false);
  m.customProgramCacheKey = () => 'dz-depth7';
  return m;
}
