import * as THREE from 'three';

/**
 * Dissolução por limiar de ruído, injetada via onBeforeCompile em qualquer material padrão (e no material
 * de profundidade das sombras). Borda fina na cor de acento, baixa intensidade. O ruído é calculado em
 * coordenadas do objeto normalizadas pelo raio, então o padrão acompanha o encaixe de cada palco.
 */
export interface DissolveUniforms {
  uDissolve: { value: number };
  uDzCenter: { value: THREE.Vector3 };
  uDzInvR: { value: number };
  uDzEdge: { value: THREE.Color };
  uDzSeed: { value: number };
}

export function createDissolve(seed = 0): DissolveUniforms {
  return {
    uDissolve: { value: 0 },
    uDzCenter: { value: new THREE.Vector3() },
    uDzInvR: { value: 1 },
    uDzEdge: { value: new THREE.Color('#E6007E') },
    uDzSeed: { value: seed },
  };
}

const PARS = /* glsl */ `
uniform float uDissolve;
uniform vec3 uDzCenter;
uniform float uDzInvR;
uniform vec3 uDzEdge;
uniform float uDzSeed;
varying vec3 vDzP;
float dzHash(vec3 p) { p = fract(p * 0.3183099 + 0.1 + uDzSeed); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float dzNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(dzHash(i), dzHash(i + vec3(1,0,0)), f.x), mix(dzHash(i + vec3(0,1,0)), dzHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(dzHash(i + vec3(0,0,1)), dzHash(i + vec3(1,0,1)), f.x), mix(dzHash(i + vec3(0,1,1)), dzHash(i + vec3(1,1,1)), f.x), f.y), f.z);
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
if (uDissolve > 0.001) {
  vec3 q = (vDzP - uDzCenter) * uDzInvR * 2.4;
  float dzN = dzNoise(q) * 0.62 + dzNoise(q * 2.7) * 0.38;
  float dzTh = uDissolve * 1.14 - 0.07;
  if (dzN < dzTh) discard;
  dzEdge = 1.0 - smoothstep(0.0, 0.05, dzN - dzTh);
}
`;

export function bindDissolve(shader: { uniforms: Record<string, { value: unknown }> }, u: DissolveUniforms) {
  shader.uniforms.uDissolve = u.uDissolve;
  shader.uniforms.uDzCenter = u.uDzCenter;
  shader.uniforms.uDzInvR = u.uDzInvR as unknown as { value: number };
  shader.uniforms.uDzEdge = u.uDzEdge;
  shader.uniforms.uDzSeed = u.uDzSeed;
}

/** Aplica a dissolução ao shader de um MeshStandardMaterial (cor) ou MeshDepthMaterial (sombra). */
export function patchDissolve(
  shader: { uniforms: Record<string, { value: unknown }>; vertexShader: string; fragmentShader: string },
  u: DissolveUniforms,
  withEdge: boolean,
) {
  bindDissolve(shader, u);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${PARS}`)
    .replace('#include <project_vertex>', `#include <project_vertex>\n${VERT_POS}`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${PARS}`)
    .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${FRAG_DISCARD}`);
  if (withEdge) {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `outgoingLight += uDzEdge * dzEdge * 0.5;\n#include <opaque_fragment>`,
    );
  }
}

/** Material padrão com dissolução + o material de profundidade equivalente (sombras que também dissolvem). */
export function dissolvable<T extends THREE.MeshStandardMaterial>(mat: T, u: DissolveUniforms) {
  mat.onBeforeCompile = (shader) => patchDissolve(shader, u, true);
  mat.customProgramCacheKey = () => 'dz-std';
  return mat;
}

export function dissolveDepthMaterial(u: DissolveUniforms) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (shader) => patchDissolve(shader, u, false);
  m.customProgramCacheKey = () => 'dz-depth';
  return m;
}
