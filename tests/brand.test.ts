import { describe, expect, it } from 'vitest';
import {
  BRAND,
  LOCKUP_VIEWBOX,
  PROTECTION_X,
  SYMBOL_BOX_IN_LOCKUP,
  SYMBOL_CENTERLINES,
  SYMBOL_GRADIENT,
  SYMBOL_GRADIENT_MANUAL,
  SYMBOL_PATHS,
  SYMBOL_VIEWBOX,
  WORDMARK_BOX,
  WORDMARK_PATH,
  lockupSvg,
  symbolSvg,
} from '../src/brand/logo';

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const dist = (a: string, b: string) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));

describe('brand logo data', () => {
  it('has positive viewBoxes', () => {
    for (const vb of [SYMBOL_VIEWBOX, LOCKUP_VIEWBOX]) {
      expect(vb).toHaveLength(4);
      expect(vb[2]).toBeGreaterThan(0);
      expect(vb[3]).toBeGreaterThan(0);
    }
    expect(LOCKUP_VIEWBOX[2]).toBeGreaterThan(SYMBOL_VIEWBOX[2]);
  });

  it('has non-empty, closed paths', () => {
    expect(SYMBOL_PATHS.length).toBeGreaterThan(0);
    for (const p of SYMBOL_PATHS) {
      expect(p.d.length).toBeGreaterThan(100);
      expect(p.d.startsWith('M')).toBe(true);
      expect(p.d.trim().endsWith('Z') || p.d.trim().endsWith('z')).toBe(true);
      expect(p.d).not.toMatch(/NaN|undefined/);
    }
    expect(WORDMARK_PATH.length).toBeGreaterThan(100);
    expect(WORDMARK_PATH).not.toMatch(/NaN|undefined/);
  });

  it('places symbol and wordmark inside the lockup', () => {
    const [, , lw, lh] = LOCKUP_VIEWBOX;
    const s = SYMBOL_BOX_IN_LOCKUP;
    expect(s.x).toBeGreaterThanOrEqual(0);
    expect(s.x + s.w).toBeLessThanOrEqual(lw + 0.01);
    expect(s.y + s.h).toBeLessThanOrEqual(lh + 0.01);
    expect(s.w).toBeCloseTo(SYMBOL_VIEWBOX[2], 5);
    expect(s.h).toBeCloseTo(SYMBOL_VIEWBOX[3], 5);
    expect(WORDMARK_BOX.x).toBeGreaterThanOrEqual(s.x + s.w);
    expect(WORDMARK_BOX.x + WORDMARK_BOX.w).toBeLessThanOrEqual(lw + 1);
    expect(WORDMARK_BOX.y).toBeGreaterThanOrEqual(0);
    expect(WORDMARK_BOX.y + WORDMARK_BOX.h).toBeLessThanOrEqual(lh);
  });

  it('has a valid gradient close to the brand colors', () => {
    for (const g of [SYMBOL_GRADIENT, SYMBOL_GRADIENT_MANUAL]) {
      expect(g.stops.length).toBeGreaterThanOrEqual(2);
      let prev = -1;
      for (const s of g.stops) {
        expect(s.offset).toBeGreaterThanOrEqual(0);
        expect(s.offset).toBeLessThanOrEqual(1);
        expect(s.offset).toBeGreaterThanOrEqual(prev);
        expect(s.color).toMatch(/^#[0-9a-f]{6}$/i);
        prev = s.offset;
      }
      expect(g.stops[0].offset).toBe(0);
      expect(g.stops[g.stops.length - 1].offset).toBe(1);
      // end stops are coral (left) and magenta (right), within raster-vs-manual tolerance
      expect(dist(g.stops[0].color, BRAND.coral)).toBeLessThan(50);
      expect(dist(g.stops[g.stops.length - 1].color, BRAND.magenta)).toBeLessThan(50);
      expect(g.x2).toBeGreaterThan(g.x1);
    }
  });

  it('keeps the centerlines inside the symbol viewBox', () => {
    const [x, y, w, h] = SYMBOL_VIEWBOX;
    expect(SYMBOL_CENTERLINES).toHaveLength(2);
    let total = 0;
    for (const c of SYMBOL_CENTERLINES) {
      expect(c.halfWidth).toHaveLength(c.points.length);
      total += c.points.length;
      for (const [px, py] of c.points) {
        expect(px).toBeGreaterThanOrEqual(x);
        expect(px).toBeLessThanOrEqual(x + w);
        expect(py).toBeGreaterThanOrEqual(y);
        expect(py).toBeLessThanOrEqual(y + h);
      }
      for (const hw of c.halfWidth) {
        expect(hw).toBeGreaterThan(15);
        expect(hw).toBeLessThan(80);
      }
    }
    expect(total).toBeGreaterThanOrEqual(200);
    expect(total).toBeLessThanOrEqual(450);
    // arm 1 starts on the top-right arm end, ends at the gap cut; arm 2 starts at the crossing
    const [a, b] = SYMBOL_CENTERLINES;
    expect(a.points[0][1]).toBeLessThan(h * 0.15);
    expect(a.points[0][0]).toBeGreaterThan(w * 0.8);
    expect(b.points[b.points.length - 1][1]).toBeGreaterThan(h * 0.9);
    const first = b.points[0];
    const near = Math.min(...a.points.map((p) => Math.hypot(p[0] - first[0], p[1] - first[1])));
    expect(near).toBeLessThan(4);
  });

  it('exposes a positive protection module', () => {
    expect(PROTECTION_X).toBeGreaterThan(50);
    expect(PROTECTION_X).toBeLessThan(LOCKUP_VIEWBOX[3]);
  });
});

describe('svg builders', () => {
  it('builds a symbol svg with prefixed ids', () => {
    const s = symbolSvg({ idPrefix: 'abc', className: 'sym' });
    expect(s.startsWith('<svg')).toBe(true);
    expect(s).toContain('id="abc-grad"');
    expect(s).toContain('url(#abc-grad)');
    expect(s).toContain('class="sym"');
    expect(s).toContain('gradientUnits="userSpaceOnUse"');
  });

  it('builds a lockup with separately animatable groups', () => {
    const s = lockupSvg({ idPrefix: 'hero', wordmarkColor: BRAND.charcoal, className: 'lockup' });
    expect(s).toContain('<g class="lockup__symbol-g"');
    expect(s).toContain('<g class="lockup__word"');
    expect(s).toContain(`fill="${BRAND.charcoal}"`);
    expect(s).toContain('id="hero-grad"');
    const other = lockupSvg({ idPrefix: 'end' });
    expect(other).toContain('id="end-grad"');
    expect(other).toContain(`fill="${BRAND.light}"`);
    expect(other).not.toContain('hero-grad');
  });
});
