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
import { buildRankVolume, orderFlow, sampleSurface, type SurfaceSet } from './sampling';
import {
  CHAIN, FLOW, chainCoord, chainParams, clickBusy, clickIdle, clickStart, clickStep, HOVER_V7, hoverEase, insideEllipse, objectLook,
  objectProgress, stepHover, type ClickState,
} from './flow';
import { disposeSampler, sampleSurfaceAsync } from './sampleAsync';
import { LightRig, readSceneColors, type SceneColors, type SceneTheme } from './lighting';
import {
  buildCenterlineField, buildLogoGeometry, centerlineLength, createLogoDepthMaterial, createLogoMaterial,
  createLogoUniforms, LOGO_K, LOGO_W, SYM_CX, SYM_CY,
} from './logo3d';
import { buildSolid, QUALITY, type SolidObject } from './objects';
import { CONTACT_OPACITY } from './materials';
import {
  dustAlpha, dustPair, FRONT_FULL, logoPath, logoProgress, logoScrollProgress, logoVolume,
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

/**
 * `dpr` = teto de resolução do canvas; `budget` = pixels físicos (largura × altura × dpr²) que o canvas pode ter. O custo de
 * preenchimento dos sólidos (PBR + ambiente + mapas + sombra) é proporcional a esse número (PERF-v7: DPR 2 → 1 = −62 % de GPU).
 * `msaa` só vale com dpr ≤ MSAA_MAX_DPR: acima disso o serrilhado é menor que o pixel de tela e o MSAA custa banda e memória à toa.
 */
const TIERS = {
  high: { dust: DUST_COUNT.high, dpr: 1.5, budget: 3.2e6, shadow: 1024, msaa: true, bevel: 3, tol: 0.05 },
  mobile: { dust: DUST_COUNT.mobile, dpr: 2, budget: 1.6e6, shadow: 512, msaa: true, bevel: 2, tol: 0.12 },
  low: { dust: DUST_COUNT.low, dpr: 1.25, budget: 1.0e6, shadow: 0, msaa: false, bevel: 2, tol: 0.2 },
} as const;
const MSAA_MAX_DPR = 1.25;
/** Intervalo entre quadros quando só a rotação ociosa muda (30 quadros/s). */
const IDLE_FRAME_MS = 1000 / 30;
/** Degraus de resolução do monitor adaptativo (poucos, para o drawing buffer ser realocado raramente). */
const DPR_STEPS = [2, 1.5, 1.25, 1];
/** Teto de DPR de um tier para um viewport: dpr do aparelho, teto do tier e orçamento de pixels (nunca abaixo de 1). */
function dprCapFor(tier: (typeof TIERS)[Tier], w: number, h: number) {
  return Math.max(1, Math.min(window.devicePixelRatio || 1, tier.dpr, Math.sqrt(tier.budget / Math.max(1, w * h))));
}

const CAM: CamParams = { fov: 35, z: 10 };
/** Estado-casa de cada objeto sólido (para a dissolução). */
const HOME: Record<Exclude<ObjectId, 'logo'>, number> = { software: 3, ia: 4, sites: 5, produtos: 6, processo: 7, modelos: 8 };
/** Pose da logo com volume (estado 1): de frente à esquerda, levemente de baixo, para as laterais lerem escuras. */
const LOGO_RY = -0.62;
const LOGO_RX = -0.12;

/** Zona estável do clique (PLAN-v7 §4): elipse projetada do casco com folga (px), e tolerância de um toque/clique. */
const CLICK_ZONE = { hysteresis: 1.08, ellipse: 1.2, slop: 10, maxMs: 700 };

/** Acoplamento do objeto que chega: fração da altura do palco que fica acima da borda inferior da viewport enquanto o palco ainda vem de baixo. */
const DOCK = { visible: 0.62 };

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
  /** clique/toque sintético (px CSS): fragmenta o objeto sob o ponto, se inteiro */
  tap(x: number, y: number): void;
  clickState(): Record<string, { phase: string; S: number }>;
  hoverInfo(): { id: string | null; S: number; want: boolean; cursor: boolean; center: number[] };
  /** centros projetados (px) das partes interativas (proxies) de um objeto no quadro atual */
  hoverPoints(id: string): { x: number; y: number }[];
  /** estado derivado da cena (para comparar dois caminhos de rolagem até o mesmo ponto) */
  sceneState(): Record<string, unknown>;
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
  private cloudP = new THREE.Vector3();
  private cloudQ = new THREE.Quaternion();
  private cloudS = new THREE.Vector3();
  private focusC = new THREE.Vector3();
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
  /** precisa de mais um desenho mesmo com a cena assentada (FAQ / logo em DOM); ver `wake` */
  private _dirty = true;
  private get dirty() { return this._dirty; }
  private set dirty(v: boolean) { this._dirty = v; if (v) this.wake = 0.4; }
  /** segundos restantes em ritmo cheio depois de um evento (rolagem, ponteiro, tema, resize, carga) */
  private wake = 0.4;
  private paused = false;
  private timeFrozen = false;

  // loop
  private raf = 0;
  private last = 0;
  private running = false;
  private dprCap = 1;
  private dpr: number;
  private lastY = -1;
  /** segundos desde a última mudança de scrollY (rolagem recente = quadros cheios) */
  private moving = 0;
  private lastAdv = 0;
  private ft = new Float32Array(30);
  private fti = 0;
  private lastRaf = 0;
  private cooldown = 0;
  private goodRun = 0;
  private grace = 1.5;
  private lastFrameMs = 16;
  private disposed = false;

  // interação (desktop: seguir o mouse e fragmentar por hover; touch: pulso no toque)
  private fine = false;
  private ptr = { x: 0, y: 0, px: 0, py: 0, inside: false, moved: false };
  private follow = { yaw: 0, pitch: 0, x: 0, y: 0, cx: 0, cy: 0 };
  private ray = new THREE.Raycaster();
  /** hover localizado (PLAN-v7 §4): um objeto por vez; centro suavizado no espaço local do grupo */
  private hv = {
    id: null as Exclude<ObjectId, 'logo'> | null,
    /** força linear 0..1 (a aplicada é hoverEase) */
    s: 0, want: false, has: false, scrollY: -1,
    cur: new THREE.Vector3(), tgt: new THREE.Vector3(),
  };
  /** máquina de estados do clique (fragmentação completa), por objeto */
  private clicks = new Map<string, ClickState>();
  private clickReq: { x: number; y: number } | null = null;
  private press = { x: 0, y: 0, t: 0, ok: false };
  private cursorOn = false;
  /** parâmetros g dos 7 vãos, coordenada da cadeia e aparência de cada objeto (derivados das timelines a cada quadro) */
  private flowG: number[] = [0, 0, 0, 0, 0, 0, 0];
  private flowC = 0;
  private look = new Map<string, ReturnType<typeof objectLook> & { pIn: number; mOut: number }>();
  private hitCache = new Map<string, THREE.Object3D[]>();

  constructor(private canvas: HTMLCanvasElement, private opts: ExperienceOptions) {
    performance.mark('scene-start');
    this.tier = TIERS[opts.tier];
    this.dprCap = dprCapFor(this.tier, canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight);
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      // o MSAA é atributo do contexto: decidido na criação, pelo teto de DPR (retina limitado a 1,5 dispensa)
      antialias: this.tier.msaa && this.dprCap <= MSAA_MAX_DPR + 1e-6,
      alpha: true,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
    });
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
    window.addEventListener('pointerup', this.onPointerUp, { passive: true });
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
        if (!critical) this.warmTextures(this.solids.get(id)!);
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


  /**
   * Ordena as amostras de um objeto pela chave espacial comum (topo → base, esquerda → direita, em eixos de tela do grupo),
   * calcula a bordosidade (arestas vivas + silhueta) e grava a formação na população única.
   */
  private bakeObjectFormation(id: Exclude<ObjectId, 'logo'>, set: SurfaceSet) {
    const o = this.solids.get(id)!;
    o.pivot.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(o.group.matrixWorld).invert();
    const up = new THREE.Vector3(0, 1, 0).transformDirection(inv);
    const right = new THREE.Vector3(1, 0, 0).transformDirection(inv);
    const view = new THREE.Vector3(0, 0, 1).transformDirection(inv);
    const flow = orderFlow(set, up, right, view, FLOW.bands);
    this.matter.setFormation(id, flow);
    this.fbox.set(id, new THREE.Box3(set.min.clone(), set.max.clone()));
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

  /**
   * Sobe as texturas do objeto (mapas dos materiais e o volume de rank da dissolução) para a GPU em tempo ocioso, em vez de no
   * primeiro quadro em que ele aparece (PERF-v7 E7: o upload de ~20 texturas por objeto era parte do engasgo de primeiro uso).
   */
  private warmTextures(o: SolidLike) {
    const seen = new Set<THREE.Texture>();
    o.pivot.traverse((n) => {
      const mat = (n as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      for (const m of Array.isArray(mat) ? mat : mat ? [mat] : []) {
        for (const v of Object.values(m)) if (v && (v as THREE.Texture).isTexture) seen.add(v as THREE.Texture);
      }
    });
    seen.add(o.dz.uDzRank.value);
    for (const t of seen) { try { this.renderer.initTexture(t); } catch { /* o primeiro desenho sobe a textura */ } }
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
    this.rig.markShadowDirty();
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
    this.last = this.lastAdv = performance.now();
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
      this.last = this.lastAdv = performance.now();
      this.wake = 0.4;
      this.start();
    }
  };

  private resize = () => {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.viewport = { w, h };
    // o orçamento de pixels depende do tamanho do viewport: janela maior pode exigir DPR menor (nunca sobe sozinho aqui)
    const cap = dprCapFor(this.tier, w, h);
    if (Math.abs(cap - this.dprCap) > 1e-3) {
      this.dprCap = cap;
      if (this.dpr > cap) { this.dpr = cap; this.renderer.setPixelRatio(cap); }
    }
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

  /**
   * Retângulos do quadro (PERF-v7 E2): cada elemento é medido no máximo uma vez por quadro (antes eram ~29 leituras:
   * neededObjects, updateTimelines, pose e flatFit repetiam o mesmo palco). O cache é limpo no início de `advance`, antes
   * de qualquer escrita no DOM do quadro, então todas as leituras do quadro veem o mesmo layout.
   */
  private rects = new Map<Element, DOMRect>();
  private rectOf(el: Element): DOMRect {
    let r = this.rects.get(el);
    if (!r) { r = el.getBoundingClientRect(); this.rects.set(el, r); }
    return r;
  }

  private stageRect(n: number): Rect | null {
    const el = this.stageEl(n);
    if (!el) return null;
    const r = this.rectOf(el);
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
    const dtRaw = Math.max(0, (now - this.last) / 1000);
    this.last = now;
    if (!this.paused) {
      // Render sob demanda (PERF-v7): quadros cheios só com rolagem, interação, abertura ou evento recente. Parada, a cena só
      // muda pela rotação ociosa lenta (≈ 0,3°/s): 30 quadros/s bastam (metade da GPU) e, com movimento reduzido, nada é desenhado.
      const y = window.scrollY;
      if (y !== this.lastY) { this.lastY = y; this.moving = 0.3; } else this.moving = Math.max(0, this.moving - dtRaw);
      this.wake = Math.max(0, this.wake - dtRaw);
      const full = this.needsFull();
      if (full || (!this.opts.reducedMotion && now - this.lastAdv >= IDLE_FRAME_MS - 3)) {
        const dt = Math.min(0.05, Math.max(0, (now - this.lastAdv) / 1000));
        this.lastAdv = now;
        const t0 = performance.now();
        if (this.advance(full ? Math.min(0.05, dtRaw) : dt)) {
          this.renderer.render(this.scene, this.camera);
          this.lastFrameMs = performance.now() - t0;
          this.monitor(now, full);
        }
      }
    }
    this.raf = requestAnimationFrame(this.tick);
  };

  /** Alguma coisa muda mais rápido que a rotação ociosa? (rolagem, mola, abertura, hover, clique, cursor, evento recente) */
  private needsFull() {
    return this.moving > 0 || this.wake > 0 || !this.introDone || this.spring.x !== this.stateTarget || this.spring.v !== 0
      || this.ptr.moved || this.hv.s > 0 || this.hv.want || this.clickReq !== null || this.anyClickBusy()
      || Math.abs(this.follow.cx - (this.fine && this.ptr.inside ? THREE.MathUtils.clamp(this.ptr.x, -1, 1) : 0))
        + Math.abs(this.follow.cy - (this.fine && this.ptr.inside ? THREE.MathUtils.clamp(this.ptr.y, -1, 1) : 0)) > 1e-3
      || Math.abs(this.follow.yaw) + Math.abs(this.follow.pitch) > 1e-3;
  }

  /**
   * Qualidade adaptativa (PERF-v7): resolução em degraus [teto, 1,5, 1,25, 1] decidida pelo tempo REAL entre quadros
   * desenhados em ritmo cheio (rAF, não o dt limitado a 50 ms), numa janela deslizante de 30 quadros avaliada a cada 10.
   * Desce um degrau com p75 > 22 ms; sobe um degrau só depois de 12 avaliações limpas seguidas (≈ 4 s) e com folga
   * (mediana < 13 ms, p75 < 15 ms). Depois de cada troca esperam-se 3 (descida) ou 6 (subida) avaliações: cada
   * setPixelRatio realoca o drawing buffer e já é um engasgo. Quadros ociosos, pausas e janela oculta não contam.
   */
  private monitor(now: number, active: boolean) {
    const d = now - this.lastRaf;
    this.lastRaf = now;
    if (!active || d > 250 || document.hidden) { this.fti = 0; return; }
    if (this.grace > 0) { this.grace -= d / 1000; return; }
    this.ft[this.fti % 30] = d;
    this.fti++;
    if (this.fti < 30 || this.fti % 10) return;
    const sorted = Array.from(this.ft).sort((a, b) => a - b);
    const med = sorted[15], p75 = sorted[22];
    if (this.cooldown > 0) { this.cooldown--; return; }
    const levels = [this.dprCap, ...DPR_STEPS.filter((v) => v < this.dprCap - 1e-3)];
    const i = Math.max(0, levels.findIndex((v) => v <= this.dpr + 1e-3));
    if (p75 > 22 && i < levels.length - 1) {
      this.setDpr(levels[i + 1]);
      this.cooldown = 3;
      this.goodRun = 0;
      this.fti = 0;
    } else if (med < 13 && p75 < 15) {
      if (++this.goodRun >= 12 && i > 0) {
        this.setDpr(levels[i - 1]);
        this.cooldown = 6;
        this.goodRun = 0;
        this.fti = 0;
      }
    } else this.goodRun = 0;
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
    this.rects.clear();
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
    this._dirty = settled ? false : true;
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
        const r = this.rectOf(el);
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

  /** Translação vertical (px) aplicada ao elemento por CSS (transform), 0 se nenhuma. */
  private translateY(el: Element): number {
    const tf = getComputedStyle(el).transform;
    if (!tf || tf === 'none') return 0;
    try { return new DOMMatrixReadOnly(tf).m42; } catch { return 0; }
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
        sr = this.rectOf(stage);
        tr = this.rectOf(title);
        // O título tem transição .reveal (translateY) disparada por IntersectionObserver: o retângulo medido depende do
        // relógio da transição, não do scroll. Mede a posição de layout (sem a translação) para a linha do tempo ser função só do scroll.
        const ty = this.translateY(title);
        if (ty !== 0) tr = { top: tr.top - ty };
        br = this.rectOf(sec);
        if (sr.height > 0) out = objectTimeline({ vh, stageTop: sr.top, stageH: sr.height, titleTop: tr.top, sectionBottom: br.bottom, pinned: id === 'processo' }, t);
      }
      this.tl.set(id, { ...out, front: 0, stageTop: sr.top, stageH: sr.height, titleTop: tr.top, sectionBottom: br.bottom });
    }
    this.updateChain();
  }

  /**
   * Fluxo contínuo (PLAN-v7 §2): os 7 parâmetros g dos vãos a partir das timelines por objeto, a coordenada da cadeia e a
   * aparência (frente, casca, volume, acabamento) de cada objeto. Função pura das timelines do quadro: sem estado.
   */
  private updateChain() {
    const objs = CHAIN.map((id) => { const t = this.tl.get(id)!; return { pForm: t.pForm, pFrag: t.pFrag }; });
    this.flowG = chainParams(objs);
    this.flowC = chainCoord(this.flowG);
    CHAIN.forEach((id, k) => {
      const pr = objectProgress(k, this.flowG);
      const lk = objectLook(pr.pIn, pr.mOut);
      this.look.set(id, { ...lk, ...pr });
      this.tl.get(id)!.front = lk.front;
    });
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
      const r = this.rectOf(owner);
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
    const vh = vp.h;
    const reduced = this.opts.reducedMotion;
    const t = this.introClock;
    const inIntro = !this.introDone;
    this.updateFollow(dt, inIntro);

    // --- câmera fixa (a abertura v5 mapeia px CSS direto no plano z = 0)
    this.camera.position.z = CAM.z;
    this.camera.rotation.z = 0;

    // --- timelines por objeto (retângulos reais do DOM) e logo
    if (!inIntro) {
      this.updateTimelines();
      // Extremos do vão atual: as partículas em voo leem a matriz viva dos dois objetos (origem e destino), estejam eles ou
      // não perto da viewport. Sem isto a matriz ficava com o último valor posto (ou identidade numa carga nova) e o fluxo
      // dependia do histórico de rolagem.
      const j = Math.min(CHAIN.length, Math.floor(this.flowC + 1e-6));
      for (const k of [j - 1, j]) if (k >= 0 && k < CHAIN.length) needed.solids.add(CHAIN[k]);
    }
    const scrollY = window.scrollY;
    const title1 = this.titleOf(1);
    const tline = timelineFor(window.innerWidth);
    // progresso linear da logo: rolagem 0 → título da seção 1 na linha de leitura (sem mola, sem atraso)
    const lin = inIntro ? 0 : title1 ? logoScrollProgress(scrollY, this.rectOf(title1).top, window.innerHeight, tline) : THREE.MathUtils.clamp(s, 0, 1);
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

    // --- objetos sólidos: todos os que a página pode precisar em breve são posicionados (as partículas voam até eles);
    // a malha só é desenhada quando a aparência do objeto (frente/casca) ou uma interação a pede
    let focus: { c: THREE.Vector3; r: number; drama: number; w: number; volume: number } | null = null;
    let shadowSig = 0;
    this.anyObject = false;
    this.needNow.clear();
    this.updateInteraction(dt, inIntro);
    for (const [id, o] of this.solids) {
      const lk = this.look.get(id);
      const tl = this.tl.get(id);
      const hov = id === this.hv.id ? hoverEase(this.hv.s) : 0;
      const clk = this.clicks.get(id)?.S ?? 0;
      const front = !inIntro && lk ? lk.front : 0;
      const shell = !inIntro && lk ? lk.shell : 0;
      this.fronts.set(id, front);
      const posed = !inIntro && !!tl && (needed.solids.has(id) || clk > 0 || hov > 0);
      const drawn = posed && (front > 0.002 || shell > 0.004 || clk > 0 || hov > 0);
      o.pivot.visible = drawn;
      if (!posed) { o.dz.uDzHG.value = 0; o.dz.uDzShell.value = 0; o.dz.uDzHover.value.w = 0; continue; }
      if (drawn) {
        this.anyObject = true;
        this.needNow.add(id);
        // assinatura do que muda a forma projetada sem mexer na luz (frente, casca, clique, hover): ver LightRig.setShadowContent
        shadowSig += front + 1.3 * clk + 1.7 * shell + 2.3 * hov + (hov > 0 ? this.hv.cur.x + 1.1 * this.hv.cur.y + 0.7 * this.hv.cur.z : 0);
      }
      o.dz.uDissolve.value = 1 - front / FRONT_FULL;
      o.dz.uDzHG.value = clk;
      o.dz.uDzShell.value = shell;
      const rect = this.stageRect(HOME[id]) ?? fallbackRect(vp);
      const fit = o.fitMode === 'sphere' ? fitSphereToRect(o.radius, rect, vp, CAM) : fitPointsToRect(o.hull, rect, vp, CAM);
      const wpp = worldPerPx(fit.position.z, vp, CAM);
      // Acoplamento (PLAN-v7 §3): a janela de formação é longa e começa com o palco ainda abaixo da viewport; o objeto que chega
      // fica "atracado" na borda inferior (só uma fração dele fora da tela) até o palco subir e encontrá-lo. A elevação é
      // contínua (0 quando o palco já está acima da linha), então reverter a rolagem desacopla na mesma curva.
      const lift = Math.max(0, rect.y - (vh * 1.0 - DOCK.visible * rect.h));
      o.pivot.position.set(fit.position.x + fw.x * 0.015 * rect.w * wpp, fit.position.y + (fw.y * 0.015 * rect.h + lift) * wpp, fit.position.z);
      o.pivot.scale.setScalar(fit.scale);
      o.pivot.rotation.set(fw.pitch, fw.yaw, 0);
      o.update(dt, this.time, reduced);
      // elos: o B entra girado e assenta entrelaçado conforme o estado 8 se aproxima (1 no platô e depois)
      if (id === 'modelos') o.setProgress?.(inIntro ? 0 : smoothstep(7.2, 8, s), reduced);
      this.applyParallax(o);
      this.fitScale.set(id, fit.scale);
      o.dz.uDzCenter.value.copy(o.pivot.position);
      o.dz.uDzInvR.value = 1 / Math.max(1e-3, o.radius * fit.scale);
      // hover localizado: centro no espaço local do grupo, raio e amplitude em unidades locais do objeto
      o.dz.uDzHover.value.set(this.hv.cur.x, this.hv.cur.y, this.hv.cur.z, hov * (reduced ? HOVER_V7.reduced : 1));
      o.dz.uDzHoverR.value = HOVER_V7.radius * o.radius;
      o.dz.uDzHoverAmp.value = HOVER_V7.amp * o.radius;
      this.applyFinish(o, lk ? lk.finish : 1, lk ? lk.volume : 1);
      if (!drawn) continue;
      const weight = smoothstep(0.3, 0.9, front / FRONT_FULL) * (lk && lk.leaving ? 1 - lk.mOut : 1);
      const fy = Math.abs(tl!.stageTop + tl!.stageH / 2 - window.innerHeight * 0.5);
      const score = weight * 10 - fy / window.innerHeight;
      if (weight > 0.05 && (!focus || score > focus.w)) focus = { c: this.focusC.copy(o.pivot.position), r: o.radius * fit.scale, drama: 0.35 * (lk ? 0.4 + 0.6 * lk.finish : 1), w: score, volume: lk ? lk.volume : 1 };
    }
    if (!focus || (this.logoMesh.visible && !this.anyObject)) {
      // a luz dramática também cresce com p (a logo plana não é iluminada)
      focus = { c: this.focusC.copy(this.logoPivot.position), r: LOGO_W * 0.6 * scale, drama: 0.35 + 0.65 * vol, w: 0, volume: 1 };
    }
    this.rig.key.shadow.intensity = focus.volume;

    // --- luzes: a key acompanha a rotação da logo (±8°) e deriva devagar
    const drift = reduced ? 0 : Math.sin(this.time * 0.25) * 0.05;
    // o tempo entra na assinatura: com a rotação ociosa ativa a forma muda a cada quadro (política de reaproveitamento); com o
    // relógio parado (testes, movimento reduzido) o mapa assentado é redesenhado uma vez, exato, em qualquer caminho de rolagem
    shadowSig += this.time + fw.cx * 3 + fw.cy * 5 + vol * 2 + lin * 0.5 + (inIntro ? t : 0);
    this.rig.setShadowContent(shadowSig);
    this.rig.aim(focus.c, focus.r, THREE.MathUtils.clamp(ry * 0.3, -0.14, 0.14) + drift, focus.drama, drift);
    this.ribbonShared.uKeyDir.value.copy(this.rig.key.position).sub(this.rig.key.target.position).normalize().transformDirection(this.camera.matrixWorldInverse);

    // --- matrizes e matéria
    this.world.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);
    this.dust.setMatrix('logo', this.logoMesh.matrixWorld);
    this.dust.setMatrix('vortex', this.logoPivot.matrixWorld);
    for (const [id, o] of this.solids) this.dust.setMatrix(id, o.group.matrixWorld);
    const visH = 2 * CAM.z * Math.tan((CAM.fov * Math.PI) / 360);
    this.cloudM.compose(this.cloudP.set(0, 0, -1), this.cloudQ, this.cloudS.set(visH * (vp.w / vp.h) * 1.15, visH * 1.1, 4));
    this.dust.setMatrix('cloud', this.cloudM);

    // frente de construção (mesma altura de mundo para a malha e para as partículas) e matéria por objeto
    this.logoDz.uDzInv.value.copy(this.logoMesh.matrixWorld).invert();
    this.keyWorld.copy(this.rig.key.position).sub(this.rig.key.target.position).normalize();
    this.matter.setLight(this.keyWorld);
    this.matter.beginFrame(this.time, this.dpr, reduced);
    // reservatório logo abaixo da viewport (entrada do primeiro objeto e destino depois do último)
    this.matter.setReservoir(0, -visH / 2 - 0.35, visH * (vp.w / vp.h) * 1.05, visH * 0.85);
    for (const [id, o] of this.solids) {
      o.dz.uDzInv.value.copy(o.group.matrixWorld).invert();
      const posed = !inIntro && !!this.tl.get(id) && (needed.solids.has(id) || (this.clicks.get(id)?.S ?? 0) > 0);
      this.placeObject(id, o, posed, this.look.get(id)?.front ?? 0, this.clicks.get(id)?.S ?? 0, id === this.hv.id ? hoverEase(this.hv.s) : 0);
    }
    this.matter.setChain(inIntro ? 0 : this.flowC);
    this.matter.group.visible = !inIntro && this.matter.anyVisible;
    if (!inIntro) this.updateHoverPick();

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
   * Posiciona um objeto na população de partículas e liga a frente de construção da malha. A faixa de altura (y de mundo)
   * vem da caixa local das amostras; sem amostras ainda (objeto não pronto) usa a caixa do objeto, e a malha entra mesmo
   * assim.
   */
  private placeObject(id: Exclude<ObjectId, 'logo'>, o: SolidLike, posed: boolean, front: number, click: number, hover: number) {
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
    setBuildFront(o.dz, posed ? front : FRONT_FULL, y0, y1);
    if (!posed) { this.matter.setObject(id, null); return; }
    const sc = this.fitScale.get(id) ?? 1;
    this.matter.setObject(id, {
      matrix, radius: o.radius, radiusWorld: o.radius * sc, y0, y1,
      seed: o.dz.uDzSeed.value, noiseK: o.dz.uDzNoiseK.value, front, click,
      hover: hover > 0.002 && id === this.hv.id ? { x: this.hv.cur.x, y: this.hv.cur.y, z: this.hv.cur.z, w: hover } : undefined,
    });
  }

  /* ------------------------------------------------------------------------------ acabamento */

  /**
   * Fases finais da formação (PLAN-v7 §3): `finish` (reflexos do ambiente, luz de foco) completo em pForm = 1 e `volume`
   * (sombra de contato; a sombra projetada vem de `rig.key.shadow.intensity`) consolidando um pouco antes.
   */
  private applyFinish(o: SolidLike, finish: number, volume: number) {
    // PERF-v7 E5: os materiais do objeto são coletados uma vez (antes: traverse a cada quadro) e só se escreve quando o valor muda
    let c = this.finishCache.get(o);
    if (!c) {
      c = { env: [], contact: [], f: NaN, v: NaN };
      o.group.traverse((n) => {
        const m = (n as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (!m || !m.isMeshStandardMaterial) return;
        if (n.name === 'contact-shadow') c!.contact.push({ m, base: CONTACT_OPACITY });
        else c!.env.push({ m, base: (m.userData.envBase ??= m.envMapIntensity) as number });
      });
      this.finishCache.set(o, c);
    }
    if (finish !== c.f) {
      c.f = finish;
      for (const e of c.env) e.m.envMapIntensity = e.base * (0.25 + 0.75 * finish);
    }
    // a opacidade da sombra de contato é reescrita por `o.update` a cada quadro: reaplicar sempre (sem percorrer o grafo)
    c.v = volume;
    for (const e of c.contact) e.m.opacity = e.base * volume;
  }
  private finishCache = new Map<SolidLike, { env: { m: THREE.MeshStandardMaterial; base: number }[]; contact: { m: THREE.MeshStandardMaterial; base: number }[]; f: number; v: number }>();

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

  /** Alvo interativo da página (link, botão, campo...): o clique nele nunca fragmenta o objeto. */
  private static interactive(t: EventTarget | null) {
    return t instanceof Element && !!t.closest('a, button, input, textarea, select, summary, label, [role="button"], [contenteditable]');
  }

  /** Clique (mouse) ou toque: pointerdown + pointerup próximos, curtos e fora de controles da página. */
  private onPointerDown = (e: PointerEvent) => {
    this.press = { x: e.clientX, y: e.clientY, t: performance.now(), ok: !Experience.interactive(e.target) && e.isPrimary };
  };

  private onPointerUp = (e: PointerEvent) => {
    // cópia dos valores (não da referência): zerar `ok` antes de ler anulava todo clique real
    const p = { ...this.press };
    this.press.ok = false;
    if (!p.ok || this.opts.reducedMotion) return;
    if (performance.now() - p.t > CLICK_ZONE.maxMs || Math.hypot(e.clientX - p.x, e.clientY - p.y) > CLICK_ZONE.slop) return;
    this.clickReq = { x: e.clientX, y: e.clientY };
    this.dirty = true;
  };

  private interacting() {
    return this.ptr.inside || this.hv.s > 0 || this.hv.want || this.clickReq !== null || this.anyClickBusy() || Math.abs(this.follow.yaw) + Math.abs(this.follow.pitch) > 1e-4;
  }

  private anyClickBusy() {
    for (const c of this.clicks.values()) if (clickBusy(c)) return true;
    return false;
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

  /** Proxies simplificados (entrada, o objeto como unidade) e as submalhas reais (ponto exato na superfície). */
  private hitLists(id: string, o: SolidLike) {
    let l = this.hitCache.get(id) as { all: THREE.Object3D[]; real: THREE.Object3D[] } | undefined;
    if (!l) {
      const real: THREE.Object3D[] = [];
      o.group.traverse((c) => {
        const m = c as THREE.Mesh;
        if (m.isMesh && !c.userData.proxy && c.name !== 'contact-shadow') real.push(c);
      });
      l = { all: [...(o.hitMeshes ?? []), ...real], real };
      this.hitCache.set(id, l as never);
    }
    return l;
  }

  /** Raycast do objeto como uma unidade; devolve se acertou e o ponto exato na superfície real (ou null). */
  private rayObject(o: SolidLike, id: string, px: number, py: number): { hit: boolean; point: THREE.Vector3 | null } {
    this.ray.setFromCamera(new THREE.Vector2((px / Math.max(1, window.innerWidth)) * 2 - 1, -((py / Math.max(1, window.innerHeight)) * 2 - 1)), this.camera);
    const lists = this.hitLists(id, o);
    if (this.ray.intersectObjects(lists.all, false).length === 0) return { hit: false, point: null };
    const real = this.ray.intersectObjects(lists.real, false);
    return { hit: true, point: real.length ? real[0].point : null };
  }

  /** Elipse projetada do casco do objeto (px de viewport), com a folga da histerese (PLAN-v7 §4: alvo estável do clique). */
  private hullEllipse(o: SolidLike) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let k = 0; k < 8; k++) {
      this.tmpV.set(o.hull[k * 3], o.hull[k * 3 + 1], o.hull[k * 3 + 2]).applyMatrix4(o.pivot.matrixWorld);
      const q = projectPx({ x: this.tmpV.x, y: this.tmpV.y, z: this.tmpV.z }, this.viewport, CAM);
      x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y);
    }
    return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, rx: ((x1 - x0) / 2) * CLICK_ZONE.ellipse * CLICK_ZONE.hysteresis, ry: ((y1 - y0) / 2) * CLICK_ZONE.ellipse * CLICK_ZONE.hysteresis };
  }

  /** O objeto está inteiro e parado (pronto para hover e clique)? */
  private isFormed(id: string) {
    const lk = this.look.get(id);
    return !!lk && lk.pIn >= 0.999 && lk.mOut <= 0.001;
  }

  /**
   * Parte 1 (antes do posicionamento): avança as máquinas. Clique: fragmentação completa, com bloqueio (flow.ts). Hover:
   * pequena reação localizada, que segue o cursor e volta em ~0,6 s. Nada é permanente.
   */
  private updateInteraction(dt: number, inIntro: boolean) {
    const reduced = this.opts.reducedMotion;
    for (const id of this.solids.keys()) {
      const st = this.clicks.get(id);
      if (!st) continue;
      const next = clickStep(st, dt, !inIntro && !reduced && this.isFormed(id));
      if (next.phase === 'idle') this.clicks.delete(id);
      else this.clicks.set(id, next);
    }
    const hv = this.hv;
    const busy = hv.id ? clickBusy(this.clicks.get(hv.id) ?? clickIdle()) : false;
    if (inIntro || reduced || busy || !hv.id || !this.isFormed(hv.id)) hv.want = false;
    hv.s = stepHover(hv.s, hv.want, dt);
    if (hv.s <= 0 && !hv.want) { hv.id = null; hv.has = false; }
    // o centro segue o cursor (suavizado): exponencial sem deixar atraso perceptível
    if (hv.has) hv.cur.lerp(hv.tgt, 1 - Math.exp(-dt * HOVER_V7.follow));
    if (hv.s > 0 || this.anyClickBusy()) this.dirty = true;
  }

  /**
   * Parte 2 (depois das matrizes): hover (raycast do objeto como unidade, ponto exato na superfície) e clique/toque.
   * Um raycast por quadro, só com o ponteiro movido ou a página rolando.
   */
  private updateHoverPick() {
    const hv = this.hv;
    if (this.opts.reducedMotion) { hv.want = false; this.clickReq = null; this.setCursor(false); return; }
    const formedIds: Exclude<ObjectId, 'logo'>[] = [];
    for (const [id, o] of this.solids) if (o.pivot.visible && this.isFormed(id) && !clickBusy(this.clicks.get(id) ?? clickIdle())) formedIds.push(id);
    let cursor = false;
    if (this.fine && this.ptr.inside) {
      const sy = window.scrollY;
      if (this.ptr.moved || sy !== hv.scrollY || hv.want) {
        this.ptr.moved = false;
        hv.scrollY = sy;
        let found = false;
        for (const id of formedIds) {
          const r = this.rayObject(this.solids.get(id)!, id, this.ptr.px, this.ptr.py);
          if (!r.hit) continue;
          found = true;
          cursor = true;
          if (r.point) {
            this.tmpV.copy(r.point).applyMatrix4(this.solids.get(id)!.dz.uDzInv.value);
            if (hv.id !== id) { hv.id = id; hv.s = 0; hv.has = false; }
            hv.tgt.copy(this.tmpV);
            if (!hv.has) { hv.cur.copy(hv.tgt); hv.has = true; }
            hv.want = true;
          } else hv.want = false;
          break;
        }
        if (!found) hv.want = false;
      } else cursor = hv.want;
      // objeto fragmentado: o cursor continua "mão" dentro da elipse do casco
      for (const [id, st] of this.clicks) {
        if (clickBusy(st) && insideEllipse(this.ptr.px, this.ptr.py, this.hullEllipse(this.solids.get(id as Exclude<ObjectId, 'logo'>)!))) cursor = true;
      }
    } else hv.want = false;
    this.setCursor(cursor);
    if (cursor) this.dirty = true;
    // clique ou toque: fragmenta o objeto inteiro (cliques durante a fragmentação são ignorados: nunca reiniciam)
    const req = this.clickReq;
    if (req) {
      this.clickReq = null;
      for (const id of formedIds) {
        if (this.rayObject(this.solids.get(id)!, id, req.x, req.y).hit) {
          const st = clickStart(this.clicks.get(id) ?? clickIdle(), true, true);
          if (st.phase !== 'idle') this.clicks.set(id, st);
          hv.want = false;
          this.dirty = true;
          break;
        }
      }
    }
  }

  private setCursor(on: boolean) {
    if (on === this.cursorOn) return;
    this.cursorOn = on;
    root().style.cursor = on ? 'pointer' : '';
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
    window.removeEventListener('pointerup', this.onPointerUp);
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
        self.rects.clear();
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
      freezeTime(on) { self.timeFrozen = on; if (on) self.time = 0; },
      sceneState() {
        const solids: Record<string, unknown> = {};
        for (const [id, o] of self.solids) {
          let env = -1;
          o.group.traverse((c) => {
            const m = (c as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
            if (env < 0 && m && m.isMeshStandardMaterial) env = m.envMapIntensity / ((m.userData.envBase as number) || 1);
          });
          solids[id] = { visible: o.pivot.visible, front: self.fronts.get(id) ?? 0, dissolve: o.dz.uDissolve.value, hg: o.dz.uDzHG.value, mode: o.dz.uDzMode.value, dzFront: o.dz.uDzFront.value, env, px: o.pivot.position.x, py: o.pivot.position.y, sc: o.pivot.scale.x };
        }
        const sets: Record<string, unknown> = {};
        self.matter.dumpState(sets);
        return { scrollY: window.scrollY, s: self.state, target: self.stateTarget, solids, matter: sets, timelines: Object.fromEntries([...self.tl].map(([k, t]) => [k, { pForm: t.pForm, pFrag: t.pFrag, front: t.front }])) };
      },
      matterVisible() { return self.matter.active; },
      matterInfo() {
        return {
          particles: self.matter.count, mainVisible: self.matter.group.visible, hoverVisible: self.hv.s > 0.002,
          introParticles: self.introMatter?.count ?? 0, calls: self.renderer.info.render.calls, active: self.matter.activeIds(),
        };
      },
      timelines() {
        const out: ReturnType<DebugApi['timelines']> = {};
        self.rects.clear();
        self.updateTimelines();
        for (const [id, t] of self.tl) out[id] = { read: t.read, pForm: t.pForm, pFrag: t.pFrag, front: t.front, hover: id === self.hv.id ? hoverEase(self.hv.s) : 0, stageTop: t.stageTop, titleTop: t.titleTop, stageCy: t.stageTop + t.stageH / 2, stageH: t.stageH, sectionBottom: t.sectionBottom };
        return out;
      },
      logoInfo() { return { lin: self.logoLin, vol: self.logoVol, visible: self.logoShown }; },
      pointer(x, y, inside) {
        self.ptr.x = (x / Math.max(1, window.innerWidth)) * 2 - 1;
        self.ptr.y = -((y / Math.max(1, window.innerHeight)) * 2 - 1);
        self.ptr.px = x; self.ptr.py = y; self.ptr.inside = inside; self.ptr.moved = inside; self.dirty = true;
      },
      tap(x, y) {
        self.clickReq = { x, y }; self.dirty = true;
      },
      clickState() {
        const out: Record<string, { phase: string; S: number }> = {};
        for (const [id, c] of self.clicks) out[id] = { phase: c.phase, S: c.S };
        return out;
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
      hoverInfo() { return { id: self.hv.id, S: hoverEase(self.hv.s), want: self.hv.want, cursor: self.cursorOn, center: self.hv.cur.toArray() }; },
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
