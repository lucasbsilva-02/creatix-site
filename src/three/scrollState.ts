export const STATE_COUNT = 12; // 0 início … 11 contato

export interface Anchor {
  state: number;
  scroll: number;
}

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/**
 * Estado narrativo contínuo a partir do scroll. Entre duas âncoras a fração é suavizada com um platô,
 * então cada seção mantém a composição enquanto é lida e a transformação acontece no vão entre seções.
 * Totalmente reversível.
 */
export function stateFromScroll(scroll: number, anchors: Anchor[]): number {
  if (!anchors.length) return 0;
  const a = [...anchors].sort((p, q) => p.scroll - q.scroll);
  if (scroll <= a[0].scroll) return a[0].state;
  for (let i = 0; i < a.length - 1; i++) {
    const p = a[i], q = a[i + 1];
    if (scroll <= q.scroll) {
      const span = q.scroll - p.scroll;
      const f = span <= 0 ? 1 : (scroll - p.scroll) / span;
      // 0→1: o vão inteiro pertence à logo (PLAN-v5 §3): progresso linear no scroll, o easing fica em logoProgress()
      if (p.state === 0 && q.state === 1) return p.state + (q.state - p.state) * f;
      return p.state + (q.state - p.state) * smoothstep(0.08, 0.92, f);
    }
  }
  return a[a.length - 1].state;
}

/** Objeto sólido (ou a logo) que mora em cada estado; null = só poeira / nada. */
export type ObjectId = 'logo' | 'software' | 'ia' | 'sites' | 'produtos' | 'processo' | 'modelos';
export const STATE_OBJECT: (ObjectId | null)[] = [
  'logo', // 0
  'logo', // 1
  null, // 2 poeira
  'software', // 3
  'ia', // 4
  'sites', // 5
  'produtos', // 6
  'processo', // 7
  'modelos', // 8
  null, // 9 poeira
  null, // 10 faixa das dúvidas
  'logo', // 11
];

/** Formação-alvo da poeira em cada estado. */
export type FormationId = 'logo' | 'software' | 'ia' | 'sites' | 'produtos' | 'processo' | 'modelos' | 'cloud' | 'vortex';
export const FORMATIONS: FormationId[] = ['logo', 'software', 'ia', 'sites', 'produtos', 'processo', 'modelos', 'cloud', 'vortex'];
export const STATE_FORMATION: FormationId[] = [
  'logo', 'logo', 'cloud', 'software', 'ia', 'sites', 'produtos', 'processo', 'modelos', 'cloud', 'cloud', 'logo',
];

/** v5: sem nuvem nos estados 2 e 9 (o statement fica limpo) e sem véu nas transições: a matéria carrega a história. */
const CLOUD_STATES: number[] = [];
/** Intervalos [i, i+1] com poeira (nenhum na v5: o fluxo coeso de matter.ts substitui o véu). */
const DUST_INTERVALS: number[] = [];
export const DUST_PEAK = 0;
export const DUST_CLOUD = 0;

/** Opacidade da poeira: sempre 0 na v5 (mantida só para compatibilidade com o desenho da cena). */
export function dustAlpha(s: number): number {
  let a = 0;
  for (const i of DUST_INTERVALS) {
    const t = clamp(s - i);
    if (s >= i && s <= i + 1) a = Math.max(a, DUST_PEAK * Math.pow(Math.sin(Math.PI * t), 1.2));
  }
  for (const c of CLOUD_STATES) a = Math.max(a, DUST_CLOUD * (1 - smoothstep(0.12, 0.6, Math.abs(s - c))));
  return a;
}

/** Par de formações e mistura da poeira para o estado contínuo s. */
export function dustPair(s: number) {
  const st = clamp(s, 0, STATE_COUNT - 1);
  const i = Math.min(STATE_COUNT - 2, Math.floor(st));
  return { from: STATE_FORMATION[i], to: STATE_FORMATION[i + 1], mix: st - i };
}

/* ------------------------------------------------------------------------------------------------ matéria v6 */

/**
 * Matéria v6 (PLAN-v6 §2–3). Cada objeto tem a sua timeline, função pura dos retângulos reais do DOM (palco, título,
 * seção) no quadro atual: `pForm` (0 → 1 quando o título chega à linha de leitura), permanência e `pFrag` (0 → 1 na
 * saída). Nada de mola nem atraso: rolar para trás é exatamente o caminho inverso.
 *
 * A altura `h` das frentes é a normalizada no eixo vertical de tela (y de mundo) do objeto. Formação: as partículas
 * chegam de baixo para cima (t = h·0,85 + jitter·0,15) e a malha é revelada por uma frente ascendente logo atrás;
 * fragmentação: a frente desce e solta as partículas na mesma ordem.
 */
export const BUILD = {
  /** espessura da banda de transição da frente (fração da altura) */
  band: 0.05,
  /** peso da altura e do jitter no tempo de saída/chegada */
  rise: 0.85,
  jitter: 0.15,
  /** duração (na escala de tempo da matéria) do voo de uma partícula, de/para a superfície */
  flight: 0.34,
} as const;
/** valor da frente com a malha inteira (banda e folga incluídas) */
export const FRONT_FULL = 1 + BUILD.band + 0.01;
/** a escala de tempo da matéria estende [0,1] em 1 + FLIGHT_PAD para o último voo terminar em pForm = 1 / pFrag = 1 */
export const FLIGHT_PAD = BUILD.flight * 1.1;

export type Win = readonly [number, number];
const FULL_WIN: Win = [0, 1];

/** Frente de construção (0 … FRONT_FULL) do objeto que CHEGA: sobe linearmente atrás das partículas que pousam. */
export function frontArriving(m: number, win: Win = FULL_WIN): number {
  const [r0, r1] = win;
  if (r1 <= r0) return FRONT_FULL;
  const c0 = r0 + (r1 - r0) * BUILD.jitter;
  return FRONT_FULL * clamp((m - c0) / (r1 - c0));
}
/** Frente do objeto que SAI: desce de cima para baixo, na ordem em que as partículas se soltam. */
export function frontLeaving(m: number, win: Win = FULL_WIN): number {
  const [l0, l1] = win;
  if (l1 <= l0) return FRONT_FULL;
  return FRONT_FULL * (1 - clamp((m - l0) / ((l1 - l0) * BUILD.rise)));
}

/** Tempo da matéria na formação (−FLIGHT_PAD … 1) e na fragmentação (0 … 1 + FLIGHT_PAD) em função dos progressos. */
export const formTime = (pForm: number) => -FLIGHT_PAD + (1 + FLIGHT_PAD) * clamp(pForm);
export const fragTime = (pFrag: number) => (1 + FLIGHT_PAD) * clamp(pFrag);

/**
 * Frente da malha de um objeto: sobe com pForm (chega a FRONT_FULL exatamente em pForm = 1) e desce com pFrag.
 * Inteira (FRONT_FULL) em todo o intervalo formado.
 */
export function objectFront(pForm: number, pFrag: number): number {
  if (pFrag > 0) return frontLeaving(fragTime(pFrag));
  return frontArriving(formTime(pForm));
}
/** Aparecimento do acabamento (reflexos) de um objeto em função da frente: 0..1. Completo em pForm = 1. */
export const finishFromFront = (front: number) => smoothstep(0.55, FRONT_FULL, front);

/** Frente da logo: sempre inteira fora da abertura (v6: a logo não fragmenta). */
export const logoFront = (_s?: number) => FRONT_FULL;

/* ---------------------------------------------------------------------------------------- timelines por objeto */

/** Constantes das timelines (frações da altura da viewport), por breakpoint. Único lugar para ajustar o ritmo. */
export interface Timeline {
  /** o topo do palco cruza `enter`·vh: começa a formar */
  enter: number;
  /** linha de leitura: o topo do título chega aqui com o objeto formado */
  read: number;
  /** distância mínima de rolagem (vh) da formação */
  floorForm: number;
  /** permanência mínima (vh) com o objeto inteiro e parado */
  hold: number;
  /** saída pelo centro do palco: de `exit0`·vh a `exit1`·vh */
  exit0: number;
  exit1: number;
  /** saída pela base da seção (cobre o sticky): de `secB0`·vh a `secB1`·vh */
  secB0: number;
  secB1: number;
}
export const MOBILE_MAX_WIDTH = 700;
export const TIMELINE: { desktop: Timeline; mobile: Timeline } = {
  // v7 (PLAN-v7 §3): janela de formação ≈ 2× a da v6 (desktop ≈ 0,9–1,0 vh de rolagem, mobile ≈ 0,8 vh). Começa com o palco
  // ainda abaixo da viewport (as partículas já descem pela tela vindas do objeto anterior) e termina, como antes, quando o
  // título chega à linha de leitura. v6: enter 0,95 / piso 0,35 (≈ 0,5 vh no desktop, ≈ 0,66 vh no mobile).
  desktop: { enter: 1.4, read: 0.4, floorForm: 0.9, hold: 0.2, exit0: 0.3, exit1: 0.06, secB0: 0.8, secB1: 0.4 },
  mobile: { enter: 1.1, read: 0.55, floorForm: 0.8, hold: 0.15, exit0: 0.3, exit1: 0.06, secB0: 0.8, secB1: 0.4 },
};
export const timelineFor = (viewportWidth: number): Timeline => (viewportWidth < MOBILE_MAX_WIDTH ? TIMELINE.mobile : TIMELINE.desktop);

/** Retângulos reais do DOM (px de viewport, y para baixo) no quadro atual. */
export interface TimelineRects {
  vh: number;
  stageTop: number;
  stageH: number;
  titleTop: number;
  sectionBottom: number;
  /** o título e o palco ficam fixos (seção sticky): a trava de permanência não se aplica */
  pinned?: boolean;
}
export interface TimelineOut {
  pForm: number;
  pFrag: number;
  /** distância (px de rolagem) que falta para o título chegar à linha de leitura (negativa depois) */
  d: number;
  /** distância equivalente ao início da formação (já com o piso) */
  d0: number;
  /** linha de leitura efetiva (fração de vh): sobe para objetos empilhados acima do título */
  read: number;
}

export function objectTimeline(r: TimelineRects, t: Timeline): TimelineOut {
  const vh = r.vh;
  const cy = r.stageTop + r.stageH / 2;
  // objeto empilhado acima do título (mobile, produtos): a leitura só se completa com o objeto fora da zona de saída,
  // então a linha de leitura desce até deixar o centro do palco em `exit0 + hold` (limitada a 0,7 vh)
  const stacked = r.titleTop > cy;
  const read = stacked ? Math.min(0.7, Math.max(t.read, t.exit0 + t.hold + (r.titleTop - cy) / vh)) : t.read;
  const d = r.titleTop - read * vh;
  // início: o palco cruza `enter`; o piso de 0,35 vh vence (pode antecipar o início, só com o palco ainda fora da tela)
  const d0 = Math.max(t.enter * vh + (r.titleTop - r.stageTop) - read * vh, t.floorForm * vh);
  const pForm = clamp(1 - d / d0);
  const pStage = clamp((t.exit0 * vh - cy) / ((t.exit0 - t.exit1) * vh));
  const pSec = clamp((t.secB0 * vh - r.sectionBottom) / ((t.secB0 - t.secB1) * vh));
  let pFrag = Math.max(pStage, pSec);
  // nunca antes do fim da formação + permanência (rampa curta para não haver salto)
  if (!r.pinned) pFrag = Math.min(pFrag, clamp((-d - t.hold * vh) / (0.12 * vh)));
  if (pForm < 1) pFrag = 0;
  return { pForm, pFrag, d, d0, read };
}

/**
 * Progresso linear 0..1 da logo (rolagem 0 → o título da seção 1 chega à linha de leitura). `titleTop` é o topo atual
 * do título da seção 1 na viewport e `scrollY` a rolagem; o comprimento total independe da posição atual.
 */
export function logoScrollProgress(scrollY: number, titleTop: number, vh: number, t: Timeline): number {
  const total = Math.max(0.35 * vh, titleTop + scrollY - t.read * vh);
  return clamp(scrollY / total);
}

/* ------------------------------------------------------------------------------------------------ mola */

export interface Spring {
  x: number;
  v: number;
}

/**
 * Mola criticamente amortecida (solução exata, estável para qualquer dt). Meia-vida ≈ 0,18 s; em saltos
 * grandes de âncora (> 1,5 estados) a frequência sobe (até 3×) para não arrastar.
 */
export function stepSpring(sp: Spring, target: number, dt: number, halfLife = 0.18): Spring {
  const d = Math.abs(target - sp.x);
  const boost = 1 + clamp((d - 1.5) / 2.5, 0, 1) * 2;
  const w = (1.6783 / halfLife) * boost;
  const c1 = sp.x - target;
  const c2 = sp.v + w * c1;
  const e = Math.exp(-w * dt);
  sp.x = target + (c1 + c2 * dt) * e;
  sp.v = (c2 - w * (c1 + c2 * dt)) * e;
  if (Math.abs(sp.x - target) < 0.0008 && Math.abs(sp.v) < 0.002) {
    sp.x = target;
    sp.v = 0;
  }
  return sp;
}

/** easeInOutSine */
export const easeInOutSine = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t));

/**
 * Progresso único `p` (0..1) da logo entre a rolagem 0 e o título da seção 1 na linha de leitura (PLAN-v6 §4): volume, perspectiva, luz e posição derivam todos dele,
 * distribuídos por todo o vão. 0 = plana, de frente, sem luz (casa com o SVG); 1 = com volume e luz dramática.
 */
export function logoProgress(u: number): number {
  return easeInOutSine(u);
}

/** Volume da logo (0 = plana, 1 = com volume) em função do progresso linear u da rolagem 0 → seção 1. */
export function logoVolume(u: number): number {
  return logoProgress(u);
}

/** Bezier cúbica 2D (posição da logo entre o centro do hero e o palco 1). */
export function bezier2(p0: { x: number; y: number }, p1: { x: number; y: number }, p2: { x: number; y: number }, p3: { x: number; y: number }, t: number) {
  const u = 1 - t;
  const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return { x: a * p0.x + b * p1.x + c * p2.x + d * p3.x, y: a * p0.y + b * p1.y + c * p2.y + d * p3.y };
}

/**
 * Trajetória da logo do centro do hero (a) ao palco 1 (b): sai na vertical, como a página, e entra no encaixe na
 * horizontal, sem linha reta. Os pontos de controle são relativos ao vão (robusto à distância entre as âncoras).
 */
export function logoPath(a: { x: number; y: number }, b: { x: number; y: number }, p: number) {
  const dx = b.x - a.x, dy = b.y - a.y;
  return bezier2(a, { x: a.x + dx * 0.04, y: a.y + dy * 0.5 }, { x: b.x - dx * 0.5, y: b.y - dy * 0.1 }, b, p);
}
