import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js';
import { createDissolve, dissolvable, dissolveDepthMaterial, type DissolveUniforms } from './dissolve';
import type { SceneColors } from './lighting';
import type { ObjectId } from './scrollState';

export interface Quality {
  /** segmentos de esferas/toros */
  seg: number;
  /** segmentos dos cantos arredondados */
  round: number;
  /** resolução radial dos tubos */
  tube: number;
}
export const QUALITY: Record<'high' | 'mobile' | 'low', Quality> = {
  high: { seg: 32, round: 4, tube: 12 },
  mobile: { seg: 16, round: 3, tube: 8 },
  low: { seg: 16, round: 2, tube: 6 },
};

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

/** Amostras uniformes por área na superfície de uma geometria (determinísticas pela semente). */
export function surfaceSamples(geo: THREE.BufferGeometry, count: number, seed: number): Float32Array {
  const sampler = new MeshSurfaceSampler(new THREE.Mesh(geo)) as MeshSurfaceSampler & { setRandomGenerator(f: () => number): MeshSurfaceSampler };
  sampler.setRandomGenerator(mulberry32(seed)).build();
  const out = new Float32Array(count * 3);
  const p = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    sampler.sample(p);
    out[i * 3] = p.x; out[i * 3 + 1] = p.y; out[i * 3 + 2] = p.z;
  }
  return out;
}

type Role = 'obj' | 'obj2' | 'accA' | 'accB';

/** Peça de geometria já posicionada no espaço do objeto, com o papel de cor. */
interface Part { geo: THREE.BufferGeometry; role: Role }

const place = (g: THREE.BufferGeometry, pos: [number, number, number], rot?: THREE.Euler, scale?: [number, number, number]) => {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(...pos),
    new THREE.Quaternion().setFromEuler(rot ?? new THREE.Euler()),
    new THREE.Vector3(...(scale ?? [1, 1, 1])),
  );
  g.applyMatrix4(m);
  return g;
};

function clean(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k);
  return n;
}

const rbox = (w: number, h: number, d: number, q: Quality, r: number) => clean(new RoundedBoxGeometry(w, h, d, q.round, r));

export interface SolidObject {
  id: ObjectId;
  /** recebe posição e escala do encaixe */
  pivot: THREE.Group;
  /** rotação-base da composição + movimento ocioso */
  group: THREE.Group;
  dz: DissolveUniforms;
  /** amostras de superfície (espaço do grupo) para a poeira */
  surface: THREE.BufferGeometry;
  /** 8 cantos da caixa (espaço do pivot, com a rotação-base aplicada, inflados) */
  hull: Float32Array;
  /** raio da esfera envolvente (espaço do grupo) */
  radius: number;
  fitMode: 'sphere' | 'hull';
  setColors(c: SceneColors): void;
  update(dt: number, time: number, reduced: boolean): void;
  setHighlight?(n: number): void;
  sample(count: number, seed: number): Float32Array;
  dispose(): void;
}

interface Built {
  parts: Part[];
  /** malhas instanciadas ou customizadas adicionadas além das partes mescladas */
  extra?: (add: (o: THREE.Object3D) => void, mats: Mats, dz: DissolveUniforms) => void;
  base: THREE.Euler;
  fitMode: 'sphere' | 'hull';
  idle?: (g: THREE.Group, t: number, base: THREE.Euler) => void;
  highlight?: (n: number) => void;
  tick?: (dt: number) => void;
  setColors?: (c: SceneColors) => void;
}

interface Mats { obj: THREE.MeshStandardMaterial; obj2: THREE.MeshStandardMaterial; accA: THREE.MeshStandardMaterial; accB: THREE.MeshStandardMaterial }

function makeMats(dz: DissolveUniforms): Mats {
  const mk = (rough: number, metal: number) => dissolvable(new THREE.MeshStandardMaterial({ roughness: rough, metalness: metal, envMapIntensity: 1 }), dz);
  return { obj: mk(0.5, 0.05), obj2: mk(0.55, 0.05), accA: mk(0.42, 0.08), accB: mk(0.42, 0.08) };
}

/* ------------------------------------------------------------------------------------------------ construtores */

function software(q: Quality): Built {
  const parts: Part[] = [];
  const slabs: { pos: [number, number, number]; size: [number, number, number]; bars: { x: number; w: number; y: number; acc?: 'accA' | 'accB' }[] }[] = [
    { pos: [-0.2, -0.76, 0], size: [2.8, 0.58, 1.8], bars: [{ x: 0, w: 1.3, y: 0.11 }, { x: 0.28, w: 0.8, y: -0.11, acc: 'accA' }] },
    { pos: [0.3, 0, 0.12], size: [2.5, 0.58, 1.7], bars: [{ x: 0, w: 0.9, y: 0.11 }, { x: 0.3, w: 1.35, y: -0.11 }, { x: 1.55, w: 0.45, y: 0.11, acc: 'accB' }] },
    { pos: [-0.25, 0.76, -0.06], size: [2.2, 0.58, 1.6], bars: [{ x: 0, w: 1.1, y: 0.11 }, { x: 0.3, w: 0.6, y: -0.11 }, { x: 1.0, w: 0.7, y: -0.11 }] },
  ];
  for (const s of slabs) {
    parts.push({ geo: place(rbox(...s.size, q, 0.11), s.pos), role: 'obj' });
    const front = s.pos[2] + s.size[2] / 2;
    for (const b of s.bars) {
      const x = s.pos[0] - s.size[0] / 2 + 0.28 + b.x + b.w / 2;
      parts.push({ geo: place(rbox(b.w, 0.1, 0.09, q, 0.03), [x, s.pos[1] + b.y, front + 0.03]), role: b.acc ?? 'obj2' });
    }
  }
  return {
    parts,
    base: new THREE.Euler(0.36, -0.52, 0),
    fitMode: 'hull',
    idle: (g, t, b) => {
      g.rotation.set(b.x + Math.sin(t * 0.31) * 0.025, b.y + Math.sin(t * 0.23) * 0.06, 0);
    },
  };
}

function ia(q: Quality): Built {
  const parts: Part[] = [];
  const center = new THREE.Vector3(0, 0, 0);
  const nodes: { p: THREE.Vector3; r: number; acc?: 'accA' | 'accB' }[] = [
    { p: new THREE.Vector3(-1.55, 0.75, 0.35), r: 0.28 },
    { p: new THREE.Vector3(-0.95, -1.0, 0.85), r: 0.18 },
    { p: new THREE.Vector3(0.15, 1.5, -0.25), r: 0.28, acc: 'accA' },
    { p: new THREE.Vector3(1.45, 0.95, 0.45), r: 0.18 },
    { p: new THREE.Vector3(1.6, -0.6, -0.45), r: 0.28 },
    { p: new THREE.Vector3(0.45, -1.55, 0.05), r: 0.18, acc: 'accB' },
    { p: new THREE.Vector3(-1.05, -0.25, 1.25), r: 0.18 },
    { p: new THREE.Vector3(-0.2, -0.15, -1.5), r: 0.18 },
  ];
  parts.push({ geo: place(clean(new THREE.SphereGeometry(0.46, q.seg, q.seg / 2)), [0, 0, 0]), role: 'obj' });
  for (const n of nodes) parts.push({ geo: place(clean(new THREE.SphereGeometry(n.r, q.seg, q.seg / 2)), n.p.toArray() as [number, number, number]), role: n.acc ?? 'obj' });
  const tube = (a: THREE.Vector3, b: THREE.Vector3, r: number) => {
    const len = a.distanceTo(b);
    const geo = clean(new THREE.CylinderGeometry(r, r, len, q.tube, 1, false));
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    const mid = a.clone().add(b).multiplyScalar(0.5);
    geo.applyMatrix4(new THREE.Matrix4().compose(mid, quat, new THREE.Vector3(1, 1, 1)));
    return geo;
  };
  for (const n of nodes) parts.push({ geo: tube(center, n.p, 0.05), role: 'obj2' });
  for (const [i, j] of [[0, 2], [2, 3], [3, 4], [4, 5], [1, 5], [0, 1], [6, 1]]) parts.push({ geo: tube(nodes[i].p, nodes[j].p, 0.035), role: 'obj2' });
  return {
    parts,
    base: new THREE.Euler(0.2, 0.3, 0),
    fitMode: 'sphere',
    idle: (g, t, b) => g.rotation.set(b.x + Math.sin(t * 0.27) * 0.03, b.y + Math.sin(t * 0.21) * 0.07, 0),
  };
}

function sites(q: Quality): Built {
  const parts: Part[] = [];
  parts.push({ geo: place(rbox(3.3, 2.3, 0.16, q, 0.09), [0, 0, 0]), role: 'obj2' });
  parts.push({ geo: place(rbox(3.3, 0.32, 0.2, q, 0.08), [0, 0.99, 0.02]), role: 'obj' });
  const dotRoles: Role[] = ['obj2', 'obj2', 'accA'];
  dotRoles.forEach((role, i) => parts.push({ geo: place(clean(new THREE.SphereGeometry(0.05, 12, 8)), [-1.36 + i * 0.16, 0.99, 0.13]), role }));
  parts.push({ geo: place(rbox(2.6, 0.84, 0.13, q, 0.07), [0.1, 0.25, 0.38]), role: 'obj' });
  [-0.95, 0, 0.95].forEach((x, i) => parts.push({ geo: place(rbox(0.8, 0.78, 0.13, q, 0.07), [x, -0.72, 0.58]), role: i === 1 ? 'obj' : 'obj' }));
  parts.push({ geo: place(rbox(0.95, 0.3, 0.12, q, 0.1), [-0.7, 0.02, 0.8]), role: 'accA' });
  return {
    parts,
    base: new THREE.Euler(0.22, -0.44, 0),
    fitMode: 'hull',
    idle: (g, t, b) => g.rotation.set(b.x + Math.sin(t * 0.29) * 0.025, b.y + Math.sin(t * 0.22) * 0.06, 0),
  };
}

function produtos(q: Quality): Built {
  const pitch = 0.74;
  const size = 0.66;
  const geo = new RoundedBoxGeometry(size, size, size, q.round, 0.08);
  geo.deleteAttribute('uv');
  const cells: { c: [number, number, number]; off: [number, number, number]; acc?: 'accA' | 'accB' }[] = [];
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
    if (x === 0 && y === 0 && z === 0) continue;
    cells.push({ c: [x, y, z], off: [0, 0, 0] });
  }
  const mark = (c: [number, number, number], off: [number, number, number], acc?: 'accA' | 'accB') => {
    const cell = cells.find((k) => k.c[0] === c[0] && k.c[1] === c[1] && k.c[2] === c[2])!;
    cell.off = off;
    if (acc) cell.acc = acc;
  };
  mark([1, 1, 1], [0.5, 0.55, 0.5], 'accA');
  mark([-1, 1, 1], [-0.35, 0.55, 0.55]);
  mark([1, -1, 1], [0.55, -0.4, 0.5], 'accB');
  mark([-1, -1, -1], [-0.5, -0.5, -0.5]);
  cells.find((k) => k.c.join() === '0,1,1')!.acc = 'accA';
  cells.find((k) => k.c.join() === '1,0,1')!.acc = 'accB';

  const parts: Part[] = cells.map((k) => ({
    geo: place(clean(geo.clone()), [k.c[0] * pitch + k.off[0], k.c[1] * pitch + k.off[1], k.c[2] * pitch + k.off[2]]),
    role: k.acc ?? 'obj',
  }));
  return {
    // `parts` serve à poeira e ao encaixe; a malha visível é a InstancedMesh criada em `extra`
    parts,
    extra: (add, mats, dz) => {
      const mesh = new THREE.InstancedMesh(clean(geo.clone()), mats.obj, cells.length);
      mesh.userData.instRole = true;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.customDepthMaterial = dissolveDepthMaterial(dz);
      const m = new THREE.Matrix4();
      cells.forEach((k, i) => {
        m.makeTranslation(k.c[0] * pitch + k.off[0], k.c[1] * pitch + k.off[1], k.c[2] * pitch + k.off[2]);
        mesh.setMatrixAt(i, m);
      });
      mesh.userData.cells = cells.map((k) => k.acc ?? 'obj');
      mesh.instanceMatrix.needsUpdate = true;
      add(mesh);
    },
    base: new THREE.Euler(0.52, -0.66, 0),
    fitMode: 'hull',
    idle: (g, t, b) => g.rotation.set(b.x + Math.sin(t * 0.3) * 0.03, b.y + Math.sin(t * 0.2) * 0.07, 0),
  };
}

function lathePuck(r: number, h: number, fillet: number, seg: number) {
  const f = Math.min(fillet, h * 0.4);
  const pts: THREE.Vector2[] = [new THREE.Vector2(0, 0), new THREE.Vector2(r - f * 0.3, 0), new THREE.Vector2(r, f * 0.3)];
  for (let i = 0; i <= 4; i++) {
    const a = (i / 4) * (Math.PI / 2);
    pts.push(new THREE.Vector2(r - f + Math.cos(a) * f, h - f + Math.sin(a) * f));
  }
  pts.push(new THREE.Vector2(0, h));
  return clean(new THREE.LatheGeometry(pts, seg));
}

export const PROCESS_STEPS = 5;

function processo(q: Quality): Built {
  const parts: Part[] = [];
  const heights = [0.5, 0.78, 1.06, 1.34, 1.62];
  const pos: [number, number, number][] = heights.map((_, i) => {
    const k = (i - 2) / 2;
    return [(i - 2) * 1.2, -0.7, 0.3 * (1 - k * k) - 0.15];
  });
  heights.forEach((h, i) => parts.push({ geo: place(lathePuck(0.48, h, 0.09, q.seg), pos[i]), role: 'obj' }));
  const curve = new THREE.CatmullRomCurve3(pos.map((p) => new THREE.Vector3(p[0], p[1] + 0.09, p[2])));
  const ext = [new THREE.Vector3(pos[0][0] - 0.45, pos[0][1] + 0.09, pos[0][2] - 0.05), ...curve.points, new THREE.Vector3(pos[4][0] + 0.45, pos[4][1] + 0.09, pos[4][2] - 0.05)];
  const rail = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ext), 48, 0.07, q.tube, false);
  parts.push({ geo: clean(rail), role: 'obj2' });
  const state = { hi: new Float32Array(heights.length), target: -1 };
  let puckMats: THREE.MeshStandardMaterial[] = [];
  let colors: SceneColors | null = null;
  return {
    parts,
    extra: (add, mats, dz) => {
      // Cada degrau tem material próprio (a cor vai ao acento quando é a etapa ativa).
      puckMats = heights.map(() => mats.obj.clone());
      puckMats.forEach((m, i) => {
        m.onBeforeCompile = mats.obj.onBeforeCompile;
        m.customProgramCacheKey = mats.obj.customProgramCacheKey;
        const mesh = new THREE.Mesh(lathePuck(0.48, heights[i], 0.09, q.seg), m);
        mesh.position.set(...pos[i]);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.customDepthMaterial = dissolveDepthMaterial(dz);
        mesh.userData.puck = true;
        add(mesh);
      });
      const railMesh = new THREE.Mesh(rail.clone(), mats.obj2);
      railMesh.castShadow = railMesh.receiveShadow = true;
      railMesh.customDepthMaterial = dissolveDepthMaterial(dz);
      add(railMesh);
    },
    base: new THREE.Euler(0.34, -0.2, 0),
    fitMode: 'hull',
    idle: (g, t, b) => g.rotation.set(b.x + Math.sin(t * 0.3) * 0.02, b.y + Math.sin(t * 0.22) * 0.05, 0),
    highlight: (n) => { state.target = n; },
    tick: (dt) => {
      for (let i = 0; i < heights.length; i++) {
        state.hi[i] += ((i === state.target ? 1 : 0) - state.hi[i]) * (1 - Math.exp(-dt * 7));
        const m = puckMats[i];
        if (m && colors) m.color.copy(colors.object).lerp(colors.accentA, state.hi[i]);
      }
    },
    setColors: (c) => { colors = c; },
  };
}

function modelos(q: Quality): Built {
  const R = 1, tube = 0.21;
  const parts: Part[] = [];
  const a = clean(new THREE.TorusGeometry(R, tube, q.seg / 2 + 4, q.seg * 3));
  const b = clean(new THREE.TorusGeometry(R, tube, q.seg / 2 + 4, q.seg * 3));
  place(a, [-R / 2, 0, 0]);
  place(b, [R / 2, 0, 0], new THREE.Euler(Math.PI / 2, 0, 0));
  parts.push({ geo: a, role: 'obj' }, { geo: b, role: 'accA' });
  return {
    parts,
    base: new THREE.Euler(0.42, 0, 0.08),
    fitMode: 'sphere',
    idle: (g, t, b0) => g.rotation.set(b0.x, b0.y + t * 0.16, b0.z),
  };
}

const BUILDERS: Record<Exclude<ObjectId, 'logo'>, (q: Quality) => Built> = {
  software, ia, sites, produtos, processo, modelos,
};

/* ------------------------------------------------------------------------------------------------ montagem */

export function buildSolid(id: Exclude<ObjectId, 'logo'>, q: Quality, castShadow: boolean): SolidObject {
  const built = BUILDERS[id](q);
  const dz = createDissolve(id.length * 0.13);
  const mats = makeMats(dz);
  const pivot = new THREE.Group();
  const group = new THREE.Group();
  pivot.add(group);
  group.rotation.copy(built.base);

  // Partes por papel, mescladas em uma malha cada (draw calls mínimas). Cubo e degraus usam malhas próprias.
  const roles: Role[] = ['obj', 'obj2', 'accA', 'accB'];
  if (!built.extra) {
    for (const role of roles) {
      const gs = built.parts.filter((p) => p.role === role).map((p) => p.geo);
      if (!gs.length) continue;
      const merged = mergeGeometries(gs.map((g) => g.clone()), false)!;
      const mesh = new THREE.Mesh(merged, mats[role]);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = castShadow;
      mesh.customDepthMaterial = dissolveDepthMaterial(dz);
      group.add(mesh);
    }
  }
  built.extra?.((o) => {
    group.add(o);
    if ((o as THREE.Mesh).isMesh) {
      (o as THREE.Mesh).castShadow = castShadow;
      (o as THREE.Mesh).receiveShadow = castShadow;
    }
  }, mats, dz);

  const surface = mergeGeometries(built.parts.map((p) => {
    const g = p.geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    return g;
  }), false)!;
  surface.computeBoundingBox();
  surface.computeBoundingSphere();
  const radius = Math.max(
    ...Array.from({ length: surface.getAttribute('position').count }, (_, i) => {
      const p = surface.getAttribute('position');
      return Math.hypot(p.getX(i), p.getY(i), p.getZ(i));
    }),
  );

  // caixa na orientação-base (pivot): 8 cantos do AABB dos pontos rotacionados, com folga para o balanço ocioso
  const rot = new THREE.Matrix4().makeRotationFromEuler(built.base);
  const bb = new THREE.Box3();
  const v = new THREE.Vector3();
  const pos = surface.getAttribute('position');
  for (let i = 0; i < pos.count; i++) bb.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(rot));
  const c = bb.getCenter(new THREE.Vector3());
  const hs = bb.getSize(new THREE.Vector3()).multiplyScalar(0.5 * 1.07);
  const hull = new Float32Array(24);
  let k = 0;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    hull[k++] = c.x + sx * hs.x; hull[k++] = c.y + sy * hs.y; hull[k++] = c.z + sz * hs.z;
  }

  const allMats = [mats.obj, mats.obj2, mats.accA, mats.accB];
  const colorMeshes = () => group.children.filter((o) => (o as THREE.Mesh).isMesh) as THREE.Mesh[];

  const obj: SolidObject = {
    id, pivot, group, dz, surface, hull, radius: radius * 1.02, fitMode: built.fitMode,
    setColors(cols) {
      mats.obj.color.copy(cols.object);
      mats.obj2.color.copy(cols.object2);
      mats.accA.color.copy(cols.accentA);
      mats.accB.color.copy(cols.accentB);
      dz.uDzEdge.value.copy(cols.accentB);
      // cubo: cor por instância
      for (const m of colorMeshes()) {
        const im = m as THREE.InstancedMesh;
        if (im.isInstancedMesh && im.userData.cells) {
          const roles = im.userData.cells as Role[];
          const col = new THREE.Color();
          roles.forEach((r, i) => {
            col.copy(r === 'accA' ? cols.accentA : r === 'accB' ? cols.accentB : cols.object);
            // pequena variação de tom entre cubelets para ler a estrutura
            if (r === 'obj') col.multiplyScalar(0.9 + ((i * 7) % 5) * 0.035);
            im.setColorAt(i, col);
          });
          // cor-base branca: a cor vem da instância
          (im.material as THREE.MeshStandardMaterial).color.set(0xffffff);
          if (im.instanceColor) im.instanceColor.needsUpdate = true;
        }
      }
      built.setColors?.(cols);
    },
    update(dt, time, reduced) {
      if (!reduced) built.idle?.(group, time, built.base);
      else group.rotation.copy(built.base);
      built.tick?.(dt);
    },
    setHighlight: built.highlight,
    sample(count, seed) {
      return surfaceSamples(surface, count, seed);
    },
    dispose() {
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.geometry.dispose();
          (m.customDepthMaterial as THREE.Material | undefined)?.dispose();
        }
      });
      surface.dispose();
      allMats.forEach((m) => m.dispose());
    },
  };
  return obj;
}

/** Número de draw calls (malhas) de um objeto, para a verificação de orçamento. */
export function drawCalls(o: THREE.Object3D): number {
  let n = 0;
  o.traverse((c) => { if ((c as THREE.Mesh).isMesh) n++; });
  return n;
}
