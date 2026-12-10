import * as THREE from 'three';
import { FORMATION_COUNT, type FormationSet } from './formations';
import { createLightUniforms, type LightUniforms } from './lighting';

/**
 * All formations live in one float texture (one square tile per formation). The vertex shader
 * fetches the "from" and "to" positions and interpolates with a per-particle stagger, adding an
 * orbital swirl mid-transition. Nothing is recomputed on the CPU per frame.
 */
export function createParticles(set: FormationSet, lights: LightUniforms = createLightUniforms()) {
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
      uKeyDir: lights.uKeyDir,
      uLightMode: { value: 0 },
      uGain: { value: 1 },
    },
    vertexShader: /* glsl */ `
      uniform sampler2D uData;
      uniform float uSide, uFrom, uTo, uMix, uTime, uSize, uPR, uAlpha, uReduced, uLightMode, uGain;
      uniform vec4 uHi;
      uniform vec3 uKeyDir;
      attribute vec2 aRef;
      attribute vec3 aColor;
      attribute vec4 aRand;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vCore;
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
        // mais perto da câmera: maior e mais brilhante (profundidade em primeiro/segundo plano)
        float near = smoothstep(16.0, 5.0, -mv.z);
        // mínimo de ~1.5px de núcleo nítido (o disco ocupa ~46% do sprite)
        gl_PointSize = max(uSize * size * (0.55 + aRand.y * 0.9) * (0.8 + 0.5 * near) * uPR / -mv.z, 3.4);
        float hi = uHi.w * (1.0 - smoothstep(0.05, 0.5, distance(p, uHi.xyz)));
        // lado iluminado pela luz principal: normal aproximada = direção a partir do centro da formação
        vec3 nrm = normalize(mat3(modelViewMatrix) * normalize(p + vec3(0.0001)));
        float lit = mix(0.62, 1.3, smoothstep(-0.45, 0.85, dot(nrm, normalize(uKeyDir))));
        float variance = 0.72 + 0.56 * aRand.x;
        vColor = aColor * lit * variance * (0.78 + 0.45 * near) * (1.0 + hi * 0.8) + hi * 0.2;
        vCore = 0.8;
        float reducedFade = mix(abs(uMix * 2.0 - 1.0), 1.0, motion);
        float twinkle = mix(1.0, 0.82 + 0.18 * sin(uTime * 1.7 + aRand.z * 60.0), motion);
        vAlpha = uAlpha * uGain * reducedFade * twinkle * (aRand.w > 0.5 ? 0.8 : 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uLightMode;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vCore;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        // disco nítido com borda suavizada + núcleo quente + halo curto (≤ 2x o núcleo)
        float disc = 1.0 - smoothstep(0.17, 0.23, d);
        float core = pow(smoothstep(0.5, 0.0, d), 2.2);
        float halo = exp(-pow(d / 0.2, 2.0)) * 0.45;
        float a = clamp(max(disc, halo), 0.0, 1.0);
        vec3 col = vColor * (1.0 + vCore * core);
        if (uLightMode > 0.5) {
          // tema claro: partículas quase brancas viram tinta escura; demais mais saturadas e escuras
          float lum = dot(col, vec3(0.299, 0.587, 0.114));
          col = mix(col * 0.78, vec3(0.12, 0.16, 0.22), smoothstep(0.82, 1.1, lum));
          gl_FragColor = vec4(col * a * vAlpha, a * vAlpha);
        } else {
          gl_FragColor = vec4(col, a * vAlpha);
        }
      }
    `,
  });
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  points.renderOrder = 2;
  /** Tema claro usa NormalBlending com saída pré-multiplicada; os escuros somam luz. */
  const setBlendMode = (light: boolean) => {
    material.blending = light ? THREE.NormalBlending : THREE.AdditiveBlending;
    material.premultipliedAlpha = light;
    material.uniforms.uLightMode.value = light ? 1 : 0;
    material.needsUpdate = true;
  };
  return { points, material, setBlendMode, dispose: () => { geo.dispose(); material.dispose(); dataTex.dispose(); } };
}
