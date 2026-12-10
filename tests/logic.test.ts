import { describe, expect, it } from 'vitest';
import {
  fitSphereToRect, fitPointsToRect, projectSphereBounds, projectPx, unprojectPx, fallbackRect, validRect,
  type CamParams, type Rect, type Viewport,
} from '../src/three/fit';
import {
  dissolveFor, dustAlpha, dustPair, FORMATIONS, logoDissolve, logoVolume, STATE_COUNT, STATE_FORMATION,
  STATE_OBJECT, stateFromScroll, type Anchor,
} from '../src/three/scrollState';
import { cloudSamples, vortexSamples, DUST_COUNT } from '../src/three/dust';
import { buildSolid, QUALITY } from '../src/three/objects';
import { buildLogoGeometry, centerlinePointAt, flattenPath, LOGO_W, symbolPathBounds } from '../src/three/logo3d';

const CAM: CamParams = { fov: 35, z: 10 };
const ASPECTS: [string, number, number][] = [
  ['16:9', 1600, 900], ['4:3', 1200, 900], ['21:9', 2100, 900], ['9:19.5', 390, 845], ['9:16', 450, 800],
];

/** Verificação independente: pontos da superfície da esfera (fibonacci) projetados caem dentro do retângulo. */
function sphereInsideBruteForce(c: { x: number; y: number; z: number }, r: number, vp: Viewport, rect: Rect) {
  const n = 2000;
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const rr = Math.sqrt(1 - y * y);
    const th = i * 2.399963;
    const q = projectPx({ x: c.x + Math.cos(th) * rr * r, y: c.y + y * r, z: c.z + Math.sin(th) * rr * r }, vp, CAM);
    if (q.x < rect.x - 1 || q.x > rect.x + rect.w + 1 || q.y < rect.y - 1 || q.y > rect.y + rect.h + 1) return false;
  }
  return true;
}

describe('fitSphereToRect', () => {
  for (const [name, w, h] of ASPECTS) {
    it(`cabe no retângulo e o preenche (${name})`, () => {
      const vp = { w, h };
      const rect: Rect = { x: w * 0.5, y: h * 0.18, w: w * 0.42, h: h * 0.62 };
      const fit = fitSphereToRect(1, rect, vp, CAM, 0);
      const b = projectSphereBounds(fit.position, fit.scale, vp, CAM);
      expect(b.x).toBeGreaterThanOrEqual(rect.x - 0.5);
      expect(b.y).toBeGreaterThanOrEqual(rect.y - 0.5);
      expect(b.x + b.w).toBeLessThanOrEqual(rect.x + rect.w + 0.5);
      expect(b.y + b.h).toBeLessThanOrEqual(rect.y + rect.h + 0.5);
      // preenche a dimensão limitante
      const fillX = b.w / rect.w, fillY = b.h / rect.h;
      expect(Math.max(fillX, fillY)).toBeGreaterThan(0.98);
      // centrado
      expect(Math.abs(b.x + b.w / 2 - (rect.x + rect.w / 2))).toBeLessThan(1);
      expect(Math.abs(b.y + b.h / 2 - (rect.y + rect.h / 2))).toBeLessThan(1);
      expect(sphereInsideBruteForce(fit.position, fit.scale, vp, rect)).toBe(true);
    });
  }
  it('retângulo mínimo e valores finitos', () => {
    const fit = fitSphereToRect(2, { x: 10, y: 10, w: 4, h: 4 }, { w: 400, h: 400 }, CAM, 0);
    expect(Number.isFinite(fit.scale)).toBe(true);
    expect(fit.scale).toBeGreaterThan(0);
  });
  it('unproject/project são inversas', () => {
    const vp = { w: 1440, h: 900 };
    const p = unprojectPx(300, 200, 0, vp, CAM);
    const q = projectPx(p, vp, CAM);
    expect(q.x).toBeCloseTo(300, 4);
    expect(q.y).toBeCloseTo(200, 4);
  });
  it('fitPointsToRect mantém os cantos dentro', () => {
    const pts: number[] = [];
    for (const x of [-1, 1]) for (const y of [-0.5, 0.5]) for (const z of [-0.7, 0.7]) pts.push(x, y, z);
    const vp = { w: 1440, h: 900 };
    const rect: Rect = { x: 720, y: 160, w: 640, h: 580 };
    const fit = fitPointsToRect(pts, rect, vp, CAM, 0);
    const b = fit.projected;
    expect(b.x).toBeGreaterThanOrEqual(rect.x - 0.5);
    expect(b.x + b.w).toBeLessThanOrEqual(rect.x + rect.w + 0.5);
    expect(b.y).toBeGreaterThanOrEqual(rect.y - 0.5);
    expect(b.y + b.h).toBeLessThanOrEqual(rect.y + rect.h + 0.5);
  });
  it('retângulos inválidos caem no fallback', () => {
    expect(validRect({ x: 0, y: 0, w: 0, h: 10 })).toBe(false);
    expect(validRect(null)).toBe(false);
    const f = fallbackRect({ w: 1000, h: 500 });
    expect(validRect(f)).toBe(true);
  });
});

describe('stateFromScroll (12 estados)', () => {
  const anchors: Anchor[] = Array.from({ length: STATE_COUNT }, (_, i) => ({ state: i, scroll: i * 1000 }));
  it('tem 12 estados', () => {
    expect(STATE_COUNT).toBe(12);
    expect(STATE_OBJECT).toHaveLength(12);
    expect(STATE_FORMATION).toHaveLength(12);
  });
  it('é igual ao índice nas âncoras e fica nos limites', () => {
    for (let i = 0; i < STATE_COUNT; i++) expect(stateFromScroll(i * 1000, anchors)).toBe(i);
    expect(stateFromScroll(-500, anchors)).toBe(0);
    expect(stateFromScroll(99999, anchors)).toBe(11);
  });
  it('é monotônico e tem platô perto das âncoras', () => {
    let prev = -1;
    for (let s = 0; s <= 11000; s += 25) {
      const v = stateFromScroll(s, anchors);
      expect(v).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = v;
    }
    expect(stateFromScroll(3050, anchors)).toBeCloseTo(3, 3);
  });
});

describe('poeira', () => {
  it('~0 nos platôs 1, 3-8 e 11', () => {
    for (const s of [1, 3, 4, 5, 6, 7, 8, 11]) expect(dustAlpha(s)).toBeLessThan(0.01);
  });
  it('visível nos estados de nuvem 2 e 9 e no pico das transições', () => {
    expect(dustAlpha(2)).toBeGreaterThan(0.2);
    expect(dustAlpha(9)).toBeGreaterThan(0.2);
    expect(dustAlpha(3.5)).toBeGreaterThan(0.5);
  });
  it('contagens por tier', () => {
    expect(DUST_COUNT).toEqual({ high: 14000, mobile: 6000, low: 3000 });
  });
  it('par de formações é válido', () => {
    for (let s = 0; s <= 11; s += 0.25) {
      const p = dustPair(s);
      expect(FORMATIONS).toContain(p.from);
      expect(FORMATIONS).toContain(p.to);
      expect(p.mix).toBeGreaterThanOrEqual(0);
      expect(p.mix).toBeLessThanOrEqual(1);
    }
  });
});

describe('logo e entrega plana', () => {
  it('estados 0 e 11 são planos e sólidos', () => {
    expect(logoVolume(0)).toBe(0);
    expect(logoDissolve(0)).toBe(0);
    expect(logoVolume(11)).toBe(0);
    expect(logoDissolve(11)).toBe(0);
  });
  it('estado 1 tem volume e a logo some antes do estado 3', () => {
    expect(logoVolume(1)).toBeGreaterThan(0.95);
    expect(logoDissolve(1)).toBe(0);
    expect(logoDissolve(3)).toBe(1);
    expect(dissolveFor(3, 3)).toBe(0);
  });
  it('geometria da logo é construída com topologia idêntica A/B e dentro da largura', () => {
    const g = buildLogoGeometry({ bevelSegments: 2, tolerance: 0.2 });
    expect(g.attributes.position.count).toBeGreaterThan(100);
    expect(g.attributes.aFlat).toBeDefined();
    expect(g.attributes.aFlat.count).toBe(g.attributes.position.count);
    g.computeBoundingBox();
    const bb = g.boundingBox!;
    expect(bb.max.x - bb.min.x).toBeLessThan(LOGO_W * 1.05);
    expect(bb.max.x - bb.min.x).toBeGreaterThan(LOGO_W * 0.95);
    for (const v of g.attributes.position.array) expect(Number.isFinite(v)).toBe(true);
  });
  it('contorno achatado e linha central finitos', () => {
    const b = symbolPathBounds();
    expect(b[2]).toBeGreaterThan(0);
    for (const u of [0, 0.25, 0.5, 0.75, 1]) {
      const p = centerlinePointAt(u);
      expect(Number.isFinite(p.x) && Number.isFinite(p.y) && p.hw > 0).toBe(true);
    }
    expect(flattenPath('M0 0 L10 0 L10 10 Z')[0].length).toBeGreaterThanOrEqual(3);
  });
});

describe('formações', () => {
  const finite = (a: ArrayLike<number>) => { for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false; return true; };
  it('nuvem e vórtice finitos e limitados', () => {
    for (const a of [cloudSamples(2000), vortexSamples(2000)]) {
      expect(a.length).toBe(6000);
      expect(finite(a)).toBe(true);
      for (let i = 0; i < a.length; i++) expect(Math.abs(a[i])).toBeLessThan(60);
    }
  });
  for (const id of ['software', 'ia', 'sites', 'produtos', 'processo', 'modelos'] as const) {
    it(`objeto ${id}: amostras finitas, caixa e chamadas de desenho`, () => {
      const o = buildSolid(id, QUALITY.low, false);
      const s = o.sample(500, 3);
      expect(s.length).toBe(1500);
      expect(finite(s)).toBe(true);
      expect(finite(o.hull)).toBe(true);
      expect(o.hull.length).toBe(24);
      expect(o.radius).toBeGreaterThan(0);
      o.update(0.016, 1, false);
      o.dispose();
    });
  }
});
