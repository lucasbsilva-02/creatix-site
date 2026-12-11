import * as THREE from 'three';
import { sampleSurface } from './sampling';

/**
 * Worker de amostragem: roda `sampleSurface` fora da thread principal para o pré-carregamento não travar a abertura.
 * Mensagem de entrada: atributos copiados da geometria (position, normal, role, index) + count/seed/role padrão.
 */
interface Req {
  id: number;
  position: Float32Array;
  normal: Float32Array | null;
  role: Float32Array | null;
  index: Uint32Array | null;
  count: number;
  seed: number;
  defaultRole: number;
}

const ctx = self as unknown as { onmessage: ((e: MessageEvent<Req>) => void) | null; postMessage(msg: unknown, transfer: Transferable[]): void };

ctx.onmessage = (e) => {
  const r = e.data;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(r.position, 3));
  if (r.normal) geo.setAttribute('normal', new THREE.BufferAttribute(r.normal, 3));
  if (r.role) geo.setAttribute('role', new THREE.BufferAttribute(r.role, 1));
  if (r.index) geo.setIndex(new THREE.BufferAttribute(r.index, 1));
  const s = sampleSurface(geo, r.count, r.seed, r.defaultRole);
  const out = {
    id: r.id,
    count: s.count, pos: s.pos, nrm: s.nrm, rank: s.rank, role: s.role,
    min: [s.min.x, s.min.y, s.min.z], max: [s.max.x, s.max.y, s.max.z],
    radius: s.radius, edgeShare: s.edgeShare, edgeAngle: s.edgeAngle,
  };
  ctx.postMessage(out, [s.pos.buffer, s.nrm.buffer, s.rank.buffer, s.role.buffer]);
};
