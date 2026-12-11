import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { LightRig, LIGHT_TUNING, type SceneColors } from '../src/three/lighting';

const col = (h: string) => new THREE.Color(h);
const colors = (scheme: 'dark' | 'light'): SceneColors => ({
  base: col('#351324'), object: col('#CF9AB0'), object2: col('#9C5675'), accentA: col('#F04D4D'), accentB: col('#E6007E'),
  key: col('#FFEDE3'), rim: col('#FFD3DB'), fill: col('#E88AA6'), dust: col('#F7DCE5'), scheme,
});

describe('LightRig (luz coral/magenta)', () => {
  for (const scheme of ['dark', 'light'] as const) {
    it(`${scheme}: key coral, rim magenta puro, hemisfério quase nulo`, () => {
      const rig = new LightRig({ shadowSize: 0 });
      const c = colors(scheme);
      rig.setColors(c);
      expect(rig.rim.color.getHex()).toBe(c.accentB.getHex());
      expect(rig.kick.color.getHex()).toBe(c.accentB.getHex());
      // key = coral + ~45% de branco quente: ainda claramente mais vermelho que azul
      expect(LIGHT_TUNING.keyWhite).toBeLessThanOrEqual(0.5);
      expect(rig.key.color.r).toBeGreaterThan(rig.key.color.b * 1.3);
      expect(rig.hemi.intensity).toBeLessThanOrEqual(0.02);
      expect(rig.kick.intensity).toBeLessThan(rig.rim.intensity);
      expect(rig.envIntensity).toBeLessThanOrEqual(0.25);
    });
  }
});

describe('LightRig: política do mapa de sombra (PERF-v7)', () => {
  const probeOf = (rig: LightRig) => rig.group.getObjectByName('env-probe') as THREE.Mesh;
  let sig = 0;
  /** `moving` = o conteúdo que projeta sombra muda neste quadro (assinatura diferente da anterior) */
  const frame = (rig: LightRig, c: THREE.Vector3, r = 1, moving = true) => {
    if (moving) sig += 1;
    rig.setShadowContent(sig);
    rig.aim(c, r, 0, 0.35);
    // o desenho principal: o mapa é refeito se needsUpdate; a matriz "fresca" é simulada pelo teste
    const redrawn = rig.key.shadow.needsUpdate;
    if (redrawn) { rig.key.shadow.matrix.makeTranslation(-c.x, -c.y, -c.z); rig.key.shadow.needsUpdate = false; }
    probeOf(rig).onBeforeRender({} as never, { environmentIntensity: 0 } as never, {} as never, {} as never, {} as never, {} as never);
    return redrawn;
  };

  it('autoUpdate desligado e redesenho em quadros alternados enquanto o conteúdo se move', () => {
    const rig = new LightRig({ shadowSize: 1024 });
    expect(rig.key.shadow.autoUpdate).toBe(false);
    const c = new THREE.Vector3(1, 2, 0);
    const seq = Array.from({ length: 8 }, () => frame(rig, c));
    expect(seq.filter(Boolean).length).toBe(4);
    expect(seq[0]).toBe(true);
  });

  it('parado (luz e conteúdo iguais): um único redesenho exato, depois o mapa é reaproveitado; mover de novo volta à política', () => {
    const rig = new LightRig({ shadowSize: 1024 });
    const c = new THREE.Vector3(1, 2, 0);
    frame(rig, c); frame(rig, c); // movendo
    const seq = Array.from({ length: 6 }, () => frame(rig, c, 1, false));
    expect(seq.filter(Boolean).length).toBe(1); // o redesenho de assentamento
    const again = [frame(rig, c), frame(rig, c)];
    expect(again.some(Boolean)).toBe(true); // em movimento volta a redesenhar a cada `shadowEvery` quadros
  });

  it('o quadro assentado não depende do caminho: mesma luz e conteúdo, redesenho com os parâmetros finais', () => {
    const a = new LightRig({ shadowSize: 1024 }), b = new LightRig({ shadowSize: 1024 });
    const fin = new THREE.Vector3(0.3, 0.1, 0);
    // a chega por vários quadros; b salta direto
    for (let i = 0; i < 5; i++) frame(a, new THREE.Vector3(0.3 - 0.01 * (5 - i), 0.1, 0));
    frame(a, fin); frame(a, fin, 1, false);
    frame(b, fin); frame(b, fin, 1, false);
    // no quadro parado seguinte os dois já redesenharam com (fin): as matrizes coincidem
    expect(frame(a, fin, 1, false)).toBe(false);
    expect(a.key.shadow.matrix.equals(b.key.shadow.matrix)).toBe(true);
  });

  it('translação do foco: mapa reaproveitado e matriz deslocada (mesma sombra relativa ao objeto)', () => {
    const rig = new LightRig({ shadowSize: 1024 });
    const base = new THREE.Vector3(0.001, 0.0005, 0);
    expect(frame(rig, base)).toBe(true);
    const c1 = new THREE.Vector3(0.002, 0.001, 0);
    expect(frame(rig, c1)).toBe(false);
    // ponto do objeto em c1 deve cair, no espaço do mapa, onde o ponto equivalente caía no quadro do redesenho
    const p1 = new THREE.Vector3(0.5, 0.2, 0.1).add(c1);
    const p0 = new THREE.Vector3(0.5, 0.2, 0.1).add(base);
    const m0 = new THREE.Matrix4().makeTranslation(-base.x, -base.y, -base.z); // matriz fresca simulada do quadro anterior
    expect(p1.applyMatrix4(rig.key.shadow.matrix).distanceTo(p0.applyMatrix4(m0))).toBeLessThan(1e-9);
  });

  it('mudança de forma, salto de foco e markShadowDirty forçam o redesenho', () => {
    const rig = new LightRig({ shadowSize: 1024 });
    const c = new THREE.Vector3();
    frame(rig, c); frame(rig, c); frame(rig, c); // 3º quadro: ímpar, sem redesenho
    expect(frame(rig, c, 1.2)).toBe(true); // escala mudou
    frame(rig, c, 1.2);
    expect(frame(rig, new THREE.Vector3(5, 0, 0), 1.2)).toBe(true); // salto > 0,5 r
    rig.markShadowDirty();
    expect(frame(rig, new THREE.Vector3(5, 0, 0), 1.2)).toBe(true);
  });

  it('shadowEvery = 1 redesenha todo quadro; sem sombra nada é agendado', () => {
    const rig = new LightRig({ shadowSize: 1024 });
    rig.shadowEvery = 1;
    const c = new THREE.Vector3();
    expect([frame(rig, c), frame(rig, c), frame(rig, c)]).toEqual([true, true, true]);
    const off = new LightRig({ shadowSize: 0 });
    off.aim(c, 1, 0, 0.5);
    expect(off.shadowUpdates).toBe(0);
  });
});
