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
  /** 0 = sem sombras; senão resolução do mapa */
  shadowSize: number;
}

/**
 * Luzes compartilhadas por todos os objetos: key (sombra), rim por trás, fill quente de baixo à direita
 * e hemisfério baixo. Todas em tons quentes/rosados (nunca azul). Sem plano de chão.
 */
export class LightRig {
  readonly group = new THREE.Group();
  readonly key = new THREE.SpotLight(0xffffff, 2.6, 0, 0.3, 0.7, 0);
  readonly rim = new THREE.DirectionalLight(0xffffff, 1.7);
  readonly fill = new THREE.DirectionalLight(0xffffff, 0.4);
  readonly hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 0.12);
  private keyDir = new THREE.Vector3();

  constructor(opts: RigOptions) {
    this.group.add(this.key, this.key.target, this.rim, this.rim.target, this.fill, this.fill.target, this.hemi);
    if (opts.shadowSize > 0) {
      this.key.castShadow = true;
      this.key.shadow.mapSize.set(opts.shadowSize, opts.shadowSize);
      this.key.shadow.radius = 2.5;
    }
  }

  setColors(c: SceneColors) {
    this.key.color.copy(c.key);
    this.rim.color.copy(c.rim);
    this.fill.color.copy(c.fill);
    this.hemi.color.copy(c.fill).lerp(c.key, 0.35);
    this.hemi.groundColor.copy(c.object2).multiplyScalar(0.35);
    // esquema claro: o fundo reflete mais luz, então a luz ambiente sobe um pouco e o rim desce
    const light = c.scheme === 'light';
    this.hemi.intensity = light ? 0.24 : 0.12;
    this.rim.intensity = light ? 1.2 : 1.7;
  }

  /**
   * Posiciona as luzes em torno de um objeto (centro `c`, raio `r`).
   * `az` desloca a key lateralmente (rad); a elevação é de ~35°. `drama` (0–1) fecha o cone da key:
   * 1 = poça de luz com queda forte (logo em volume), 0 = luz larga e uniforme (objetos sólidos).
   */
  aim(c: THREE.Vector3, r: number, az: number, drama = 0.5) {
    const el = (35 * Math.PI) / 180;
    const a = -0.62 + az; // luz vinda de cima à esquerda, na frente
    this.keyDir.set(Math.sin(a) * Math.cos(el), Math.sin(el), Math.cos(a) * Math.cos(el));
    const dist = r * 6;
    this.key.position.copy(c).addScaledVector(this.keyDir, dist);
    // o eixo do cone aponta um pouco acima/à esquerda do centro: a queda de luz atravessa o objeto
    this.key.target.position.set(c.x - r * 0.28 * drama, c.y + r * 0.2 * drama, c.z);
    this.key.angle = Math.atan((r * (1.55 - 0.38 * drama)) / dist);
    this.key.penumbra = 0.55 + 0.4 * drama;
    // rim: atrás e à direita, estreito e forte
    this.rim.position.set(c.x + r * 4.2, c.y + r * 1.6, c.z - r * 5);
    this.rim.target.position.copy(c);
    // fill: à frente, à direita e abaixo
    this.fill.position.set(c.x + r * 3.2, c.y - r * 2.6, c.z + r * 4.5);
    this.fill.target.position.copy(c);
    const sh = this.key.shadow.camera;
    sh.near = dist - r * 2.2;
    sh.far = dist + r * 2.6;
    sh.updateProjectionMatrix();
    this.key.shadow.bias = -0.0003;
    this.key.shadow.normalBias = r * 0.01;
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
