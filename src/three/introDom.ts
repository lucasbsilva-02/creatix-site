import type { Rect } from './fit';
import { openingRect, type IntroDomState } from './intro';

/**
 * Lado DOM da abertura v5: o lockup oficial do hero (SVG plano) recebe, por variáveis CSS, a opacidade, o brilho
 * especular e o FLIP (translate + scale a partir do retângulo de abertura, maior e centrado, até o lugar do hero).
 * O CSS está no bloco "Abertura" de main.css (html.intro-3d). Tudo é função do relógio da abertura.
 */
export class IntroDom {
  readonly el: HTMLElement | null;
  /** transformação aplicada no momento (para recuperar o retângulo natural) */
  private cur = { a: 0, b: 0, k: 1 };
  private last: Record<string, string> = {};

  constructor() {
    this.el = document.querySelector<HTMLElement>('#inicio .lockup--hero') ?? document.querySelector<HTMLElement>('#inicio .lockup');
  }

  /** Retângulo natural (sem a transformação do FLIP) do lockup do hero. */
  natural(vw: number, vh: number): Rect {
    if (!this.el) {
      const w = Math.min(vw * 0.78, 560, vh * 0.64);
      return { x: (vw - w) / 2, y: vh * 0.3, w, h: (w * 290) / 1451 };
    }
    const r = this.el.getBoundingClientRect();
    const { a, b, k } = this.cur;
    return { x: r.left - a, y: r.top - b, w: r.width / k, h: r.height / k };
  }

  layout(vw: number, vh: number) {
    const hero = this.natural(vw, vh);
    return { hero, open: openingRect(hero, vw, vh) };
  }

  setMask(canvas: HTMLCanvasElement | null) {
    if (!this.el || !canvas) return;
    try {
      this.set('--lk-mask', `url(${canvas.toDataURL('image/png')})`);
    } catch {
      /* sem máscara, o brilho simplesmente não aparece */
    }
  }

  private set(name: string, value: string) {
    if (!this.el || this.last[name] === value) return;
    this.last[name] = value;
    this.el.style.setProperty(name, value);
  }

  apply(st: IntroDomState, hero: Rect, open: Rect) {
    if (!this.el) return;
    const k = open.w / hero.w;
    const a = (open.x - hero.x) * (1 - st.flip);
    const b = (open.y - hero.y) * (1 - st.flip);
    const kk = 1 + (k - 1) * (1 - st.flip);
    this.cur = { a, b, k: kk };
    this.set('--lk-o', st.lockup.toFixed(3));
    this.set('--lk-tf', `translate(${a.toFixed(2)}px, ${b.toFixed(2)}px) scale(${kk.toFixed(5)})`);
    if (st.glint >= 0) {
      // faixa estreita de reflexo; opacidade de pico 0,28 (≤ 0,3), sobe e desce com seno
      this.set('--lk-go', (0.28 * Math.sin(Math.PI * st.glint)).toFixed(3));
      this.set('--lk-gp', (1 - st.glint).toFixed(4));
    } else this.set('--lk-go', '0');
  }

  clear() {
    if (!this.el) return;
    for (const n of ['--lk-o', '--lk-tf', '--lk-go', '--lk-gp', '--lk-mask']) this.el.style.removeProperty(n);
    this.last = {};
    this.cur = { a: 0, b: 0, k: 1 };
  }
}
