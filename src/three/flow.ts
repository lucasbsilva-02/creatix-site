/**
 * Fluxo contínuo de partículas (PLAN-v7 §2–4): funções PURAS, sem Three.js. O shader de matter.ts repete estas contas em
 * GLSL (as constantes são injetadas dali), então os testes daqui valem para a matéria desenhada.
 *
 * Modelo. Há uma única população de N partículas. Os 6 objetos formam uma cadeia de "estações":
 *   0 reservatório (abaixo da viewport) → 1..6 objetos → 7 reservatório (as partículas descem e voltam a ele).
 * Cada vão j (da estação j à j+1) tem um parâmetro único g_j ∈ [0, 1], derivado das timelines por objeto do DOM:
 *   g_j = a_j · out_A + (1 − a_j) · in_B,       out_A = pFrag do objeto A, in_B = pForm do objeto B.
 * (a_0 = 0: o primeiro objeto vem do reservatório; no último vão `in_B` é a saída pelo reservatório). A partícula i parte de A
 * em gL_i (de cima para baixo) e chega a B em gR_i (contornos primeiro, depois de baixo para cima), com voo mínimo; a
 * posição é analítica em g, então reverter a rolagem roda o fluxo ao contrário, sem estado.
 */

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Objetos da cadeia, de cima para baixo na página. */
export const CHAIN = ['software', 'ia', 'sites', 'produtos', 'processo', 'modelos'] as const;
export type ChainId = (typeof CHAIN)[number];
export const GAPS = CHAIN.length + 1; // 7
export const STATIONS = CHAIN.length + 2; // 8

/** Constantes do fluxo. */
export const FLOW = {
  /** fração do vão dedicada à saída de A (as partículas se soltam em g ∈ [0, a]) */
  a: 0.4,
  /** voo mínimo (em g) entre a saída e a chegada */
  minFlight: 0.22,
  /** espessura da banda da frente (mesma da matéria v6) e pesos altura/jitter */
  band: 0.05,
  rise: 0.85,
  jitter: 0.15,
  /** partículas "pioneiras" (chegam espalhadas no começo) */
  pioneers: 0.06,
  /** nº de faixas de altura da ordenação espacial das amostras */
  bands: 48,
} as const;
/** valor da frente com a malha inteira */
export const FRONT_FULL = 1 + FLOW.band + 0.01;

/** a_j de cada vão: o vão 0 (reservatório → 1º objeto) não tem fase de saída. */
export const gapA = (j: number) => (j === 0 ? 0 : FLOW.a);

/* ------------------------------------------------------------------------------------------- parâmetro do vão */

export interface ObjProg {
  /** progresso de formação (0..1) e de fragmentação (0..1) vindos da timeline do DOM */
  pForm: number;
  pFrag: number;
}

/** g_j do vão j a partir dos progressos de A (saída) e de B (chegada). */
export function gapParam(j: number, outA: number, inB: number): number {
  const a = gapA(j);
  return clamp(a * clamp(outA) + (1 - a) * clamp(inB));
}

/** Saída da cadeia: depois de 40% da fragmentação do último objeto as partículas descem ao reservatório. */
export const exitProgress = (outLast: number) => clamp((outLast - FLOW.a) / (1 - FLOW.a));

/** Os 7 parâmetros g_0..g_6 a partir das timelines dos 6 objetos (na ordem de CHAIN). */
export function chainParams(objs: readonly ObjProg[]): number[] {
  const g: number[] = [];
  for (let j = 0; j < GAPS; j++) {
    const outA = j === 0 ? 1 : objs[j - 1].pFrag;
    const inB = j < CHAIN.length ? objs[j].pForm : exitProgress(objs[CHAIN.length - 1].pFrag);
    g.push(gapParam(j, outA, inB));
  }
  return g;
}

/** Coordenada da cadeia c = Σ g_j: a parte inteira é o vão em que as partículas estão e a fração é g. */
export const chainCoord = (g: readonly number[]) => g.reduce((s, v) => s + clamp(v), 0);
export function splitCoord(c: number): { j: number; g: number } {
  const j = Math.min(GAPS - 1, Math.max(0, Math.floor(c + 1e-9)));
  return { j, g: clamp(c - j) };
}

/** Progresso efetivo de chegada do objeto k (0..1) e de saída (0..1), derivados dos g dos vãos vizinhos. */
export function objectProgress(k: number, g: readonly number[]) {
  const a = gapA(k);
  const gin = clamp(g[k]);
  const gout = clamp(g[k + 1]);
  return { pIn: clamp((gin - a) / (1 - a)), mOut: clamp(gout / gapA(k + 1)) };
}

/* ------------------------------------------------------------------------------------- agendas por partícula */

/** Instante (em tempo local 0..1) em que a partícula de altura h (0..1) é solta: de cima para baixo. */
export const releaseTime = (h: number, r: number) => (1 - clamp(h) / FRONT_FULL) * FLOW.rise + clamp(r) * FLOW.jitter;
/** gL_i: saída de A em g. */
export const departG = (j: number, h: number, r: number) => gapA(j) * releaseTime(h, r);

/**
 * Instante de chegada (0..1, na escala de pForm de B) da partícula: pioneiras espalhadas no começo; contornos (edge → 1)
 * primeiro, entre 0,10 e 0,44; o resto de baixo para cima, entre 0,30 e 0,86 (a frente de preenchimento a cobre depois).
 * r1..r3 são os aleatórios persistentes da partícula.
 */
export function arrivalTime(edge: number, hB: number, r1: number, r2: number, r3: number): number {
  const contour = clamp(edge);
  const tEdge = 0.1 + 0.34 * r2;
  const tFill = 0.3 + 0.56 * (clamp(hB) * 0.82 + r1 * 0.18);
  const t = tFill + (tEdge - tFill) * contour;
  return r3 < FLOW.pioneers ? 0.02 + 0.2 * (r3 / FLOW.pioneers) : t;
}
/** gR_i: chegada em B, nunca antes de gL + voo mínimo. */
export function arriveG(j: number, gL: number, ta: number, r: number): number {
  const a = gapA(j);
  return Math.min(1, Math.max(gL + FLOW.minFlight * (0.9 + 0.3 * r), a + (1 - a) * ta));
}
/** τ ∈ [0,1] ao longo do voo, com easing que desacelera na chegada. */
export function flightT(g: number, gL: number, gR: number): number {
  return clamp((g - gL) / Math.max(1e-6, gR - gL));
}
export const flowEase = (q: number) => {
  const s = q * q * (3 - 2 * q);
  const o = 1 - Math.pow(1 - q, 3);
  return s + (o - s) * 0.7;
};

/* ------------------------------------------------------------------------------------------ fases da formação */

/**
 * Fases da formação em função de pForm (PLAN-v7 §3), sem bordas rígidas:
 *   chegada 0–0,25 · geometria/contorno 0,15–0,45 · casca 0,30–0,60 · preenchimento 0,50–0,88 · volume 0,72–0,95 · acabamento 0,82–1.
 */
export interface Phases {
  /** alfa da casca de contorno (malha só em fresnel/arestas, baixo alfa) */
  shell: number;
  /** frente ascendente do preenchimento sólido (0 … FRONT_FULL) */
  front: number;
  /** sombras e oclusão (volume) */
  volume: number;
  /** reflexos/env e luz de foco: completos em pForm = 1 */
  finish: number;
}
export const SHELL_MAX = 0.42;
export function phases(p: number): Phases {
  const t = clamp(p);
  return {
    shell: SHELL_MAX * smooth(0.28, 0.52, t),
    front: FRONT_FULL * clamp((t - 0.5) / 0.38),
    volume: smooth(0.72, 0.95, t),
    finish: smooth(0.82, 1, t),
  };
}

/** Frente do objeto que SAI: desce de cima para baixo (m = g_saída / a, 0..1). */
export function leavingFront(m: number): number {
  return FRONT_FULL * (1 - clamp(m / FLOW.rise));
}

/** Frente e casca de um objeto no quadro: chegando (pIn) ou saindo (mOut > 0). */
export function objectLook(pIn: number, mOut: number): { front: number; shell: number; volume: number; finish: number; leaving: boolean } {
  if (mOut > 0) return { front: leavingFront(mOut), shell: 0, volume: 1 - smooth(0, 0.6, mOut), finish: 1 - smooth(0, 0.45, mOut), leaving: true };
  const ph = phases(pIn);
  return { front: ph.front, shell: ph.shell, volume: ph.volume, finish: ph.finish, leaving: false };
}

/* ------------------------------------------------------------------------------------------- hover e clique */

/** Hover localizado (PLAN-v7 §4): raio, amplitude e tempos. Distâncias em fração do raio R do objeto. */
export const HOVER_V7 = {
  radius: 0.14,
  amp: 0.04,
  /** fração das partículas locais que se levantam (poucas) e altura delas (fração de R) */
  share: 0.38,
  lift: 0.05,
  /** sobe em ~0,16 s e volta em ~0,6 s */
  up: 0.16,
  down: 0.6,
  /** seguimento do cursor (λ por segundo) */
  follow: 16,
  /** movimento reduzido: reação mínima */
  reduced: 0,
} as const;

/** Intensidade do hover: sobe/desce linearmente no tempo com suavização; função pura do passo. */
export function stepHover(s: number, want: boolean, dt: number): number {
  const v = want ? s + dt / HOVER_V7.up : s - dt / HOVER_V7.down;
  return clamp(v);
}
export const hoverEase = (s: number) => s * s * (3 - 2 * s);

/** Clique = fragmentação completa (PLAN-v7 §4). Tempos em segundos. */
export const CLICK = { up: 0.55, hold: 1.1, down: 1.3, fast: 0.25 } as const;
export type ClickPhase = 'idle' | 'fragmenting' | 'holding' | 'rebuilding';
export interface ClickState {
  phase: ClickPhase;
  /** tempo na fase atual */
  t: number;
  /** força 0..1 (a que o shader recebe) */
  S: number;
  /** progresso da força ao recolher rápido (objeto deixou de estar inteiro) */
  collapse: number;
}
export const clickIdle = (): ClickState => ({ phase: 'idle', t: 0, S: 0, collapse: 0 });
const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp(t), 3);
const easeInOutCubic = (t: number) => { const u = clamp(t); return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; };

/** Um clique só inicia a fragmentação com a máquina ociosa e o objeto inteiro; em qualquer outro caso é ignorado (nunca reinicia). */
export function clickStart(st: ClickState, formed: boolean, enabled = true): ClickState {
  if (st.phase !== 'idle' || !formed || !enabled) return st;
  return { phase: 'fragmenting', t: 0, S: 0, collapse: 0 };
}
/** Avança a máquina. `formed` = objeto inteiro e parado; se deixar de estar, a força recolhe em CLICK.fast (sem reiniciar). */
export function clickStep(st: ClickState, dt: number, formed: boolean): ClickState {
  if (st.phase === 'idle') return st;
  if (!formed) {
    const S0 = st.collapse > 0 ? st.S : st.S;
    const t = st.t + dt;
    const S = Math.max(0, S0 - dt / CLICK.fast);
    if (S <= 0.0005) return clickIdle();
    return { phase: 'rebuilding', t, S, collapse: 1 };
  }
  let { phase, t } = st;
  t += dt;
  if (st.collapse > 0) {
    // voltou a ficar inteiro durante o recolhimento: segue recolhendo até zerar
    const S = Math.max(0, st.S - dt / CLICK.fast);
    return S <= 0.0005 ? clickIdle() : { phase: 'rebuilding', t, S, collapse: 1 };
  }
  if (phase === 'fragmenting' && t >= CLICK.up) { t -= CLICK.up; phase = 'holding'; }
  if (phase === 'holding' && t >= CLICK.hold) { t -= CLICK.hold; phase = 'rebuilding'; }
  if (phase === 'rebuilding' && t >= CLICK.down) return clickIdle();
  const S = phase === 'fragmenting' ? easeOutCubic(t / CLICK.up) : phase === 'holding' ? 1 : 1 - easeInOutCubic(t / CLICK.down);
  return { phase, t, S, collapse: 0 };
}
/** O clique está ocupando o objeto (hover desligado, novos cliques ignorados)? */
export const clickBusy = (st: ClickState) => st.phase !== 'idle';

/** Elipse projetada do casco (px) para o alvo estável do clique, com folga. */
export function insideEllipse(px: number, py: number, e: { cx: number; cy: number; rx: number; ry: number }): boolean {
  const dx = (px - e.cx) / Math.max(1, e.rx), dy = (py - e.cy) / Math.max(1, e.ry);
  return dx * dx + dy * dy <= 1;
}
