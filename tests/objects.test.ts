import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildSolid, drawCalls, QUALITY, triangleCount } from '../src/three/objects';
import type { SceneColors } from '../src/three/lighting';
import { buildModelos, linkPoseB, linkSD, LINK_D } from '../src/three/objects/modelos';

const IDS = ['software', 'ia', 'sites', 'produtos', 'processo', 'modelos'] as const;
const TIERS = ['high', 'mobile', 'low'] as const;
const BUDGET = { high: { calls: 18, tris: 45000 }, mobile: { calls: 12, tris: 18000 }, low: { calls: 12, tris: 18000 } };

const colors = (): SceneColors => ({
  base: new THREE.Color('#351324'), object: new THREE.Color('#CF9AB0'), object2: new THREE.Color('#9C5675'),
  accentA: new THREE.Color('#F04D4D'), accentB: new THREE.Color('#E6007E'), key: new THREE.Color('#FFEDE3'),
  rim: new THREE.Color('#FFD3DB'), fill: new THREE.Color('#E88AA6'), dust: new THREE.Color('#F7DCE5'), scheme: 'dark',
});

describe('objetos de produto (B2): contrato SolidObject', () => {
  for (const id of IDS) {
    for (const tier of TIERS) {
      it(`${id} / ${tier}: campos, role, parts, hitMeshes e orçamento`, () => {
        const o = buildSolid(id, QUALITY[tier], true);
        o.setColors(colors());
        expect(o.id).toBe(id);
        expect(o.pivot).toBeInstanceOf(THREE.Group);
        expect(o.group.parent).toBe(o.pivot);
        expect(o.dz.uDissolve.value).toBe(0);
        expect(o.hull.length).toBe(24);
        expect(o.radius).toBeGreaterThan(0.5);
        expect(['sphere', 'hull']).toContain(o.fitMode);

        // surface: position, normal e role (0..3)
        const s = o.surface;
        expect(s.getAttribute('position')).toBeTruthy();
        expect(s.getAttribute('normal')).toBeTruthy();
        const role = s.getAttribute('role');
        expect(role).toBeTruthy();
        expect(role.count).toBe(s.getAttribute('position').count);
        const seen = new Set<number>();
        for (let i = 0; i < role.count; i++) { const r = role.getX(i); expect([0, 1, 2, 3]).toContain(r); seen.add(r); }
        expect(seen.size).toBeGreaterThanOrEqual(2);
        const smp = o.sample(300, 5);
        expect(smp.length).toBe(900);
        expect(Array.from(smp).every(Number.isFinite)).toBe(true);

        // parts e hitMeshes
        expect(o.parts.length).toBeGreaterThanOrEqual(1);
        for (const p of o.parts) {
          expect(p.object).toBeInstanceOf(THREE.Object3D);
          expect(p.depth).toBeGreaterThanOrEqual(-1);
          expect(p.depth).toBeLessThanOrEqual(1);
        }
        if (tier === 'high') expect(o.parts.length).toBeGreaterThanOrEqual(2);
        expect(o.hitMeshes.length).toBeGreaterThanOrEqual(1);
        for (const h of o.hitMeshes) expect((h as THREE.Mesh).isMesh).toBe(true);

        // materiais passam por dissolvable(); malhas com sombra usam dissolveDepthMaterial()
        let casters = 0;
        o.group.traverse((c) => {
          const m = c as THREE.Mesh;
          if (!m.isMesh || c.userData.proxy) return;
          const mat = m.material as THREE.MeshStandardMaterial;
          expect(typeof mat.onBeforeCompile).toBe('function');
          expect(mat.customProgramCacheKey()).toMatch(/^dz-std/);
          if (m.castShadow) { casters++; expect((m.customDepthMaterial as THREE.MeshDepthMaterial).isMeshDepthMaterial).toBe(true); }
          // emissivo baixo
          expect(Math.max(mat.emissive.r, mat.emissive.g, mat.emissive.b) * mat.emissiveIntensity).toBeLessThanOrEqual(0.35);
        });
        expect(casters).toBeGreaterThan(0);

        // orçamento
        expect(drawCalls(o.pivot)).toBeLessThanOrEqual(BUDGET[tier].calls);
        expect(triangleCount(o.pivot)).toBeLessThanOrEqual(BUDGET[tier].tris);

        o.update(0.016, 1, false);
        o.update(0.016, 1, true);
        o.dispose();
      });
    }
  }

  it('processo: setHighlight sobe e tinge a estação ativa (n contínuo)', () => {
    const o = buildSolid('processo', QUALITY.high, false);
    o.setColors(colors());
    const lifts = () => o.parts.filter((p) => /p\d/.test((p.object as THREE.Group).name)).map((p) => (p.object.children[0] as THREE.Group).position.y);
    for (let i = 0; i < 200; i++) o.update(0.05, i * 0.05, false);
    const rest = lifts();
    o.setHighlight!(2);
    for (let i = 0; i < 200; i++) o.update(0.05, i * 0.05, false);
    const hi = lifts();
    expect(rest.every((y) => Math.abs(y) < 1e-3)).toBe(true);
    expect(hi[2]).toBeGreaterThan(0.25);
    expect(hi[0]).toBeLessThan(0.02);
    o.setHighlight!(1.5);
    for (let i = 0; i < 200; i++) o.update(0.05, i * 0.05, false);
    const mid = lifts();
    expect(mid[1]).toBeGreaterThan(0.1);
    expect(mid[2]).toBeGreaterThan(0.1);
    o.dispose();
  });

  it('cores só vêm de SceneColors (sem azul/verde/amarelo nos materiais)', () => {
    for (const id of IDS) {
      const o = buildSolid(id, QUALITY.mobile, false);
      o.setColors(colors());
      const hsl = { h: 0, s: 0, l: 0 };
      o.group.traverse((c) => {
        const m = c as THREE.Mesh;
        if (!m.isMesh || c.userData.proxy) return;
        const mat = m.material as THREE.MeshStandardMaterial;
        if (mat.color.getHSL(hsl).s < 0.05 || hsl.l < 0.02) return; // pretos/sombra
        const deg = hsl.h * 360;
        expect(deg < 30 || deg > 300).toBe(true); // vermelho/rosa/magenta apenas
      });
      o.dispose();
    }
  });
});

describe('elos (modelos): conexão só pela geometria', () => {
  const built = buildModelos(QUALITY.high);
  const posOf = (g: THREE.BufferGeometry) => g.getAttribute('position') as THREE.BufferAttribute;
  const [pa, pb] = built.pieces;
  const toA = new THREE.Matrix4().makeTranslation(LINK_D / 2, 0, 0); // mundo -> local do elo A
  const bFinal = new THREE.Matrix4().makeTranslation(LINK_D / 2, 0, 0).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
  const minClearance = (p: number) => {
    const pose = linkPoseB(p);
    const v = new THREE.Vector3();
    let m = Infinity;
    // vértices de B (na pose atual) contra o sólido de A
    const mB = pose.clone();
    for (let i = 0; i < posOf(pb.geo).count; i++) {
      v.fromBufferAttribute(posOf(pb.geo), i).applyMatrix4(mB).applyMatrix4(toA);
      m = Math.min(m, linkSD(v.x, v.y, v.z));
    }
    // vértices de A contra o sólido de B (no referencial local de B)
    const toB = bFinal.clone().invert().multiply(pose.clone().invert());
    for (let i = 0; i < posOf(pa.geo).count; i++) {
      v.fromBufferAttribute(posOf(pa.geo), i).applyMatrix4(toB);
      m = Math.min(m, linkSD(v.x, v.y, v.z));
    }
    return m;
  };

  it('sem pinos nem peças extras: só duas malhas (A e B), cada uma com um material', () => {
    expect(built.pieces.length).toBe(2);
    expect(built.pieces.map((p) => p.mat)).toEqual(['ceramic', 'anod']);
  });

  it('repouso (p = 1): sem interpenetração e com folga positiva', () => {
    expect(minClearance(1)).toBeGreaterThan(0.01);
  });

  it('trajetória da aproximação (p de 0 a 1): sem interpenetração em nenhum passo', () => {
    for (let k = 0; k <= 60; k++) expect(minClearance(k / 60)).toBeGreaterThan(0.005);
  });

  it('setProgress existe, suaviza e termina em 1 por padrão', () => {
    const o = buildSolid('modelos', QUALITY.high, false);
    expect(typeof o.setProgress).toBe('function');
    o.setProgress!(0, true);
    o.update(0.016, 0, false);
    const b = o.parts.find((p) => p.object.name === 'part:b')!.object.children[0] as THREE.Group;
    expect(b.matrix.elements[0]).toBeLessThan(0.1); // girado ~90°
    o.setProgress!(1);
    for (let i = 0; i < 200; i++) o.update(0.05, i, false);
    expect(b.matrix.elements[0]).toBeGreaterThan(0.999);
    o.dispose();
  });
});
