import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { SYMBOL_VIEWBOX } from '../brand/logo';
import { Dust, DUST_COUNT, cloudSamples, vortexSamples } from './dust';
import { applyRankVolume, createDissolve, setBuildFront } from './dissolve';
import {
  fallbackRect, fitPointsToRect, fitSphereToRect, mapViewBoxToRect, projectPx, unprojectPx, validRect, worldPerPx,
  type CamParams, type Rect, type Viewport,
} from './fit';
import { INTRO, IntroMatter, introDomState, rasterizeLockup } from './intro';
import { IntroDom } from './introDom';
import { Preloader } from './preload';
import { Matter, MATTER_COMBOS, MATTER_COUNT, MATTER_PX, type ComboId } from './matter';
import { buildRankVolume, sampleSurface, type SurfaceSet } from './sampling';
import { disposeSampler, sampleSurfaceAsync } from './sampleAsync';
import { LightRig, readSceneColors, type SceneColors, type SceneTheme } from './lighting';
import {
  buildCenterlineField, buildLogoGeometry, centerlineLength, createLogoDepthMaterial, createLogoMaterial,
  createLogoUniforms, LOGO_K, LOGO_W, SYM_CX, SYM_CY,
} from './logo3d';
import { buildSolid, QUALITY, type SolidObject } from './objects';
import {
  dissolveFromFront, dustAlpha, dustPair, finishFor, frontFor, logoFront, logoPath, logoProgress, logoVolume, smoothstep,
  STATE_COUNT, STATE_OBJECT, stepSpring,
  type FormationId, type ObjectId, type Spring,
} from './scrollState';

/** Campos que a trilha B2 acrescenta a SolidObject; opcionais para funcionar com a versão atual de objects.ts. */
type SolidLike = SolidObject & Partial<{
  parts: { object: THREE.Object3D; depth: number }[];
  hitMeshes: THREE.Mesh[];
}>;

export type Tier = 'high' | 'mobile' | 'low';

export interface ExperienceOptions {
  tier: Tier;
  reducedMotion: boolean;
  /** Chamado ao fim da abertura (depois do FLIP do lockup): a página libera o cabeçalho e o texto do hero. */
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

const root = () => document.documentElement;
const CL_LEN = centerlineLength();

interface DebugApi {
  debugBounds(): { id: string; bounds: Rect; stage: Rect | null; viewport: Viewport }[];
  info(): { calls: number; triangles: number; frameMs: number; dpr: number; state: number; logoMode: string };
  introSeek(t: number): void;
  /** posiciona as partículas da abertura em t sem desenhar; devolve as posições (px CSS, x e y intercalados) */
  introPositions(t: number): Float32Array;
  /** estado do pré-carregamento */
  preload(): { criticalReady: boolean; allReady: boolean; stats: { id: string; group: string; ms: number; sync: boolean }[]; marks: Record<string, number> };
  /** força `criticalReady` verdadeiro/falso (null = valor real) para testar o gate de carregamento */
  forceCritical(on: boolean | null): void;
  /** posiciona o estado contínuo (sem mola) e desenha; para sequências de quadros */
  seek(s: number): void;
  /** partículas com alfa ≥ 0,5 no estado s (réplica em CPU) */
  matterVisible(s: number): number;
  matterInfo(): { particles: number; mainVisible: boolean; hoverVisible: boolean; introParticles: number; calls: number };
  /** congela o relógio de animação ociosa (para diffs de pixels) */
  freezeTime(on: boolean): void;
  /** simula um rAF sem esperar (avança dt segundos) */
  step(dt: number): void;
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

  private solids = new Map<Exclude<ObjectId, 'logo'>, SolidLike>();
  private dust: Dust;
  private matter: Matter;
  private introMatter: IntroMatter | null = null;
  private fitScale = new Map<string, number>();
  private ribbonShared = {
    uKeyDir: { value: new THREE.Vector3(-0.4, 0.5, 0.8) },
    uKeyColor: { value: new THREE.Color() },
    uFillColor: { value: new THREE.Color() },
  };
  private cloudM = new THREE.Matrix4();
  /** caixa local das amostras de cada formação (altura da frente de construção) */
  private fbox = new Map<FormationId, THREE.Box3>();
  private tmpV = new THREE.Vector3();
  private fronts = new Map<string, number>();

  // estado
  private viewport: Viewport = { w: 1, h: 1 };
  private spring: Spring = { x: 0, v: 0 };
  private get state() { return this.spring.x; }
  private set state(v: number) { this.spring.x = v; this.spring.v = 0; }
  private stateTarget = 0;
  private time = 0;
  private introDone = false;
  private introClock = 0;
  private introSpeed = 1;
  private introSpeedTarget = 1;
  private handoffDone = false;
  private introDom: IntroDom | null = null;
  /** relógio de parede (respiração da espera) e tempo já esperado pelo carregamento crítico */
  private wall = 0;
  private holdClock = 0;
  private breath = 0;
  private skipping = false;
  private forceCrit: boolean | null = null;
  private pre = new Preloader(8);
  private highlight = -1;
  private sets = new Map<string, ReturnType<typeof sampleSurface>>();
  private sampling = new Map<string, Promise<void>>();
  private sampleArgs = new Map<string, () => ReturnType<typeof sampleSurface>>();
  private logoMode: 'dom' | 'webgl' | '' = '';
  private lockMode: 'webgl' | 'dom' | null = null;
  private closingRevealed = false;
  private stageCache = new Map<number, Element | null>();
  private dirty = true;
  private paused = false;
  private timeFrozen = false;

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

  // interação (desktop: seguir o mouse e fragmentar por hover; touch: pulso no toque)
  private fine = false;
  private ptr = { x: 0, y: 0, inside: false, moved: false, tapX: 0, tapY: 0, tap: false };
  private follow = { yaw: 0, pitch: 0, x: 0, y: 0, cx: 0, cy: 0 };
  private ray = new THREE.Raycaster();
  private hv = {
    id: null as Exclude<ObjectId, 'logo'> | null, lin: 0, want: false,
    c: new THREE.Vector3(), target: new THREE.Vector3(), pulse: -1, has: false,
  };

  constructor(private canvas: HTMLCanvasElement, private opts: ExperienceOptions) {
    performance.mark('scene-start');
    this.tier = TIERS[opts.tier];
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: this.tier.msaa,
      alpha: true,
      premultipliedAlpha: true,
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
    this.renderer.setClearColor(this.colors.base, 0);

    this.camera.position.set(0, 0, CAM.z);
    this.scene.add(this.world);
    this.rig = new LightRig({ shadowSize: this.tier.shadow });
    this.scene.add(this.rig.group);

    // (o ambiente de estúdio pré-filtrado é uma tarefa crítica do pré-carregamento: ver registerPreload)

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

    // --- objetos sólidos: construídos pelo pré-carregamento (registerPreload), crítico o do estado 3 ------

    // --- poeira -----------------------------------------------------------------------------------
    this.dust = new Dust(this.tier.dust);
    this.world.add(this.dust.points);

    // --- matéria (partículas de formação) -----------------------------------------------------------
    // quantidade e tamanho das partículas: padrão do tier; em dev, ?matter=A|B|C|D força uma combinação do estudo
    const forced = import.meta.env?.DEV ? new URLSearchParams(location.search).get('matter') : null;
    const combo = forced && forced in MATTER_COMBOS ? MATTER_COMBOS[forced as ComboId] : null;
    this.matter = new Matter({ count: combo?.count ?? MATTER_COUNT[opts.tier], px: combo?.px ?? MATTER_PX[opts.tier], fov: CAM.fov, camZ: CAM.z }, this.logoU);
    this.scene.add(this.matter.points, this.matter.hoverPoints);
    this.fine = !opts.reducedMotion && window.matchMedia('(pointer: fine)').matches;
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
    window.addEventListener('pointerdown', this.onPointerDown, { passive: true });
    document.documentElement.addEventListener('pointerleave', this.onPointerLeave);
    window.addEventListener('blur', this.onPointerLeave);

    this.refreshTheme();
    this.resize();
    window.addEventListener('resize', this.resize);
    document.addEventListener('visibilitychange', this.onVisibility);

    this.registerPreload();
    if (opts.reducedMotion || opts.skipIntro) this.finishIntro(false);
    else this.startIntro();
    this.pre.start();

    if (import.meta.env?.DEV) this.installDebug();
  }

  /* ------------------------------------------------------------------------------ construção */

  /**
   * Pré-carregamento em fatias (PLAN-v5 §2). Críticas (`criticalReady`): ambiente de estúdio, logo (amostras e
   * volume de rank), nuvem, objeto e amostras do estado 3 e compilação dos shaders da cena. Tardias (≤ 8 ms por
   * fatia, em requestIdleCallback, na ordem de uso): objetos e amostras dos estados 4–8.
   */
  private registerPreload() {
    const n = this.tier.dust;
    const nm = this.matter.count;
    const q = QUALITY[this.opts.tier];
    const add = (group: string, id: string, critical: boolean, run: (sync: boolean) => void | Promise<void>) => this.pre.add({ id, group, critical, run });

    // A amostragem (a parte mais cara) roda num Worker; a thread principal só grava os resultados. `kick` dispara,
    // `settle` espera (ou, se alguém precisa agora, calcula na hora).
    const kick = (id: string, geo: () => THREE.BufferGeometry, seed: number, role: number, sync: boolean) => {
      this.sampleArgs.set(id, () => sampleSurface(geo(), nm, seed, role));
      if (sync) return;
      const p = sampleSurfaceAsync(geo(), nm, seed, role).then((set) => { if (this.sampling.has(id)) this.sets.set(id, set); });
      this.sampling.set(id, p);
    };
    const settle = async (id: string, sync: boolean) => {
      if (!this.sets.has(id)) {
        const p = this.sampling.get(id);
        if (p && !sync) await p;
        if (!this.sets.has(id)) this.sets.set(id, this.sampleArgs.get(id)!());
      }
      this.sampling.delete(id);
      return this.sets.get(id)!;
    };

    const solidTasks = (id: Exclude<ObjectId, 'logo'>, critical: boolean, compile: boolean) => {
      add(id, `${id}:mesh`, critical, () => {
        const o = buildSolid(id, q, this.tier.shadow > 0) as SolidLike;
        o.pivot.visible = false;
        o.setColors(this.colors);
        if (id === 'processo') o.setHighlight?.(this.highlight);
        this.world.add(o.pivot);
        this.solids.set(id, o);
      });
      add(id, `${id}:samples`, critical, (sync) => kick(id, () => this.solids.get(id)!.surface, 100 + HOME[id], 0, sync));
      if (compile) add(id, `${id}:compile`, false, () => this.compileObject(id));
      add(id, `${id}:formation`, critical, async (sync) => {
        const set = await settle(id, sync);
        this.bakeObjectFormation(id, set);
        this.dust.setSamples(id, set.pos.subarray(0, n * 3));
      });
      add(id, `${id}:rank`, critical, () => {
        const set = this.sets.get(id)!;
        applyRankVolume(this.solids.get(id)!.dz, buildRankVolume(set), set.radius);
        this.sets.delete(id);
        this.sampleArgs.delete(id);
      });
    };

    // críticas, na ordem em que o trabalho da thread principal e o do Worker se sobrepõem
    add('logo', 'logo:samples', true, (sync) => kick('logo', () => this.logoGeo, 3, 4, sync));
    solidTasks('software', true, false);
    add('shared', 'env', true, () => {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    });
    add('cloud', 'cloud', true, () => {
      this.dust.setSamples('cloud', cloudSamples(n));
      this.dust.setSamples('vortex', vortexSamples(n));
    });
    add('logo', 'logo:formation', true, async (sync) => {
      const set = await settle('logo', sync);
      this.bakeFormation('logo', set, new THREE.Vector3(0, 1, 0));
      this.dust.setSamples('logo', set.pos.subarray(0, n * 3));
    });
    add('logo', 'logo:rank', true, () => {
      const set = this.sets.get('logo')!;
      applyRankVolume(this.logoDz, buildRankVolume(set), set.radius);
      this.sets.delete('logo');
      this.sampleArgs.delete('logo');
    });
    // todos os shaders da cena (logo, objeto do estado 3, matéria, poeira, abertura) compilam antes do criticalReady
    add('shared', 'compile', true, () => this.compileVisible());
    // tardias, na ordem de uso (estados 4–8)
    for (const id of Object.keys(HOME) as (keyof typeof HOME)[]) if (id !== 'software') solidTasks(id, false, true);

    this.pre.onCritical = () => {
      performance.mark('critical-ready');
      this.dirty = true;
    };
    this.pre.onAll = () => performance.mark('all-ready');
  }


  /** Grava a formação na matéria e guarda a caixa local (para as alturas da frente de construção). */
  private bakeFormation(id: FormationId, set: SurfaceSet, up: THREE.Vector3) {
    this.matter.setFormation(id, set, up);
    this.fbox.set(id, new THREE.Box3(set.min.clone(), set.max.clone()));
  }

  /** Ordena as amostras de um objeto pela altura (eixo vertical de tela do grupo) e grava a formação. */
  private bakeObjectFormation(id: Exclude<ObjectId, 'logo'>, set: SurfaceSet) {
    const o = this.solids.get(id)!;
    o.pivot.updateMatrixWorld(true);
    const up = new THREE.Vector3(0, 1, 0).transformDirection(new THREE.Matrix4().copy(o.group.matrixWorld).invert());
    this.bakeFormation(id, set, up);
  }

  /** O objeto tem amostras de matéria? Sem elas ele entra só pela frente da malha (sem formação por partículas). */
  isFormationReady(id: FormationId) {
    return this.matter.hasFormation(id);
  }

  /** Compila (em paralelo, quando o driver permite) todos os programas da cena, mesmo dos objetos ocultos. */
  private compileVisible(): Promise<void> {
    const saved: [THREE.Object3D, boolean][] = [];
    this.scene.traverse((o) => { saved.push([o, o.visible]); o.visible = true; });
    const p = this.renderer.compileAsync(this.scene, this.camera).then(() => {}, () => {});
    for (const [o, v] of saved) o.visible = v;
    return p;
  }

  private compileObject(id: Exclude<ObjectId, 'logo'>): Promise<void> {
    const o = this.solids.get(id);
    if (!o) return Promise.resolve();
    const saved: [THREE.Object3D, boolean][] = [];
    o.pivot.traverse((c) => { saved.push([c, c.visible]); c.visible = true; });
    const p = this.renderer.compileAsync(o.pivot, this.camera, this.scene).then(() => {}, () => {});
    for (const [c, v] of saved) c.visible = v;
    return p;
  }

  /** O recurso (logo, nuvem ou objeto sólido) já foi construído e amostrado? Quem precisar antes pode chamar ensureReady. */
  isReady(id: ObjectId | 'cloud'): boolean {
    return this.pre.isReady(id);
  }

  /** Constrói agora (síncrono) o que falta de `id`; a navegação nunca espera por isso, só engasga uma vez. */
  ensureReady(id: ObjectId | 'cloud') {
    if (this.pre.isReady(id)) return;
    this.pre.ensure(id);
  }

  /** Pré-carregamento crítico concluído (a abertura só termina a formação depois disso). */
  get criticalReady() {
    return this.pre.criticalReady;
  }

  private startIntro() {
    this.disposeIntro();
    const masks = rasterizeLockup(1);
    if (!masks) {
      this.finishIntro(true);
      return;
    }
    root().classList.add('intro-3d');
    this.introDom = new IntroDom();
    this.introMatter = new IntroMatter(this.opts.tier, masks);
    this.introDom.setMask(masks.canvas);
    this.scene.add(this.introMatter.points);
    this.introDone = false;
    this.handoffDone = false;
    this.introClock = 0;
    this.holdClock = 0;
    this.breath = 0;
    this.skipping = false;
    this.introSpeed = this.introSpeedTarget = 1;
    this.logoU.uHead.value = 2;
    this.setLogoMode('dom');
    root().classList.remove('lockup-reveal');
  }

  private disposeIntro() {
    this.introDom?.clear();
    this.introDom = null;
    root().classList.remove('intro-3d');
    if (!this.introMatter) return;
    this.scene.remove(this.introMatter.points);
    this.introMatter.dispose();
    this.introMatter = null;
  }

  private finishIntro(callDone: boolean) {
    this.introDone = true;
    this.handoffDone = true;
    this.disposeIntro();
    this.logoU.uHead.value = 2;
    this.dirty = true;
    performance.mark('intro-done');
    if (callDone) this.opts.onIntroDone?.();
  }

  /** Quadro da abertura: partículas, lockup plano em DOM, brilho e FLIP (tudo função do relógio `t`). */
  private updateIntro(t: number) {
    const im = this.introMatter, dom = this.introDom;
    if (!im || !dom) return;
    const vp = this.viewport;
    const L = dom.layout(vp.w, vp.h);
    dom.apply(introDomState(t), L.hero, L.open);
    im.update(t, { vw: vp.w, vh: vp.h, rect: L.open, dpr: this.dpr, wpp: worldPerPx(0, vp, CAM), breath: this.breath, wall: this.wall });
    if (!this.handoffDone && t >= INTRO.solidStart) {
      this.handoffDone = true;
      root().classList.add('lockup-reveal');
    }
    if (t >= INTRO.done) this.finishIntro(true);
  }

  /* ------------------------------------------------------------------------------------ API */

  setState(s: number) {
    this.stateTarget = s;
    if (this.opts.reducedMotion) this.state = s;
    this.dirty = true;
  }

  /** Etapa ativa do processo (0–4); -1 = nenhuma. */
  setHighlight(i: number) {
    this.highlight = i;
    this.solids.get('processo')?.setHighlight?.(i);
  }

  /** Relê as variáveis CSS --c-base e --scene-* do tema ativo. Sem parâmetros (contrato do PLAN-v3 §6). */
  refreshTheme() {
    this.colors = readSceneColors();
    this.renderer.setClearColor(this.colors.base, 0);
    this.rig.setColors(this.colors);
    for (const o of this.solids.values()) o.setColors(this.colors);
    this.dust.setColors(this.colors);
    this.matter.setColors(this.colors);
    this.logoDz.uDzEdge.value.copy(this.colors.accentB);
    this.ribbonShared.uKeyColor.value.copy(this.colors.key);
    this.ribbonShared.uFillColor.value.copy(this.colors.fill);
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

  /** Pula a abertura (wheel/toque/tecla): velocidade ×6 com rampa (sem salto) e sem esperar o carregamento. */
  skipIntro() {
    if (this.introDone) return;
    this.introSpeedTarget = 6;
    this.skipping = true;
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
    this.dust.material.uniforms.uPx.value = this.dpr;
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
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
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
    this.time += reduced || this.timeFrozen ? 0 : dt;
    if (!reduced) stepSpring(this.spring, this.stateTarget, dt);
    const s = this.state;
    const inIntro = !this.introDone;
    if (inIntro) {
      this.introSpeed += (this.introSpeedTarget - this.introSpeed) * (1 - Math.exp(-dt * 6));
      this.wall += dt;
      // Gate de carregamento: a formação para em ~85% (holdAt) e as partículas respiram no lugar até o
      // criticalReady (no máximo +6 s). O relógio só para; nada volta.
      const ready = this.forceCrit ?? this.pre.criticalReady;
      const holding = !ready && !this.skipping && this.introClock >= INTRO.holdAt && this.holdClock < INTRO.holdMax;
      if (holding) this.holdClock += dt;
      else this.introClock += dt * this.introSpeed;
      this.breath += ((holding ? 1 : 0) - this.breath) * (1 - Math.exp(-dt * 4));
    }

    const settled = !inIntro && s === this.stateTarget && !this.interacting();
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
    // nunca bloquear: o que o visitante alcançou antes de o pré-carregamento terminar é construído agora
    if (!inIntro) {
      for (const id of ids) {
        const restingLogo = id === 'logo' && (s < 0.02 || s > 10.98);
        if (!restingLogo && !this.pre.isReady(id)) this.pre.ensure(id);
      }
      if (s > 0.5 && !this.pre.isReady('cloud')) this.pre.ensure('cloud');
    }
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
    this.updateFollow(dt, inIntro);

    // --- câmera fixa (a abertura v5 mapeia px CSS direto no plano z = 0)
    this.camera.position.z = CAM.z;
    this.camera.rotation.z = 0;

    // --- logo
    const logoFrontV = inIntro ? 0 : logoFront(s);
    const logoDissolveV = inIntro ? 1 : dissolveFromFront(logoFrontV);
    const vol = inIntro ? 0 : logoVolume(s);
    // um único progresso p (easeInOutSine) cobre o vão 0→1: volume, perspectiva, luz e posição saem todos dele
    const lp = inIntro ? 0 : logoProgress(s);
    const stage0 = this.stageRect(0);
    const stage1 = this.stageRect(1);
    const stage11 = this.stageRect(11);
    const f0 = this.flatFit(0, stage0 ?? fallbackRect(vp));
    const fw = this.follow;
    const ry = LOGO_RY * vol + (reduced ? 0 : Math.sin(this.time * 0.33) * 0.07 * vol) + fw.yaw * vol;
    const rx = LOGO_RX * vol + fw.pitch * vol;
    let pos: { x: number; y: number } = f0.pos;
    let scale = f0.scale;
    if (!inIntro && s > 5) {
      const f = this.flatFit(11, stage11 ?? fallbackRect(vp));
      pos = f.pos;
      scale = f.scale;
    } else if (!inIntro && s > 0) {
      // 0 → 1: do símbolo plano do hero ao encaixe com volume do estado 1, por uma bezier suave (sem atalho em linha reta)
      const r1 = stage1 ?? fallbackRect(vp);
      const f1 = fitPointsToRect(this.logoHull, r1, vp, CAM);
      pos = logoPath(f0.pos, f1.position, lp);
      const s1 = f1.scale;
      scale = Math.exp(Math.log(f0.scale) + (Math.log(s1) - Math.log(f0.scale)) * lp);
    }
    this.logoPivot.position.set(pos.x, pos.y, 0);
    this.logoPivot.scale.setScalar(scale);
    this.logoPivot.rotation.set(rx, ry, 0);
    this.logoMesh.scale.z = Math.max(0.001, vol);
    this.logoU.uCollapse.value = 1 - vol;
    this.logoU.uFlat.value = 1 - smoothstep(0.02, 0.4, vol);
    this.logoU.uHead.value = 2;
    // meia espessura de suavização do desenho, em unidades de u (≈ 1,2 px)
    const pxLen = CL_LEN * LOGO_K * scale / worldPerPx(0, vp, CAM);
    this.logoU.uSoft.value = 1.2 / Math.max(50, pxLen);
    this.logoDz.uDissolve.value = logoDissolveV;
    this.logoDz.uDzCenter.value.copy(this.logoPivot.position);
    this.logoDz.uDzInvR.value = 1 / (LOGO_W * 0.6 * scale);

    const flatNow = vol === 0;
    const nearAnchor = !inIntro && (s <= 0 || s >= 10.95) && logoDissolveV === 0;
    const atRest = flatNow && (nearAnchor || (inIntro && this.handoffDone));
    const wantDom = atRest && Math.abs(ry) < 0.002 && Math.abs(rx) < 0.002;
    this.logoMesh.visible = (needed.logo || inIntro) && logoDissolveV < 0.999 && !(wantDom && this.lockMode !== 'webgl');
    this.setLogoMode(inIntro || wantDom ? 'dom' : 'webgl');
    this.updateClosingReveal(wantDom && s > 5);

    // --- abertura: partículas, lockup plano em DOM, brilho e FLIP
    if (inIntro) this.updateIntro(t);

    // --- objetos sólidos (os necessários na transição são sempre encaixados: a matéria usa as matrizes deles)
    let focus: { c: THREE.Vector3; r: number; drama: number } | null = null;
    for (const [id, o] of this.solids) {
      const front = inIntro ? 0 : frontFor(HOME[id], s);
      const dissolve = dissolveFromFront(front);
      this.fronts.set(id, front);
      const need = !inIntro && needed.solids.has(id);
      const on = need && dissolve < 0.999;
      o.pivot.visible = on;
      o.dz.uDissolve.value = dissolve;
      if (!need) continue;
      const rect = this.stageRect(HOME[id]) ?? fallbackRect(vp);
      const fit = o.fitMode === 'sphere' ? fitSphereToRect(o.radius, rect, vp, CAM) : fitPointsToRect(o.hull, rect, vp, CAM);
      const wpp = worldPerPx(fit.position.z, vp, CAM);
      o.pivot.position.set(fit.position.x + fw.x * 0.015 * rect.w * wpp, fit.position.y + fw.y * 0.015 * rect.h * wpp, fit.position.z);
      o.pivot.scale.setScalar(fit.scale);
      o.pivot.rotation.set(fw.pitch, fw.yaw, 0);
      o.update(dt, this.time, reduced);
      // elos: o B entra girado e assenta entrelaçado conforme o estado 8 se aproxima (1 no platô e depois)
      if (id === 'modelos') o.setProgress?.(inIntro ? 0 : smoothstep(7.2, 8, s), reduced);
      this.applyParallax(o);
      this.fitScale.set(id, fit.scale);
      o.dz.uDzCenter.value.copy(o.pivot.position);
      o.dz.uDzInvR.value = 1 / Math.max(1e-3, o.radius * fit.scale);
      if (on) this.applyFinish(o, finishFor(HOME[id], s));
      if (!focus || dissolve < 0.5) focus = { c: o.pivot.position.clone(), r: o.radius * fit.scale, drama: 0.35 };
    }
    if (!focus || (this.logoMesh.visible && logoDissolveV < 0.5)) {
      // a luz dramática também cresce com p (a logo plana não é iluminada)
      focus = { c: this.logoPivot.position.clone(), r: LOGO_W * 0.6 * scale, drama: 0.35 + 0.65 * vol };
    }

    // --- luzes: a key acompanha a rotação da logo (±8°) e deriva devagar
    const drift = reduced ? 0 : Math.sin(this.time * 0.25) * 0.05;
    this.rig.aim(focus.c, focus.r, THREE.MathUtils.clamp(ry * 0.3, -0.14, 0.14) + drift, focus.drama);
    this.ribbonShared.uKeyDir.value.copy(this.rig.key.position).sub(this.rig.key.target.position).normalize().transformDirection(this.camera.matrixWorldInverse);

    // --- matrizes e matéria
    this.world.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);
    this.dust.setMatrix('logo', this.logoMesh.matrixWorld);
    this.dust.setMatrix('vortex', this.logoPivot.matrixWorld);
    for (const [id, o] of this.solids) this.dust.setMatrix(id, o.group.matrixWorld);
    const visH = 2 * CAM.z * Math.tan((CAM.fov * Math.PI) / 360);
    this.cloudM.compose(new THREE.Vector3(0, 0, -1), new THREE.Quaternion(), new THREE.Vector3(visH * (vp.w / vp.h) * 1.15, visH * 1.1, 4));
    this.dust.setMatrix('cloud', this.cloudM);

    // frente de construção (mesma altura de mundo para a malha e para as partículas) e posicionamento da matéria
    this.logoDz.uDzInv.value.copy(this.logoMesh.matrixWorld).invert();
    const logoR = LOGO_W * 0.6 * scale;
    this.placeFormation('logo', this.logoMesh.matrixWorld, logoR, this.logoDz, inIntro ? null : logoFrontV);
    for (const [id, o] of this.solids) {
      o.dz.uDzInv.value.copy(o.group.matrixWorld).invert();
      this.placeFormation(id, o.group.matrixWorld, o.radius * (this.fitScale.get(id) ?? 1), o.dz, inIntro ? 0 : (this.fronts.get(id) ?? 0), o);
    }
    this.keyWorld.copy(this.rig.key.position).sub(this.rig.key.target.position).normalize();
    this.matter.setLight(this.keyWorld);
    if (inIntro) {
      this.matter.points.visible = false;
      this.matter.setHover(null);
    } else {
      this.matter.update(s, this.time, this.dpr, reduced);
      this.updateHover(dt, s);
    }

    // --- poeira: véu discreto (a abertura não usa poeira)
    const du = this.dust.material.uniforms;
    du.uTime.value = this.time;
    du.uReduced.value = reduced ? 1 : 0;
    du.uSpin.value = this.time * 0.55;
    if (inIntro) {
      this.dust.setAlpha(0);
    } else {
      const pair = dustPair(s);
      this.dust.setPair(pair.from, pair.to, pair.mix);
      this.dust.setAlpha(dustAlpha(s) * (reduced ? 0.6 : 1));
    }
  }

  /**
   * Posiciona uma formação para a matéria e liga a frente de construção da malha. A faixa de altura (y de mundo) vem da
   * caixa local das amostras; sem amostras ainda (objeto não pronto) usa a caixa do objeto, e a malha entra mesmo assim.
   */
  private placeFormation(id: FormationId, matrix: THREE.Matrix4, radius: number, dz: ReturnType<typeof createDissolve>, front: number | null, o?: SolidLike) {
    const box = this.fbox.get(id);
    let y0 = Infinity, y1 = -Infinity;
    const c = new THREE.Vector3();
    if (box) {
      for (let k = 0; k < 8; k++) {
        this.tmpV.set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).applyMatrix4(matrix);
        y0 = Math.min(y0, this.tmpV.y);
        y1 = Math.max(y1, this.tmpV.y);
      }
      box.getCenter(c).applyMatrix4(matrix);
    } else if (o) {
      for (let k = 0; k < 8; k++) {
        this.tmpV.set(o.hull[k * 3], o.hull[k * 3 + 1], o.hull[k * 3 + 2]).applyMatrix4(o.pivot.matrixWorld);
        y0 = Math.min(y0, this.tmpV.y);
        y1 = Math.max(y1, this.tmpV.y);
      }
      c.copy(o.pivot.position);
    } else return;
    if (front !== null) setBuildFront(dz, front, y0, y1);
    else dz.uDzMode.value = 0;
    this.matter.setPlacement(id, { matrix, radius, center: c, y0, y1, seed: dz.uDzSeed.value, noiseK: dz.uDzNoiseK.value });
  }

  /* ------------------------------------------------------------------------------ acabamento */

  /** "Acabar": o reflexo do ambiente do objeto acompanha a solidez (sombras já seguem a máscara). */
  private applyFinish(o: SolidLike, k: number) {
    o.group.traverse((c) => {
      const m = (c as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (!m || !(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) return;
      const base = (m.userData.envBase ??= m.envMapIntensity);
      m.envMapIntensity = base * (0.25 + 0.75 * k);
    });
  }

  /* ------------------------------------------------------------------------------ interação */

  private keyWorld = new THREE.Vector3();

  private onPointerMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    this.ptr.x = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    this.ptr.y = -((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1);
    this.ptr.inside = true;
    this.ptr.moved = true;
  };

  private onPointerLeave = () => {
    this.ptr.inside = false;
    this.ptr.moved = false;
  };

  private onPointerDown = (e: PointerEvent) => {
    if (e.pointerType !== 'touch' || this.opts.reducedMotion) return;
    this.ptr.tapX = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    this.ptr.tapY = -((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1);
    this.ptr.tap = true;
    this.dirty = true;
  };

  private interacting() {
    return this.ptr.inside || this.hv.lin > 0 || this.hv.pulse >= 0 || Math.abs(this.follow.yaw) + Math.abs(this.follow.pitch) > 1e-4;
  }

  /** Seguir o mouse: rotação e translação-alvo amortecidas (lambda 3,5/s), com limites rígidos. */
  private updateFollow(dt: number, inIntro: boolean) {
    const f = this.follow;
    const on = this.fine && !inIntro && this.ptr.inside;
    const tx = on ? THREE.MathUtils.clamp(this.ptr.x, -1, 1) : 0;
    const ty = on ? THREE.MathUtils.clamp(this.ptr.y, -1, 1) : 0;
    const k = 1 - Math.exp(-dt * 3.5);
    f.cx += (tx - f.cx) * k;
    f.cy += (ty - f.cy) * k;
    f.yaw = THREE.MathUtils.clamp(f.cx * 0.14, -0.14, 0.14);
    f.pitch = THREE.MathUtils.clamp(-f.cy * 0.09, -0.09, 0.09);
    f.x = f.cx;
    f.y = f.cy;
  }

  /** Parallax interno: cada subparte desloca depth × 0,04 × raio na direção do cursor. Sem `parts`, o grupo é uma parte (depth 0). */
  private applyParallax(o: SolidLike) {
    const parts = o.parts;
    if (!parts?.length) return;
    const fw = this.follow;
    for (const p of parts) {
      const ud = p.object.userData as { base?: THREE.Vector3 };
      const base = (ud.base ??= p.object.position.clone());
      const d = p.depth * 0.04 * o.radius;
      p.object.position.set(base.x + fw.cx * d, base.y + fw.cy * d, base.z);
    }
  }

  private hitMeshesOf(o: SolidLike): THREE.Object3D[] {
    if (o.hitMeshes?.length) return o.hitMeshes;
    const out: THREE.Object3D[] = [];
    o.group.traverse((c) => { if ((c as THREE.Mesh).isMesh) out.push(c); });
    return out;
  }

  private raycastLocal(o: SolidLike, nx: number, ny: number): THREE.Vector3 | null {
    this.ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const hit = this.ray.intersectObjects(this.hitMeshesOf(o), false)[0];
    return hit ? o.group.worldToLocal(hit.point.clone()) : null;
  }

  /**
   * Hover como expansão (PLAN-v5 §5): raycast (≤ 1 por frame, só com o ponteiro movido) contra o objeto do platô
   * ativo; a região (≈ 0,2 × raio) segue o ponto por amortecimento; a malha NÃO é descartada (só recua até 15% de
   * luminância) e as partículas das amostras ali nascem na superfície e se expandem pela normal. Retorno ≈ 0,9 s.
   * Toque: pulso (0,25 s sobe, 0,4 s segura, 1,2 s volta).
   */
  private updateHover(dt: number, s: number) {
    const hv = this.hv;
    const reduced = this.opts.reducedMotion;
    const n = Math.round(s);
    const idle = !reduced && Math.abs(s - n) < 0.012 && this.stateTarget === s;
    let id: Exclude<ObjectId, 'logo'> | null = null;
    if (idle) for (const [k, v] of Object.entries(HOME)) if (v === n) id = k as Exclude<ObjectId, 'logo'>;
    if (hv.id !== id) {
      // troca de objeto ou início de transição: nada fica para trás
      if (hv.id) { const old = this.solids.get(hv.id); if (old) old.dz.uDzHover.value.w = 0; }
      hv.id = id;
      hv.lin = 0;
      hv.pulse = -1;
      hv.has = false;
      hv.want = false;
    }
    const o = id ? this.solids.get(id) : undefined;
    if (!o || !id) { this.matter.setHover(null); return; }

    if (this.fine && this.ptr.moved) {
      this.ptr.moved = false;
      const p = this.ptr.inside ? this.raycastLocal(o, this.ptr.x, this.ptr.y) : null;
      hv.want = !!p;
      if (p) {
        hv.target.copy(p);
        if (hv.lin <= 0 || !hv.has) hv.c.copy(p);
        hv.has = true;
      }
    } else if (this.fine && !this.ptr.inside) hv.want = false;
    if (this.ptr.tap) {
      this.ptr.tap = false;
      const p = this.raycastLocal(o, this.ptr.tapX, this.ptr.tapY);
      if (p) { hv.pulse = 0; hv.c.copy(p); hv.target.copy(p); hv.has = true; }
    }

    hv.lin = THREE.MathUtils.clamp(hv.lin + dt * (hv.want ? 1 / 0.35 : -1 / 0.9), 0, 1);
    hv.c.lerp(hv.target, 1 - Math.exp(-dt * 9));
    let pulse = 0;
    if (hv.pulse >= 0) {
      hv.pulse += dt;
      const t = hv.pulse;
      pulse = t < 0.25 ? smoothstep(0, 0.25, t) : t < 0.65 ? 1 : 1 - smoothstep(0, 1.2, t - 0.65);
      if (t > 1.85) hv.pulse = -1;
    }
    const S = Math.max(smoothstep(0, 1, hv.lin), pulse);
    const R = 0.2 * o.radius;
    o.dz.uDzHover.value.set(hv.c.x, hv.c.y, hv.c.z, S);
    o.dz.uDzHoverR.value = R;
    // expansão (PLAN-v5 §5): amplitude ≈ 0,35 R_objeto × força × perfil gaussiano; a malha só recua em luminância
    this.matter.setHover({ formation: id, center: hv.c, radius: R, strength: S, amp: 0.35 * o.radius });
    if (S > 0 || hv.lin > 0) this.dirty = true;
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
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerdown', this.onPointerDown);
    document.documentElement.removeEventListener('pointerleave', this.onPointerLeave);
    window.removeEventListener('blur', this.onPointerLeave);
    this.pre.cancel();
    disposeSampler();
    this.disposeIntro();
    this.matter.dispose();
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
        self.breath = 0;
        self.advance(0);
        self.renderer.render(self.scene, self.camera);
      },
      introPositions(t) {
        self.paused = true;
        if (self.introDone) self.startIntro();
        self.introClock = t;
        self.breath = 0;
        self.advance(0);
        return self.introMatter ? self.introMatter.px.slice() : new Float32Array(0);
      },
      preload() {
        const marks: Record<string, number> = {};
        for (const n of ['scene-start', 'critical-ready', 'intro-done', 'all-ready']) {
          const m = performance.getEntriesByName(n, 'mark').pop();
          if (m) marks[n] = Math.round(m.startTime);
        }
        return { criticalReady: self.pre.criticalReady, allReady: self.pre.allReady, stats: self.pre.stats.map((x) => ({ ...x })), marks };
      },
      forceCritical(on) { self.forceCrit = on; },
      seek(st) {
        self.paused = true;
        self.stateTarget = st;
        self.spring.x = st; self.spring.v = 0;
        self.dirty = true;
        self.advance(0);
        self.renderer.render(self.scene, self.camera);
      },
      step(dt) {
        self.advance(dt);
        self.renderer.render(self.scene, self.camera);
      },
      freezeTime(on) { self.timeFrozen = on; },
      matterVisible(st) { return self.matter.visibleCount(st); },
      matterInfo() {
        return {
          particles: self.matter.count, mainVisible: self.matter.points.visible, hoverVisible: self.matter.hoverPoints.visible,
          introParticles: self.introMatter?.count ?? 0, calls: self.renderer.info.render.calls,
        };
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
