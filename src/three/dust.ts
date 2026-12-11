import * as THREE from 'three';
import { FORMATIONS, type FormationId } from './scrollState';
import type { SceneColors } from './lighting';
import { mulberry32 } from './objects';

export const DUST_COUNT = { high: 14000, mobile: 6000, low: 3000 } as const;

/** Nuvem larga em [-0.5, 0.5]³ (a matriz da formação a escala para a viewport). */
export function cloudSamples(count: number, seed = 11): Float32Array {
  const rng = mulberry32(seed);
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    out[i * 3] = rng() - 0.5;
    out[i * 3 + 1] = rng() - 0.5;
    out[i * 3 + 2] = rng() - 0.5;
  }
  return out;
}

/** Funil em espiral (espaço da logo): partículas vindas de z profundo, mais largas ao fundo. */
export function vortexSamples(count: number, seed = 23): Float32Array {
  const rng = mulberry32(seed);
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const u = Math.pow(rng(), 0.8);
    const z = -17 + 18 * u;
    const ang = rng() * Math.PI * 2 + z * 0.32;
    const r = (0.7 + (1 - u) * 6.5) * (0.55 + 0.9 * rng());
    out[i * 3] = Math.cos(ang) * r;
    out[i * 3 + 1] = Math.sin(ang) * r * 0.75;
    out[i * 3 + 2] = z;
  }
  return out;
}

export class Dust {
  readonly points: THREE.Points;
  readonly material: THREE.ShaderMaterial;
  private tex: THREE.DataTexture;
  private data: Float32Array;
  private side: number;
  private matrices: THREE.Matrix4[];
  private geo = new THREE.BufferGeometry();

  constructor(readonly count: number) {
    this.side = Math.ceil(Math.sqrt(count));
    const F = FORMATIONS.length;
    this.data = new Float32Array(this.side * this.side * F * 4);
    this.tex = new THREE.DataTexture(this.data, this.side, this.side * F, THREE.RGBAFormat, THREE.FloatType);
    this.tex.needsUpdate = true;
    this.matrices = FORMATIONS.map(() => new THREE.Matrix4());

    const ref = new Float32Array(count * 2);
    const rand = new Float32Array(count * 4);
    const rng = mulberry32(5);
    for (let i = 0; i < count; i++) {
      ref[i * 2] = i % this.side;
      ref[i * 2 + 1] = Math.floor(i / this.side);
      rand.set([rng(), rng(), rng(), rng()], i * 4);
    }
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    this.geo.setAttribute('aRef', new THREE.BufferAttribute(ref, 2));
    this.geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 4));

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uData: { value: this.tex },
        uSide: { value: this.side },
        uFrom: { value: 0 },
        uTo: { value: 0 },
        uMix: { value: 0 },
        uTime: { value: 0 },
        uAlpha: { value: 0 },
        uGain: { value: 0.6 },
        uSpin: { value: 0 },
        uSize: { value: 1 },
        uPx: { value: 1 },
        uReduced: { value: 0 },
        uColor: { value: new THREE.Color('#F7DCE5') },
        uM: { value: this.matrices },
      },
      vertexShader: /* glsl */ `
        uniform sampler2D uData;
        uniform float uSide, uMix, uTime, uAlpha, uGain, uSpin, uSize, uReduced, uPx;
        uniform int uFrom, uTo;
        uniform mat4 uM[${FORMATIONS.length}];
        attribute vec2 aRef;
        attribute vec4 aRand;
        varying float vA;
        const int VORTEX = ${FORMATIONS.indexOf('vortex')};
        vec3 fetchF(int f) { return texelFetch(uData, ivec2(int(aRef.x), int(aRef.y) + f * int(uSide)), 0).xyz; }
        void main() {
          vec3 la = fetchF(uFrom);
          vec3 lb = fetchF(uTo);
          float motion = 1.0 - uReduced;
          if (uFrom == VORTEX) { float a = uSpin * (0.6 + 0.8 * aRand.z); float c = cos(a), s = sin(a); la.xy = mat2(c, -s, s, c) * la.xy; }
          vec3 pa = (uM[uFrom] * vec4(la, 1.0)).xyz;
          vec3 pb = (uM[uTo] * vec4(lb, 1.0)).xyz;
          float st = aRand.x * 0.34;
          float t = mix(step(0.5, uMix), smoothstep(st, st + 0.66, uMix), motion);
          vec3 p = mix(pa, pb, t);
          float travel = step(0.001, distance(pa, pb));
          float bump = sin(3.14159265 * t) * travel * motion;
          p += bump * 0.55 * vec3(sin(aRand.z * 40.0 + uTime * 0.5), cos(aRand.y * 37.0 + uTime * 0.45), sin(aRand.x * 31.0 + uTime * 0.3));
          // deriva lenta (a nuvem respira; fora dela, só um tremor mínimo)
          p += motion * 0.03 * vec3(sin(uTime * 0.37 + aRand.z * 20.0), cos(uTime * 0.31 + aRand.y * 17.0), sin(uTime * 0.29 + aRand.x * 13.0));
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float near = clamp(9.0 / max(-mv.z, 1.0), 0.75, 1.3);
          gl_PointSize = mix(1.0, 1.9, aRand.y) * near * uSize * uPx;
          vA = uAlpha * uGain * (0.45 + 0.55 * aRand.w);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vA;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = 1.0 - smoothstep(0.72, 1.0, d);
          if (a <= 0.0 || vA <= 0.0) discard;
          gl_FragColor = vec4(uColor, a * vA);
          #include <colorspace_fragment>
        }
      `,
    });
    this.points = new THREE.Points(this.geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
    this.points.visible = false;
  }

  formationIndex(id: FormationId) {
    return FORMATIONS.indexOf(id);
  }

  /** Grava as amostras (espaço local da formação) de uma formação. Re-amostra por módulo se vierem menos pontos. */
  setSamples(id: FormationId, samples: Float32Array) {
    const f = this.formationIndex(id);
    const n = samples.length / 3;
    const base = f * this.side * this.side * 4;
    for (let i = 0; i < this.count; i++) {
      const s = i % n;
      this.data[base + i * 4] = samples[s * 3];
      this.data[base + i * 4 + 1] = samples[s * 3 + 1];
      this.data[base + i * 4 + 2] = samples[s * 3 + 2];
    }
    this.tex.needsUpdate = true;
  }

  /** Matriz que leva a formação do espaço local ao mundo (a do objeto no seu encaixe atual). */
  setMatrix(id: FormationId, m: THREE.Matrix4) {
    this.matrices[this.formationIndex(id)].copy(m);
  }

  setPair(from: FormationId, to: FormationId, mix: number) {
    this.material.uniforms.uFrom.value = this.formationIndex(from);
    this.material.uniforms.uTo.value = this.formationIndex(to);
    this.material.uniforms.uMix.value = mix;
  }

  setAlpha(a: number) {
    this.material.uniforms.uAlpha.value = a;
    this.points.visible = a > 0.002;
  }

  setColors(c: SceneColors) {
    const light = c.scheme === 'light';
    this.material.uniforms.uColor.value.copy(c.dust);
    // mais sutil que na v3: a matéria (matter.ts) carrega a transformação; a poeira é só um véu
    this.material.uniforms.uGain.value = light ? 0.7 : 0.5;
  }

  dispose() {
    this.geo.dispose();
    this.material.dispose();
    this.tex.dispose();
  }
}
