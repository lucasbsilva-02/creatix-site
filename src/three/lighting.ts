import * as THREE from 'three';

/** Cores de cena lidas das variáveis CSS do tema ativo (contrato do PLAN-v3 §5/§6). */
export interface SceneColors {
  base: THREE.Color;
  object: THREE.Color;
  object2: THREE.Color;
  accentA: THREE.Color;
  accentB: THREE.Color;
  key: THREE.Color;
  rim: THREE.Color;
  fill: THREE.Color;
  dust: THREE.Color;
  scheme: 'dark' | 'light';
}

/** Valores do tema 01 (Dark Dominant), usados quando uma variável não existe. */
const FALLBACK: Record<string, string> = {
  '--c-base': '#351324',
  '--scene-object': '#CF9AB0',
  '--scene-object-2': '#9C5675',
  '--scene-accent-a': '#F04D4D',
  '--scene-accent-b': '#E6007E',
  '--scene-key': '#FFEDE3',
  '--scene-rim': '#FFD3DB',
  '--scene-fill': '#E88AA6',
  '--scene-dust': '#F7DCE5',
};

let probe: HTMLElement | null = null;
let probeCtx: CanvasRenderingContext2D | null = null;

/** Resolve qualquer cor CSS (hex, rgb, color-mix, oklch...) para sRGB 8 bits. */
function resolveCssColor(value: string, fallback: string): THREE.Color {
  const c = new THREE.Color();
  const v = value.trim();
  if (!v) return c.set(fallback);
  if (/^#[0-9a-f]{3,8}$/i.test(v)) return c.set(v);
  try {
    if (!probe) {
      probe = document.createElement('i');
      probe.style.cssText = 'position:absolute;width:0;height:0;visibility:hidden;pointer-events:none';
      document.documentElement.appendChild(probe);
      probeCtx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    }
    probe.style.color = '';
    probe.style.color = v;
    if (!probe.style.color || !probeCtx) return c.set(fallback);
    const resolved = getComputedStyle(probe).color;
    probeCtx.clearRect(0, 0, 1, 1);
    probeCtx.fillStyle = '#000';
    probeCtx.fillStyle = resolved;
    probeCtx.fillRect(0, 0, 1, 1);
    const d = probeCtx.getImageData(0, 0, 1, 1).data;
    return c.setRGB(d[0] / 255, d[1] / 255, d[2] / 255, THREE.SRGBColorSpace);
  } catch {
    return c.set(fallback);
  }
}

export function readSceneColors(): SceneColors {
  const cs = getComputedStyle(document.documentElement);
  const get = (name: string) => resolveCssColor(cs.getPropertyValue(name), FALLBACK[name]);
  const scheme = cs.getPropertyValue('--scene-scheme').trim() === 'light' ? 'light' : 'dark';
  return {
    base: get('--c-base'),
    object: get('--scene-object'),
    object2: get('--scene-object-2'),
    accentA: get('--scene-accent-a'),
    accentB: get('--scene-accent-b'),
    key: get('--scene-key'),
    rim: get('--scene-rim'),
    fill: get('--scene-fill'),
    dust: get('--scene-dust'),
    scheme,
  };
}

export interface RigOptions {
  /** 0 = sem sombras; senão resolução pedida do mapa (o high, 1024 ou mais, sobe para 2048) */
  shadowSize: number;
}

/** Intensidade do ambiente (reflexos de estúdio): baixa no escuro, um pouco maior no claro (PLAN-v5 §6). */
export const ENV_INTENSITY = { dark: 0.2, light: 0.22 } as const;

/**
 * Luz dramática da marca (PLAN-v6 §6): a cor está na luz, não nos materiais. Key coral (accentA do tema) com no
 * máximo ~10% de branco, rim magenta (accentB) puro, kicker magenta fraco do lado oposto e fill mínimo coral.
 * Intensidades e misturas ficam aqui para ajuste (e para o dev/objects-solo).
 */
export const LIGHT_TUNING = {
  dark: { key: 9, rim: 12, kick: 0.5, fill: 0.02, hemi: 0 },
  light: { key: 7.5, rim: 8, kick: 0.4, fill: 0.04, hemi: 0.01 },
  keyWhite: 0.45,
  fillMix: 0.5,
} as const;

const WHITE = new THREE.Color(1, 1, 1);

/**
 * Luzes compartilhadas por todos os objetos (PLAN-v5 §6): key direcional com sombra definida, fill baixo para dar
 * contraste, rim seletivo (só silhueta; o renderer é transparente e o fundo é CSS, então nada ilumina o fundo) e um
 * hemisfério mínimo. Key e fill dessaturados em direção ao branco para o metal ler como metal. Sem plano de chão.
 */
export class LightRig {
  readonly group = new THREE.Group();
  readonly key = new THREE.SpotLight(0xffffff, 5.2, 0, 0.3, 0.35, 0);
  readonly rim = new THREE.DirectionalLight(0xffffff, 1.5);
  /** kicker magenta fraco do lado oposto ao rim (separação em dois tons); sem sombra */
  readonly kick = new THREE.DirectionalLight(0xffffff, 0.8);
  readonly fill = new THREE.DirectionalLight(0xffffff, 0.1);
  readonly hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 0.01);
  /** intensidade do ambiente do tema atual; aplicada à cena antes de cada desenho (ver ensureEnvironment) */
  envIntensity: number = ENV_INTENSITY.dark;
  private keyDir = new THREE.Vector3();
  /**
   * Política do mapa de sombra (PERF-v7): `shadow.autoUpdate` fica desligado e o mapa só é redesenhado quando
   * (a) a forma da luz mudou (escala do foco, azimute, drama), (b) `markShadowDirty()` foi chamado (hover, tema,
   * troca de foco) ou (c) a cada `shadowEvery` quadros (rotação ociosa e dissolução são lentas). Nos quadros sem
   * redesenho o mapa é reaproveitado e a matriz da sombra é deslocada pela translação do foco (a luz acompanha o
   * objeto, então uma translação rígida preserva o mapa): rolagem sem custo de passe de sombra em quadros alternados.
   * `shadowEvery = 1` reproduz o comportamento anterior (mapa redesenhado todo quadro).
   */
  shadowEvery = 2;
  private shadowDirty = true;
  private shadowTick = 0;
  private lastAim = { c: new THREE.Vector3(1e9, 0, 0), r: 0, az: 0, azs: 0, drama: 0 };
  private contentSig = 0;
  private contentMoving = false;
  private settledDrawn = false;
  /** forma da luz no último redesenho do mapa (a comparação é com ele, não com o quadro anterior: sem deriva acumulada) */
  private drawn = { r: 0, az: 0, drama: 0 };
  private curC = new THREE.Vector3();
  private baseC = new THREE.Vector3();
  private baseM = new THREE.Matrix4();
  private tmpT = new THREE.Matrix4();
  private hasBase = false;
  private baseFresh = false;
  /** quantos mapas foram de fato redesenhados (medição) */
  shadowUpdates = 0;
  /** por que o mapa foi redesenhado (medição) */
  shadowWhy = { reshaped: 0, jumped: 0, dirty: 0, tick: 0, base: 0, calls: 0 };
  constructor(opts: RigOptions) {
    this.group.add(this.key, this.key.target, this.rim, this.rim.target, this.kick, this.kick.target, this.fill, this.fill.target, this.hemi);
    if (opts.shadowSize > 0) {
      const size = opts.shadowSize >= 1024 ? 2048 : opts.shadowSize;
      this.key.castShadow = true;
      this.key.shadow.mapSize.set(size, size);
      this.key.shadow.radius = size >= 2048 ? 1.2 : 1.6;
      this.key.shadow.autoUpdate = false;
      this.key.shadow.needsUpdate = true;
    }
    // O ambiente da cena é definido por quem a monta (Experience); esta sonda sem pixels roda antes dos objetos
    // (renderOrder muito negativo) e fixa scene.environmentIntensity no valor do tema, sem depender do dono da cena.
    const probe = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false }));
    probe.geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
    probe.frustumCulled = false;
    probe.renderOrder = -1000;
    probe.name = 'env-probe';
    probe.onBeforeRender = (_r, scene) => {
      scene.environmentIntensity = this.envIntensity;
      this.syncShadowMatrix();
    };
    this.group.add(probe);
  }

  setColors(c: SceneColors) {
    const light = c.scheme === 'light';
    const T = LIGHT_TUNING[light ? 'light' : 'dark'];
    // cores da marca vindas do tema ativo: key = coral (accentA), rim/kicker = magenta (accentB), fill = coral
    this.key.color.copy(c.accentA).lerp(WHITE, LIGHT_TUNING.keyWhite);
    this.rim.color.copy(c.accentB);
    this.kick.color.copy(c.accentB);
    this.fill.color.copy(c.accentA).lerp(c.accentB, LIGHT_TUNING.fillMix);
    this.hemi.color.copy(c.accentB);
    this.hemi.groundColor.copy(c.object2).multiplyScalar(0.15);
    this.markShadowDirty();
    this.hemi.intensity = T.hemi;
    this.fill.intensity = T.fill;
    this.key.intensity = T.key;
    this.rim.intensity = T.rim;
    this.kick.intensity = T.kick;
    this.envIntensity = light ? ENV_INTENSITY.light : ENV_INTENSITY.dark;
  }

  /**
   * Posiciona as luzes em torno de um objeto (centro `c`, raio `r`).
   * `az` desloca a key lateralmente (rad); a elevação é de ~38°. `drama` (0–1) fecha o cone da key:
   * 1 = poça de luz com queda forte (logo em volume), 0 = luz larga e uniforme (objetos sólidos).
   */
  aim(c: THREE.Vector3, r: number, az: number, drama = 0.5, drift = 0) {
    const el = (38 * Math.PI) / 180;
    const a = -0.62 + az; // luz vinda de cima à esquerda, na frente
    this.keyDir.set(Math.sin(a) * Math.cos(el), Math.sin(el), Math.cos(a) * Math.cos(el));
    const dist = r * 6;
    this.key.position.copy(c).addScaledVector(this.keyDir, dist);
    // o eixo do cone aponta um pouco acima/à esquerda do centro: a queda de luz atravessa o objeto
    this.key.target.position.set(c.x - r * 0.28 * drama, c.y + r * 0.2 * drama, c.z);
    // cone mais fechado (mais direcional) e com penumbra curta: borda de luz e sombra mais nítidas
    this.key.angle = Math.atan((r * (1.3 - 0.3 * drama)) / dist);
    this.key.penumbra = 0.3 + 0.35 * drama;
    // rim: bem atrás e ao lado, quase rasante: só pega a silhueta voltada para trás/direita
    this.rim.position.set(c.x + r * 4, c.y + r * 0.8, c.z - r * 3);
    this.rim.target.position.copy(c);
    // kicker: do lado oposto ao rim (esquerda, atrás e baixo), rasante: segunda borda magenta
    this.kick.position.set(c.x - r * 3.5, c.y - r * 0.8, c.z - r * 3.2);
    this.kick.target.position.copy(c);
    // fill: à frente, à direita e abaixo, fraco
    this.fill.position.set(c.x + r * 3.2, c.y - r * 2.6, c.z + r * 4.5);
    this.fill.target.position.copy(c);
    const sh = this.key.shadow.camera;
    sh.near = dist - r * 1.9;
    sh.far = dist + r * 2.2;
    sh.updateProjectionMatrix();
    this.key.shadow.bias = -0.00025;
    this.key.shadow.normalBias = r * 0.008;
    this.scheduleShadow(c, r, az, drama, drift);
  }

  /** O próximo desenho incluirá o mapa de sombra (chamar quando algo que projeta sombra mudou sem mudar a luz). */
  markShadowDirty() {
    this.shadowDirty = true;
  }

  /**
   * Assinatura do conteúdo que projeta sombra e não vem da luz (frente de construção, casca, clique, hover, acabamento).
   * Quando ela muda a cena está em movimento: vale a política de reaproveitamento. Quando para, o mapa é redesenhado uma vez.
   */
  setShadowContent(sig: number) {
    if (Math.abs(sig - this.contentSig) > 1e-5) this.contentMoving = true;
    this.contentSig = sig;
  }

  private scheduleShadow(c: THREE.Vector3, r: number, az: number, drama: number, drift: number) {
    if (!this.key.castShadow) return;
    const a = this.lastAim;
    // Determinismo (PERF-v7 pass 2): o reaproveitamento só vale ENQUANTO a cena se move. No primeiro quadro parado (luz e
    // conteúdo iguais aos do quadro anterior, sem contar a deriva ociosa do azimute) o mapa é redesenhado uma vez com os
    // parâmetros finais, então o quadro assentado em uma posição de rolagem é o mesmo qualquer que seja o caminho até ela.
    const azs = az - drift;
    const still = !this.contentMoving && Math.abs(r - a.r) <= 1e-6 * r && Math.abs(azs - a.azs) <= 1e-6 && Math.abs(drama - a.drama) <= 1e-6
      && c.distanceToSquared(a.c) <= (1e-6 * r) ** 2;
    this.contentMoving = false;
    a.azs = azs;
    const settleDraw = still && !this.settledDrawn;
    this.settledDrawn = still;
    // tolerâncias: 1 % da escala, 0,25° de azimute, 0,03 de drama (a deriva lenta da luz fica abaixo disso por vários quadros)
    const d = this.drawn;
    const reshaped = Math.abs(r - d.r) > 0.01 * r || Math.abs(az - d.az) > 0.004 || Math.abs(drama - d.drama) > 0.03;
    // salto grande do foco (outro objeto entrou): conteúdo novo, não uma translação
    const jumped = c.distanceToSquared(a.c) > (0.5 * r) ** 2;
    a.c.copy(c); a.r = r; a.az = az; a.drama = drama;
    this.curC.copy(c);
    this.shadowTick = (this.shadowTick + 1) % Math.max(1, this.shadowEvery);
    const w = this.shadowWhy;
    w.calls++;
    if (reshaped) w.reshaped++;
    else if (jumped) w.jumped++;
    else if (this.shadowDirty || settleDraw) w.dirty++;
    else if (!this.hasBase) w.base++;
    else if (this.shadowTick === 0 && !still) w.tick++;
    if (reshaped || jumped || settleDraw || this.shadowDirty || (this.shadowTick === 0 && !still) || !this.hasBase) {
      this.key.shadow.needsUpdate = true;
      this.shadowDirty = false;
      this.shadowTick = 0;
      this.baseFresh = true;
      this.baseC.copy(c);
      d.r = r; d.az = az; d.drama = drama;
      this.shadowUpdates++;
    }
  }

  /** Antes do desenho principal: guarda a matriz fresca ou desloca a antiga pela translação do foco. */
  private syncShadowMatrix() {
    const sh = this.key.shadow;
    if (!this.key.castShadow) return;
    if (this.baseFresh) {
      this.baseM.copy(sh.matrix);
      this.hasBase = true;
      this.baseFresh = false;
    } else if (this.hasBase) {
      sh.matrix.copy(this.baseM).multiply(this.tmpT.makeTranslation(this.baseC.x - this.curC.x, this.baseC.y - this.curC.y, this.baseC.z - this.curC.z));
    }
  }
}

/* ------------------------------------------------------------------------------------------------
 * Compatibilidade: o explorador de temas antigo (src/theme, trilha A) ainda importa estes nomes.
 * A cena agora lê as variáveis CSS via refreshTheme(); estes valores não são mais usados.
 * ---------------------------------------------------------------------------------------------- */
/** @deprecated use as variáveis CSS --scene-* (refreshTheme). */
export interface SceneTheme {
  clear: string;
  keyColor: string;
  keyInt: number;
  rimColor: string;
  rimInt: number;
  fillColor: string;
  fillInt: number;
  ambient: number;
  particleBlend: 'additive' | 'normal';
  particleGain: number;
}

/** @deprecated */
export const DEFAULT_SCENE: SceneTheme = {
  clear: '#351324',
  keyColor: '#FFEDE3',
  keyInt: 1,
  rimColor: '#FFD3DB',
  rimInt: 1,
  fillColor: '#E88AA6',
  fillInt: 0.4,
  ambient: 0.3,
  particleBlend: 'additive',
  particleGain: 1,
};
