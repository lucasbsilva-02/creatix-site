import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { SYMBOL_VIEWBOX } from '../brand/logo';
import { Dust, DUST_COUNT, cloudSamples, vortexSamples } from './dust';
import { createDissolve } from './dissolve';
import {
  fallbackRect, fitPointsToRect, fitSphereToRect, mapViewBoxToRect, projectPx, unprojectPx, validRect, worldPerPx,
  type CamParams, type Rect, type Viewport,
} from './fit';
import { ease, INTRO, IntroRibbons } from './intro';
import { LightRig, readSceneColors, type SceneColors, type SceneTheme } from './lighting';
import {
  buildCenterlineField, buildLogoGeometry, centerlineLength, createLogoDepthMaterial, createLogoMaterial,
  createLogoUniforms, LOGO_K, LOGO_W, SYM_CX, SYM_CY,
} from './logo3d';
import { buildSolid, QUALITY, surfaceSamples, type SolidObject } from './objects';
import {
  dissolveFor, dustAlpha, dustPair, logoDissolve, logoVolume, smoothstep, STATE_COUNT, STATE_OBJECT, type ObjectId,
} from './scrollState';

export type Tier = 'high' | 'mobile' | 'low';

export interface ExperienceOptions {
  tier: Tier;
  reducedMotion: boolean;
  /** Chamado 0,6 s depois da troca para o SVG, no fim da abertura. */
  onIntroDone?: () => void;
  /** Pula a abertura (ex.: o 3D demorou e a interface já foi liberada). */
  skipIntro?: boolean;
}

const TIERS = {
  high: { dust: DUST_COUNT.high, dpr: 2, shadow: 1024, msaa: true, bevel: 3, tol: 0.05 },
  mobile: { dust: DUST_COUNT.mobile, dpr: 2, shadow: 512, msaa: true, bevel: 2, tol: 0.12 },
  low: { dust: DUST_COUNT.low, dpr: 1.25, shadow: 0, msaa: false, bevel: 2, tol: 0.2 },
} as const;

const CAM: CamParams = { fov: 35, z: 10 };
/** Estado-casa de cada objeto sólido (para a dissolução). */
const HOME: Record<Exclude<ObjectId, 'logo'>, number> = { software: 3, ia: 4, sites: 5, produtos: 6, processo: 7, modelos: 8 };
/** Pose da logo com volume (estado 1): de frente à esquerda, levemente de baixo, para as laterais lerem escuras. */
const LOGO_RY = -0.62;
const LOGO_RX = -0.12;
const INTRO_VOL = 0.62;

const root = () => document.documentElement;
const CL_LEN = centerlineLength();

interface DebugApi {
  debugBounds(): { id: string; bounds: Rect; stage: Rect | null; viewport: Viewport }[];
  info(): { calls: number; triangles: number; frameMs: number; dpr: number; state: number; logoMode: string };
  introSeek(t: number): void;
  introRestart(): void;
  lockLogo(mode: 'webgl' | 'dom' | null): void;
  renderNow(): void;
  pause(): void;
  resume(): void;
  introTime(): number;
  /** colore cada fragmento da logo por tipo de face (vermelho = frente, verde = chanfro, azul = lateral) */
  logoMask(on: boolean): void;
  /** trava o DPR no teto do tier (desliga o monitor adaptativo) para medições */
  fixDpr(): void;
}

export class Experience {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(CAM.fov, 1, 0.1, 100);
  private world = new THREE.Group();
  private rig: LightRig;
  private colors: SceneColors;
  private tier: (typeof TIERS)[Tier];

  // logo
  private logoPivot = new THREE.Group();
  private logoMesh: THREE.Mesh;
  private logoU: ReturnType<typeof createLogoUniforms>;
  private logoMat: THREE.MeshStandardMaterial;
  private logoDepthMat: THREE.MeshDepthMaterial;
  private logoDz = createDissolve(0.31);
  private logoField: THREE.DataTexture;
  private logoGeo: THREE.BufferGeometry;
  private logoHull: Float32Array;

  private solids = new Map<Exclude<ObjectId, 'logo'>, SolidObject>();
  private dust: Dust;
  private ribbons: IntroRibbons | null = null;
  private ribbonShared = {
    uKeyDir: { value: new THREE.Vector3(-0.4, 0.5, 0.8) },
    uKeyColor: { value: new THREE.Color() },
    uFillColor: { value: new THREE.Color() },
  };
  private cloudM = new THREE.Matrix4();

  // estado
  private viewport: Viewport = { w: 1, h: 1 };
  private state = 0;
  private stateTarget = 0;
  private time = 0;
  private introDone = false;
  private introClock = 0;
  private introSpeed = 1;
  private introSpeedTarget = 1;
  private handoffDone = false;
  private logoMode: 'dom' | 'webgl' | '' = '';
  private lockMode: 'webgl' | 'dom' | null = null;
  private closingRevealed = false;
  private stageCache = new Map<number, Element | null>();
  private dirty = true;
  private paused = false;

  // loop
  private raf = 0;
  private last = 0;
  private running = false;
  private dprCap: number;
  private dpr: number;
  private frames: number[] = [];
  private frameTime = 0;
  private fastWindows = 0;
  private grace = 1.5;
  private lastFrameMs = 16;
  private disposed = false;

  constructor(private canvas: HTMLCanvasElement, private opts: ExperienceOptions) {
    this.tier = TIERS[opts.tier];
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: this.tier.msaa,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.dprCap = Math.min(window.devicePixelRatio || 1, this.tier.dpr);
    this.dpr = this.dprCap;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    if (this.tier.shadow > 0) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
    }

    this.colors = readSceneColors();
    this.renderer.setClearColor(this.colors.base, 1);

    this.camera.position.set(0, 0, CAM.z);
    this.scene.add(this.world);
    this.rig = new LightRig({ shadowSize: this.tier.shadow });
    this.scene.add(this.rig.group);

    // Reflexos sutis: ambiente de estúdio pré-filtrado, bem baixo.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = envTex;
    this.scene.environmentIntensity = 0.2;
    pmrem.dispose();

    // --- logo -------------------------------------------------------------------------------------
    this.logoGeo = buildLogoGeometry({ bevelSegments: this.tier.bevel, tolerance: this.tier.tol });
    this.logoField = buildCenterlineField();
    this.logoU = createLogoUniforms(this.logoField);
    this.logoMat = createLogoMaterial(this.logoU, this.logoDz);
    this.logoDepthMat = createLogoDepthMaterial(this.logoU, this.logoDz);
    this.logoMesh = new THREE.Mesh(this.logoGeo, this.logoMat);
    this.logoMesh.customDepthMaterial = this.logoDepthMat;
    this.logoMesh.castShadow = this.logoMesh.receiveShadow = this.tier.shadow > 0;
    this.logoMesh.frustumCulled = false;
    this.logoPivot.add(this.logoMesh);
    this.world.add(this.logoPivot);
    {
      const bb = this.logoGeo.boundingBox!;
      const pts: number[] = [];
      for (const ry of [LOGO_RY - 0.09, LOGO_RY + 0.09])
        for (const sx of [bb.min.x, bb.max.x]) for (const sy of [bb.min.y, bb.max.y]) for (const sz of [bb.min.z, bb.max.z]) {
          const v = new THREE.Vector3(sx, sy, sz).applyEuler(new THREE.Euler(LOGO_RX, ry, 0));
          pts.push(v.x, v.y, v.z);
        }
      this.logoHull = new Float32Array(pts);
    }
    this.logoU.uSoft.value = 0.004;

    // --- objetos sólidos --------------------------------------------------------------------------
    const q = QUALITY[opts.tier];
    for (const id of Object.keys(HOME) as (keyof typeof HOME)[]) {
      const o = buildSolid(id, q, this.tier.shadow > 0);
      o.pivot.visible = false;
      this.world.add(o.pivot);
      this.solids.set(id, o);
    }

    // --- poeira -----------------------------------------------------------------------------------
    this.dust = new Dust(this.tier.dust);
    this.world.add(this.dust.points);
    this.buildFormations();

    this.refreshTheme();
    this.resize();
    window.addEventListener('resize', this.resize);
    document.addEventListener('visibilitychange', this.onVisibility);

    if (opts.reducedMotion || opts.skipIntro) this.finishIntro(false);
    else this.startIntro();

    if (import.meta.env?.DEV) this.installDebug();
  }

  /* ------------------------------------------------------------------------------ construção */

  private buildFormations() {
    const n = this.tier.dust;
    this.dust.setSamples('logo', surfaceSamples(this.logoGeo, n, 3));
    for (const [id, o] of this.solids) this.dust.setSamples(id, o.sample(n, 100 + HOME[id]));
    this.dust.setSamples('cloud', cloudSamples(n));
    this.dust.setSamples('vortex', vortexSamples(n));
  }

  private startIntro() {
    this.ribbons?.dispose();
    if (this.ribbons) this.logoPivot.remove(this.ribbons.group);
    this.ribbons = new IntroRibbons(this.ribbonShared, this.opts.tier);
    this.logoPivot.add(this.ribbons.group);
    this.introDone = false;
    this.handoffDone = false;
    this.introClock = 0;
    this.introSpeed = this.introSpeedTarget = 1;
    this.logoU.uHead.value = -1;
    this.setLogoMode('webgl');
    root().classList.remove('lockup-reveal');
  }

  private finishIntro(callDone: boolean) {
    this.introDone = true;
    this.handoffDone = true;
    if (this.ribbons) {
      this.logoPivot.remove(this.ribbons.group);
      this.ribbons.dispose();
      this.ribbons = null;
    }
    this.logoU.uHead.value = 2;
    this.dirty = true;
    if (callDone) this.opts.onIntroDone?.();
  }

  /* ------------------------------------------------------------------------------------ API */

  setState(s: number) {
    this.stateTarget = s;
    if (this.opts.reducedMotion) this.state = s;
    this.dirty = true;
  }

  /** Etapa ativa do processo (0–4); -1 = nenhuma. */
  setHighlight(i: number) {
    this.solids.get('processo')?.setHighlight?.(i);
  }

  /** Relê as variáveis CSS --c-base e --scene-* do tema ativo. Sem parâmetros (contrato do PLAN-v3 §6). */
  refreshTheme() {
    this.colors = readSceneColors();
    this.renderer.setClearColor(this.colors.base, 1);
    this.rig.setColors(this.colors);
    for (const o of this.solids.values()) o.setColors(this.colors);
    this.dust.setColors(this.colors);
    this.logoDz.uDzEdge.value.copy(this.colors.accentB);
    this.ribbonShared.uKeyColor.value.copy(this.colors.key);
    this.ribbonShared.uFillColor.value.copy(this.colors.fill);
    this.scene.environmentIntensity = this.colors.scheme === 'light' ? 0.3 : 0.2;
    this.dirty = true;
  }

  /** @deprecated compatibilidade com o explorador antigo; o tema vem das variáveis CSS. */
  setTheme(_t?: SceneTheme) {
    this.refreshTheme();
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

  /** Acelera a abertura (wheel/toque/tecla): velocidade ×4, com rampa (sem salto). */
  skipIntro() {
    if (!this.introDone) this.introSpeedTarget = 4;
  }

  private onVisibility = () => {
    if (document.hidden) this.stop();
    else if (!this.disposed) {
      this.last = performance.now();
      this.start();
    }
  };

  private resize = () => {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.viewport = { w, h };
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.dust.material.uniforms.uSize.value = 1;
    this.dirty = true;
  };

  /* ------------------------------------------------------------------------------------ DOM */

  private stageEl(n: number): Element | null {
    let el = this.stageCache.get(n) ?? null;
    if (!el || !el.isConnected) {
      el = document.querySelector(`[data-stage="${n}"]`);
      this.stageCache.set(n, el);
    }
    return el;
  }

  private stageRect(n: number): Rect | null {
    const el = this.stageEl(n);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const rect = { x: r.left, y: r.top, w: r.width, h: r.height };
    return validRect(rect) ? rect : null;
  }

  private setLogoMode(mode: 'dom' | 'webgl') {
    const m = this.lockMode ?? mode;
    if (m === this.logoMode) return;
    this.logoMode = m;
    root().dataset.logo = m;
  }

  /* ----------------------------------------------------------------------------------- loop */

  private tick = (now: number) => {
    if (!this.running) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (!this.paused) {
      const t0 = performance.now();
      if (this.advance(dt)) {
        this.renderer.render(this.scene, this.camera);
        this.lastFrameMs = performance.now() - t0;
        this.monitor(dt);
      }
    }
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

  /**
   * Avança a simulação. Devolve false quando nada mudou e não há o que desenhar (FAQ cobrindo a tela, logo
   * entregue ao DOM em repouso), poupando GPU.
   */
  private advance(dt: number): boolean {
    const reduced = this.opts.reducedMotion;
    this.time += reduced ? 0 : dt;
    if (!reduced) {
      this.state += (this.stateTarget - this.state) * (1 - Math.exp(-dt * 5.5));
      if (Math.abs(this.stateTarget - this.state) < 0.002) this.state = this.stateTarget;
    }
    const s = this.state;
    const inIntro = !this.introDone;
    if (inIntro) {
      this.introSpeed += (this.introSpeedTarget - this.introSpeed) * (1 - Math.exp(-dt * 6));
      this.introClock += dt * this.introSpeed;
    }

    const settled = !inIntro && s === this.stateTarget;
    const needed = this.neededObjects(s, inIntro);
    const faq = Math.abs(s - 10) < 0.02;
    const logoDom = this.handoffDone && this.logoMode === 'dom' && !needed.solids.size && dustAlpha(s) <= 0.002;
    if (settled && (faq || logoDom) && !this.dirty) return false;

    this.pose(s, needed, dt);
    this.dirty = settled ? false : true;
    return true;
  }

  private neededObjects(s: number, inIntro: boolean) {
    const lo = Math.min(STATE_COUNT - 1, Math.max(0, Math.floor(s)));
    const hi = Math.min(STATE_COUNT - 1, lo + 1);
    const ids = new Set<ObjectId>();
    for (const k of [lo, hi]) {
      const id = STATE_OBJECT[k];
      if (id) ids.add(id);
    }
    const solids = new Set<Exclude<ObjectId, 'logo'>>();
    for (const id of ids) if (id !== 'logo') solids.add(id);
    return { logo: inIntro || ids.has('logo'), solids };
  }

  /* ----------------------------------------------------------------------------------- pose */

  /**
   * Ajuste exato do símbolo plano ao palco 0/11. O palco é o <svg> do símbolo ou um elemento gráfico dentro de um
   * <svg> (ex.: o <g> do símbolo no lockup). Reproduz o que o navegador faz: o deslocamento do <svg> é arredondado
   * à grade de pixels físicos e o viewBox é mapeado (preserveAspectRatio meet, centrado) na caixa; o centro do
   * desenho e a escala saem dos `transform` do elemento. Assim a malha plana cai sobre o SVG oficial sem deslocamento
   * (medido: ≤ 0,1 px de centróide em 360–1920 px de largura).
   */
  private flatFit(n: number, rect: Rect) {
    const el = this.stageEl(n) as SVGGraphicsElement | null;
    const wpp = worldPerPx(0, this.viewport, CAM);
    let cx = rect.x + rect.w / 2;
    let cy = rect.y + rect.h / 2;
    let k: number;
    const owner = el instanceof SVGSVGElement ? el : el?.ownerSVGElement ?? null;
    if (el && owner && typeof el.getBBox === 'function') {
      const r = owner.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      // o Chrome alinha só o deslocamento do <svg> à grade física; o tamanho (e a escala do viewBox) fica fracionário
      const sx = Math.round(r.left * dpr) / dpr;
      const sy = Math.round(r.top * dpr) / dpr;
      const sw = r.width, sh = r.height;
      const vb = owner.viewBox.baseVal;
      const box = vb && vb.width > 0 ? { x: vb.x, y: vb.y, w: vb.width, h: vb.height } : { x: 0, y: 0, w: owner.clientWidth, h: owner.clientHeight };
      const kk = Math.min(sw / box.w, sh / box.h);
      const ox = sx + (sw - box.w * kk) / 2 - box.x * kk;
      const oy = sy + (sh - box.h * kk) / 2 - box.y * kk;
      // matriz do elemento até o espaço do viewBox: produto dos `transform` dos ancestrais até o <svg>
      let rel = new DOMMatrix();
      for (let node: Element | null = el; node && node !== owner; node = node.parentElement) {
        const t = (node as SVGGraphicsElement).transform?.baseVal;
        const mat = t && t.numberOfItems ? t.consolidate()?.matrix : null;
        if (mat) rel = new DOMMatrix([mat.a, mat.b, mat.c, mat.d, mat.e, mat.f]).multiply(rel);
      }
      const ux = rel.a * SYM_CX + rel.c * SYM_CY + rel.e;
      const uy = rel.b * SYM_CX + rel.d * SYM_CY + rel.f;
      cx = ox + ux * kk;
      cy = oy + uy * kk;
      k = rel.a * kk;
    } else {
      const m = mapViewBoxToRect(SYMBOL_VIEWBOX, rect);
      k = m.k;
    }
    const pos = unprojectPx(cx, cy, 0, this.viewport, CAM);
    return { pos, scale: (k * wpp) / LOGO_K };
  }

  private pose(s: number, needed: ReturnType<Experience['neededObjects']>, dt: number) {
    const vp = this.viewport;
    const reduced = this.opts.reducedMotion;
    const t = this.introClock;
    const inIntro = !this.introDone;

    // --- câmera da abertura: dolly suave + pequena rolagem que se desfaz
    if (inIntro) {
      const e = ease(t / (INTRO.settleEnd + 0.2));
      this.camera.position.z = CAM.z + 2.6 * (1 - e);
      this.camera.rotation.z = 0.05 * (1 - e);
    } else {
      this.camera.position.z = CAM.z;
      this.camera.rotation.z = 0;
    }

    // --- logo
    const logoDissolveV = inIntro ? 0 : logoDissolve(s);
    let vol = logoVolume(s);
    let drawHead = 2;
    if (inIntro) {
      const settle = smoothstep(INTRO.drawEnd, INTRO.settleEnd, t);
      vol = INTRO_VOL * (1 - settle);
      drawHead = ease((t - INTRO.drawStart) / (INTRO.drawEnd - INTRO.drawStart)) * 1.02;
      if (t < INTRO.drawStart) drawHead = -1;
    }
    const stage0 = this.stageRect(0);
    const stage1 = this.stageRect(1);
    const stage11 = this.stageRect(11);
    const f0 = this.flatFit(0, stage0 ?? fallbackRect(vp));
    const ry = LOGO_RY * (inIntro ? (vol / INTRO_VOL) * 0.7 : vol) + (reduced ? 0 : Math.sin(this.time * 0.33) * 0.07 * vol);
    const rx = LOGO_RX * (inIntro ? (vol / INTRO_VOL) * 0.7 : vol);
    let pos: { x: number; y: number } = f0.pos;
    let scale = f0.scale;
    if (!inIntro && s > 5) {
      const f = this.flatFit(11, stage11 ?? fallbackRect(vp));
      pos = f.pos;
      scale = f.scale;
    } else if (!inIntro && s > 0) {
      // 0 → 1: do símbolo plano do hero ao encaixe com volume do estado 1 (mesma curva do volume)
      const r1 = stage1 ?? fallbackRect(vp);
      const f1 = fitPointsToRect(this.logoHull, r1, vp, CAM);
      const w = vol;
      pos = { x: f0.pos.x + (f1.position.x - f0.pos.x) * w, y: f0.pos.y + (f1.position.y - f0.pos.y) * w };
      const s1 = f1.scale;
      scale = Math.exp(Math.log(f0.scale) + (Math.log(s1) - Math.log(f0.scale)) * w);
    }
    this.logoPivot.position.set(pos.x, pos.y, 0);
    this.logoPivot.scale.setScalar(scale);
    this.logoPivot.rotation.set(rx, ry, 0);
    this.logoMesh.scale.z = Math.max(0.001, vol);
    this.logoU.uCollapse.value = 1 - vol;
    this.logoU.uFlat.value = 1 - smoothstep(0.02, 0.4, vol);
    this.logoU.uHead.value = drawHead;
    // meia espessura de suavização do desenho, em unidades de u (≈ 1,2 px)
    const pxLen = CL_LEN * LOGO_K * scale / worldPerPx(0, vp, CAM);
    this.logoU.uSoft.value = 1.2 / Math.max(50, pxLen);
    this.logoDz.uDissolve.value = logoDissolveV;
    this.logoDz.uDzCenter.value.copy(this.logoPivot.position);
    this.logoDz.uDzInvR.value = 1 / (LOGO_W * 0.6 * scale);

    const flatNow = vol === 0;
    const nearAnchor = !inIntro && (s <= 0.08 || s >= 10.95) && logoDissolveV === 0;
    const atRest = flatNow && (nearAnchor || (inIntro && this.handoffDone));
    const wantDom = atRest && Math.abs(ry) < 0.002 && Math.abs(rx) < 0.002;
    this.logoMesh.visible = (needed.logo || inIntro) && logoDissolveV < 0.999 && !(wantDom && this.lockMode !== 'webgl');
    this.setLogoMode(wantDom ? 'dom' : 'webgl');
    this.updateClosingReveal(wantDom && s > 5);

    // --- abertura: fitas, poeira em vórtice, entrega ao SVG
    let dustMixIntro: { mix: number; alpha: number } | null = null;
    if (inIntro) {
      this.ribbons?.update(t);
      dustMixIntro = {
        mix: ease((t - 0.5) / 3.7),
        alpha: 0.7 * smoothstep(0.3, 1.3, t) * (1 - smoothstep(3.4, 4.5, t)),
      };
      if (!this.handoffDone && t >= INTRO.handoff) {
        this.handoffDone = true;
        root().classList.add('lockup-reveal');
      }
      if (t >= INTRO.done) this.finishIntro(true);
    }

    // --- objetos sólidos
    let focus: { c: THREE.Vector3; r: number; drama: number } | null = null;
    for (const [id, o] of this.solids) {
      const dissolve = inIntro ? 1 : dissolveFor(HOME[id], s);
      const on = needed.solids.has(id) && dissolve < 0.999;
      o.pivot.visible = on;
      o.dz.uDissolve.value = dissolve;
      if (!on) continue;
      const rect = this.stageRect(HOME[id]) ?? fallbackRect(vp);
      const fit = o.fitMode === 'sphere' ? fitSphereToRect(o.radius, rect, vp, CAM) : fitPointsToRect(o.hull, rect, vp, CAM);
      o.pivot.position.set(fit.position.x, fit.position.y, fit.position.z);
      o.pivot.scale.setScalar(fit.scale);
      o.update(dt, this.time, reduced);
      o.dz.uDzCenter.value.copy(o.pivot.position);
      o.dz.uDzInvR.value = 1 / Math.max(1e-3, o.radius * fit.scale);
      if (!focus || dissolve < 0.5) focus = { c: o.pivot.position.clone(), r: o.radius * fit.scale, drama: 0.35 };
    }
    if (!focus || (this.logoMesh.visible && logoDissolveV < 0.5)) {
      focus = { c: this.logoPivot.position.clone(), r: LOGO_W * 0.6 * scale, drama: 1 };
    }

    // --- luzes: a key acompanha a rotação da logo (±8°) e deriva devagar
    const drift = reduced ? 0 : Math.sin(this.time * 0.25) * 0.05;
    this.rig.aim(focus.c, focus.r, THREE.MathUtils.clamp(ry * 0.3, -0.14, 0.14) + drift, focus.drama);
    this.ribbonShared.uKeyDir.value.copy(this.rig.key.position).sub(this.rig.key.target.position).normalize().transformDirection(this.camera.matrixWorldInverse);

    // --- poeira: matéria de transição
    this.world.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);
    this.dust.setMatrix('logo', this.logoMesh.matrixWorld);
    this.dust.setMatrix('vortex', this.logoPivot.matrixWorld);
    for (const [id, o] of this.solids) this.dust.setMatrix(id, o.group.matrixWorld);
    const visH = 2 * CAM.z * Math.tan((CAM.fov * Math.PI) / 360);
    this.cloudM.compose(new THREE.Vector3(0, 0, -1), new THREE.Quaternion(), new THREE.Vector3(visH * (vp.w / vp.h) * 1.15, visH * 1.1, 4));
    this.dust.setMatrix('cloud', this.cloudM);
    const du = this.dust.material.uniforms;
    du.uTime.value = this.time;
    du.uReduced.value = reduced ? 1 : 0;
    du.uSpin.value = this.time * 0.55;
    if (dustMixIntro) {
      this.dust.setPair('vortex', 'logo', dustMixIntro.mix);
      this.dust.setAlpha(dustMixIntro.alpha);
    } else {
      const pair = dustPair(s);
      this.dust.setPair(pair.from, pair.to, pair.mix);
      this.dust.setAlpha(dustAlpha(s) * (reduced ? 0.6 : 1));
    }
  }

  private updateClosingReveal(on: boolean) {
    if (on === this.closingRevealed) return;
    this.closingRevealed = on;
    const el = this.stageEl(11)?.closest('.lockup');
    el?.toggleAttribute('data-reveal', on);
  }

  /* ------------------------------------------------------------------------------- ciclo de vida */

  dispose() {
    this.disposed = true;
    this.stop();
    window.removeEventListener('resize', this.resize);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.ribbons?.dispose();
    this.dust.dispose();
    for (const o of this.solids.values()) o.dispose();
    this.logoGeo.dispose();
    this.logoField.dispose();
    this.logoMat.dispose();
    this.logoDepthMat.dispose();
    this.scene.environment?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    delete (window as unknown as { __creatixScene?: unknown }).__creatixScene;
  }

  /* --------------------------------------------------------------------------------------- debug */

  private installDebug() {
    const self = this;
    const api: DebugApi = {
      debugBounds() {
        const out: ReturnType<DebugApi['debugBounds']> = [];
        const proj = (geo: THREE.BufferGeometry, m: THREE.Matrix4) => {
          const p = geo.getAttribute('position');
          const step = Math.max(1, Math.floor(p.count / 1500));
          const v = new THREE.Vector3();
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
          for (let i = 0; i < p.count; i += step) {
            v.fromBufferAttribute(p, i).applyMatrix4(m);
            const q = projectPx({ x: v.x, y: v.y, z: v.z }, self.viewport, { ...CAM, z: self.camera.position.z });
            x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y);
          }
          return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
        };
        self.scene.updateMatrixWorld(true);
        if (self.logoMesh.visible) {
          const s = self.state;
          out.push({ id: 'logo', bounds: proj(self.logoGeo, self.logoMesh.matrixWorld), stage: self.stageRect(s > 5 ? 11 : s < 0.5 ? 0 : 1), viewport: self.viewport });
        }
        for (const [id, o] of self.solids) {
          if (!o.pivot.visible) continue;
          out.push({ id, bounds: proj(o.surface, o.group.matrixWorld), stage: self.stageRect(HOME[id]), viewport: self.viewport });
        }
        return out;
      },
      info() {
        const i = self.renderer.info;
        return { calls: i.render.calls, triangles: i.render.triangles, frameMs: self.lastFrameMs, dpr: self.dpr, state: self.state, logoMode: self.logoMode };
      },
      introSeek(t) {
        self.paused = true;
        if (self.introDone) self.startIntro();
        self.introClock = t;
        self.advance(0);
        self.renderer.render(self.scene, self.camera);
      },
      introRestart() {
        self.startIntro();
        self.paused = false;
      },
      lockLogo(mode) {
        self.lockMode = mode;
        self.logoMode = '';
        self.dirty = true;
        self.advance(0);
        self.renderer.render(self.scene, self.camera);
      },
      renderNow() {
        self.dirty = true;
        self.advance(0);
        self.renderer.render(self.scene, self.camera);
      },
      pause() { self.paused = true; },
      resume() { self.paused = false; },
      introTime() { return self.introClock; },
      fixDpr() {
        self.grace = Infinity;
        self.setDpr(self.dprCap);
      },
      logoMask(on) {
        self.logoU.uDebug.value = on ? 1 : 0;
        self.renderer.render(self.scene, self.camera);
      },
    };
    (window as unknown as { __creatixScene: DebugApi }).__creatixScene = api;
  }
}
