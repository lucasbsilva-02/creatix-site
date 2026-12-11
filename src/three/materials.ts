import * as THREE from 'three';
import { dissolvable, type DissolveUniforms } from './dissolve';
import type { SceneColors } from './lighting';

/**
 * Materiais PBR e texturas procedurais compartilhadas dos objetos de produto (PLAN-v4 §4).
 *
 * Texturas: geradas uma vez por tamanho (512 px no high, 256 no mobile, 128 no low) em buffers brutos
 * (DataTexture, sem canvas: funciona também em node/vitest) e reaproveitadas por todos os objetos.
 * Cores: sempre derivadas de SceneColors (object, object2, accentA, accentB). Nada de cinza neutro.
 */

/** Opacidade nominal da sombra de contato (a de repouso; a cena a modula por dissolução e volume). */
export const CONTACT_OPACITY = 0.62;

export type MatKey =
  | 'alu' // alumínio anodizado escovado, cor do objeto
  | 'alu2' // alumínio escovado, cor do objeto 2
  | 'poly' // polímero fosco texturizado, objeto 2 escurecido
  | 'accA' // anodizado, acento A
  | 'accB' // anodizado, acento B
  | 'anod' // anodizado fino (elos): acento A, jateado, com um fio de verniz
  | 'p0' | 'p1' | 'p2' | 'p3' | 'p4' // degraus do processo (alumínio com cor própria por estação)
  | 'copper' // cobre-rosado
  | 'pcb' // máscara de solda vinho com verniz
  | 'ceramic' // cerâmica fosca com verniz
  | 'flex' // cabo flat / borracha rosada
  | 'grille' // chapa perfurada hexagonal
  | 'ledA' | 'ledB' // LEDs (emissivo baixo)
  | 'screen' // tela do notebook (emissivo desenhado em canvas)
  | 'screenB' // tela do smartphone
  | 'ui' // camada de interface sobre a tela
  | 'shadow'; // sombra de contato

export const MAT_ROLE: Record<MatKey, 0 | 1 | 2 | 3> = {
  alu: 0, ceramic: 0, grille: 0, alu2: 1, poly: 1, pcb: 1, flex: 1, screen: 1, screenB: 1, ui: 1, shadow: 1,
  accA: 2, anod: 2, copper: 2, ledA: 2, accB: 3, ledB: 3, p0: 0, p1: 0, p2: 0, p3: 0, p4: 0,
};

/** Metros de mundo (unidades do objeto) por repetição da textura, por material. */
export const UV_SCALE: Partial<Record<MatKey, number>> = {
  alu: 1 / 0.85, p0: 1 / 0.85, p1: 1 / 0.85, p2: 1 / 0.85, p3: 1 / 0.85, p4: 1 / 0.85, alu2: 1 / 0.85, accA: 1 / 0.85, accB: 1 / 0.85, anod: 1 / 0.85, copper: 1 / 0.7,
  poly: 1 / 0.4, ceramic: 1 / 0.9, flex: 1 / 0.5, pcb: 1 / 3.2,
};

/* ------------------------------------------------------------------------------------------ ruído */

function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Ruído de valor periódico (períodos inteiros px, py): a textura ladrilha sem emendas. */
function vnoise(x: number, y: number, px: number, py: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px;
  const y0 = ((yi % py) + py) % py, y1 = (y0 + 1) % py;
  const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed), c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function dataTex(size: number, data: Uint8Array, srgb = false): THREE.DataTexture {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  // anisotropia proporcional à resolução: texturas de 256/128 px (mobile/low) não têm detalhe fino para filtrar
  t.anisotropy = size >= 512 ? 4 : size >= 256 ? 2 : 1;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Campo de altura (0..1) -> mapa normal tangente (convenção OpenGL), com gradiente periódico. */
function heightToNormal(h: Float32Array, n: number, strength: number, rough?: Float32Array): Uint8Array {
  const out = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const l = h[j * n + ((i + n - 1) % n)], r = h[j * n + ((i + 1) % n)];
      const d = h[((j + n - 1) % n) * n + i], u = h[((j + 1) % n) * n + i];
      let nx = (l - r) * strength, ny = (d - u) * strength, nz = 1;
      const il = 1 / Math.hypot(nx, ny, nz);
      nx *= il; ny *= il; nz *= il;
      const k = (j * n + i) * 4;
      out[k] = Math.round((nx * 0.5 + 0.5) * 255);
      out[k + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[k + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out[k + 3] = rough ? Math.round(rough[j * n + i] * 255) : 255;
    }
  }
  return out;
}

function fbm(n: number, layers: [number, number, number][], seed: number): Float32Array {
  // laço por camada (sem closure por pixel); a soma segue a mesma ordem de camadas por pixel, então o resultado é idêntico
  const acc = new Float64Array(n * n);
  let norm = 0;
  for (const [, , a] of layers) norm += a;
  for (let k = 0; k < layers.length; k++) {
    const [fx, fy, a] = layers[k];
    const sd = seed + k * 17;
    for (let j = 0; j < n; j++) {
      const y = (j / n) * fy;
      const row = j * n;
      for (let i = 0; i < n; i++) acc[row + i] += a * vnoise((i / n) * fx, y, fx, fy, sd);
    }
  }
  const h = new Float32Array(n * n);
  for (let i = 0; i < h.length; i++) h[i] = acc[i] / norm;
  return h;
}

function toRoughG(h: Float32Array, lo: number, hi: number): Float32Array {
  const r = new Float32Array(h.length);
  for (let i = 0; i < h.length; i++) r[i] = lo + (hi - lo) * Math.min(1, Math.max(0, (h[i] - 0.25) * 2));
  return r;
}

/* ------------------------------------------------------------------------------------------ texturas */

export interface SharedTextures {
  /** normal escovado (estrias ao longo de u) com roughness no alfa; usar com roughnessMap = o próprio canal G? (ver nota) */
  brushedN: THREE.DataTexture;
  brushedR: THREE.DataTexture;
  grainN: THREE.DataTexture;
  grainR: THREE.DataTexture;
  hexAlpha: THREE.DataTexture;
  hexN: THREE.DataTexture;
  traceN: THREE.DataTexture;
  radial: THREE.DataTexture;
  size: number;
}

const cache = new Map<number, SharedTextures>();

/** Raio (unidades de mundo) do hexágono da grade; a textura cobre 3r x sqrt(3)r. */
export const HEX_R = 0.075;

export function getTextures(size: number): SharedTextures {
  const hit = cache.get(size);
  if (hit) return hit;
  const n = size;

  // escovado: estrias longas ao longo de u (fx baixo, fy alto)
  const hb = fbm(n, [[2, 36, 1], [3, 84, 0.7], [5, 150, 0.4]], 7);
  const brushedN = dataTex(n, heightToNormal(hb, n, n * 0.0036));
  const gR = toRoughG(hb, 0.9, 1.0);
  const brushedR = dataTex(n, grayG(gR, n));

  // micro-relevo de polímero (grão isotrópico)
  const hg = fbm(n, [[40, 40, 1], [90, 90, 0.6], [160, 160, 0.3]], 31);
  const grainN = dataTex(n, heightToNormal(hg, n, n * 0.0032));
  const grainR = dataTex(n, grayG(toRoughG(hg, 0.8, 1.0), n));

  // grade hexagonal: alfa (buraco = 0) + normal com chanfro ao redor do furo
  const ha = new Float32Array(n * n);
  const hh = new Float32Array(n * n);
  const apothem = Math.sqrt(3) / 2;
  const HEX_CENTERS = [0, 0, 1.5, apothem, 3, 0, 1.5, -apothem, 0, Math.sqrt(3), 3, Math.sqrt(3), 1.5, apothem * 3];
  const hexD = (x: number, y: number) => Math.max(Math.abs(y), Math.abs(x) * apothem + Math.abs(y) * 0.5);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n) * 3, y = ((j + 0.5) / n) * Math.sqrt(3);
      // dois centros por período: (0,0) e (1.5, sqrt(3)/2); considera vizinhos para o ladrilhamento
      let d = 9;
      for (let c = 0; c < HEX_CENTERS.length; c += 2) d = Math.min(d, hexD(x - HEX_CENTERS[c], y - HEX_CENTERS[c + 1]));
      const rel = d / apothem; // 0 centro, 1 borda do hexágono
      ha[j * n + i] = rel < 0.74 ? 0 : 1;
      hh[j * n + i] = Math.min(1, Math.max(0, (rel - 0.66) / 0.16));
    }
  }
  const aData = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) { aData[i * 4] = aData[i * 4 + 1] = aData[i * 4 + 2] = aData[i * 4 + 3] = ha[i] * 255; }
  const hexAlpha = dataTex(n, aData);
  const hexN = dataTex(n, heightToNormal(hh, n, n * 0.05));

  // trilhas em relevo da placa
  const ht = new Float32Array(n * n);
  const stamp = (cx: number, cy: number, r: number, v: number) => {
    const r2 = r * r;
    for (let j = Math.floor(cy - r); j <= Math.ceil(cy + r); j++) for (let i = Math.floor(cx - r); i <= Math.ceil(cx + r); i++) {
      if ((i - cx) ** 2 + (j - cy) ** 2 <= r2) { const ii = ((i % n) + n) % n, jj = ((j % n) + n) % n; ht[jj * n + ii] = Math.max(ht[jj * n + ii], v); }
    }
  };
  const rnd = (() => { let s = 1234567; return () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296); })();
  const tw = Math.max(1.4, n / 180);
  for (let t = 0; t < 44; t++) {
    let x = rnd() * n, y = rnd() * n;
    let dir = Math.floor(rnd() * 4) * 2; // 0..7 em passos de 45 graus
    const dirs = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
    stamp(x, y, tw * 2.4, 1);
    const segs = 3 + Math.floor(rnd() * 4);
    for (let sgi = 0; sgi < segs; sgi++) {
      const len = (0.05 + rnd() * 0.18) * n;
      const [dx, dy] = dirs[dir % 8];
      const m = Math.hypot(dx, dy);
      for (let s = 0; s < len; s += 0.6) { stamp(x + (dx / m) * s, y + (dy / m) * s, tw, 0.85); }
      x += (dx / m) * len; y += (dy / m) * len;
      dir += rnd() < 0.5 ? 1 : 7;
    }
    stamp(x, y, tw * 2.2, 1);
  }
  // suaviza (caixa 3x3) para bordas macias
  const hs = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let a = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) a += ht[((j + dj + n) % n) * n + ((i + di + n) % n)];
    hs[j * n + i] = a / 9;
  }
  const traceN = dataTex(n, heightToNormal(hs, n, n * 0.03));

  // sombra de contato: gradiente radial escuro (alfa em G)
  const rs = 128;
  const rd = new Uint8Array(rs * rs * 4);
  for (let j = 0; j < rs; j++) for (let i = 0; i < rs; i++) {
    const x = (i + 0.5) / rs * 2 - 1, y = (j + 0.5) / rs * 2 - 1;
    const r = Math.min(1, Math.hypot(x, y));
    const a = Math.pow(1 - r, 1.8) * (1 - r * r * 0.0);
    const k = (j * rs + i) * 4;
    rd[k] = rd[k + 1] = rd[k + 2] = rd[k + 3] = Math.round(Math.min(1, a) * 255);
  }
  const radial = dataTex(rs, rd);
  radial.wrapS = radial.wrapT = THREE.ClampToEdgeWrapping;

  const out = { brushedN, brushedR, grainN, grainR, hexAlpha, hexN, traceN, radial, size: n };
  cache.set(size, out);
  return out;
}

function grayG(g: Float32Array, n: number): Uint8Array {
  const out = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) { const v = Math.round(g[i] * 255); out[i * 4] = v; out[i * 4 + 1] = v; out[i * 4 + 2] = v; out[i * 4 + 3] = 255; }
  return out;
}

/* ------------------------------------------------------------------------------------------ materiais */

export interface MatSet {
  get(key: MatKey): THREE.MeshStandardMaterial;
  setColors(c: SceneColors): void;
  all(): THREE.MeshStandardMaterial[];
  dispose(): void;
}

const tmp = new THREE.Color();

/**
 * Cria sob demanda os materiais de um objeto. Todos passam por dissolvable(); vertexColors fica ligado para que
 * peças possam escurecer (frestas, furos) sem material extra.
 */
export function createMatSet(texSize: number, dz: DissolveUniforms, tex = getTextures(texSize)): MatSet {
  const m = new Map<MatKey, THREE.MeshStandardMaterial>();
  const make = (k: MatKey): THREE.MeshStandardMaterial => {
    let mat: THREE.MeshStandardMaterial;
    const metal = (rough: number, metalness: number, normalScale = 0.3) => {
      const x = new THREE.MeshStandardMaterial({ roughness: rough, metalness });
      x.normalMap = tex.brushedN; x.roughnessMap = tex.brushedR; x.normalScale.set(normalScale, normalScale);
      return x;
    };
    switch (k) {
      case 'alu': case 'p0': case 'p1': case 'p2': case 'p3': case 'p4': mat = metal(0.38, 0.8); break;
      case 'alu2': mat = metal(0.42, 0.74); break;
      case 'accA': case 'accB': mat = metal(0.42, 0.6, 0.2); break;
      case 'anod': {
        // anodizado jateado: metal colorido, rugosidade média e um fio de verniz que desenha a aresta
        const p = new THREE.MeshPhysicalMaterial({ roughness: 0.46, metalness: 0.55, clearcoat: 0.18, clearcoatRoughness: 0.4 });
        p.normalMap = tex.brushedN; p.roughnessMap = tex.brushedR; p.normalScale.set(0.14, 0.14);
        mat = p; break;
      }
      case 'copper': mat = metal(0.34, 0.85, 0.3); break;
      case 'poly': {
        mat = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.05 });
        mat.normalMap = tex.grainN; mat.roughnessMap = tex.grainR; mat.normalScale.set(0.5, 0.5);
        break;
      }
      case 'flex': {
        mat = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.15 });
        mat.normalMap = tex.grainN; mat.normalScale.set(0.25, 0.25);
        break;
      }
      case 'ceramic': {
        const p = new THREE.MeshPhysicalMaterial({ roughness: 0.62, metalness: 0, clearcoat: 0.22, clearcoatRoughness: 0.5, sheen: 0.35, sheenRoughness: 0.7 });
        p.normalMap = tex.grainN; p.normalScale.set(0.3, 0.3);
        mat = p; break;
      }
      case 'pcb': {
        const p = new THREE.MeshPhysicalMaterial({ roughness: 0.55, metalness: 0.1, clearcoat: 0.75, clearcoatRoughness: 0.28 });
        p.normalMap = tex.traceN; p.normalScale.set(0.9, 0.9);
        mat = p; break;
      }
      case 'grille': {
        mat = metal(0.4, 0.78, 0.6);
        mat.normalMap = tex.hexN; mat.alphaMap = tex.hexAlpha; mat.alphaTest = 0.5; mat.roughnessMap = null;
        mat.side = THREE.DoubleSide;
        break;
      }
      case 'ledA': case 'ledB':
        mat = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0, emissiveIntensity: 0.34 });
        break;
      case 'screen': case 'screenB':
        mat = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0, emissiveIntensity: 0.34 });
        mat.emissive.set(0xffffff);
        break;
      case 'ui':
        mat = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0, emissiveIntensity: 0.34, transparent: true, alphaTest: 0.02 });
        mat.emissive.set(0xffffff);
        break;
      case 'shadow': {
        const p = new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 1, metalness: 0, specularIntensity: 0, transparent: true, depthWrite: false });
        p.alphaMap = tex.radial; p.opacity = CONTACT_OPACITY;
        mat = p; break;
      }
    }
    mat.vertexColors = true;
    mat.envMapIntensity = 1;
    dissolvable(mat, dz);
    m.set(k, mat);
    return mat;
  };

  const setColors = (c: SceneColors) => {
    const set = (k: MatKey, col: THREE.Color) => { const x = m.get(k); if (x) x.color.copy(col); };
    set('alu', tmp.copy(c.object).lerp(c.key, 0.12).multiplyScalar(0.78));
    for (const k of ['p0', 'p1', 'p2', 'p3', 'p4'] as const) set(k, tmp.copy(c.object).lerp(c.key, 0.12).multiplyScalar(0.78));
    set('alu2', tmp.copy(c.object2).lerp(c.key, 0.18));
    set('poly', tmp.copy(c.object2).multiplyScalar(0.42));
    set('accA', c.accentA);
    set('anod', tmp.copy(c.accentA).lerp(c.object, 0.06).multiplyScalar(0.85));
    set('accB', c.accentB);
    // cobre-rosado: entre o acento A e a cor do objeto
    set('copper', tmp.copy(c.accentA).lerp(c.object, 0.5));
    set('flex', tmp.copy(c.object2).lerp(c.accentA, 0.22).multiplyScalar(0.8));
    set('ceramic', tmp.copy(c.object).lerp(c.key, 0.1).multiplyScalar(0.94));
    const cer = m.get('ceramic') as THREE.MeshPhysicalMaterial | undefined;
    if (cer) cer.sheenColor.copy(c.object).lerp(c.accentA, 0.25);
    set('pcb', tmp.copy(c.object2).lerp(c.accentB, 0.18).multiplyScalar(0.5));
    set('grille', tmp.copy(c.object).lerp(c.key, 0.12).multiplyScalar(0.78));
    for (const [k, acc] of [['ledA', c.accentA], ['ledB', c.accentB]] as const) {
      const x = m.get(k);
      if (x) { x.color.copy(acc).multiplyScalar(0.55); x.emissive.copy(acc); }
    }
    for (const k of ['screen', 'screenB'] as const) {
      const scr = m.get(k);
      if (scr) scr.color.copy(c.object2).multiplyScalar(0.12);
    }
    set('shadow', tmp.copy(c.object2).multiplyScalar(0.07));
    const ui = m.get('ui');
    if (ui) ui.color.set(0x000000);
  };

  return {
    get: (k) => m.get(k) ?? make(k),
    setColors,
    all: () => [...m.values()],
    dispose: () => { for (const x of m.values()) x.dispose(); },
  };
}
