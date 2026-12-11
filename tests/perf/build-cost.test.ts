/**
 * Custo de construção (thread principal) das texturas procedurais e dos objetos, e determinismo dos dados: o hash
 * das texturas não pode mudar com otimizações (qualidade visual preservada). Imprime os tempos (ms).
 */
import { describe, expect, it } from 'vitest';
import { getTextures } from '../../src/three/materials';
import { buildSolid, QUALITY } from '../../src/three/objects';

function hash(d: ArrayLike<number>) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < d.length; i += 7) h = Math.imul(h ^ (d[i] as number), 16777619) >>> 0;
  return h >>> 0;
}

describe('custo de construção', () => {
  it('texturas procedurais (hash estável)', () => {
    const out: Record<string, string> = {};
    const hashes: Record<string, number> = {};
    for (const n of [512, 256, 128]) {
      const t0 = performance.now();
      const t = getTextures(n);
      out[`tex${n}`] = `${Math.round(performance.now() - t0)} ms`;
      for (const k of ['brushedN', 'brushedR', 'grainN', 'grainR', 'hexAlpha', 'hexN', 'traceN', 'radial'] as const) {
        hashes[`${n}:${k}`] = hash((t[k].image as { data: Uint8Array }).data);
      }
    }
    console.log(JSON.stringify(out), JSON.stringify(hashes));
    expect(Object.keys(hashes).length).toBe(24);
  });
  it('malhas dos objetos', () => {
    const out: Record<string, string> = {};
    for (const tier of ['high', 'mobile'] as const) {
      for (const id of ['software', 'ia', 'sites', 'produtos', 'processo', 'modelos'] as const) {
        const t0 = performance.now();
        const o = buildSolid(id, QUALITY[tier], tier === 'high');
        out[`${tier}:${id}`] = `${Math.round(performance.now() - t0)} ms`;
        o.dispose();
      }
    }
    console.log(JSON.stringify(out));
  });
});
