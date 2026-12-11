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
  dustAlpha, dustPair, finishFromFront, FRONT_FULL, logoPath, logoProgress, logoScrollProgress, logoVolume, objectFront,
  objectTimeline, smoothstep, stepSpring, timelineFor,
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

/** Hover do objeto inteiro (PLAN-v6 §5): tempos em segundos e geometria da zona estável. */
const HOVER = {
  up: 0.55,
  down: 0.9,
  /** recolhimento quando o objeto começa a sair (não está mais inteiro) */
  fast: 0.25,
  /** toque: sobe, segura, desce */
  pulse: [0.35, 0.5, 1.2] as const,
  /** folga da elipse do casco depois de fragmentado */
  hysteresis: 1.08,
  /** da caixa projetada à elipse (entre a inscrita, 1, e a circunscrita, √2) */
  ellipse: 1.2,
};
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
/** inversa numérica de uma curva monótona 0..1 → 0..1 */
function invertEase(f: (t: number) => number, y: number) {
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (f(m) < y) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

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
  /** conjuntos de partículas desenhados agora (0 nos platôs e na seção 2) */
  matterVisible(): number;
  matterInfo(): { particles: number; mainVisible: boolean; hoverVisible: boolean; introParticles: number; calls: number; active: string[] };
  /** timeline de cada objeto no quadro atual (pForm, pFrag, frente, hover) */
  timelines(): Record<string, { read: number; pForm: number; pFrag: number; front: number; hover: number; stageTop: number; titleTop: number; stageCy: number; stageH: number; sectionBottom: number }>;
  /** progresso linear e volume da logo no quadro atual */
  logoInfo(): { lin: number; vol: number; visible: boolean };
  /** simula o ponteiro (px CSS) sem eventos */
  pointer(x: number, y: number, inside: boolean): void;
  tap(x: number, y: number): void;
  hoverInfo(): { id: string | null; S: number; want: boolean };
  /** centros projetados (px) das partes interativas (proxies) de um objeto no quadro atual */
  hoverPoints(id: string): { x: number; y: number }[];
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
  /** timeline por objeto no quadro atual */
  private tl = new Map<string, { read: number; pForm: number; pFrag: number; front: number; stageTop: number; stageH: number; titleTop: number; sectionBottom: number }>();
  private titleCache = new Map<number, Element | null>();
  private sectionCache = new Map<number, Element | null>();
  private logoLin = 0;
  private logoVol = 0;
  private logoShown = false;
  /** algum objeto sólido está desenhado (parcial ou inteiro) no quadro atual */
  private anyObject = false;
  private needNow = new Set<string>();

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
  private ptr = { x: 0, y: 0, px: 0, py: 0, inside: false, moved: false, tapX: 0, tapY: 0, tapPx: 0, tapPy: 0, tap: false };
  private follow = { yaw: 0, pitch: 0, x: 0, y: 0, cx: 0, cy: 0 };
  private ray = new THREE.Raycaster();
  private hv = {
    id: null as Exclude<ObjectId, 'logo'> | null,
    /** tempo linear 0..1 da subida/descida; S = ease(lin) (easeOutCubic subindo, easeInOutCubic descendo) */
    lin: 0, S: 0, want: false, rising: true, pulse: -1, sinceRay: 0, scrollY: -1,
  };
  private hitCache = new Map<string, THREE.Object3D[]>();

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
    this.scene.add(this.matter.group);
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
    // v6: a logo não tem conjunto de partículas nem dissolução fora da abertura (sem amostras, sem volume de rank)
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

  setState(s: number, _scrollY?: number) {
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
    const logoDom = this.handoffDone && this.logoMode === 'dom' && !this.anyObject && dustAlpha(s) <= 0.002;
    if (settled && (faq || logoDom) && !this.dirty) return false;

    this.pose(s, needed, dt);
    this.dirty = settled ? false : true;
    return true;
  }

  /**
   * Objetos que a página pode precisar em breve (palco perto da viewport): garante que estejam construídos
   * (nunca bloqueia: o que o visitante alcançar antes do pré-carregamento é construído agora). O desenho em si segue
   * a timeline de cada objeto (`updateTimelines`).
   */
  private neededObjects(s: number, inIntro: boolean) {
    const solids = new Set<Exclude<ObjectId, 'logo'>>();
    if (!inIntro) {
      const vh = window.innerHeight;
      for (const id of Object.keys(HOME) as (keyof typeof HOME)[]) {
        const el = this.stageEl(HOME[id]);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (r.top < vh * 2.2 && r.bottom > -vh) {
          solids.add(id);
          if (!this.pre.isReady(id)) this.pre.ensure(id);
        }
      }
      if (s > 0.5 && !this.pre.isReady('cloud')) this.pre.ensure('cloud');
    }
    return { solids };
  }

  private elementIn(cache: Map<number, Element | null>, n: number, find: () => Element | null) {
    let el = cache.get(n) ?? null;
    if (!el || !el.isConnected) {
      el = find();
      cache.set(n, el);
    }
    return el;
  }

  /** Seção e título (h2.title; senão o primeiro título/frase da seção) do palco `n`. */
  private sectionOf(n: number) {
    return this.elementIn(this.sectionCache, n, () => this.stageEl(n)?.closest('section') ?? null);
  }
  private titleOf(n: number) {
    return this.elementIn(this.titleCache, n, () => {
      const sec = this.sectionOf(n);
      return sec?.querySelector('h2.title') ?? sec?.querySelector('h1, h2, h3, .statement') ?? null;
    });
  }

  /** Timeline (PLAN-v6 §2) de cada objeto, calculada dos retângulos reais do DOM do quadro atual. */
  private updateTimelines() {
    const vh = window.innerHeight;
    const t = timelineFor(window.innerWidth);
    for (const id of Object.keys(HOME) as (keyof typeof HOME)[]) {
      const n = HOME[id];
      const stage = this.stageEl(n);
      const sec = this.sectionOf(n);
      const title = this.titleOf(n);
      let out = { pForm: 0, pFrag: 0, read: t.read };
      let sr = { top: vh * 3, height: 0 }, tr = { top: vh * 3 }, br = { bottom: vh * 4 };
      if (stage && sec && title) {
        sr = stage.getBoundingClientRect();
        tr = title.getBoundingClientRect();
        br = sec.getBoundingClientRect();
        if (sr.height > 0) out = objectTimeline({ vh, stageTop: sr.top, stageH: sr.height, titleTop: tr.top, sectionBottom: br.bottom, pinned: id === 'processo' }, t);
      }
      this.tl.set(id, { ...out, front: objectFront(out.pForm, out.pFrag), stageTop: sr.top, stageH: sr.height, titleTop: tr.top, sectionBottom: br.bottom });
    }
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

    // --- timelines por objeto (retângulos reais do DOM) e logo
    if (!inIntro) this.updateTimelines();
    const scrollY = window.scrollY;
    const title1 = this.titleOf(1);
    const tline = timelineFor(window.innerWidth);
    // progresso linear da logo: rolagem 0 → título da seção 1 na linha de leitura (sem mola, sem atraso)
    const lin = inIntro ? 0 : title1 ? logoScrollProgress(scrollY, title1.getBoundingClientRect().top, window.innerHeight, tline) : THREE.MathUtils.clamp(s, 0, 1);
    const closing = !inIntro && s > 5;
    const vol = inIntro || closing ? 0 : logoVolume(lin);
    const lp = inIntro ? 0 : logoProgress(lin);
    this.logoLin = lin;
    this.logoVol = vol;
    const stage0 = this.stageRect(0);
    const stage1 = this.stageRect(1);
    const stage11 = this.stageRect(11);
    const f0 = this.flatFit(0, stage0 ?? fallbackRect(vp));
    const fw = this.follow;
    const ry = LOGO_RY * vol + (reduced ? 0 : Math.sin(this.time * 0.33) * 0.07 * vol) + fw.yaw * vol;
    const rx = LOGO_RX * vol + fw.pitch * vol;
    let pos: { x: number; y: number } = f0.pos;
    let scale = f0.scale;
    if (closing) {
      const f = this.flatFit(11, stage11 ?? fallbackRect(vp));
      pos = f.pos;
      scale = f.scale;
    } else if (!inIntro && lin > 0) {
      // hero → seção 1: do símbolo plano do hero ao encaixe com volume do palco 1, por uma bezier suave; depois fica no
      // palco 1 (que rola com a seção) e sai com ela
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
    // v6: a logo nunca se dissolve fora da abertura
    this.logoDz.uDissolve.value = inIntro ? 1 : 0;
    this.logoDz.uDzCenter.value.copy(this.logoPivot.position);
    this.logoDz.uDzInvR.value = 1 / (LOGO_W * 0.6 * scale);

    // visível enquanto o palco 1 (que rola com a seção) ainda aparece; no encerramento, quando o palco 11 se aproxima
    const vhPx = window.innerHeight;
    const logoVisible = !inIntro && (closing ? (stage11 ? stage11.y < vhPx * 1.05 : s > 9.5) : stage1 ? stage1.y + stage1.h > -vhPx * 0.1 : s < 2);
    this.logoShown = logoVisible;
    const flatNow = vol === 0;
    const nearAnchor = !inIntro && (closing ? s >= 10.95 : scrollY <= 0.5);
    const atRest = flatNow && (nearAnchor || (inIntro && this.handoffDone));
    const wantDom = atRest && Math.abs(ry) < 0.002 && Math.abs(rx) < 0.002;
    this.logoMesh.visible = logoVisible && !(wantDom && this.lockMode !== 'webgl');
    this.setLogoMode(inIntro || wantDom ? 'dom' : 'webgl');
    this.updateClosingReveal(wantDom && s > 5);

    // --- abertura: partículas, lockup plano em DOM, brilho e FLIP
    if (inIntro) this.updateIntro(t);

    // --- objetos sólidos: só os que a timeline diz que existem (parcial ou inteiro) ou estão em hover
    let focus: { c: THREE.Vector3; r: number; drama: number; w: number } | null = null;
    this.anyObject = false;
    this.needNow.clear();
    this.updateHoverState(dt, inIntro);
    for (const [id, o] of this.solids) {
      const tl = this.tl.get(id);
      const hover = id === this.hv.id ? this.hv.S : 0;
      const present = !inIntro && !!tl && tl.pForm > 0 && tl.pFrag < 1;
      const front = present ? tl!.front : 0;
      this.fronts.set(id, front);
      const need = present && (needed.solids.has(id) || hover > 0);
      o.pivot.visible = need && (front > 0.002 || hover > 0);
      if (!need) { o.dz.uDzHG.value = 0; continue; }
      this.anyObject = true;
      this.needNow.add(id);
      o.dz.uDissolve.value = Math.max(1 - front / FRONT_FULL, hover);
      o.dz.uDzHG.value = hover;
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
      this.applyFinish(o, finishFromFront(front));
      const weight = smoothstep(0.3, 0.9, front / FRONT_FULL) * (1 - (tl!.pFrag));
      const fy = Math.abs(tl!.stageTop + tl!.stageH / 2 - window.innerHeight * 0.5);
      const score = weight * 10 - fy / window.innerHeight;
      if (weight > 0.05 && (!focus || score > focus.w)) focus = { c: o.pivot.position.clone(), r: o.radius * fit.scale, drama: 0.35, w: score };
    }
    if (!focus || (this.logoMesh.visible && !this.anyObject)) {
      // a luz dramática também cresce com p (a logo plana não é iluminada)
      focus = { c: this.logoPivot.position.clone(), r: LOGO_W * 0.6 * scale, drama: 0.35 + 0.65 * vol, w: 0 };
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

    // frente de construção (mesma altura de mundo para a malha e para as partículas) e matéria por objeto
    this.logoDz.uDzInv.value.copy(this.logoMesh.matrixWorld).invert();
    this.keyWorld.copy(this.rig.key.position).sub(this.rig.key.target.position).normalize();
    this.matter.setLight(this.keyWorld);
    this.matter.beginFrame(this.time, this.dpr, reduced);
    for (const [id, o] of this.solids) {
      o.dz.uDzInv.value.copy(o.group.matrixWorld).invert();
      this.placeObject(id, o, !inIntro && this.needNow.has(id) ? this.tl.get(id) ?? null : null, id === this.hv.id ? this.hv.S : 0);
    }
    this.matter.group.visible = !inIntro && this.matter.anyVisible;
    if (!inIntro) this.updateHoverPick(s);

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
   * Posiciona o conjunto de partículas de um objeto e liga a frente de construção da malha. A faixa de altura (y de mundo)
   * vem da caixa local das amostras; sem amostras ainda (objeto não pronto) usa a caixa do objeto, e a malha entra mesmo
   * assim.
   */
  private placeObject(id: Exclude<ObjectId, 'logo'>, o: SolidLike, tl: { pForm: number; pFrag: number; front: number } | null, hover: number) {
    const box = this.fbox.get(id);
    const matrix = o.group.matrixWorld;
    let y0 = Infinity, y1 = -Infinity;
    if (box) {
      for (let k = 0; k < 8; k++) {
        this.tmpV.set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).applyMatrix4(matrix);
        y0 = Math.min(y0, this.tmpV.y);
        y1 = Math.max(y1, this.tmpV.y);
      }
    } else {
      for (let k = 0; k < 8; k++) {
        this.tmpV.set(o.hull[k * 3], o.hull[k * 3 + 1], o.hull[k * 3 + 2]).applyMatrix4(o.pivot.matrixWorld);
        y0 = Math.min(y0, this.tmpV.y);
        y1 = Math.max(y1, this.tmpV.y);
      }
    }
    const front = tl ? tl.front : FRONT_FULL;
    setBuildFront(o.dz, front, y0, y1);
    if (!tl) { this.matter.setObject(id, null); return; }
    const sc = this.fitScale.get(id) ?? 1;
    this.matter.setObject(id, {
      matrix, radius: o.radius, radiusWorld: o.radius * sc, y0, y1,
      seed: o.dz.uDzSeed.value, noiseK: o.dz.uDzNoiseK.value,
      pForm: tl.pForm, pFrag: tl.pFrag, front, hover,
    });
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
    this.ptr.px = e.clientX;
    this.ptr.py = e.clientY;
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
    this.ptr.tapPx = e.clientX;
    this.ptr.tapPy = e.clientY;
    this.ptr.tap = true;
    this.dirty = true;
  };

  private interacting() {
    return this.ptr.inside || this.hv.lin > 0 || this.hv.S > 0 || this.hv.pulse >= 0 || Math.abs(this.follow.yaw) + Math.abs(this.follow.pitch) > 1e-4;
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

  /** Alvos do raycast de entrada: os proxies simplificados e todas as submalhas do grupo (menos a sombra de contato). */
  private hitList(id: string, o: SolidLike): THREE.Object3D[] {
    let list = this.hitCache.get(id);
    if (!list) {
      list = [...(o.hitMeshes ?? [])];
      o.group.traverse((c) => {
        const m = c as THREE.Mesh;
        if (m.isMesh && !c.userData.proxy && c.name !== 'contact-shadow') list!.push(c);
      });
      this.hitCache.set(id, list);
    }
    return list;
  }

  private rayHits(o: SolidLike, id: string, nx: number, ny: number): boolean {
    this.ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    return this.ray.intersectObjects(this.hitList(id, o), false).length > 0;
  }

  /** Elipse projetada do casco do objeto (px de viewport), com a folga da histerese (PLAN-v6 §5). */
  private hullEllipse(o: SolidLike) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let k = 0; k < 8; k++) {
      this.tmpV.set(o.hull[k * 3], o.hull[k * 3 + 1], o.hull[k * 3 + 2]).applyMatrix4(o.pivot.matrixWorld);
      const q = projectPx({ x: this.tmpV.x, y: this.tmpV.y, z: this.tmpV.z }, this.viewport, CAM);
      x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y);
    }
    return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, rx: ((x1 - x0) / 2) * HOVER.ellipse * HOVER.hysteresis, ry: ((y1 - y0) / 2) * HOVER.ellipse * HOVER.hysteresis };
  }

  /**
   * Hover como fragmentação do objeto inteiro (PLAN-v6 §5), parte 1 (antes do posicionamento): avança S. Sobe em 0,55 s
   * (easeOutCubic) e desce em 0,9 s (easeInOutCubic); se o objeto deixa de estar inteiro (começou a sair), recolhe em
   * 0,25 s. Toque: pulso (0,35 s sobe, 0,5 s segura, 1,2 s desce). Sem movimento reduzido.
   */
  private updateHoverState(dt: number, inIntro: boolean) {
    const hv = this.hv;
    const reduced = this.opts.reducedMotion;
    const tl = hv.id ? this.tl.get(hv.id) : undefined;
    const formed = !inIntro && !reduced && !!tl && tl.pForm >= 0.999 && tl.pFrag <= 0.001;
    if (!formed) hv.want = false;
    // fase do ponteiro
    if (hv.want !== hv.rising) {
      // inverte a direção sem salto: remapeia o tempo linear para que ease(lin) continue em S
      hv.rising = hv.want;
      hv.lin = invertEase(hv.rising ? easeOutCubic : easeInOutCubic, hv.S);
    }
    const dur = hv.rising ? HOVER.up : formed ? HOVER.down : HOVER.fast;
    hv.lin = THREE.MathUtils.clamp(hv.lin + (hv.rising ? dt / dur : -dt / dur), 0, 1);
    const sPtr = hv.rising ? easeOutCubic(hv.lin) : easeInOutCubic(hv.lin);
    let sPulse = 0;
    if (hv.pulse >= 0) {
      hv.pulse += dt;
      const t = hv.pulse;
      const [u, h, d] = HOVER.pulse;
      sPulse = t < u ? easeOutCubic(t / u) : t < u + h ? 1 : 1 - easeInOutCubic(Math.min(1, (t - u - h) / d));
      if (!formed || t > u + h + d) hv.pulse = -1;
    }
    hv.S = Math.max(sPtr, sPulse);
    if (hv.S < 0.001) hv.S = 0;
    if (hv.S === 0 && hv.pulse < 0 && !hv.want) { hv.id = null; hv.lin = 0; }
    if (hv.S > 0) this.dirty = true;
  }

  /**
   * Parte 2 (depois das matrizes): escolhe o objeto sob o ponteiro e mantém o hover pela elipse projetada do casco. Ativo
   * sempre que o objeto estiver inteiro (pForm = 1, pFrag = 0), não só num platô exato. Um raycast por quadro, só com o
   * ponteiro movido ou a página rolando.
   */
  private updateHoverPick(_s: number) {
    const hv = this.hv;
    if (this.opts.reducedMotion) { hv.want = false; this.ptr.tap = false; return; }
    const formedIds: Exclude<ObjectId, 'logo'>[] = [];
    for (const [id, o] of this.solids) {
      const tl = this.tl.get(id);
      if (tl && o.pivot.visible && tl.pForm >= 0.999 && tl.pFrag <= 0.001) formedIds.push(id);
    }
    if (this.fine) {
      if (!this.ptr.inside) hv.want = false;
      else if (hv.id && hv.want) {
        // histerese: continua enquanto o ponteiro estiver na elipse do casco (+ folga), mesmo sem malha para acertar
        const e = this.hullEllipse(this.solids.get(hv.id)!);
        const dx = (this.ptr.px - e.cx) / Math.max(1, e.rx), dy = (this.ptr.py - e.cy) / Math.max(1, e.ry);
        if (dx * dx + dy * dy > 1) hv.want = false;
      } else {
        const sy = window.scrollY;
        if (this.ptr.moved || sy !== hv.scrollY) {
          this.ptr.moved = false;
          hv.scrollY = sy;
          for (const id of formedIds) {
            if (this.rayHits(this.solids.get(id)!, id, this.ptr.x, this.ptr.y)) {
              if (hv.id !== id) { hv.id = id; hv.lin = 0; hv.S = 0; hv.rising = true; }
              hv.want = true;
              this.dirty = true;
              break;
            }
          }
        }
      }
    }
    if (this.ptr.tap) {
      this.ptr.tap = false;
      for (const id of formedIds) {
        if (this.rayHits(this.solids.get(id)!, id, this.ptr.tapX, this.ptr.tapY)) {
          if (hv.id !== id) { hv.id = id; hv.lin = 0; hv.S = 0; hv.rising = false; hv.want = false; }
          hv.pulse = 0;
          this.dirty = true;
          break;
        }
      }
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
      matterVisible() { return self.matter.active; },
      matterInfo() {
        return {
          particles: self.matter.count, mainVisible: self.matter.group.visible, hoverVisible: self.hv.S > 0.002,
          introParticles: self.introMatter?.count ?? 0, calls: self.renderer.info.render.calls, active: self.matter.activeIds(),
        };
      },
      timelines() {
        const out: ReturnType<DebugApi['timelines']> = {};
        self.updateTimelines();
        for (const [id, t] of self.tl) out[id] = { read: t.read, pForm: t.pForm, pFrag: t.pFrag, front: t.front, hover: id === self.hv.id ? self.hv.S : 0, stageTop: t.stageTop, titleTop: t.titleTop, stageCy: t.stageTop + t.stageH / 2, stageH: t.stageH, sectionBottom: t.sectionBottom };
        return out;
      },
      logoInfo() { return { lin: self.logoLin, vol: self.logoVol, visible: self.logoShown }; },
      pointer(x, y, inside) {
        self.ptr.x = (x / Math.max(1, window.innerWidth)) * 2 - 1;
        self.ptr.y = -((y / Math.max(1, window.innerHeight)) * 2 - 1);
        self.ptr.px = x; self.ptr.py = y; self.ptr.inside = inside; self.ptr.moved = inside; self.dirty = true;
      },
      tap(x, y) {
        self.ptr.tapX = (x / Math.max(1, window.innerWidth)) * 2 - 1;
        self.ptr.tapY = -((y / Math.max(1, window.innerHeight)) * 2 - 1);
        self.ptr.tapPx = x; self.ptr.tapPy = y; self.ptr.tap = true; self.dirty = true;
      },
      hoverPoints(id) {
        const o = self.solids.get(id as Exclude<ObjectId, 'logo'>);
        if (!o) return [];
        self.scene.updateMatrixWorld(true);
        return (o.hitMeshes ?? []).map((m) => {
          const c = new THREE.Vector3().setFromMatrixPosition(m.matrixWorld);
          const q = projectPx({ x: c.x, y: c.y, z: c.z }, self.viewport, { ...CAM, z: self.camera.position.z });
          return { x: q.x, y: q.y };
        });
      },
      hoverInfo() { return { id: self.hv.id, S: self.hv.S, want: self.hv.want }; },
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
