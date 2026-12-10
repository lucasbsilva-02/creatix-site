/**
 * Ponte entre a página (DOM) e a cena 3D (Three.js, carregada sob demanda).
 * Dono: a trilha da cena. A página só chama initScene() e os métodos do objeto retornado.
 *
 * Contratos com o DOM (ver docs/PLAN-v3.md):
 *  - section[data-state="N"]            estados narrativos 0–11
 *  - [data-stage="N"]                   caixa (invisível) onde o objeto do estado N deve caber
 *  - html.intro / html.intro-out         fases da abertura (a página esconde a UI via CSS)
 *  - html[data-logo="dom"|"webgl"]        quem desenha o símbolo nos momentos planos
 *  - html.lockup-reveal                 dispara a revelação do wordmark (CSS)
 *  - evento 'creatix:themechange'       a cena relê as variáveis CSS do tema
 */
import { stateFromScroll, type Anchor } from './three/scrollState';
import type { Experience, Tier } from './three/Experience';

const root = document.documentElement;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = <T extends Element = HTMLElement>(sel: string, el: ParentNode = document) => el.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(sel: string, el: ParentNode = document) => [...el.querySelectorAll<T>(sel)];

let experience: Experience | null = null;
let onIntroEndCb: () => void = () => {};

/* ------------------------------------------------------------------ scroll → estado */

const stateSections = $$<HTMLElement>('section[data-state]');
let anchors: Anchor[] = [];

function measureAnchors() {
  const vh = window.innerHeight;
  const max = Math.max(0, document.documentElement.scrollHeight - vh);
  const list: Anchor[] = [];
  for (const el of stateSections) {
    const state = Number(el.dataset.state);
    const top = el.getBoundingClientRect().top + window.scrollY;
    const h = el.offsetHeight;
    if (state === 0) {
      list.push({ state, scroll: 0 });
      continue;
    }
    // A section "owns" the scene from the moment it fills the viewport until it starts to leave.
    const enter = top - Math.max(0, vh - h) / 2;
    list.push({ state, scroll: Math.min(max, Math.max(0, enter)) });
    if (h > vh * 1.15) list.push({ state, scroll: Math.min(max, top + h - vh * 1.05) });
  }
  anchors = list;
}

/* ------------------------------------------------------------------ 3D */

function detectTier(): Tier {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const small = Math.min(window.innerWidth, window.innerHeight) < 600 || window.innerWidth < 760;
  const weak = (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4;
  if (weak && (coarse || small)) return 'low';
  if (coarse || small) return 'mobile';
  return weak ? 'low' : 'high';
}

function supportsWebGL2(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!c.getContext('webgl2');
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ intro */

let introEnded = false;
let sceneStarted = false;

/** intro → intro-out (900 ms: cabeçalho e título do hero entram) → nada. */
function endIntro() {
  if (introEnded) return;
  introEnded = true;
  window.removeEventListener('wheel', onIntroInput);
  window.removeEventListener('touchstart', onIntroInput);
  window.removeEventListener('keydown', onIntroInput);
  root.classList.add('intro-out');
  root.classList.remove('intro');
  window.setTimeout(() => root.classList.remove('intro-out'), 900);
  onIntroEndCb();
}

function onIntroInput() {
  experience?.skipIntro();
}

async function startScene() {
  const canvas = $<HTMLCanvasElement>('#scene');
  if (!canvas || !supportsWebGL2()) {
    root.classList.add('no-webgl');
    endIntro();
    return;
  }
  try {
    const { Experience } = await import('./three/Experience');
    experience = new Experience(canvas, {
      tier: detectTier(),
      reducedMotion,
      // se a interface já foi liberada (WebGL lento), a logo aparece pronta, sem refazer a intro
      skipIntro: introEnded,
      onIntroDone: () => (reducedMotion ? window.setTimeout(endIntro, 600) : endIntro()),
    });
    measureAnchors();
    experience.setState(stateFromScroll(window.scrollY, anchors));
    experience.setHighlight(highlight);
    experience.start();
    sceneStarted = true;
    root.classList.add('webgl-ready');
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      experience?.stop();
      root.classList.remove('webgl-ready');
      root.classList.add('no-webgl');
      endIntro();
    });
  } catch (err) {
    console.warn('[creatix] 3D desativado:', err);
    root.classList.add('no-webgl');
    endIntro();
  }
}

export interface SceneBridge {
  /** chamar a cada frame de scroll (já agrupado em rAF pela página) */
  update(scrollY: number): void;
  /** etapa ativa do processo (-1 = nenhuma) */
  setHighlight(step: number): void;
  /** recalcular âncoras (resize / mudança de layout) */
  measure(): void;
  getExperience(): Experience | null;
}

let highlight = -1;

export function initScene(opts: { onIntroEnd: () => void }): SceneBridge {
  onIntroEndCb = opts.onIntroEnd;
  measureAnchors();
  if (!reducedMotion) {
    window.addEventListener('wheel', onIntroInput, { passive: true });
    window.addEventListener('touchstart', onIntroInput, { passive: true });
    window.addEventListener('keydown', onIntroInput);
  }

  // Deixa a página pintar primeiro; o bundle 3D carrega logo depois.
  const idle = (cb: () => void) => {
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(cb, { timeout: 600 });
    else setTimeout(cb, 120);
  };
  if (document.readyState === 'complete') idle(startScene);
  else window.addEventListener('load', () => idle(startScene), { once: true });

  // Rede de segurança: se o WebGL não iniciar em 2,5 s, libera a interface (fica a logo estática de fallback).
  window.setTimeout(() => {
    if (!sceneStarted) endIntro();
  }, 2500);
  // E nunca deixa a página presa na intro.
  window.setTimeout(endIntro, 15000);
  // TODO(trilha da cena): Experience.refreshTheme() relê as variáveis CSS --scene-* do tema ativo.
  document.addEventListener('creatix:themechange', () => (experience as unknown as { refreshTheme?: () => void } | null)?.refreshTheme?.());
  return {
    update: (y) => experience?.setState(stateFromScroll(y, anchors)),
    setHighlight: (s) => {
      highlight = s;
      experience?.setHighlight(s);
    },
    measure: measureAnchors,
    getExperience: () => experience,
  };
}
