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

/* ------------------------------------------------------------------------------------------------ matéria v5 */

/**
 * Lógica de formação (PLAN-v5 §4). Tudo é função analítica do estado contínuo `s`, então rolar para trás é exatamente
 * o caminho inverso. Em cada vão [i, i+1] (m = s - i):
 *   - o objeto que SAI (A) perde a malha de cima para baixo (frente descendente) e solta as partículas na mesma ordem,
 *     pela normal da superfície, para um fluxo coeso;
 *   - o objeto que ENTRA (B) recebe as partículas de baixo para cima (chegada t = h·0,85 + jitter·0,15) e a malha é
 *     revelada por uma frente ascendente logo atrás das partículas que pousam;
 *   - sem objeto (seção 2 e 9) as partículas esperam num reservatório abaixo da borda inferior da viewport.
 * A altura `h` é a normalizada no eixo vertical de tela (y de mundo) do objeto.
 */
export const BUILD = {
  /** espessura da banda de transição da frente (fração da altura) */
  band: 0.05,
  /** peso da altura e do jitter no tempo de saída/chegada */
  rise: 0.85,
  jitter: 0.15,
  /** duração (em m) do voo: do/para o reservatório e entre dois objetos (o resto da espera é a partícula parada na malha-fantasma) */
  flightRes: 0.22,
  flightObj: 0.28,
} as const;
/** valor da frente com a malha inteira (banda e folga incluídas) */
export const FRONT_FULL = 1 + BUILD.band + 0.01;

export type Win = readonly [number, number];
export interface TransitionPlan {
  /** janela de saída de A (m), se A é um objeto */
  leave: Win;
  /** janela de chegada em B (m), se B é um objeto */
  arrive: Win;
}
/** Janelas por vão i → i+1. Estado 3: chegada a partir de s = 2,4, frente de construção de 2,5 a 3,0 (o platô começa em 3). */
export const PLANS: Record<number, TransitionPlan> = {
  1: { leave: [0.0, 0.42], arrive: [0, 0] },
  2: { leave: [0, 0], arrive: [0.4, 1.0] },
  3: { leave: [0.0, 0.42], arrive: [0.4, 1.0] },
  4: { leave: [0.0, 0.42], arrive: [0.4, 1.0] },
  5: { leave: [0.0, 0.42], arrive: [0.4, 1.0] },
  6: { leave: [0.0, 0.42], arrive: [0.4, 1.0] },
  7: { leave: [0.0, 0.42], arrive: [0.4, 1.0] },
  8: { leave: [0.0, 0.42], arrive: [0, 0] },
  10: { leave: [0, 0], arrive: [0.3, 0.95] },
};
const NO_PLAN: TransitionPlan = { leave: [0, 0], arrive: [0, 0] };

/** Frente de construção (0 … FRONT_FULL) do objeto que CHEGA: sobe linearmente atrás das partículas que pousam. */
export function frontArriving(m: number, win: Win): number {
  const [r0, r1] = win;
  if (r1 <= r0) return FRONT_FULL;
  const c0 = r0 + (r1 - r0) * BUILD.jitter;
  return FRONT_FULL * clamp((m - c0) / (r1 - c0));
}
/** Frente do objeto que SAI: desce de cima para baixo, na ordem em que as partículas se soltam. */
export function frontLeaving(m: number, win: Win): number {
  const [l0, l1] = win;
  if (l1 <= l0) return FRONT_FULL;
  return FRONT_FULL * (1 - clamp((m - l0) / ((l1 - l0) * BUILD.rise)));
}

/** Frente da malha de um objeto cujo estado-casa é `home` (chega no vão home-1, sai no vão home). */
export function frontFor(home: number, s: number): number {
  if (s >= home) return frontLeaving(s - home, (PLANS[home] ?? NO_PLAN).leave);
  return frontArriving(s - (home - 1), (PLANS[home - 1] ?? NO_PLAN).arrive);
}

/** Frente da logo: presente desde o início, sai no vão 1→2, volta (plana) no vão 10→11. */
export function logoFront(s: number): number {
  if (s <= 1) return FRONT_FULL;
  if (s <= 6) return frontFor(1, s);
  return frontFor(11, s);
}

/** Dissolução (0 = sólido, 1 = sumiu) equivalente à frente; só para decisões de visibilidade/compatibilidade. */
export const dissolveFromFront = (f: number) => 1 - clamp(f / FRONT_FULL);
export function dissolveFor(home: number, s: number): number {
  return dissolveFromFront(frontFor(home, s));
}
export function logoDissolve(s: number): number {
  return dissolveFromFront(logoFront(s));
}

/** Aparecimento do acabamento (reflexos) de um objeto em função da frente: 0..1. */
export function finishFor(home: number, s: number): number {
  return smoothstep(0.55, FRONT_FULL, frontFor(home, s));
}

/** Transição em curso: de qual formação para qual, a fração m e o plano. `none` quando origem e destino coincidem. */
export function transitionAt(s: number) {
  const st = clamp(s, 0, STATE_COUNT - 1);
  const i = Math.min(STATE_COUNT - 2, Math.floor(st));
  const from = STATE_FORMATION[i];
  const to = STATE_FORMATION[i + 1];
  return { index: i, m: st - i, from, to, none: from === to, plan: PLANS[i] ?? NO_PLAN };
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
 * Progresso único `p` (0..1) da logo no vão 0→1 (PLAN-v5 §3): volume, perspectiva, luz e posição derivam todos dele,
 * distribuídos por todo o vão. 0 = plana, de frente, sem luz (casa com o SVG); 1 = com volume e luz dramática.
 */
export function logoProgress(s: number): number {
  if (s <= 6) return easeInOutSine(s);
  return 1;
}

/** Volume da logo ao longo da rolagem (0 = plana, 1 = com volume). Volta a 0 ao chegar no estado 11. */
export function logoVolume(s: number): number {
  if (s <= 6) return logoProgress(s);
  return 1 - smoothstep(10.5, 10.95, s);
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
