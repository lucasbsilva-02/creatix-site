import * as THREE from 'three';
import { SYMBOL_CENTERLINES, SYMBOL_VIEWBOX } from '../brand/logo';
import { centerlinePointAt, LOGO_K, SYM_CX, SYM_CY } from './logo3d';
import { buildRibbonGeometry, createRibbonMaterial, type Frame, type RibbonUniforms } from './ribbon';

/**
 * Linha do tempo da abertura (segundos). Tudo é construído em unidades locais da logo e filho do pivot dela,
 * então a composição escala com o palco do estado 0 em qualquer viewport.
 */
export const INTRO = {
  /** cor base pura */
  empty: 0.3,
  /** o desenho do símbolo ao longo da linha-centro */
  drawStart: 2.45,
  drawEnd: 4.1,
  /** o símbolo assenta plano (sem volume, sem luz) */
  settleEnd: 4.7,
  /** troca para o SVG, revelação do wordmark */
  handoff: 4.75,
  /** pausa de 0,6 s e entrega para a página */
  done: 5.4,
};

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** Chegada suave: arranque calmo, desaceleração longa. */
export function ease(t: number) {
  t = clamp01(t);
  const cubic = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const sine = -(Math.cos(Math.PI * t) - 1) / 2;
  return cubic * 0.5 + sine * 0.5;
}

const toLocal = (x: number, y: number) => new THREE.Vector3((x - SYM_CX) * LOGO_K, -(y - SYM_CY) * LOGO_K, 0);

interface RibbonSpec {
  seed: number;
  dir: 1 | -1;
  radius: number;
  turns: number;
  zStart: number;
  halfWidth: number;
  t0: number;
  headEnd: number;
  tailStart: number;
  tailEnd: number;
  main?: boolean;
}

interface RibbonRig {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  length: number;
  spec: RibbonSpec;
}

function helixPoints(spec: RibbonSpec, n: number, end: THREE.Vector3, endBlend: number): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  const a0 = spec.seed * 2.4;
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    const q = Math.pow(1 - s, 1.35);
    const ang = a0 + spec.dir * q * spec.turns * Math.PI * 2;
    const r = 0.5 + q * spec.radius;
    const z = spec.zStart * q;
    const p = new THREE.Vector3(Math.cos(ang) * r, Math.sin(ang) * r * 0.78, z);
    // aproxima do ponto de chegada na parte final
    const w = Math.pow(clamp01((s - (1 - endBlend)) / endBlend), 2);
    p.lerp(end, w);
    pts.push(p);
  }
  return pts;
}

/**
 * Faixas da abertura: a principal desce em espiral e termina no início da linha-centro do símbolo
 * (a partir daí o desenho progressivo da logo assume); as outras varrem hélices ao redor da câmera e se desfazem.
 */
export class IntroRibbons {
  readonly group = new THREE.Group();
  private ribbons: RibbonRig[] = [];

  constructor(shared: Pick<RibbonUniforms, 'uKeyDir' | 'uKeyColor' | 'uFillColor'>, quality: 'high' | 'mobile' | 'low') {
    const specs: RibbonSpec[] = [
      { seed: 0.4, dir: 1, radius: 9.5, turns: 1.15, zStart: -17, halfWidth: 0.19, t0: 0.3, headEnd: 2.5, tailStart: 1.2, tailEnd: 3.4, main: true },
      { seed: 1.9, dir: -1, radius: 11.5, turns: 0.95, zStart: -16, halfWidth: 0.075, t0: 0.4, headEnd: 2.4, tailStart: 1.3, tailEnd: 3.1 },
      { seed: 3.1, dir: 1, radius: 8.2, turns: 1.3, zStart: -18, halfWidth: 0.06, t0: 0.5, headEnd: 2.6, tailStart: 1.4, tailEnd: 3.3 },
    ];
    if (quality === 'high') specs.push({ seed: 4.6, dir: -1, radius: 13, turns: 0.8, zStart: -15, halfWidth: 0.05, t0: 0.35, headEnd: 2.3, tailStart: 1.1, tailEnd: 3.0 });

    const c0 = SYMBOL_CENTERLINES[0];
    const start = toLocal(c0.points[0][0], c0.points[0][1]);
    const dir = centerlinePointAt(0);
    const into = new THREE.Vector3(dir.tx, -dir.ty, 0).normalize(); // sentido do traço no espaço local (y invertido)
    const strokeHW = dir.hw * LOGO_K;

    for (const spec of specs) {
      let pts: THREE.Vector3[];
      if (spec.main) {
        pts = helixPoints(spec, 40, start.clone().addScaledVector(into, -2.2).setZ(-0.9), 0.3);
        pts.push(start.clone().addScaledVector(into, -1.1).setZ(-0.35));
        pts.push(start.clone().addScaledVector(into, -0.45).setZ(-0.08));
        pts.push(start.clone().setZ(0.004));
        pts.push(start.clone().addScaledVector(into, 0.5).setZ(0.004));
      } else {
        const end = new THREE.Vector3((spec.seed % 1.7) - 0.8, ((spec.seed * 0.7) % 1) * 0.9 - 0.4, 0.6);
        pts = helixPoints(spec, 44, end, 0.25);
      }
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
      const total = curve.getLength();
      const M = 360;
      const sp = curve.getSpacedPoints(M - 1);
      const Z = new THREE.Vector3(0, 0, 1);
      const frames: Frame[] = [];
      for (let i = 0; i < M; i++) {
        const p = sp[i];
        const tan = sp[Math.min(M - 1, i + 1)].clone().sub(sp[Math.max(0, i - 1)]).normalize();
        const n0 = new THREE.Vector3().crossVectors(Z, tan);
        if (n0.lengthSq() < 1e-6) n0.set(1, 0, 0);
        n0.normalize();
        const b0 = new THREE.Vector3().crossVectors(tan, n0).normalize();
        const s = i / (M - 1);
        // a fita gira ao longo do caminho e chega achatada, no plano do símbolo
        const twist = Math.pow(1 - s, 3) * Math.PI * (spec.main ? 2.2 : 3) * spec.dir;
        const n = n0.clone().multiplyScalar(Math.cos(twist)).addScaledVector(b0, Math.sin(twist));
        const b = new THREE.Vector3().crossVectors(tan, n).normalize();
        const grow = spec.main ? 0.3 + 0.7 * Math.pow(s, 1.5) : 1;
        frames.push({
          c: p, t: tan, n, b,
          hw: (spec.main ? strokeHW : spec.halfWidth) * grow,
          hd: 0.014,
          zoff: 0,
          u: s * total,
          grad: spec.main ? 0.1 + 0.55 * s : 0.15 + 0.7 * Math.abs(Math.sin(s * Math.PI * 1.4 + spec.seed)),
        });
      }
      const mat = createRibbonMaterial(shared);
      const mesh = new THREE.Mesh(buildRibbonGeometry(frames), mat);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.ribbons.push({ mesh, mat, length: total, spec });
    }
  }

  /** Posição (espaço local da logo) onde a faixa principal termina e o desenho do símbolo começa. */
  update(t: number) {
    for (const r of this.ribbons) {
      const s = r.spec;
      const head = r.length * ease((t - s.t0) / (s.headEnd - s.t0));
      const tail = r.length * ease((t - s.tailStart) / (s.tailEnd - s.tailStart)) * (t >= s.tailStart ? 1 : 0);
      r.mat.uniforms.uHead.value = head;
      r.mat.uniforms.uTail.value = tail;
      r.mesh.visible = t > s.t0 && t < s.tailEnd + 0.05;
    }
  }

  dispose() {
    for (const r of this.ribbons) {
      r.mesh.geometry.dispose();
      r.mat.dispose();
    }
  }
}

/** viewBox do símbolo, para quem precisa do centro. */
export const SYMBOL_CENTER = [SYMBOL_VIEWBOX[0] + SYMBOL_VIEWBOX[2] / 2, SYMBOL_VIEWBOX[1] + SYMBOL_VIEWBOX[3] / 2] as const;
