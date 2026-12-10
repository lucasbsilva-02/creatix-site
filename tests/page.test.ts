import { describe, expect, it } from 'vitest';
import { FAQ } from '../src/content/faq';

// Sem @types/node no projeto: lê os arquivos pelo módulo embutido do Node.
declare const process: { getBuiltinModule(id: string): { readFileSync(url: URL, enc: 'utf8'): string } };
const fs = process.getBuiltinModule('node:fs');
const read = (rel: string) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
const html = read('../index.html');
const css = read('../src/styles/main.css');
const themesCss = read('../src/theme/themes.css');
const report = read('../docs/palette-report.md');

const IDS = ['inicio', 'sobre', 'servicos', 'software', 'ia', 'sites', 'produtos', 'processo', 'modelos', 'solucoes', 'duvidas', 'contato'];

describe('estrutura da página (PLAN-v3 §4 e §6)', () => {
  it('tem 12 estados, em ordem, com os ids do plano', () => {
    const found = [...html.matchAll(/<section[^>]*id="([^"]+)"[^>]*data-state="(\d+)"/g)].map((m) => [m[1], Number(m[2])]);
    expect(found).toEqual(IDS.map((id, i) => [id, i]));
  });

  it('declara palcos para 1-9 e usa o símbolo do lockup nos estados 0 e 11', () => {
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9]) expect(html).toContain(`data-stage="${n}"`);
    expect(html).toMatch(/class="lockup__symbol"[^>]*data-stage="0"/);
    expect(html).toMatch(/class="lockup__symbol"[^>]*data-stage="11"/);
  });

  it('não sobrou nada da logo antiga (traçado com trama) nem do fallback antigo', () => {
    expect(html).not.toContain('M 445.5 3');
    expect(html).not.toContain('logo-fallback');
    expect(css).not.toContain('logo-fallback');
  });

  it('o acordeão e o JSON-LD saem do mesmo conteúdo', () => {
    const ld = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    expect(ld).toBeTruthy();
    const data = JSON.parse(ld![1]);
    expect(data['@type']).toBe('FAQPage');
    expect(data.mainEntity).toHaveLength(FAQ.length);
    expect((html.match(/<details class="qa">/g) ?? []).length).toBe(FAQ.length);
    FAQ.forEach((f, i) => {
      expect(data.mainEntity[i].name).toBe(f.q);
      expect(data.mainEntity[i].acceptedAnswer.text).toBe(f.a);
    });
  });

  it('serviços têm "para quem" e lista de entregas rotulada', () => {
    for (const id of ['software', 'ia', 'sites', 'produtos']) {
      const sec = html.match(new RegExp(`<section[^>]*id="${id}"[\\s\\S]*?</section>`))![0];
      expect(sec).toContain('for-whom');
      expect(sec).toMatch(/<ul class="deliv__list" aria-labelledby="entregas-/);
      expect((sec.match(/<li>/g) ?? []).length).toBe(4);
    }
  });

  it('processo tem 5 etapas com "Você recebe"', () => {
    const sec = html.match(/<section[^>]*id="processo"[\s\S]*?<\/section>/)![0];
    expect((sec.match(/class="step__gets"/g) ?? []).length).toBe(5);
    expect((sec.match(/data-step="/g) ?? []).length).toBe(5);
  });

  it('a nota da parceria é literal e os botões têm data-intent', () => {
    expect(html).toContain('Não é desenvolvimento gratuito nem oferta de investimento.');
    expect(html).toContain('data-intent="projeto"');
    expect(html).toContain('data-intent="parceria"');
    expect(html).toContain('Apresentar uma oportunidade de parceria');
  });
});

describe('paletas', () => {
  const REQUIRED = [
    'c-base', 'c-text', 'c-heading', 'c-muted', 'c-line', 'c-surface', 'c-band-bg', 'c-band-text', 'c-band-muted',
    'c-accent-a', 'c-accent-b', 'c-accent-text', 'c-btn-bg', 'c-btn-text', 'c-focus', 'c-wordmark',
    'scene-scheme', 'scene-object', 'scene-object-2', 'scene-accent-a', 'scene-accent-b', 'scene-key', 'scene-rim', 'scene-fill', 'scene-dust',
  ];
  it('a paleta 01 (produção) define todos os tokens em :root', () => {
    const block = css.match(/@palette:01 begin[\s\S]*?@palette:01 end/)![0];
    for (const t of REQUIRED) expect(block).toContain(`--${t}:`);
  });
  it('as paletas 02-06 definem todos os tokens', () => {
    for (const id of ['02', '03', '04', '05', '06']) {
      const block = themesCss.match(new RegExp(`html\\[data-theme='${id}'\\] \\{[\\s\\S]*?\\n\\}`))![0];
      for (const t of REQUIRED) expect(block, `${id} ${t}`).toContain(`--${t}:`);
    }
  });
  it('o relatório de contraste não tem pares abaixo da meta', () => {
    expect(report).toContain('0 abaixo da meta');
    expect(report).not.toContain('**NÃO**');
  });
  it('nenhum matiz azul nos tokens (todos hex quentes)', () => {
    const hexes = [...(css.match(/@palette:01 begin[\s\S]*?@palette:01 end/)![0] + themesCss).matchAll(/#([0-9A-F]{6})\b/g)].map((m) => m[1]);
    for (const h of hexes) {
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
      if (h === 'F3F4F6' || h === '1F2937') continue; // wordmark do manual
      expect(b, `#${h}`).toBeLessThanOrEqual(Math.max(r, g) + 24);
    }
  });
});
