import * as THREE from 'three';

/** Parâmetros de cena dependentes de tema. A marca (gradiente coral → magenta) nunca muda. */
export interface SceneTheme {
  clear: string;
  keyColor: string;
  keyInt: number;
  rimColor: string;
  rimInt: number;
  fillColor: string;
  fillInt: number;
  ambient: number;
  particleBlend: 'additive' | 'normal';
  particleGain: number;
}

/** Tema 01 (produção). Os demais temas vivem só em src/theme/themes.ts (explorador interno). */
export const DEFAULT_SCENE: SceneTheme = {
  clear: '#1F2937',
  keyColor: '#FFF3EC',
  keyInt: 1.0,
  rimColor: '#FFE9E2',
  rimInt: 0.9,
  fillColor: '#8E9CC8',
  fillInt: 0.4,
  ambient: 0.3,
  particleBlend: 'additive',
  particleGain: 1,
};

type U<T> = { value: T };

/** Uniforms compartilhados entre a fita (logo + faixa de intro) e as partículas. Direções em view space. */
export interface LightUniforms {
  uKeyDir: U<THREE.Vector3>;
  uKeyColor: U<THREE.Color>;
  uKeyInt: U<number>;
  uRimDir: U<THREE.Vector3>;
  uRimColor: U<THREE.Color>;
  uRimInt: U<number>;
  uFillDir: U<THREE.Vector3>;
  uFillColor: U<THREE.Color>;
  uFillInt: U<number>;
  uAmbient: U<number>;
  uRough: U<number>;
  uMetal: U<number>;
  uBg: U<THREE.Color>;
}

const col = (hex: string) => new THREE.Color(hex);

export function createLightUniforms(s: SceneTheme = DEFAULT_SCENE): LightUniforms {
  return {
    uKeyDir: { value: new THREE.Vector3(-0.4, 0.5, 0.77).normalize() },
    uKeyColor: { value: col(s.keyColor) },
    uKeyInt: { value: s.keyInt },
    uRimDir: { value: new THREE.Vector3(0.8, 0.25, -0.55).normalize() },
    uRimColor: { value: col(s.rimColor) },
    uRimInt: { value: s.rimInt },
    uFillDir: { value: new THREE.Vector3(0.7, -0.4, 0.55).normalize() },
    uFillColor: { value: col(s.fillColor) },
    uFillInt: { value: s.fillInt },
    uAmbient: { value: s.ambient },
    uRough: { value: 0.32 },
    uMetal: { value: 0.55 },
    uBg: { value: col(s.clear) },
  };
}

export function setLights(u: LightUniforms, s: SceneTheme) {
  u.uKeyColor.value.set(s.keyColor);
  u.uKeyInt.value = s.keyInt;
  u.uRimColor.value.set(s.rimColor);
  u.uRimInt.value = s.rimInt;
  u.uFillColor.value.set(s.fillColor);
  u.uFillInt.value = s.fillInt;
  u.uAmbient.value = s.ambient;
  u.uBg.value.set(s.clear);
}

/** Direção a partir de azimute (rad, 0 = frente, negativo = esquerda) e elevação. */
export function dirFromAngles(out: THREE.Vector3, az: number, el: number) {
  return out.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).normalize();
}
