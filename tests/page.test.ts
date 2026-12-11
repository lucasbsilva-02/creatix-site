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
      // 4 cards de entrega por serviço: meta, título, descrição e informação complementar
      expect((sec.match(/<li class="dcard">/g) ?? []).length).toBe(4);
      expect((sec.match(/class="dcard__extra"><span>(Para quem|Resultado)<\/span>/g) ?? []).length).toBe(4);
    }
  });

  it('sem eyebrows nem numerações decorativas (PLAN-v5 §7)', () => {
    expect(html).not.toMatch(/class="(eyebrow|dcard__meta|model__meta|pillar__n|statement__n|deliv__label|how__label)"/);
    expect(html).not.toMatch(/Serviço \d+ de \d+/);
    // a numeração do processo (sequência real) permanece
    expect((html.match(/class="step__n"/g) ?? []).length).toBe(5);
  });

  it('as entregas não trazem números, prazos ou métricas inventados', () => {
    for (const id of ['software', 'ia', 'sites', 'produtos']) {
      const sec = html.match(new RegExp(`<section[^>]*id="${id}"[\\s\\S]*?</section>`))![0];
      const cards = [...sec.matchAll(/<li class="dcard">([\s\S]*?)<\/li>/g)].map((m) => m[1].replace(/<p class="dcard__meta">[\s\S]*?<\/p>/, ''));
      for (const c of cards) expect(c.replace(/<[^>]+>/g, ' ')).not.toMatch(/\d/);
    }
  });

  it('cada seção declara o chão (data-ground) e o ritmo de superfícies do PLAN-v4', () => {
    const grounds = [...html.matchAll(/<section[^>]*id="([^"]+)"[^>]*data-ground="([^"]+)"/g)].map((m) => m[2]);
    expect(grounds).toEqual(['base', 'base', 'band', 'base', 's2', 'base', 's2', 'deep', 'base', 'base', 'band', 'contrast']);
  });

  it('processo tem 5 etapas com "Você recebe"', () => {
    const sec = html.match(/<section[^>]*id="processo"[\s\S]*?<\/section>/)![0];
    expect((sec.match(/class="step__gets"/g) ?? []).length).toBe(5);
    expect((sec.match(/class="step__node"/g) ?? []).length).toBe(5);
    expect((sec.match(/data-step="/g) ?? []).length).toBe(5);
  });

  it('a nota da parceria é literal e os botões têm data-intent', () => {
    expect(html).toContain('Não é desenvolvimento gratuito nem oferta de investimento.');
    expect(html).toContain('data-intent="projeto"');
    expect(html).toContain('data-intent="parceria"');
    expect(html).toContain('Apresentar uma oportunidade de parceria');
  });

  it('os dois modelos são cards distintos e a parceria não promete investimento, participação ou receita', () => {
    const demand = html.match(/<article class="model model--demand">[\s\S]*?<\/article>/)![0];
    const partner = html.match(/<article class="model model--partner"[\s\S]*?<\/article>/)![0];
    expect(partner).toContain('data-ground="contrast"');
    expect((demand.match(/<li>/g) ?? []).length).toBe(3);
    expect((partner.match(/<li>/g) ?? []).length).toBe(3);
    expect(partner).toContain('definidas individualmente');
    expect(partner).not.toMatch(/retorno|lucro|receita|equity|garant/i);
  });
});

describe('camadas e distância de scroll (PLAN-v4 §5)', () => {
  it('o canvas fica em z-index 0 e o fundo das seções abaixo dele', () => {
    expect(css).toMatch(/#scene\s*\{[^}]*z-index:\s*0;/);
    expect(css).toMatch(/\.scene::before\s*\{[^}]*z-index:\s*-1;/);
    expect(css).toMatch(/\.scene > \*\s*\{\s*z-index:\s*1;/);
    expect(css).toMatch(/html\s*\{\s*background:\s*var\(--c-base\);/);
  });
  it('zonas de transição de 60-80svh no desktop e cerca de 45svh no mobile', () => {
    const desk = Number(css.match(/--zone:\s*(\d+)svh;/)![1]);
    expect(desk).toBeGreaterThanOrEqual(60);
    expect(desk).toBeLessThanOrEqual(80);
    expect(css).toMatch(/--zone:\s*45svh;/);
  });
  it('sem glow nem gradiente de fundo nas seções', () => {
    expect(css).not.toMatch(/\.scene[^{]*\{[^}]*background:\s*(linear|radial|conic)-gradient/);
  });
  it('a abertura de fallback em CSS espera 2,0 s', () => {
    expect(css).toMatch(/animation: lk-fade 0\.5s ease-out 2s both/);
  });
  it('o cabeçalho e o explorador ficam acima do conteúdo', () => {
    const z = (re: RegExp) => Number(css.match(re)![1]);
    expect(z(/\.topbar\s*\{[^}]*z-index:\s*(\d+);/)).toBeGreaterThan(1);
  });
});

describe('paletas', () => {
  const REQUIRED = [
    'c-base', 'c-text', 'c-heading', 'c-muted', 'c-line', 'c-surface', 'c-surface-2', 'c-surface-deep', 'c-card', 'c-card-2', 'c-card-deep',
    'c-band-bg', 'c-band-text', 'c-band-muted', 'c-band-accent', 'c-contrast-bg', 'c-contrast-text', 'c-contrast-muted', 'c-contrast-accent', 'c-contrast-wordmark',
    'c-accent-a', 'c-accent-b', 'c-accent-text', 'c-btn-bg', 'c-btn-text', 'c-focus', 'c-wordmark',
    'scene-scheme', 'scene-object', 'scene-object-2', 'scene-accent-a', 'scene-accent-b', 'scene-key', 'scene-rim', 'scene-fill', 'scene-dust',
  ];
  it('a paleta 01 (produção) define todos os tokens em :root', () => {
    const block = css.match(/@palette:01 begin[\s\S]*?@palette:01 end/)![0];
    for (const t of REQUIRED) expect(block).toContain(`--${t}:`);
  });
  it('as paletas 02-10 definem todos os tokens', () => {
    for (const id of ['02', '03', '04', '05', '06', '07', '08', '09', '10']) {
      const block = themesCss.match(new RegExp(`html\\[data-theme='${id}'\\] \\{[\\s\\S]*?\\n\\}`))![0];
      for (const t of REQUIRED) expect(block, `${id} ${t}`).toContain(`--${t}:`);
    }
  });
  it('as paletas 07-10 trazem fundo, 30% e texto do PLAN-v4 e objetos rosados (nunca cinza)', () => {
    const spec: Record<string, [string, string, string]> = {
      '07': ['#2B1223', '#5B2443', '#F7DCE5'],
      '08': ['#32171B', '#71333A', '#FCE1D9'],
      '09': ['#24111F', '#69234D', '#F6DCE9'],
      '10': ['#35151D', '#843A4D', '#FBE8EC'],
    };
    for (const [id, [base, second, text]] of Object.entries(spec)) {
      const block = themesCss.match(new RegExp(`html\\[data-theme='${id}'\\] \\{[\\s\\S]*?\\n\\}`))![0];
      expect(block).toContain(`--c-base: ${base};`);
      expect(block).toContain(`--c-second: ${second};`);
      expect(block).toContain(`--c-text: ${text};`);
      for (const tok of ['scene-object', 'scene-object-2']) {
        const hex = block.match(new RegExp(`--${tok}: #([0-9A-F]{6});`))![1];
        const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
        expect(r - g, `${id} ${tok} rosado`).toBeGreaterThanOrEqual(24);
        expect(r - b, `${id} ${tok} nao cinza`).toBeGreaterThanOrEqual(10);
      }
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
