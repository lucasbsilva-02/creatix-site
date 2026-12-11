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
      // key = coral com no máximo ~12% de branco: o canal azul continua bem abaixo do vermelho
      expect(LIGHT_TUNING.keyWhite).toBeLessThanOrEqual(0.12);
      expect(rig.key.color.r).toBeGreaterThan(rig.key.color.b * 2);
      expect(rig.hemi.intensity).toBeLessThanOrEqual(0.05);
      expect(rig.kick.intensity).toBeLessThan(rig.rim.intensity);
      expect(rig.envIntensity).toBeLessThanOrEqual(0.25);
    });
  }
});
