/**
 * Trajetória da serpente da abertura v5 (PLAN-v5 §2). Funções puras (sem THREE, sem DOM), testáveis em node.
 *
 * Tudo é analítico no tempo: a partícula i está no parâmetro de arco σ_i(t) = S0(t − δ_i) do spline, onde S0 é
 * um perfil monotônico (nunca decresce) e δ_i é o atraso da partícula (a cabeça leva δ = 0, a cauda o maior).
 * A posição sai de σ por consulta em tabela; não há integração de velocidade nem ruído que possa inverter o fluxo.
 */

export interface Pt { x: number; y: number }

export interface PathSample { x: number; y: number; tx: number; ty: number }

/** Pontos de controle do spline em coordenadas normalizadas da viewport (0..1). */
export const SNAKE_CONTROLS: readonly Pt[] = [
  { x: 0.2, y: 0.3 },
  { x: 0.3, y: 0.22 }, // reunião (≈ 25% do topo, levemente à esquerda)
  { x: 0.46, y: 0.12 },
  { x: 0.68, y: 0.12 },
  { x: 0.87, y: 0.25 },
  { x: 0.94, y: 0.48 }, // lateral direita
  { x: 0.85, y: 0.73 },
  { x: 0.66, y: 0.84 },
  { x: 0.52, y: 0.68 }, // curva ampla até o centro
  { x: 0.5, y: 0.5 },
];

/** Catmull-Rom uniforme por trechos, reamostrado em comprimento de arco. */
export class SnakePath {
  readonly n: number;
  readonly xs: Float32Array;
  readonly ys: Float32Array;
  readonly length: number;

  constructor(ctrl: readonly Pt[], n = 480) {
    this.n = n;
    const raw: Pt[] = [];
    const P = (i: number) => ctrl[Math.min(ctrl.length - 1, Math.max(0, i))];
    const seg = ctrl.length - 1;
    const per = 64;
    for (let s = 0; s < seg; s++) {
      for (let k = 0; k < per; k++) {
        const u = k / per, u2 = u * u, u3 = u2 * u;
        const p0 = P(s - 1), p1 = P(s), p2 = P(s + 1), p3 = P(s + 2);
        const f = (a: number, b: number, c: number, d: number) =>
          0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u2 + (-a + 3 * b - 3 * c + d) * u3);
        raw.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) });
      }
    }
    raw.push({ ...ctrl[ctrl.length - 1] });
    const cum = new Float64Array(raw.length);
    for (let i = 1; i < raw.length; i++) cum[i] = cum[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y);
    this.length = cum[raw.length - 1];
    this.xs = new Float32Array(n);
    this.ys = new Float32Array(n);
    let j = 0;
    for (let k = 0; k < n; k++) {
      const d = (k / (n - 1)) * this.length;
      while (j < raw.length - 2 && cum[j + 1] < d) j++;
      const seglen = cum[j + 1] - cum[j];
      const f = seglen > 0 ? (d - cum[j]) / seglen : 0;
      this.xs[k] = raw[j].x + (raw[j + 1].x - raw[j].x) * f;
      this.ys[k] = raw[j].y + (raw[j + 1].y - raw[j].y) * f;
    }
  }

  /** Posição e tangente unitária em σ ∈ [0,1] (as unidades são as normalizadas; o chamador escala). */
  at(sigma: number, out: PathSample) {
    const f = Math.min(1, Math.max(0, sigma)) * (this.n - 1);
    const i = Math.min(this.n - 2, Math.floor(f));
    const r = f - i;
    out.x = this.xs[i] + (this.xs[i + 1] - this.xs[i]) * r;
    out.y = this.ys[i] + (this.ys[i + 1] - this.ys[i]) * r;
    const j0 = Math.max(0, i - 1), j1 = Math.min(this.n - 1, i + 2);
    let dx = this.xs[j1] - this.xs[j0], dy = this.ys[j1] - this.ys[j0];
    const l = Math.hypot(dx, dy) || 1;
    dx /= l; dy /= l;
    out.tx = dx; out.ty = dy;
  }
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Parâmetros da linha do tempo das partículas (segundos). */
export const FLOW = {
  /** a cabeça (δ = 0) chega ao fim do spline em Tf; a última partícula (δ = Δ) em Tf + Δ */
  tf: 3.8,
  spread: 2.0,
  /** nascimento: distribuído em [birthStart, birthStart + birthSpan] */
  birthStart: 0.1,
  birthSpan: 1.5,
  /** σ a partir do qual a partícula começa a se acomodar na amostra do lockup */
  landFrom: 0.8,
};

/**
 * Perfil de velocidade (por τ): arrasto lento (a espiral se constrói), aceleração, cruzeiro, desaceleração
 * até zero na chegada. S0 é a integral normalizada: monotônica, S0(−Δ) = 0, S0(Tf) = 1.
 */
function speedShape(tau: number) {
  return (0.06 + smooth(0.9, 2.1, tau)) * (1 - smooth(2.4, FLOW.tf, tau));
}

const TAU_MIN = -FLOW.spread - 0.05;
const S0_N = 1024;
const S0_TAB = (() => {
  const tab = new Float64Array(S0_N + 1);
  const span = FLOW.tf - TAU_MIN;
  for (let i = 1; i <= S0_N; i++) {
    const a = TAU_MIN + ((i - 1) / S0_N) * span, b = TAU_MIN + (i / S0_N) * span;
    tab[i] = tab[i - 1] + 0.5 * (speedShape(a) + speedShape(b)) * (b - a);
  }
  const tot = tab[S0_N];
  for (let i = 0; i <= S0_N; i++) tab[i] /= tot;
  return Float32Array.from(tab);
})();

/** Posição normalizada (0..1) da partícula de idade τ = t − δ. Monotônica em τ. */
export function s0(tau: number): number {
  if (tau <= TAU_MIN) return 0;
  if (tau >= FLOW.tf) return 1;
  const f = ((tau - TAU_MIN) / (FLOW.tf - TAU_MIN)) * S0_N;
  const i = Math.min(S0_N - 1, Math.floor(f));
  return S0_TAB[i] + (S0_TAB[i + 1] - S0_TAB[i]) * (f - i);
}

/** Inverso de s0 (bisseção): idade em que a partícula chega ao parâmetro σ. */
export function s0Inv(sigma: number): number {
  let lo = TAU_MIN, hi = FLOW.tf;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (s0(mid) < sigma) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Raio da hélice em fração de min(W,H): grande na reunião, aperta ao longo do trajeto. */
export function helixRadius(sigma: number): number {
  return 0.1 - 0.082 * smooth(0.04, 0.95, sigma);
}

/** Passo (fração de min(W,H) por volta): curto na reunião (voltas visíveis), longo no cruzeiro. */
function pitch(sigma: number): number {
  return 0.13 + 0.38 * smooth(0, 0.7, sigma);
}

const TH_N = 512;
/** Fase cumulativa θ(σ) = ∫ 2π · L / pitch dσ, com L em unidades de min(W,H) (comprimento do caminho). */
export function buildPhaseTable(pathLenInMinDim: number): Float32Array {
  const tab = new Float32Array(TH_N + 1);
  for (let i = 1; i <= TH_N; i++) {
    const s = (i - 0.5) / TH_N;
    tab[i] = tab[i - 1] + ((2 * Math.PI * pathLenInMinDim) / pitch(s)) / TH_N;
  }
  return tab;
}
export function phaseAt(tab: Float32Array, sigma: number): number {
  const f = clamp01(sigma) * TH_N;
  const i = Math.min(TH_N - 1, Math.floor(f));
  return tab[i] + (tab[i + 1] - tab[i]) * (f - i);
}

/** Tempo (relógio da abertura) em que a fração `frac` das partículas (por ordem de pouso) já chegou perto do fim. */
export function landingTime(frac: number, sigma = 0.9): number {
  return FLOW.spread * frac + s0Inv(sigma);
}
/** Tempo em que a última partícula termina de pousar. */
export function landingEnd(): number {
  return FLOW.spread + FLOW.tf;
}
