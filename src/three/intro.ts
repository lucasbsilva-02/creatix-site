import * as THREE from 'three';
import { LOGO_GRADIENT, SYMBOL_VIEWBOX } from '../brand/logo';
import { DZ_NOISE_GLSL, type DissolveUniforms } from './dissolve';
import { centerlinePointAt, LOGO_K, SYM_CX, SYM_CY } from './logo3d';
import { MATTER_COUNT } from './matter';
import { buildRibbonPath, headParam, pathTexture, PATH_SAMPLES, ribbonSpecs, writeTime, type RibbonPath } from './ribbon';
import { mulberry32, sampleSurface } from './sampling';

/**
 * Linha do tempo da abertura v4 (segundos, ≈ 8,0 s). A faixa é feita só de partículas (IntroMatter); tudo é
 * construído em unidades locais da logo e filho do pivot dela, então escala com o palco do estado 0.
 */
export const INTRO = {
  /** cor base pura */
  empty: 0.5,
  /** poeira rarefeita aparece e gira */
  dustIn: 0.5,
  dustOut: 6.4,
  /** os fluxos de partículas entram em cena e viram faixas helicoidais */
  bandStart: 1.15,
  /** a cabeça das faixas chega ao símbolo e começa a escrevê-lo */
  writeStart: 4.1,
  /** última partícula pousada */
  landEnd: 6.4,
  /** a malha plana (unlit) cresce a partir das arestas e as partículas somem nela */
  solidStart: 6.4,
  solidEnd: 6.9,
  /** troca para o SVG, revelação do wordmark */
  handoff: 7.0,
  /** entrega para a página (intro-out) */
  done: 8.0,
};

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** Chegada suave: arranque calmo, desaceleração longa. */
export function ease(t: number) {
  t = clamp01(t);
  const cubic = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const sine = -(Math.cos(Math.PI * t) - 1) / 2;
  return cubic * 0.5 + sine * 0.5;
}

/** Solidez (0..1) da logo plana durante a abertura. */
export const introSolid = (t: number) => ease((t - INTRO.solidStart) / (INTRO.solidEnd - INTRO.solidStart));

/** Gradiente oficial (sRGB 0..1) em coordenadas do símbolo. */
export function gradientAt(x: number, y: number): [number, number, number] {
  const g = LOGO_GRADIENT;
  const dx = g.x2 - g.x1, dy = g.y2 - g.y1;
  const t = clamp01(((x - g.x1) * dx + (y - g.y1) * dy) / (dx * dx + dy * dy));
  const col = (h: string) => { const c = new THREE.Color().set(h).convertLinearToSRGB(); return [c.r, c.g, c.b]; };
  let c = col(g.stops[0].color);
  for (let i = 1; i < g.stops.length; i++) {
    const a = g.stops[i - 1].offset, b = g.stops[i].offset;
    const k = clamp01((t - a) / Math.max(b - a, 1e-5));
    const n = col(g.stops[i].color);
    c = c.map((v, j) => v + (n[j] - v) * k);
  }
  return [c[0], c[1], c[2]];
}

/** Triângulos da face frontal da logo (xy plano oficial = aFlat, z da face), para amostrar onde as partículas pousam. */
export function logoFrontGeometry(logo: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = logo.getAttribute('position'), nrm = logo.getAttribute('normal'), flat = logo.getAttribute('aFlat');
  const zmax = logo.boundingBox!.max.z;
  const idx = logo.index;
  const triCount = idx ? idx.count / 3 : pos.count / 3;
  const out: number[] = [];
  const at = (t: number, k: number) => (idx ? idx.getX(t * 3 + k) : t * 3 + k);
  for (let t = 0; t < triCount; t++) {
    let ok = true;
    for (let k = 0; k < 3 && ok; k++) {
      const v = at(t, k);
      if (nrm.getZ(v) < 0.99 || Math.abs(pos.getZ(v) - zmax) > 1e-3) ok = false;
    }
    if (!ok) continue;
    for (let k = 0; k < 3; k++) {
      const v = at(t, k);
      out.push(flat.getX(v), flat.getY(v), zmax);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  const n = new Float32Array(out.length);
  for (let i = 0; i < n.length; i += 3) n[i + 2] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  return g;
}

const VERT = /* glsl */ `
uniform sampler2D uPath;
uniform float uW, uT, uPx, uFade, uAmb;
uniform vec4 uRib[4];
uniform vec4 uRibB[4];
uniform float uDissolveL, uSeedL, uKL, uFrontZ;
uniform vec3 uKeyDir, uKeyColor, uFillColor, uCoral, uMagenta;
attribute vec4 aB;
attribute vec4 aL;
attribute vec4 aLC;
varying vec3 vColor;
varying float vA;
varying float vLand;
const float PI = 3.14159265;
${DZ_NOISE_GLSL}
float easeIO(float t) { t = clamp(t, 0.0, 1.0); float c = t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0; float s = -(cos(PI * t) - 1.0) / 2.0; return 0.5 * c + 0.5 * s; }
float mixLin(float t) { return 0.5 * t + 0.5 * easeIO(t); }
float headAt(vec4 rb, float ps, float t) {
  if (t <= rb.x) return 0.0;
  if (t < rb.y) return ps * mixLin((t - rb.x) / (rb.y - rb.x));
  return ps + (1.0 - ps) * mixLin((t - rb.y) / (rb.z - rb.y));
}
vec3 srgbToLin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
void pathAt(int r, float u, out vec3 c, out vec3 n, out vec3 b, out float hw, out float hd, out float grad) {
  float fu = clamp(u, 0.0, 1.0) * (uW - 1.0);
  int i0 = int(floor(fu));
  int i1 = min(i0 + 1, int(uW) - 1);
  float fr = fu - float(i0);
  vec4 a0 = mix(texelFetch(uPath, ivec2(i0, r * 3), 0), texelFetch(uPath, ivec2(i1, r * 3), 0), fr);
  vec4 b0 = mix(texelFetch(uPath, ivec2(i0, r * 3 + 1), 0), texelFetch(uPath, ivec2(i1, r * 3 + 1), 0), fr);
  vec4 c0 = mix(texelFetch(uPath, ivec2(i0, r * 3 + 2), 0), texelFetch(uPath, ivec2(i1, r * 3 + 2), 0), fr);
  c = a0.xyz; hw = a0.w; n = normalize(b0.xyz); hd = b0.w; b = normalize(c0.xyz); grad = c0.w;
}
void main() {
  int r = int(aB.w + 0.5);
  vec4 rb = uRib[r];
  float ps = uRibB[r].x;
  float f = position.x, ww = position.y, tt = position.z;
  float hd0 = headAt(rb, ps, uT);
  float bandEff = min(rb.w, hd0);
  float u = hd0 - bandEff * (1.0 - f) + sin(uT * 1.3 + aB.x * 40.0) * 0.003;
  vec3 c, n, b; float hw, hd, grad;
  pathAt(r, u, c, n, b, hw, hd, grad);
  float ripple = 1.0 + 0.12 * sin(u * 90.0 - uT * 2.2 + aB.x * 6.0);
  vec3 pS = c + n * (ww * hw * ripple) + b * (tt * hd);
  vec3 Nl = normalize(n * ww + b * tt + 1e-4);

  // pousar: do fluxo para a amostra da superfície do símbolo, num arco suave
  float lp = clamp((uT - aL.w) / aB.z, 0.0, 1.0);
  float e = easeIO(lp);
  vec3 pL = vec3(aL.xy, 0.0);
  vec3 pos = mix(pS, pL, e);
  pos.z += sin(PI * e) * 0.9 * (aB.x - 0.5);
  vLand = lp;

  float bandA = smoothstep(0.0, 0.12, f) * smoothstep(rb.x, rb.x + 0.45, uT);
  float a = mix(bandA, 1.0, lp);
  float thr = dzThr(aB.y, vec3(aL.xy, uFrontZ), uKL, uSeedL);
  float x = (1.0 - uDissolveL) * 1.25 - 0.12;
  a *= 1.0 - smoothstep(0.0, 0.1, x - thr);
  vA = a * uFade;

  vec3 base = mix(mix(uCoral, uMagenta, clamp(grad + (aB.x - 0.5) * 0.18, 0.0, 1.0)), srgbToLin(aLC.rgb), lp);
  vec3 Nv = normalize(normalMatrix * Nl);
  float wrap = clamp(dot(Nv, normalize(uKeyDir)) * 0.6 + 0.4, 0.0, 1.0);
  vec3 lit = base * (uAmb * uFillColor + uKeyColor * wrap * 1.05);
  vColor = mix(lit, base, lp);

  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  mv.z += 0.03 * lp;
  gl_Position = projectionMatrix * mv;
  if (vA < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  float near = clamp(10.0 / max(-mv.z, 1.0), 0.8, 1.3);
  gl_PointSize = (1.25 + 0.75 * fract(aB.x * 7.3)) * uPx * near * (1.0 + 0.45 * lp);
}
`;

const FRAG = /* glsl */ `
varying vec3 vColor;
varying float vA;
varying float vLand;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float a = (1.0 - smoothstep(0.7, 1.0, length(c) * 2.0)) * vA;
  if (a < 0.02) discard;
  gl_FragColor = vec4(vColor, a);
  #if defined( TONE_MAPPING )
  gl_FragColor.rgb = mix(toneMapping(gl_FragColor.rgb), gl_FragColor.rgb, vLand);
  #endif
  #include <colorspace_fragment>
}
`;

/**
 * Faixas da abertura feitas só de partículas: cada partícula tem uma posição na faixa (fração, largura, espessura),
 * viaja com a cabeça da faixa ao longo da hélice, entra na linha-centro oficial e pousa numa amostra da superfície do
 * símbolo no instante em que a cabeça escreve aquele trecho. Sem malha de faixa.
 */
export class IntroMatter {
  readonly points: THREE.Points;
  readonly count: number;
  readonly paths: RibbonPath[];
  private geo = new THREE.BufferGeometry();
  private mat: THREE.ShaderMaterial;
  private tex: THREE.DataTexture;

  constructor(
    quality: 'high' | 'mobile' | 'low',
    logoGeo: THREE.BufferGeometry,
    logoDz: DissolveUniforms,
    shared: { uKeyDir: { value: THREE.Vector3 }; uKeyColor: { value: THREE.Color }; uFillColor: { value: THREE.Color } },
  ) {
    const N = MATTER_COUNT[quality];
    this.count = N;
    const specs = ribbonSpecs(quality);
    this.paths = specs.map(buildRibbonPath);
    this.tex = pathTexture(this.paths);

    // amostras da face frontal do símbolo (xy plano oficial)
    const front = logoFrontGeometry(logoGeo);
    const land = sampleSurface(front, N, 9157, 4);
    front.dispose();

    // parâmetro c (0..1) de cada amostra ao longo da linha-centro
    const CP = 260;
    const cx = new Float32Array(CP + 1), cy = new Float32Array(CP + 1);
    for (let i = 0; i <= CP; i++) {
      const q = centerlinePointAt(i / CP);
      cx[i] = (q.x - SYM_CX) * LOGO_K; cy[i] = -(q.y - SYM_CY) * LOGO_K;
    }
    const cOf = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const x = land.pos[i * 3], y = land.pos[i * 3 + 1];
      let best = Infinity, bi = 0;
      for (let k = 0; k <= CP; k++) {
        const d = (cx[k] - x) ** 2 + (cy[k] - y) ** 2;
        if (d < best) { best = d; bi = k; }
      }
      cOf[i] = bi / CP;
    }

    // atribuição amostra → faixa: a faixa de cStart maior só recebe amostras à frente do seu ponto de entrada
    const rng = mulberry32(4242);
    const perm = Array.from({ length: N }, (_, i) => i);
    for (let i = N - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
    const taken = new Uint8Array(N);
    const owner = new Int16Array(N).fill(-1);
    const order = specs.map((_, i) => i).sort((a, b) => specs[b].cStart - specs[a].cStart);
    for (const ri of order) {
      let need = Math.round(N * specs[ri].share);
      if (ri === 0) need = N; // a principal fica com o resto
      for (const s of perm) {
        if (need <= 0) break;
        if (taken[s]) continue;
        if (cOf[s] + 1e-6 < specs[ri].cStart && ri !== 0) continue;
        taken[s] = 1; owner[s] = ri; need--;
      }
    }

    const posA = new Float32Array(N * 3), B = new Float32Array(N * 4), L = new Float32Array(N * 4), LC = new Uint8Array(N * 4);
    for (let s = 0; s < N; s++) {
      const ri = Math.max(0, owner[s]);
      const sp = specs[ri];
      const f = Math.pow(rng(), 0.9);
      // seção da faixa: triangular em largura e espessura (centro mais denso)
      const w = rng() + rng() - 1, th = rng() + rng() - 1;
      posA.set([f, w, th], s * 3);
      const x = clampUnit((cOf[s] - sp.cStart) / Math.max(1e-3, 1 - sp.cStart));
      const lag = (1 - f) * 0.55 * (sp.main ? 1 : 0.6) + rng() * 0.22;
      const T = writeTime(sp, x) + lag * 0.5;
      const dur = 0.55 + rng() * 0.5;
      B.set([rng(), land.rank[s], dur, ri], s * 4);
      L.set([land.pos[s * 3], land.pos[s * 3 + 1], 0, Math.min(T, 6.0)], s * 4);
      const sx = land.pos[s * 3] / LOGO_K + SYM_CX, sy = -land.pos[s * 3 + 1] / LOGO_K + SYM_CY;
      const [r, g, b] = gradientAt(sx, sy);
      LC.set([Math.round(r * 255), Math.round(g * 255), Math.round(b * 255), 255], s * 4);
    }
    this.geo.setAttribute('position', new THREE.BufferAttribute(posA, 3));
    this.geo.setAttribute('aB', new THREE.BufferAttribute(B, 4));
    this.geo.setAttribute('aL', new THREE.BufferAttribute(L, 4));
    this.geo.setAttribute('aLC', new THREE.BufferAttribute(LC, 4, true));

    const rib = specs.map((s) => new THREE.Vector4(s.t0, s.tMid, s.tEnd, s.bandLen));
    const ribB = this.paths.map((p) => new THREE.Vector4(p.ps, 0, 0, 0));
    while (rib.length < 4) { rib.push(new THREE.Vector4()); ribB.push(new THREE.Vector4()); }
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: true,
      depthTest: true,
      blending: THREE.NormalBlending,
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uPath: { value: this.tex },
        uW: { value: PATH_SAMPLES },
        uT: { value: 0 },
        uPx: { value: 1 },
        uFade: { value: 1 },
        uAmb: { value: 0.78 },
        uRib: { value: rib },
        uRibB: { value: ribB },
        uDissolveL: logoDz.uDissolve as { value: number },
        uSeedL: logoDz.uDzSeed as { value: number },
        uKL: logoDz.uDzNoiseK as { value: number },
        uFrontZ: { value: logoGeo.boundingBox!.max.z },
        uKeyDir: shared.uKeyDir,
        uKeyColor: shared.uKeyColor,
        uFillColor: shared.uFillColor,
        uCoral: { value: new THREE.Color('#F4614A') },
        uMagenta: { value: new THREE.Color('#E91E8C') },
      },
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
  }

  update(t: number, px: number) {
    this.mat.uniforms.uT.value = t;
    this.mat.uniforms.uPx.value = px;
    this.points.visible = t > INTRO.bandStart - 0.05 && t < INTRO.handoff + 0.2;
  }

  /** Cabeça (0..1) da faixa principal, para as medições. */
  headOf(i: number, t: number) {
    return headParam(this.paths[i].spec, this.paths[i].ps, t);
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.tex.dispose();
  }
}

const clampUnit = (v: number) => Math.min(1, Math.max(0, v));

/** viewBox do símbolo, para quem precisa do centro. */
export const SYMBOL_CENTER = [SYMBOL_VIEWBOX[0] + SYMBOL_VIEWBOX[2] / 2, SYMBOL_VIEWBOX[1] + SYMBOL_VIEWBOX[3] / 2] as const;
