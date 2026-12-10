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
      return p.state + (q.state - p.state) * smoothstep(0.12, 0.88, f);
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

/** Estados em que a poeira se acomoda (nuvem larga) em vez de sumir. */
const CLOUD_STATES = [2, 9];
/** Intervalos [i, i+1] em que há troca de objeto, portanto poeira como matéria de transição. */
const DUST_INTERVALS = [1, 2, 3, 4, 5, 6, 7, 8, 10];
export const DUST_PEAK = 0.85;
export const DUST_CLOUD = 0.4;

/**
 * Opacidade da poeira: pico no meio das transições entre objetos, nuvem visível ao redor dos estados 2 e 9,
 * e ~0 nos platôs (1, 3–8, 11), onde o objeto sólido fica sozinho.
 */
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

/**
 * Dissolução (0 = sólido, 1 = sumiu) de um objeto cujo estado-casa é `home`: some na transição seguinte e
 * aparece na anterior; a troca acontece na parte central do vão, sem sobreposição longa.
 */
export function dissolveFor(home: number, s: number): number {
  if (s >= home) return smoothstep(home + 0.1, home + 0.55, s);
  return 1 - smoothstep(home - 0.8, home - 0.35, s);
}

/** Dissolução da logo, que mora nos estados 0, 1 e 11. */
export function logoDissolve(s: number): number {
  if (s <= 1) return 0;
  if (s <= 6) return dissolveFor(1, s);
  return dissolveFor(11, s);
}

/**
 * Parâmetros da logo ao longo da rolagem: 0 = plana, de frente, sem luz (casa com o SVG);
 * 1 = com volume e luz dramática.
 */
export function logoVolume(s: number): number {
  if (s <= 6) return smoothstep(0.08, 0.6, s);
  return 1 - smoothstep(10.5, 10.95, s);
}
