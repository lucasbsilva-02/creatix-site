import * as THREE from 'three';
import { FORMATION_COUNT, type FormationSet } from './formations';

/**
 * All formations live in one float texture (one square tile per formation). The vertex shader
 * fetches the "from" and "to" positions and interpolates with a per-particle stagger, adding an
 * orbital swirl mid-transition. Nothing is recomputed on the CPU per frame.
 */
export function createParticles(set: FormationSet) {
  const side = Math.ceil(Math.sqrt(set.count));
  const tex = new Float32Array(side * side * FORMATION_COUNT * 4);
  for (let f = 0; f < FORMATION_COUNT; f++) tex.set(set.data[f], f * side * side * 4);
  const dataTex = new THREE.DataTexture(tex, side, side * FORMATION_COUNT, THREE.RGBAFormat, THREE.FloatType);
  dataTex.needsUpdate = true;

  const ref = new Float32Array(set.count * 2);
  const pos = new Float32Array(set.count * 3);
  for (let i = 0; i < set.count; i++) {
    ref[i * 2] = i % side;
    ref[i * 2 + 1] = Math.floor(i / side);
    pos[i * 3] = set.data[0][i * 4];
    pos[i * 3 + 1] = set.data[0][i * 4 + 1];
    pos[i * 3 + 2] = set.data[0][i * 4 + 2];
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aRef', new THREE.BufferAttribute(ref, 2));
  geo.setAttribute('aColor', new THREE.BufferAttribute(set.colors, 3));
  geo.setAttribute('aRand', new THREE.BufferAttribute(set.rand, 4));

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uData: { value: dataTex },
      uSide: { value: side },
      uFrom: { value: 0 },
      uTo: { value: 0 },
      uMix: { value: 0 },
      uTime: { value: 0 },
      uSize: { value: 26 },
      uPR: { value: 1 },
      uAlpha: { value: 0 },
      uReduced: { value: 0 },
      uHi: { value: new THREE.Vector4(0, 0, 0, 0) },
    },
    vertexShader: /* glsl */ `
      uniform sampler2D uData;
      uniform float uSide, uFrom, uTo, uMix, uTime, uSize, uPR, uAlpha, uReduced;
      uniform vec4 uHi;
      attribute vec2 aRef;
      attribute vec3 aColor;
      attribute vec4 aRand;
      varying vec3 vColor;
      varying float vAlpha;
      vec4 fetchF(float f) {
        return texelFetch(uData, ivec2(int(aRef.x), int(aRef.y + f * uSide)), 0);
      }
      void main() {
        vec4 A = fetchF(uFrom);
        vec4 B = fetchF(uTo);
        float motion = 1.0 - uReduced;
        float st = aRand.x * 0.38;
        float t = mix(step(0.5, uMix), smoothstep(st, st + 0.62, uMix), motion);
        vec3 p = mix(A.xyz, B.xyz, t);
        float bump = sin(3.14159265 * t) * motion * step(0.001, distance(A.xyz, B.xyz));
        float ang = bump * (0.9 + aRand.z * 1.5);
        float c = cos(ang), s = sin(ang);
        p.xz = mat2(c, -s, s, c) * p.xz;
        p += bump * 0.42 * vec3(sin(aRand.z * 40.0 + uTime * 0.6), cos(aRand.y * 37.0 + uTime * 0.5), sin(aRand.x * 31.0));
        p += motion * 0.016 * vec3(sin(uTime * 0.8 + aRand.z * 20.0), cos(uTime * 0.7 + aRand.y * 17.0), sin(uTime * 0.9 + aRand.x * 13.0));
        float size = mix(A.w, B.w, t);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uSize * size * (0.55 + aRand.y * 0.9) * uPR / -mv.z;
        float hi = uHi.w * (1.0 - smoothstep(0.05, 0.5, distance(p, uHi.xyz)));
        vColor = aColor * (1.0 + hi * 0.8) + hi * 0.2;
        float reducedFade = mix(abs(uMix * 2.0 - 1.0), 1.0, motion);
        float twinkle = mix(1.0, 0.78 + 0.22 * sin(uTime * 1.7 + aRand.z * 60.0), motion);
        vAlpha = uAlpha * reducedFade * twinkle * (aRand.w > 0.5 ? 0.75 : 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float a = smoothstep(0.5, 0.0, d);
        float core = smoothstep(0.2, 0.0, d);
        gl_FragColor = vec4(vColor * (0.75 + core * 0.5), a * vAlpha);
      }
    `,
  });
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  points.renderOrder = 2;
  return { points, material, dispose: () => { geo.dispose(); material.dispose(); dataTex.dispose(); } };
}
