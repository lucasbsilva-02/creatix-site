import { describe, expect, it } from 'vitest';
import { buildCenterline, crossingParams, LOGO_WIDTH } from '../src/three/logoPath';
import { buildFormations, FORMATION_COUNT, STATE_FORMATION } from '../src/three/formations';
import { poseAt, sceneParams, stateFromScroll, STATE_COUNT } from '../src/three/scrollState';

describe('logo centerline', () => {
  const c = buildCenterline(400);
  it('is uniformly sampled and fits the logo width', () => {
    let minX = Infinity, maxX = -Infinity;
    for (let i = 0; i < c.count; i++) { minX = Math.min(minX, c.points[i * 2]); maxX = Math.max(maxX, c.points[i * 2]); }
    expect(maxX - minX + c.halfWidth * 2).toBeGreaterThan(LOGO_WIDTH * 0.9);
    expect(maxX - minX + c.halfWidth * 2).toBeLessThan(LOGO_WIDTH * 1.1);
    const step = c.length / (c.count - 1);
    for (let i = 1; i < c.count; i++) {
      const d = Math.hypot(c.points[i * 2] - c.points[i * 2 - 2], c.points[i * 2 + 1] - c.points[i * 2 - 1]);
      expect(d).toBeLessThan(step * 1.05);
    }
  });
  it('starts and ends on 45° diagonals and passes the crossing twice', () => {
    expect(Math.abs(c.tangents[0])).toBeCloseTo(Math.SQRT1_2, 2);
    const [a, b] = crossingParams(c);
    expect(a).toBeLessThan(0.3);
    expect(b).toBeGreaterThan(0.7);
  });
});

describe('formations', () => {
  const f = buildFormations(3000);
  it('produces finite data for every formation', () => {
    expect(f.data).toHaveLength(FORMATION_COUNT);
    for (const d of f.data) {
      expect(d.length).toBe(3000 * 4);
      for (let i = 0; i < d.length; i++) expect(Number.isFinite(d[i])).toBe(true);
    }
  });
  it('keeps formations within a bounded volume so nothing flies off-screen', () => {
    for (const d of f.data) for (let i = 0; i < d.length; i += 4) expect(Math.hypot(d[i], d[i + 1], d[i + 2])).toBeLessThan(3.4);
  });
  it('exposes five process nodes', () => expect(f.processNodes).toHaveLength(5));
});

describe('scroll state', () => {
  const anchors = Array.from({ length: STATE_COUNT }, (_, i) => ({ state: i, scroll: i * 1000 }));
  it('maps scroll to state monotonically with plateaus', () => {
    expect(stateFromScroll(0, anchors)).toBe(0);
    expect(stateFromScroll(1050, anchors)).toBeCloseTo(1, 5);
    expect(stateFromScroll(1500, anchors)).toBeCloseTo(1.5, 5);
    expect(stateFromScroll(99999, anchors)).toBe(10);
    let prev = -1;
    for (let y = 0; y <= 10000; y += 37) { const s = stateFromScroll(y, anchors); expect(s).toBeGreaterThanOrEqual(prev); prev = s; }
  });
  it('is reversible (pure function of scroll)', () => {
    expect(stateFromScroll(4321, anchors)).toBe(stateFromScroll(4321, anchors));
  });
  it('shows the solid logo at the start and the end, particles in between', () => {
    expect(sceneParams(0).dissolve).toBe(0);
    expect(sceneParams(0).particleAlpha).toBe(0);
    expect(sceneParams(5).dissolve).toBe(1);
    expect(sceneParams(5).particleAlpha).toBe(1);
    expect(sceneParams(10).dissolve).toBe(0);
    expect(STATE_FORMATION[0]).toBe(STATE_FORMATION[10]);
  });
  it('moves the logo to the right on desktop and keeps it centred on mobile', () => {
    expect(poseAt(1, false).x).toBeGreaterThan(0.15);
    expect(poseAt(1, true).x).toBe(0);
  });
});
