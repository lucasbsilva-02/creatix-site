import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js';
import { createDissolve, dissolveDepthMaterial, type DissolveUniforms } from './dissolve';
import type { SceneColors } from './lighting';
import type { ObjectId } from './scrollState';
import { CONTACT_OPACITY, createMatSet, MAT_ROLE, UV_SCALE, type MatKey } from './materials';
import { boxUV, setDetail, setTint, type Built, type Quality } from './objects/kit';
import { buildSoftware } from './objects/software';
import { buildIA } from './objects/ia';
import { buildSites } from './objects/sites';
import { buildProdutos } from './objects/produtos';
import { buildProcesso } from './objects/processo';
import { buildModelos } from './objects/modelos';

export type { Quality } from './objects/kit';
export const QUALITY: Record<'high' | 'mobile' | 'low', Quality> = {
  high: { seg: 32, round: 4, tube: 12, tex: 512, tier: 'high' },
  mobile: { seg: 16, round: 3, tube: 8, tex: 256, tier: 'mobile' },
  low: { seg: 16, round: 2, tube: 6, tex: 128, tier: 'low' },
};

/** Folga do encaixe 'hull' (caixa da silhueta × este fator). v5: 1,07 → 0,96 deixa os objetos ~11% maiores no palco. */
export const HULL_INFLATE = 0.96;
/** Objetos cuja silhueta é assimétrica na caixa (ou cuja caixa ficou apertada no palco) mantêm mais folga. */
const HULL_INFLATE_BY_ID: Partial<Record<Exclude<ObjectId, 'logo'>, number>> = { software: 1.0, ia: 1.03, modelos: 1.0, sites: 0.98 };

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

export interface SolidObject {
  id: ObjectId;
  /** recebe posição e escala do encaixe */
  pivot: THREE.Group;
  /** rotação-base da composição + movimento ocioso */
  group: THREE.Group;
  dz: DissolveUniforms;
  /** geometria mesclada de amostragem, no espaço do grupo: position, normal e 'role' (float 0..3: obj, obj2, accA, accB) */
  surface: THREE.BufferGeometry;
  /** subconjuntos para parallax interno; depth em [-1, 1] (negativo = atrás). `object` é um Group externo, livre para B1 deslocar. */
  parts: { object: THREE.Object3D; depth: number }[];
  /** malhas que recebem raycast (proxies invisíveis simplificados) */
  hitMeshes: THREE.Mesh[];
  /** 8 cantos da caixa (espaço do pivot, com a rotação-base aplicada, inflados) */
  hull: Float32Array;
  /** raio da esfera envolvente (espaço do grupo) */
  radius: number;
  fitMode: 'sphere' | 'hull';
  setColors(c: SceneColors): void;
  update(dt: number, time: number, reduced: boolean): void;
  setHighlight?(n: number): void;
  /**
   * Progresso 0..1 de uma animação interna, ligado ao scroll por quem controla o objeto. Só `modelos` implementa:
   * 0 = elo B pendurado na ponta do elo A, girado 90°; 1 = repouso entrelaçado (padrão). Suavizado em update();
   * `snap` = true aplica sem suavização (reduced motion, capturas).
   */
  setProgress?(p: number, snap?: boolean): void;
  sample(count: number, seed: number): Float32Array;
  dispose(): void;
}

const BUILDERS: Record<Exclude<ObjectId, 'logo'>, (q: Quality) => Built> = {
  software: buildSoftware,
  ia: buildIA,
  sites: buildSites,
  produtos: buildProdutos,
  processo: buildProcesso,
  modelos: buildModelos,
};

const NO_SHADOW_CAST = new Set<MatKey>(['grille', 'ui', 'shadow', 'screen', 'screenB', 'ledA', 'ledB']);

/** Mínimo do bbox de um conjunto de geometrias (com matrizes opcionais). */
function bboxOf(built: Built): THREE.Box3 {
  const bb = new THREE.Box3();
  const v = new THREE.Vector3();
  const add = (g: THREE.BufferGeometry, m?: THREE.Matrix4) => {
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i += 1) { v.fromBufferAttribute(p, i); if (m) v.applyMatrix4(m); bb.expandByPoint(v); }
  };
  for (const p of built.pieces) add(p.geo);
  for (const s of built.insts ?? []) for (const m of s.matrices) add(s.geo, m);
  return bb;
}

export function buildSolid(id: Exclude<ObjectId, 'logo'>, q: Quality, castShadow: boolean): SolidObject {
  setDetail(q.tier === 'high' ? 1 : q.tier === 'mobile' ? 0.5 : 0.34);
  const built = BUILDERS[id](q);
  setDetail(1);
  // tiers menores: sem parallax interno (touch / máquinas fracas), então as sub-montagens viram uma só e as
  // malhas se fundem por material (menos draw calls)
  const collapse = q.tier !== 'high';
  const partName = (p: string) => (collapse && !(built.keepParts ?? []).includes(p) ? 'all' : p);
  for (const p of built.pieces) p.part = partName(p.part);
  for (const s of built.insts ?? []) s.part = partName(s.part);
  if (collapse) built.depth = { ...Object.fromEntries((built.keepParts ?? []).map((k) => [k, built.depth[k] ?? 0])), all: 0 };
  const dz = createDissolve(id.length * 0.13);
  const mats = createMatSet(q.tex, dz);

  // centraliza no bbox (a rotação ociosa e o raio ficam em torno do centro visual)
  const c = bboxOf(built).getCenter(new THREE.Vector3());
  const shift = new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z);
  for (const p of built.pieces) p.geo.applyMatrix4(shift);
  for (const s of built.insts ?? []) s.matrices.forEach((m) => m.premultiply(shift));
  for (const p of built.pieces) { if (!p.ownUV) boxUV(p.geo, UV_SCALE[p.mat] ?? 1); setTint(p.geo, p.tint ?? 1); }
  for (const s of built.insts ?? []) { boxUV(s.geo, UV_SCALE[s.mat] ?? 1); setTint(s.geo, s.tint ?? 1); }
  const bbox = bboxOf(built);

  const pivot = new THREE.Group();
  const group = new THREE.Group();
  pivot.add(group);
  group.rotation.copy(built.base);

  const depthMat = castShadow ? dissolveDepthMaterial(dz) : null;
  const partGroups = new Map<string, THREE.Group>();
  const inner = new Map<string, THREE.Group>();
  const partOf = (name: string) => {
    let g = partGroups.get(name);
    if (!g) {
      g = new THREE.Group();
      g.name = `part:${name}`;
      group.add(g);
      partGroups.set(name, g);
      const holder = built.lift && name in built.lift ? new THREE.Group() : g;
      if (holder !== g) g.add(holder);
      inner.set(name, holder);
    }
    return inner.get(name)!;
  };
  const finishMesh = (mesh: THREE.Mesh, mat: MatKey) => {
    const cast = castShadow && !NO_SHADOW_CAST.has(mat);
    mesh.castShadow = cast;
    mesh.receiveShadow = castShadow && mat !== 'shadow';
    if (cast && depthMat) mesh.customDepthMaterial = depthMat;
    mesh.frustumCulled = false;
  };

  // peças agrupadas por (sub-montagem, material): uma malha cada
  const byKey = new Map<string, { part: string; mat: MatKey; geos: THREE.BufferGeometry[] }>();
  for (const p of built.pieces) {
    const k = `${p.part}|${p.mat}`;
    if (!byKey.has(k)) byKey.set(k, { part: p.part, mat: p.mat, geos: [] });
    byKey.get(k)!.geos.push(p.geo);
  }
  for (const { part, mat, geos } of byKey.values()) {
    const mesh = new THREE.Mesh(mergeGeometries(geos, false)!, mats.get(mat));
    mesh.name = `${part}:${mat}`;
    finishMesh(mesh, mat);
    partOf(part).add(mesh);
  }
  for (const s of built.insts ?? []) {
    const mesh = new THREE.InstancedMesh(s.geo, mats.get(s.mat), s.matrices.length);
    s.matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.name = `${s.part}:${s.mat}:inst`;
    finishMesh(mesh, s.mat);
    partOf(s.part).add(mesh);
  }

  // superfície de amostragem (position, normal, role)
  const surfGeos: THREE.BufferGeometry[] = [];
  const roleAttr = (g: THREE.BufferGeometry, role: number) => {
    g.setAttribute('role', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(role), 1));
    return g;
  };
  const slim = (g: THREE.BufferGeometry) => {
    const s = new THREE.BufferGeometry();
    s.setAttribute('position', g.getAttribute('position').clone());
    s.setAttribute('normal', g.getAttribute('normal').clone());
    return s;
  };
  for (const p of built.pieces) if (p.mat !== 'screen' && p.mat !== 'screenB' && p.mat !== 'ui') surfGeos.push(roleAttr(slim(p.geo), MAT_ROLE[p.mat]));
  for (const s of built.insts ?? []) {
    const nm = new THREE.Matrix3();
    for (const m of s.matrices) {
      const g = slim(s.geo);
      g.applyMatrix4(m);
      nm.getNormalMatrix(m);
      g.getAttribute('normal').applyNormalMatrix(nm);
      surfGeos.push(roleAttr(g, MAT_ROLE[s.mat]));
    }
  }
  const surface = mergeGeometries(surfGeos, false)!;
  surface.computeBoundingBox();
  surface.computeBoundingSphere();
  const sp = surface.getAttribute('position');
  let radius = 0;
  for (let i = 0; i < sp.count; i++) radius = Math.max(radius, Math.hypot(sp.getX(i), sp.getY(i), sp.getZ(i)));

  // caixa na orientação-base (pivot) para o encaixe 'hull'
  const rot = new THREE.Matrix4().makeRotationFromEuler(built.base);
  const bb = new THREE.Box3();
  const v = new THREE.Vector3();
  for (let i = 0; i < sp.count; i++) bb.expandByPoint(v.fromBufferAttribute(sp, i).applyMatrix4(rot));
  const bc = bb.getCenter(new THREE.Vector3());
  const hs = bb.getSize(new THREE.Vector3()).multiplyScalar(0.5 * (HULL_INFLATE_BY_ID[id] ?? HULL_INFLATE));
  const hull = new Float32Array(24);
  let hk = 0;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    hull[hk++] = bc.x + sx * hs.x; hull[hk++] = bc.y + sy * hs.y; hull[hk++] = bc.z + sz * hs.z;
  }

  // sombra de contato: plano horizontal (no espaço do objeto) com gradiente radial escuro
  let shadowMesh: THREE.Mesh | null = null;
  const shScale = built.shadow ?? 1;
  if (shScale > 0) {
    const sg = new THREE.PlaneGeometry(1, 1);
    sg.rotateX(-Math.PI / 2);
    setTint(sg, 1);
    shadowMesh = new THREE.Mesh(sg, mats.get('shadow'));
    const size = bbox.getSize(new THREE.Vector3());
    shadowMesh.scale.set(size.x * 1.5 * shScale, 1, size.z * 1.5 * shScale + 0.6);
    shadowMesh.position.set(0, bbox.min.y - (built.shadowGap ?? 0.04), 0);
    shadowMesh.renderOrder = -1;
    shadowMesh.name = 'contact-shadow';
    shadowMesh.frustumCulled = false;
    group.add(shadowMesh);
  }

  // proxies de raycast: uma caixa invisível por sub-montagem
  const hitMeshes: THREE.Mesh[] = [];
  const parts: { object: THREE.Object3D; depth: number }[] = [];
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  for (const [name, g] of partGroups) {
    parts.push({ object: g, depth: THREE.MathUtils.clamp(built.depth[name] ?? 0, -1, 1) });
    const pb = new THREE.Box3();
    for (const p of built.pieces) if (p.part === name && p.mat !== 'shadow') pb.union(new THREE.Box3().setFromBufferAttribute(p.geo.getAttribute('position') as THREE.BufferAttribute));
    for (const s of built.insts ?? []) if (s.part === name) {
      const b0 = new THREE.Box3().setFromBufferAttribute(s.geo.getAttribute('position') as THREE.BufferAttribute);
      for (const m of s.matrices) pb.union(b0.clone().applyMatrix4(m));
    }
    if (pb.isEmpty()) continue;
    const sz = pb.getSize(new THREE.Vector3());
    const proxy = new THREE.Mesh(new THREE.BoxGeometry(sz.x, sz.y, sz.z), proxyMat);
    proxy.position.copy(pb.getCenter(new THREE.Vector3()));
    proxy.visible = false;
    proxy.userData.proxy = true;
    g.add(proxy);
    hitMeshes.push(proxy);
  }

  let lastColors: SceneColors | null = null;
  const obj: SolidObject = {
    id, pivot, group, dz, surface, parts, hitMeshes, hull, radius: radius * 1.02, fitMode: built.fitMode,
    setColors(cols) {
      lastColors = cols;
      mats.setColors(cols);
      dz.uDzEdge.value.copy(cols.accentB);
      built.onColors?.(cols, mats);
    },
    update(dt, time, reduced) {
      if (!reduced) built.idle?.(group, time, built.base);
      else group.rotation.copy(built.base);
      built.tick?.(dt, inner, mats);
      if (shadowMesh) {
        const m = mats.get('shadow');
        m.opacity = CONTACT_OPACITY * THREE.MathUtils.clamp(1 - dz.uDissolve.value * 1.5, 0, 1);
        shadowMesh.visible = m.opacity > 0.004;
      }
    },
    setHighlight: built.highlight,
    setProgress: built.progress,
    sample(count, seed) {
      return surfaceSamples(surface, count, seed);
    },
    dispose() {
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.geometry.dispose();
      });
      built.dispose?.();
      depthMat?.dispose();
      proxyMat.dispose();
      surface.dispose();
      mats.dispose();
    },
  };
  if (lastColors) obj.setColors(lastColors);
  return obj;
}

/** Número de draw calls (malhas visíveis, sem proxies de raycast) de um objeto, para a verificação de orçamento. */
export function drawCalls(o: THREE.Object3D): number {
  let n = 0;
  o.traverse((c) => { if ((c as THREE.Mesh).isMesh && !c.userData.proxy) n++; });
  return n;
}

/** Triângulos renderizados (instâncias contadas) de um objeto. */
export function triangleCount(o: THREE.Object3D): number {
  let n = 0;
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (!m.isMesh || c.userData.proxy) return;
    const g = m.geometry;
    const tris = (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    n += tris * ((m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1);
  });
  return n;
}
