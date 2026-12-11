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
 * Também implementa a região de hover: dentro de `raio·força·(0,75 + 0,5·ruído)` (espaço local) a malha é descartada.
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
  };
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
varying vec3 vDzP;
${DZ_NOISE_GLSL}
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
if (uDissolve > 0.001 || uDzHover.w > 0.001) {
  vec3 dzLp = (uDzInv * vec4(vDzP, 1.0)).xyz;
  if (uDissolve > 0.001) {
    vec3 dzVc = clamp((dzLp - uDzVolMin) * uDzVolInv, 0.0, 1.0);
    float dzRk = texture(uDzRank, dzVc).r;
    float dzTh = dzThr(dzRk, dzLp, uDzNoiseK, uDzSeed);
    float dzX = (1.0 - uDissolve) * 1.25 - 0.12;
    if (dzX < dzTh) discard;
    dzEdge = 1.0 - smoothstep(0.0, 0.035, dzX - dzTh);
  }
  if (uDzHover.w > 0.001) {
    // borda orgânica: dois oitavos de ruído + franja estilhaçada por células (fragmentos soltos na borda)
    float dzHn = dzNoiseS(dzLp * uDzNoiseK * 1.7, uDzSeed + 3.0) * 0.6 + dzNoiseS(dzLp * uDzNoiseK * 4.3, uDzSeed + 5.0) * 0.4;
    float dzHr = uDzHoverR * uDzHover.w * (0.55 + 0.9 * dzHn);
    float dzHd = distance(dzLp, uDzHover.xyz);
    if (dzHd < dzHr) discard;
    float dzCell = dzHashS(floor(dzLp * uDzNoiseK * 9.0), uDzSeed + 7.0);
    if (dzHd < dzHr * 1.35 && dzCell < 1.0 - smoothstep(dzHr, dzHr * 1.35, dzHd)) discard;
  }
}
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
    .replace('#include <common>', `#include <common>\nvarying vec3 vDzP;`)
    .replace('#include <project_vertex>', `#include <project_vertex>\n${VERT_POS}`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${PARS}`)
    .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${FRAG_DISCARD}`);
  if (withEdge) {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `outgoingLight += uDzEdge * dzEdge * 0.22;\n#include <opaque_fragment>`,
    );
  }
}

/** Material padrão com a máscara + o material de profundidade equivalente (sombras que também revelam). */
export function dissolvable<T extends THREE.MeshStandardMaterial>(mat: T, u: DissolveUniforms) {
  mat.onBeforeCompile = (shader) => patchDissolve(shader, u, true);
  mat.customProgramCacheKey = () => 'dz-std4';
  return mat;
}

export function dissolveDepthMaterial(u: DissolveUniforms) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (shader) => patchDissolve(shader, u, false);
  m.customProgramCacheKey = () => 'dz-depth4';
  return m;
}
