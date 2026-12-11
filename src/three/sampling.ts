import * as THREE from 'three';

/**
 * Amostragem genérica de superfície para o sistema de matéria (PLAN-v4 §3).
 * Entrada: qualquer BufferGeometry (indexada ou não) com `position`, opcionalmente `normal` e `role`
 * (float 0..3: obj, obj2, accA, accB). Sem normais, usa normais de face (computeVertexNormals em não-indexada).
 * Saída: amostras no espaço local da geometria com normal, `rank` (0 = aresta/contorno … 1 = interior) e papel de cor.
 *   - 22% das amostras ficam sobre arestas vivas (ângulo diedro ≥ 25°, ou bordas abertas), com rank ≈ 0;
 *   - 78% por área; rank = percentil da distância à aresta mais próxima (+ ruído), então a distribuição é uniforme.
 */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SurfaceSet {
  count: number;
  pos: Float32Array;
  nrm: Float32Array;
  rank: Float32Array;
  /** 0..4 (4 = logo, cor pelo gradiente oficial) */
  role: Float32Array;
  min: THREE.Vector3;
  max: THREE.Vector3;
  /** raio máximo a partir da origem local */
  radius: number;
  /** fração das amostras sobre arestas vivas e o ângulo usado */
  edgeShare: number;
  edgeAngle: number;
}

export const EDGE_SHARE = 0.22;

interface Tris {
  n: number;
  P: Float32Array; // 9 por triângulo
  N: Float32Array; // 9 por triângulo
  R: Float32Array; // 1 por triângulo
  FN: Float32Array; // normal de face (3 por triângulo)
  area: Float64Array;
  total: number;
}

function readTriangles(geo: THREE.BufferGeometry, defaultRole: number): Tris {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.getAttribute('position');
  let nrm = g.getAttribute('normal');
  if (!nrm) {
    const c = g.clone();
    c.computeVertexNormals();
    nrm = c.getAttribute('normal');
  }
  const role = g.getAttribute('role');
  const n = Math.floor(pos.count / 3);
  const P = new Float32Array(n * 9), N = new Float32Array(n * 9), R = new Float32Array(n), FN = new Float32Array(n * 3);
  const area = new Float64Array(n);
  let total = 0;
  for (let t = 0; t < n; t++) {
    for (let k = 0; k < 3; k++) {
      const v = t * 3 + k;
      P[t * 9 + k * 3] = pos.getX(v); P[t * 9 + k * 3 + 1] = pos.getY(v); P[t * 9 + k * 3 + 2] = pos.getZ(v);
      N[t * 9 + k * 3] = nrm.getX(v); N[t * 9 + k * 3 + 1] = nrm.getY(v); N[t * 9 + k * 3 + 2] = nrm.getZ(v);
    }
    R[t] = role ? role.getX(t * 3) : defaultRole;
    const ax = P[t * 9 + 3] - P[t * 9], ay = P[t * 9 + 4] - P[t * 9 + 1], az = P[t * 9 + 5] - P[t * 9 + 2];
    const bx = P[t * 9 + 6] - P[t * 9], by = P[t * 9 + 7] - P[t * 9 + 1], bz = P[t * 9 + 8] - P[t * 9 + 2];
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
    const l = Math.hypot(cx, cy, cz);
    area[t] = l * 0.5;
    if (l > 1e-14) { FN[t * 3] = cx / l; FN[t * 3 + 1] = cy / l; FN[t * 3 + 2] = cz / l; }
    total += area[t];
  }
  return { n, P, N, R, FN, area, total };
}

interface Edges {
  /** a(xyz) b(xyz) por aresta */
  seg: Float32Array;
  nrm: Float32Array;
  role: Float32Array;
  cum: Float64Array;
  total: number;
  count: number;
}

function featureEdges(T: Tris, diag: number, angleDeg: number): Edges {
  const q = diag * 1e-5;
  const vid = new Map<string, number>();
  const vids = new Int32Array(T.n * 3);
  for (let i = 0; i < T.n * 3; i++) {
    const t = Math.floor(i / 3), k = i % 3;
    const key = `${Math.round(T.P[t * 9 + k * 3] / q)},${Math.round(T.P[t * 9 + k * 3 + 1] / q)},${Math.round(T.P[t * 9 + k * 3 + 2] / q)}`;
    let id = vid.get(key);
    if (id === undefined) { id = vid.size; vid.set(key, id); }
    vids[i] = id;
  }
  const emap = new Map<number, number>();
  const ea: number[] = [], eb: number[] = [], f1: number[] = [], f2: number[] = [];
  for (let t = 0; t < T.n; t++) {
    if (T.area[t] < 1e-12) continue;
    for (let k = 0; k < 3; k++) {
      const a = vids[t * 3 + k], b = vids[t * 3 + ((k + 1) % 3)];
      if (a === b) continue;
      const lo = Math.min(a, b), hi = Math.max(a, b);
      const key = lo * 4194304 + hi;
      const e = emap.get(key);
      if (e === undefined) {
        emap.set(key, ea.length);
        ea.push(t * 3 + k); eb.push(t * 3 + ((k + 1) % 3)); f1.push(t); f2.push(-1);
      } else if (f2[e] < 0) f2[e] = t;
    }
  }
  const cosT = Math.cos((angleDeg * Math.PI) / 180);
  const segs: number[] = [], nrms: number[] = [], roles: number[] = [], lens: number[] = [];
  for (let e = 0; e < ea.length; e++) {
    const A = f1[e], B = f2[e];
    let feat = B < 0;
    let nx = T.FN[A * 3], ny = T.FN[A * 3 + 1], nz = T.FN[A * 3 + 2];
    if (B >= 0) {
      const d = nx * T.FN[B * 3] + ny * T.FN[B * 3 + 1] + nz * T.FN[B * 3 + 2];
      if (d < cosT) feat = true;
      nx += T.FN[B * 3]; ny += T.FN[B * 3 + 1]; nz += T.FN[B * 3 + 2];
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
    }
    if (!feat) continue;
    const ia = ea[e], ib = eb[e];
    const pa = [T.P[Math.floor(ia / 3) * 9 + (ia % 3) * 3], T.P[Math.floor(ia / 3) * 9 + (ia % 3) * 3 + 1], T.P[Math.floor(ia / 3) * 9 + (ia % 3) * 3 + 2]];
    const pb = [T.P[Math.floor(ib / 3) * 9 + (ib % 3) * 3], T.P[Math.floor(ib / 3) * 9 + (ib % 3) * 3 + 1], T.P[Math.floor(ib / 3) * 9 + (ib % 3) * 3 + 2]];
    const len = Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]);
    if (len < 1e-9) continue;
    segs.push(pa[0], pa[1], pa[2], pb[0], pb[1], pb[2]);
    nrms.push(nx, ny, nz);
    roles.push(T.R[A]);
    lens.push(len);
  }
  const cum = new Float64Array(lens.length);
  let total = 0;
  for (let i = 0; i < lens.length; i++) { total += lens[i]; cum[i] = total; }
  return { seg: new Float32Array(segs), nrm: new Float32Array(nrms), role: new Float32Array(roles), cum, total, count: lens.length };
}

function bsearch(cum: Float64Array, v: number) {
  let lo = 0, hi = cum.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] < v) lo = mid + 1; else hi = mid;
  }
  return lo;
}

export function sampleSurface(geo: THREE.BufferGeometry, count: number, seed: number, defaultRole = 0): SurfaceSet {
  const rng = mulberry32(seed);
  const T = readTriangles(geo, defaultRole);
  const bb = new THREE.Box3();
  for (let i = 0; i < T.n * 3; i++) bb.expandByPoint(new THREE.Vector3(T.P[i * 3], T.P[i * 3 + 1], T.P[i * 3 + 2]));
  const diag = Math.max(1e-6, bb.getSize(new THREE.Vector3()).length());

  // arestas vivas: 25°; se a malha for toda arredondada (bevels com poucos segmentos), afrouxa até aparecerem
  let edges: Edges | null = null;
  let angle = 25;
  for (const a of [25, 14, 8]) {
    angle = a;
    edges = featureEdges(T, diag, a);
    if (edges.total >= 2.5 * Math.sqrt(T.total)) break;
  }
  const E = edges!;
  const nEdge = E.count > 0 ? Math.round(count * EDGE_SHARE) : 0;
  const pos = new Float32Array(count * 3), nrm = new Float32Array(count * 3), role = new Float32Array(count), rank = new Float32Array(count);

  // arestas
  for (let i = 0; i < nEdge; i++) {
    const e = bsearch(E.cum, rng() * E.total);
    const t = rng();
    for (let k = 0; k < 3; k++) pos[i * 3 + k] = E.seg[e * 6 + k] * (1 - t) + E.seg[e * 6 + 3 + k] * t;
    for (let k = 0; k < 3; k++) nrm[i * 3 + k] = E.nrm[e * 3 + k];
    role[i] = E.role[e];
    rank[i] = rng() * 0.03;
  }
  // interior por área
  const cumA = new Float64Array(T.n);
  let acc = 0;
  for (let t = 0; t < T.n; t++) { acc += T.area[t]; cumA[t] = acc; }
  for (let i = nEdge; i < count; i++) {
    const t = bsearch(cumA, rng() * acc);
    let u = rng(), v = rng();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const w = 1 - u - v;
    for (let k = 0; k < 3; k++) {
      pos[i * 3 + k] = T.P[t * 9 + k] * w + T.P[t * 9 + 3 + k] * u + T.P[t * 9 + 6 + k] * v;
      nrm[i * 3 + k] = T.N[t * 9 + k] * w + T.N[t * 9 + 3 + k] * u + T.N[t * 9 + 6 + k] * v;
    }
    const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]) || 1;
    nrm[i * 3] /= l; nrm[i * 3 + 1] /= l; nrm[i * 3 + 2] /= l;
    role[i] = T.R[t];
  }

  // rank do interior: percentil da distância à aresta mais próxima (grade espacial sobre as amostras de aresta)
  const nIn = count - nEdge;
  if (nEdge > 0 && nIn > 0) {
    const res = 32;
    const size = bb.getSize(new THREE.Vector3());
    const h = Math.max(size.x, size.y, size.z, 1e-6) / res * 1.0001;
    const cellOf = (x: number, y: number, z: number) => [
      Math.min(res - 1, Math.max(0, Math.floor((x - bb.min.x) / h))),
      Math.min(res - 1, Math.max(0, Math.floor((y - bb.min.y) / h))),
      Math.min(res - 1, Math.max(0, Math.floor((z - bb.min.z) / h))),
    ];
    const start = new Int32Array(res * res * res + 1);
    const cid = new Int32Array(nEdge);
    for (let i = 0; i < nEdge; i++) {
      const c = cellOf(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      cid[i] = (c[2] * res + c[1]) * res + c[0];
      start[cid[i] + 1]++;
    }
    for (let i = 0; i < start.length - 1; i++) start[i + 1] += start[i];
    const fill = start.slice(0, start.length - 1);
    const items = new Int32Array(nEdge);
    for (let i = 0; i < nEdge; i++) items[fill[cid[i]]++] = i;
    const dist = new Float32Array(nIn);
    for (let j = 0; j < nIn; j++) {
      const i = nEdge + j;
      const px = pos[i * 3], py = pos[i * 3 + 1], pz = pos[i * 3 + 2];
      const [cx, cy, cz] = cellOf(px, py, pz);
      let best = Infinity;
      for (let r = 0; r <= res; r++) {
        for (let z = Math.max(0, cz - r); z <= Math.min(res - 1, cz + r); z++)
          for (let y = Math.max(0, cy - r); y <= Math.min(res - 1, cy + r); y++)
            for (let x = Math.max(0, cx - r); x <= Math.min(res - 1, cx + r); x++) {
              if (Math.max(Math.abs(x - cx), Math.abs(y - cy), Math.abs(z - cz)) !== r) continue;
              const c = (z * res + y) * res + x;
              for (let k = start[c]; k < start[c + 1]; k++) {
                const e = items[k];
                const d = (pos[e * 3] - px) ** 2 + (pos[e * 3 + 1] - py) ** 2 + (pos[e * 3 + 2] - pz) ** 2;
                if (d < best) best = d;
              }
            }
        if (best < Infinity && Math.sqrt(best) <= r * h) break;
      }
      dist[j] = best;
    }
    const order = Array.from({ length: nIn }, (_, j) => j).sort((a, b) => dist[a] - dist[b]);
    for (let k = 0; k < nIn; k++) rank[nEdge + order[k]] = k / Math.max(1, nIn - 1);
    for (let j = 0; j < nIn; j++) rank[nEdge + j] = Math.min(1, Math.max(0, rank[nEdge + j] + (rng() - 0.5) * 0.1));
  } else {
    for (let i = nEdge; i < count; i++) rank[i] = rng();
  }

  // embaralha (partícula i recebe uma amostra qualquer, misturando arestas e interior)
  const perm = new Uint32Array(count);
  for (let i = 0; i < count; i++) perm[i] = i;
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = perm[i]; perm[i] = perm[j]; perm[j] = t;
  }
  const out: SurfaceSet = {
    count, pos: new Float32Array(count * 3), nrm: new Float32Array(count * 3), rank: new Float32Array(count), role: new Float32Array(count),
    min: bb.min.clone(), max: bb.max.clone(), radius: 0, edgeShare: nEdge / count, edgeAngle: angle,
  };
  let rmax = 0;
  for (let i = 0; i < count; i++) {
    const s = perm[i];
    for (let k = 0; k < 3; k++) { out.pos[i * 3 + k] = pos[s * 3 + k]; out.nrm[i * 3 + k] = nrm[s * 3 + k]; }
    out.rank[i] = rank[s];
    out.role[i] = role[s];
    rmax = Math.max(rmax, Math.hypot(out.pos[i * 3], out.pos[i * 3 + 1], out.pos[i * 3 + 2]));
  }
  out.radius = rmax;
  return out;
}

/**
 * Volume 3D (R8, linear) com o rank por posição local, para a máscara de revelação da malha. As amostras são
 * lançadas nas células e o vazio é preenchido por dilatação (média dos vizinhos); o que restar vira interior (1).
 */
export function buildRankVolume(set: SurfaceSet, res = 32) {
  const pad = 0.04;
  const size = new THREE.Vector3().subVectors(set.max, set.min);
  const min = set.min.clone().addScaledVector(size, -pad);
  const full = size.clone().multiplyScalar(1 + 2 * pad);
  full.x = Math.max(full.x, 1e-4); full.y = Math.max(full.y, 1e-4); full.z = Math.max(full.z, 1e-4);
  const N = res * res * res;
  const sum = new Float32Array(N), cnt = new Float32Array(N);
  for (let i = 0; i < set.count; i++) {
    const x = Math.min(res - 1, Math.floor(((set.pos[i * 3] - min.x) / full.x) * res));
    const y = Math.min(res - 1, Math.floor(((set.pos[i * 3 + 1] - min.y) / full.y) * res));
    const z = Math.min(res - 1, Math.floor(((set.pos[i * 3 + 2] - min.z) / full.z) * res));
    const c = (z * res + y) * res + x;
    sum[c] += set.rank[i];
    cnt[c]++;
  }
  const val = new Float32Array(N).fill(-1);
  for (let c = 0; c < N; c++) if (cnt[c] > 0) val[c] = sum[c] / cnt[c];
  for (let pass = 0; pass < 5; pass++) {
    const next = val.slice();
    for (let z = 0; z < res; z++) for (let y = 0; y < res; y++) for (let x = 0; x < res; x++) {
      const c = (z * res + y) * res + x;
      if (val[c] >= 0) continue;
      let s = 0, n = 0;
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const xx = x + dx, yy = y + dy, zz = z + dz;
        if (xx < 0 || yy < 0 || zz < 0 || xx >= res || yy >= res || zz >= res) continue;
        const v = val[(zz * res + yy) * res + xx];
        if (v >= 0) { s += v; n++; }
      }
      if (n) next[c] = s / n;
    }
    val.set(next);
  }
  const data = new Uint8Array(N);
  for (let c = 0; c < N; c++) data[c] = Math.round(255 * (val[c] < 0 ? 1 : val[c]));
  const tex = new THREE.Data3DTexture(data, res, res, res);
  tex.format = THREE.RedFormat;
  tex.type = THREE.UnsignedByteType;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.ClampToEdgeWrapping;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return { tex, min, size: full };
}

/**
 * Ordena as amostras pela altura (eixo `up`, no espaço local): dir = +1 deixa o índice crescer com a altura, -1 o
 * inverso. Com a paridade alternada ao longo da cadeia de objetos, a partícula que sai primeiro de cima de A chega
 * primeiro embaixo em B (PLAN-v5 §4): o fluxo é uma esteira, sem cruzar a si mesmo, e todas voam por tempos parecidos.
 * Devolve um novo conjunto (permutação) e a altura normalizada de cada amostra (0..1).
 */
export function orderByHeight(set: SurfaceSet, up: THREE.Vector3, dir: 1 | -1, seed = 5): { set: SurfaceSet; h: Float32Array } {
  const n = set.count;
  const key = new Float32Array(n);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) {
    const k = set.pos[i * 3] * up.x + set.pos[i * 3 + 1] * up.y + set.pos[i * 3 + 2] * up.z;
    key[i] = k;
    if (k < lo) lo = k;
    if (k > hi) hi = k;
  }
  const span = Math.max(1e-6, hi - lo);
  const rng = mulberry32(seed);
  const order = Array.from({ length: n }, (_, i) => i);
  const sk = new Float32Array(n);
  for (let i = 0; i < n; i++) sk[i] = (key[i] - lo) / span + (rng() - 0.5) * 0.02;
  order.sort((a, b) => (dir > 0 ? sk[a] - sk[b] : sk[b] - sk[a]));
  const out: SurfaceSet = {
    ...set,
    pos: new Float32Array(n * 3), nrm: new Float32Array(n * 3), rank: new Float32Array(n), role: new Float32Array(n),
  };
  const h = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const s = order[i];
    for (let k = 0; k < 3; k++) { out.pos[i * 3 + k] = set.pos[s * 3 + k]; out.nrm[i * 3 + k] = set.nrm[s * 3 + k]; }
    out.rank[i] = set.rank[s];
    out.role[i] = set.role[s];
    h[i] = (key[s] - lo) / span;
  }
  return { set: out, h };
}

/** Amostras de um objeto prontas para o fluxo contínuo: ordenadas pela chave espacial comum e com a "bordosidade" (edge). */
export interface FlowSet extends SurfaceSet {
  /** 1 = contorno (aresta viva ou silhueta), 0 = interior liso; calculado no assamento */
  edge: Float32Array;
  /** altura normalizada de tela (0 = base … 1 = topo) de cada amostra, na ordem final */
  h: Float32Array;
}

/**
 * Chave espacial comum (PLAN-v7 §2): as amostras de todos os objetos são ordenadas do topo para a base em `bands` faixas
 * de igual contagem e, dentro de cada faixa, da esquerda para a direita. Assim a partícula i do topo de A é a do topo de B,
 * e as trajetórias entre eles não se cruzam. `up`, `right` e `view` são os eixos de tela no espaço local do objeto.
 *
 * `edge`: contorno = arestas vivas (rank ≈ 0, do assamento) ∨ silhueta em relação à vista (1 − |n·view|)³; vale 0..1.
 */
export function orderFlow(set: SurfaceSet, up: THREE.Vector3, right: THREE.Vector3, view: THREE.Vector3, bands = 48): FlowSet {
  const n = set.count;
  const key = new Float32Array(n), kx = new Float32Array(n);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = set.pos[i * 3], y = set.pos[i * 3 + 1], z = set.pos[i * 3 + 2];
    const k = x * up.x + y * up.y + z * up.z;
    key[i] = k;
    kx[i] = x * right.x + y * right.y + z * right.z;
    if (k < lo) lo = k;
    if (k > hi) hi = k;
  }
  const span = Math.max(1e-6, hi - lo);
  const idx = new Uint32Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  // do topo para a base
  const byH = Array.from(idx).sort((a, b) => key[b] - key[a]);
  const per = Math.max(1, Math.ceil(n / bands));
  const order = new Uint32Array(n);
  for (let b = 0; b * per < n; b++) {
    const part = byH.slice(b * per, Math.min(n, (b + 1) * per)).sort((p, q) => kx[p] - kx[q]);
    for (let k = 0; k < part.length; k++) order[b * per + k] = part[k];
  }
  const out: FlowSet = {
    ...set,
    pos: new Float32Array(n * 3), nrm: new Float32Array(n * 3), rank: new Float32Array(n), role: new Float32Array(n),
    edge: new Float32Array(n), h: new Float32Array(n),
  };
  for (let i = 0; i < n; i++) {
    const s = order[i];
    for (let k = 0; k < 3; k++) { out.pos[i * 3 + k] = set.pos[s * 3 + k]; out.nrm[i * 3 + k] = set.nrm[s * 3 + k]; }
    out.rank[i] = set.rank[s];
    out.role[i] = set.role[s];
    out.h[i] = (key[s] - lo) / span;
    const feature = 1 - smoothstepN(0.02, 0.14, set.rank[s]);
    const nv = Math.abs(set.nrm[s * 3] * view.x + set.nrm[s * 3 + 1] * view.y + set.nrm[s * 3 + 2] * view.z);
    const sil = Math.pow(1 - Math.min(1, nv), 3);
    out.edge[i] = Math.max(feature, sil * 0.9);
  }
  return out;
}
function smoothstepN(a: number, b: number, v: number) {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
