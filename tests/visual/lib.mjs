/**
 * Utilitários dos testes visuais da cena (Playwright, fora do vitest).
 * Uso: iniciar `npx vite --port 5199` e rodar `node tests/visual/<script>.mjs`.
 * Variáveis: BASE (padrão http://localhost:5199), OUT (pasta de capturas).
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require('/opt/node22/lib/node_modules/playwright'));
}

export const BASE = process.env.BASE ?? 'http://localhost:5199';
export const OUT = process.env.OUT ?? '/tmp/claude-0/s/164995823113/scratchpad/v3-scene';
fs.mkdirSync(OUT, { recursive: true });

export const GL_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

export async function launch(viewport = { width: 1440, height: 900 }, opts = {}) {
  const browser = await chromium.launch({ args: GL_ARGS });
  const ctx = await browser.newContext({
    viewport,
    deviceScaleFactor: opts.dpr ?? 1,
    reducedMotion: opts.reducedMotion ? 'reduce' : 'no-preference',
    hasTouch: !!opts.touch,
    isMobile: !!opts.touch,
  });
  const page = await ctx.newPage();
  const logs = [];
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) logs.push(`[${m.type()}] ${m.text()}`);
  });
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  return { browser, ctx, page, logs };
}

export async function openHarness(page, query = '') {
  // o tier segue o dispositivo simulado (mobile < 760 px); ?tier=... força
  await page.goto(`${BASE}/dev/scene-harness.html${query}`, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__creatixScene, null, { timeout: 90000 });
  if (!process.env.ADAPTIVE) await page.evaluate(() => window.__creatixScene.fixDpr());
}

/** Pula a abertura (sem passar pela linha do tempo) e deixa a cena no estado de rolagem atual. */
export async function skipIntro(page) {
  await page.evaluate(() => window.__creatixScene.introSeek(99));
  await page.waitForFunction(() => !document.documentElement.classList.contains('intro'), null, { timeout: 8000 });
  await page.evaluate(() => window.__creatixScene.resume());
}

/** Rola até o platô do estado N (seção alinhada à viewport) e espera a cena assentar. */
export async function gotoState(page, n, settleMs = 1200) {
  await page.evaluate((n) => {
    const sec = document.querySelector(`section[data-state="${n}"]`);
    const vh = window.innerHeight;
    const top = sec.getBoundingClientRect().top + window.scrollY;
    const h = sec.offsetHeight;
    window.scrollTo(0, top - Math.max(0, vh - h) / 2);
  }, n);
  await page.waitForFunction((n) => Math.abs(window.__creatixScene.info().state - n) < 0.002, n, { timeout: 30000 });
  await page.waitForTimeout(settleMs);
  await page.evaluate(() => window.__creatixScene.renderNow());
}

export const stateName = (n) =>
  ['inicio', 'sobre', 'servicos', 'software', 'ia', 'sites', 'produtos', 'processo', 'modelos', 'solucoes', 'duvidas', 'contato'][n];
