import * as THREE from 'three';
import { sampleSurface, type SurfaceSet } from './sampling';

/**
 * `sampleSurface` em um Worker (fora da thread principal). Sem Worker (ou se ele falhar), cai no cálculo síncrono.
 * O resultado é idêntico ao de `sampleSurface` (mesma função, mesma semente).
 */
let worker: Worker | null = null;
let failed = false;
let nextId = 1;
const pending = new Map<number, { resolve: (s: SurfaceSet) => void; geo: THREE.BufferGeometry; count: number; seed: number; role: number }>();

function getWorker(): Worker | null {
  if (failed || typeof Worker === 'undefined') return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL('./sampleWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent) => {
      const m = e.data;
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      p.resolve({
        count: m.count, pos: m.pos, nrm: m.nrm, rank: m.rank, role: m.role,
        min: new THREE.Vector3(...(m.min as [number, number, number])), max: new THREE.Vector3(...(m.max as [number, number, number])),
        radius: m.radius, edgeShare: m.edgeShare, edgeAngle: m.edgeAngle,
      });
    };
    worker.onerror = () => {
      failed = true;
      worker?.terminate();
      worker = null;
      // quem estava esperando recebe o cálculo síncrono
      for (const [id, p] of [...pending]) { pending.delete(id); p.resolve(sampleSurface(p.geo, p.count, p.seed, p.role)); }
    };
  } catch {
    failed = true;
    worker = null;
  }
  return worker;
}

const copyAttr = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined, N: number) => {
  if (!a) return null;
  const out = new Float32Array(a.count * N);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < N; k++) out[i * N + k] = a.getComponent ? a.getComponent(i, k) : 0;
  return out;
};

export function sampleSurfaceAsync(geo: THREE.BufferGeometry, count: number, seed: number, defaultRole = 0): Promise<SurfaceSet> {
  const w = getWorker();
  if (!w) return Promise.resolve(sampleSurface(geo, count, seed, defaultRole));
  const id = nextId++;
  const position = copyAttr(geo.getAttribute('position'), 3)!;
  const normal = copyAttr(geo.getAttribute('normal'), 3);
  const role = copyAttr(geo.getAttribute('role'), 1);
  const idx = geo.index ? Uint32Array.from(geo.index.array as ArrayLike<number>) : null;
  const transfer: Transferable[] = [position.buffer];
  if (normal) transfer.push(normal.buffer);
  if (role) transfer.push(role.buffer);
  if (idx) transfer.push(idx.buffer);
  return new Promise<SurfaceSet>((resolve) => {
    pending.set(id, { resolve, geo, count, seed, role: defaultRole });
    w.postMessage({ id, position, normal, role, index: idx, count, seed, defaultRole }, transfer);
  });
}

export function disposeSampler() {
  worker?.terminate();
  worker = null;
  pending.clear();
}
