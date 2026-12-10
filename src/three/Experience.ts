import * as THREE from 'three';
import { buildCenterline, crossingParams, gradientAt } from './logoPath';
import { buildFormations, RIBBON_DEPTH, weaveOffset } from './formations';
import { buildRibbonGeometry, createRibbonMaterial, type Frame } from './ribbon';
import { createParticles } from './particles';
import { logoShade, poseAt, sceneParams, smoothstep, textOverlap } from './scrollState';
import { createLightUniforms, DEFAULT_SCENE, dirFromAngles, setLights, type SceneTheme } from './lighting';

export type Tier = 'high' | 'mobile' | 'low';

export interface ExperienceOptions {
  tier: Tier;
  reducedMotion: boolean;
  onIntroDone?: () => void;
  /** Pula a intro (ex.: o WebGL demorou e a interface já foi liberada). */
  skipIntro?: boolean;
}

const TIER = {
  high: { particles: 22000, dpr: 2, size: 80 },
  mobile: { particles: 9000, dpr: 2, size: 90 },
  low: { particles: 6000, dpr: 1.25, size: 90 },
} as const;

// Linha do tempo da intro (segundos): desenho da faixa, pausa, extrusão com a luz varrendo a logo.
const INTRO_DELAY = 0.25;
const INTRO_DURATION = 4.2;
const INTRO_HOLD = 0.5;
const INTRO_EXTRUDE = 1.2;
const INTRO_TOTAL = INTRO_DELAY + INTRO_DURATION + INTRO_HOLD + INTRO_EXTRUDE;
const CAM_Z = 10;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** Curva (0.65, 0, 0.35, 1) ≈ easeInOutCubic misturada com seno: arranque calmo, chegada suave. */
function introEase(t: number) {
  const cubic = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const sine = -(Math.cos(Math.PI * t) - 1) / 2;
  return cubic * 0.55 + sine * 0.45;
}

export class Experience {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  private root = new THREE.Group();
  private logo: THREE.Mesh;
  private intro: THREE.Mesh;
  private logoMat: THREE.ShaderMaterial;
  private introMat: THREE.ShaderMaterial;
  private particles: ReturnType<typeof createParticles>;
  private processNodes: [number, number, number][];
  private introLen = 0;
  private logoLen = 0;
  private time = 0;
  private introClock = 0;
  private introSpeed = 1;
  private lights = createLightUniforms();
  private keyDir = new THREE.Vector3();
  private dprCap: number;
  private frames: number[] = [];
  private frameTime = 0;
  private fastWindows = 0;
  private grace = 1.2;
  private introDone = false;
  private state = 0;
  private stateTarget = 0;
  private highlight = -1;
  private hiStrength = 0;
  private mobile = false;
  private visW = 1;
  private visH = 1;
  private raf = 0;
  private last = 0;
  private running = false;
  private dpr: number;

  constructor(canvas: HTMLCanvasElement, private opts: ExperienceOptions) {
    const tier = TIER[opts.tier];
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: opts.tier !== 'low',
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.dprCap = Math.min(window.devicePixelRatio || 1, tier.dpr);
    this.dpr = this.dprCap;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(DEFAULT_SCENE.clear, 1);
    this.camera.position.set(0, 0, CAM_Z);
    this.scene.add(this.root);

    // --- Logo ribbon -------------------------------------------------------------------------
    const center = buildCenterline(460);
    const crossings = crossingParams(center);
    const hd = RIBBON_DEPTH / 2;
    // The band overlaps the first arm slightly so the hand-off has no visible seam.
    const overlap = center.halfWidth * 1.6;
    const introCurve = this.buildIntroCurve(center, overlap);
    const curveLen = introCurve.getLength();
    this.introLen = curveLen - overlap;
    this.logoLen = center.length;

    const logoFrames: Frame[] = [];
    for (let i = 0; i < center.count; i++) {
      const x = center.points[i * 2], y = center.points[i * 2 + 1];
      const tx = center.tangents[i * 2], ty = center.tangents[i * 2 + 1];
      const u = center.arc[i] / center.length;
      logoFrames.push({
        c: new THREE.Vector3(x, y, 0),
        t: new THREE.Vector3(tx, ty, 0),
        n: new THREE.Vector3(-ty, tx, 0),
        b: new THREE.Vector3(0, 0, 1),
        hw: center.halfWidth,
        hd,
        zoff: weaveOffset(u, crossings),
        u: this.introLen + center.arc[i],
        grad: gradientAt(x, y),
      });
    }
    // Arms end in horizontal cuts: extend both arms past the cut, clip in the shader, cap flat.
    const first = logoFrames[0];
    const lastF = logoFrames[logoFrames.length - 1];
    const ext = center.halfWidth * 1.1;
    const startExt = { ...first, c: first.c.clone().addScaledVector(first.t, -ext) };
    const endExt = { ...lastF, c: lastF.c.clone().addScaledVector(lastF.t, ext) };
    this.logoMat = createRibbonMaterial(this.lights);
    this.logoMat.uniforms.uClip.value.set(first.c.y, lastF.c.y, 0.35);
    this.logo = new THREE.Mesh(
      buildRibbonGeometry([startExt, ...logoFrames, endExt], [
        { ...first, cut: true },
        { ...lastF, cut: true },
      ]),
      this.logoMat,
    );
    this.root.add(this.logo);

    // --- Intro ribbon: a twisting band that crosses the screen and lands on the logo's first arm
    const M = 320;
    const introFrames: Frame[] = [];
    const Z = new THREE.Vector3(0, 0, 1);
    const pts = introCurve.getSpacedPoints(M - 1);
    for (let i = 0; i < M; i++) {
      const p = pts[i];
      const tan = pts[Math.min(M - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize();
      const n0 = new THREE.Vector3().crossVectors(Z, tan).normalize();
      const b0 = new THREE.Vector3().crossVectors(tan, n0).normalize();
      const s = i / (M - 1);
      const twist = Math.pow(1 - s, 2) * Math.PI * 3;
      const n = n0.clone().multiplyScalar(Math.cos(twist)).addScaledVector(b0, Math.sin(twist));
      const b = new THREE.Vector3().crossVectors(tan, n).normalize();
      introFrames.push({
        c: p,
        t: tan,
        n,
        b,
        hw: center.halfWidth * (0.35 + 0.65 * smoothstep(0.55, 1, s)),
        hd: 0.012,
        zoff: 0,
        u: s * curveLen,
        grad: 0.15 + 0.7 * Math.abs(Math.sin(s * Math.PI * 1.5)),
      });
    }
    this.introMat = createRibbonMaterial(this.lights);
    this.introMat.uniforms.uHeadGlow.value = 0.6;
    this.intro = new THREE.Mesh(buildRibbonGeometry(introFrames), this.introMat);
    this.root.add(this.intro);

    // --- Particles ---------------------------------------------------------------------------
    const set = buildFormations(tier.particles);
    this.processNodes = set.processNodes;
    this.particles = createParticles(set, this.lights);
    this.particles.material.uniforms.uSize.value = tier.size;
    this.particles.material.uniforms.uReduced.value = opts.reducedMotion ? 1 : 0;
    this.root.add(this.particles.points);

    if (opts.reducedMotion || opts.skipIntro) this.finishIntro();
    else {
      this.introMat.uniforms.uHead.value = 0;
      this.logoMat.uniforms.uHead.value = 0;
    }

    this.resize();
    window.addEventListener('resize', this.resize);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  private buildIntroCurve(center: ReturnType<typeof buildCenterline>, overlap: number) {
    const ex = center.points[0], ey = center.points[1];
    // first tangent of the logo points down-left; the band arrives along it
    const dx = -center.tangents[0], dy = -center.tangents[1];
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    return new THREE.CatmullRomCurve3(
      [
        V(-7.8, -2.4, -1.2),
        V(-4.8, -0.9, 0.6),
        V(-2.2, -2.4, 1.4),
        V(1.6, -1.9, 0.8),
        V(4.4, -0.2, -0.4),
        V(4.1, 2.1, -0.9),
        V(ex + dx * 1.3, ey + dy * 1.3, -0.15),
        V(ex + dx * 0.55, ey + dy * 0.55, 0.004),
        V(ex, ey, 0.006),
        V(ex - dx * overlap, ey - dy * overlap, 0.006),
      ],
      false,
      'centripetal',
    );
  }

  private finishIntro() {
    this.introDone = true;
    this.intro.visible = false;
    this.logoMat.uniforms.uHead.value = 1e9;
    this.logoMat.uniforms.uTail.value = -1e9;
    this.opts.onIntroDone?.();
  }

  private resize = () => {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.mobile = w / h < 0.85 || w < 760;
    this.visH = 2 * CAM_Z * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    this.visW = this.visH * this.camera.aspect;
    this.particles.material.uniforms.uPR.value = this.renderer.getPixelRatio() * (h / 900);
  };

  private onVisibility = () => {
    if (document.hidden) this.stop();
    else this.start();
  };

  setState(s: number) {
    this.stateTarget = s;
    if (this.opts.reducedMotion) this.state = s;
  }

  /** Highlight one of the five process nodes (-1 = none). */
  setHighlight(i: number) {
    this.highlight = i;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  private tick = (now: number) => {
    if (!this.running) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.update(dt);
    this.renderer.render(this.scene, this.camera);
    this.monitor(dt);
    this.raf = requestAnimationFrame(this.tick);
  };

  /**
   * Qualidade adaptativa: mediana do tempo de frame por janela de ~1 s. Acima de 22 ms reduz o DPR em 0,25
   * (mín. 1); abaixo de 14 ms por 3 janelas seguidas sobe 0,25 (até o teto do tier). Histerese entre as faixas.
   */
  private monitor(dt: number) {
    if (this.grace > 0) {
      this.grace -= dt;
      return;
    }
    this.frames.push(dt);
    this.frameTime += dt;
    if (this.frameTime < 1) return;
    const sorted = [...this.frames].sort((a, b) => a - b);
    const med = sorted[Math.floor(sorted.length / 2)];
    this.frames = [];
    this.frameTime = 0;
    if (med > 0.022 && this.dpr > 1) {
      this.setDpr(Math.max(1, this.dpr - 0.25));
      this.fastWindows = 0;
    } else if (med < 0.014) {
      if (++this.fastWindows >= 3 && this.dpr < this.dprCap) {
        this.setDpr(Math.min(this.dprCap, this.dpr + 0.25));
        this.fastWindows = 0;
      }
    } else this.fastWindows = 0;
  }

  private setDpr(v: number) {
    this.dpr = v;
    this.renderer.setPixelRatio(v);
    this.resize();
  }

  /** Acelera o final da intro (wheel/toque/tecla): termina em ~0,6 s, sem salto. */
  skipIntro() {
    if (this.introDone) return;
    this.introSpeed = Math.max(this.introSpeed, (INTRO_TOTAL - this.introClock) / 0.6);
  }

  /** Aplica o tema de cena instantaneamente (cor de fundo, luzes, mistura das partículas). Sem reconstruir geometria. */
  setTheme(t: SceneTheme) {
    this.renderer.setClearColor(t.clear, 1);
    setLights(this.lights, t);
    this.particles.setBlendMode(t.particleBlend === 'normal');
    this.particles.material.uniforms.uGain.value = t.particleGain;
  }

  private update(dt: number) {
    const reduced = this.opts.reducedMotion;
    this.time += reduced ? 0 : dt;
    if (!reduced) this.state += (this.stateTarget - this.state) * (1 - Math.exp(-dt * 5.5));
    const s = this.state;

    // Intro: uma faixa do tamanho da logo atravessa a tela e vira o símbolo; pausa; ganha volume sob a luz.
    let introRot = 0;
    let sweep = 0;
    let extrude = 1;
    let dolly = 1;
    if (!this.introDone) {
      this.introClock += dt * this.introSpeed;
      const tc = this.introClock;
      const t = clamp01((tc - INTRO_DELAY) / INTRO_DURATION);
      const e = introEase(t);
      const total = this.introLen + this.logoLen;
      const head = e * total;
      const tail = head - this.logoLen;
      for (const m of [this.introMat, this.logoMat]) {
        m.uniforms.uHead.value = head;
        m.uniforms.uTail.value = tail;
      }
      this.logoMat.uniforms.uHeadGlow.value = 0.6 * (1 - smoothstep(0.8, 1, t));
      const ex = clamp01((tc - INTRO_DELAY - INTRO_DURATION - INTRO_HOLD) / INTRO_EXTRUDE);
      extrude = -(Math.cos(Math.PI * ex) - 1) / 2;
      sweep = 1 - extrude;
      dolly = e;
      introRot = (1 - e) * 0.55;
      if (tc >= INTRO_TOTAL) this.finishIntro();
    }
    this.camera.position.z = CAM_Z + (1 - dolly);

    const p = sceneParams(s);
    const pose = poseAt(s, this.mobile);
    const sway = reduced ? 0 : Math.sin(this.time * 0.35) * 0.1 * smoothstep(0.6, 1.2, s) * (1 - smoothstep(9.3, 10, s));
    const breathe = reduced ? 0 : Math.sin(this.time * 0.6) * 0.03;
    this.root.position.set(pose.x * this.visW, pose.y * this.visH + breathe * 0.3, pose.z);
    this.root.rotation.set(pose.rx + breathe * 0.5, pose.ry + sway + introRot, 0);
    this.root.scale.setScalar(pose.scale);

    // Luz principal: acompanha a rotação da logo, deriva devagar (±8°) e varre as faces durante a extrusão da intro.
    const drift = reduced ? 0 : Math.sin(this.time * 0.25) * 0.14;
    const az = -0.42 + sweep * 1.1 + pose.ry * 0.3 + drift;
    dirFromAngles(this.keyDir, az, 0.55);
    this.lights.uKeyDir.value.copy(this.keyDir);

    const depth = this.introDone ? p.depth : 0.1 + (p.depth - 0.1) * extrude;
    this.logoMat.uniforms.uDepth.value = depth;
    this.logoMat.uniforms.uShade.value = logoShade(s);
    this.logoMat.uniforms.uDissolve.value = p.dissolve;
    this.logo.visible = p.dissolve < 0.999;
    this.logoMat.uniforms.uTime.value = this.time;

    const pu = this.particles.material.uniforms;
    pu.uFrom.value = p.from;
    pu.uTo.value = p.to;
    pu.uMix.value = p.mix;
    pu.uTime.value = this.time;
    // dim while text sits over the object on narrow screens
    const dim = this.mobile ? 0.45 : 1;
    pu.uAlpha.value = p.particleAlpha * textOverlap(s) * (s > 1.5 && s < 9.5 ? dim : 1);
    this.particles.points.visible = p.particleAlpha > 0.001;

    const target = this.highlight >= 0 && Math.abs(s - 7) < 0.35 ? 1 : 0;
    this.hiStrength += (target - this.hiStrength) * (1 - Math.exp(-dt * 6));
    if (this.highlight >= 0) {
      const n = this.processNodes[this.highlight];
      (pu.uHi.value as THREE.Vector4).set(n[0], n[1], n[2], this.hiStrength);
    } else (pu.uHi.value as THREE.Vector4).w = this.hiStrength;
  }

  dispose() {
    this.stop();
    window.removeEventListener('resize', this.resize);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.particles.dispose();
    this.logo.geometry.dispose();
    this.intro.geometry.dispose();
    this.logoMat.dispose();
    this.introMat.dispose();
    this.renderer.dispose();
  }
}
