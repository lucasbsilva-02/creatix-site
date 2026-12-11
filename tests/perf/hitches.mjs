/**
 * Caça de engasgos pontuais (primeiro uso: compilação de shader, upload de textura/geometria): rola a página logo
 * depois da abertura (sem esperar o pré-carregamento tardio), registra o tempo de CPU de cada quadro da cena
 * (`info().frameMs`) e os quadros longos, com a posição de rolagem e o que mudou em renderer.info (programas,
 * texturas, geometrias). Requer o build `--mode development`.
 *   BASE=http://localhost:5301 node tests/perf/hitches.mjs [--mobile] [--cpu 4] [--speed 1500] [--wait 500]
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire('/home/user/creatix-site/')('playwright');
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i < 0 ? d : argv[i + 1]; };
const BASE = process.env.BASE ?? 'http://localhost:5301';
const OUT = process.env.OUT ?? '/tmp/claude-0/s/164995823113/scratchpad/v7-perf';
const mobile = argv.includes('--mobile');
const W = Number(opt('w', mobile ? 390 : 1440)), H = Number(opt('h', mobile ? 844 : 900));
const DPR = Number(opt('dpr', mobile ? 2 : 1));
const CPU = Number(opt('cpu', 1)), SPEED = Number(opt('speed', 1500)), WAIT = Number(opt('wait', 500));
const label = opt('label', 'hitches');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, hasTouch: mobile, isMobile: mobile });
const page = await ctx.newPage();
await page.addInitScript(() => {
  Object.defineProperty(Navigator.prototype, 'hardwareConcurrency', { get: () => 8 });
  Object.defineProperty(Navigator.prototype, 'deviceMemory', { get: () => 8 });
});
const cdp = await ctx.newCDPSession(page);
await page.goto(BASE + '/', { waitUntil: 'load' });
await page.waitForFunction(() => document.documentElement.classList.contains('webgl-ready'), null, { timeout: 60000 });
await page.mouse.wheel(0, 1);
await page.waitForFunction(() => !document.documentElement.classList.contains('intro'), null, { timeout: 40000 });
await page.waitForTimeout(WAIT);
if (CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
const res = await page.evaluate(([SPEED]) => new Promise((resolve) => {
  const e = window.__creatixExperience, S = window.__creatixScene;
  const total = document.documentElement.scrollHeight - innerHeight;
  const rows = []; let prev = performance.now(); const t0 = prev; let last = null;
  const step = (t) => {
    const y = Math.min(total, ((t - t0) / 1000) * SPEED);
    const info = e.renderer.info;
    const sig = `${info.programs.length}/${info.memory.textures}/${info.memory.geometries}`;
    rows.push({ y: Math.round(y), dt: +(t - prev).toFixed(1), js: +S.info().frameMs.toFixed(1), sig, state: +S.info().state.toFixed(2), preloadAll: e.pre.allReady });
    prev = t; window.scrollTo({ top: y, behavior: 'instant' });
    if (y < total) requestAnimationFrame(step); else resolve(rows);
  };
  requestAnimationFrame(step);
}), [SPEED]);
const spikes = res.filter((r, i) => (r.dt > 30 || r.js > 8) && i > 0).map((r) => ({ ...r }));
// marca mudança de assinatura (novo programa/textura/geometria) nos quadros
let sig0 = res[0].sig; const changes = [];
for (const r of res) if (r.sig !== sig0) { changes.push({ y: r.y, from: sig0, to: r.sig, dt: r.dt, js: r.js }); sig0 = r.sig; }
const med = (a) => a.sort((x, y) => x - y)[a.length >> 1];
const out = { label, W, H, DPR, CPU, SPEED, frames: res.length, medianDt: med(res.map((r) => r.dt)), medianJs: med(res.map((r) => r.js)), maxJs: Math.max(...res.map((r) => r.js)), spikes, changes, preloadAllAtEnd: res.at(-1).preloadAll };
fs.writeFileSync(`${OUT}/${label}.json`, JSON.stringify(out, null, 1));
console.log(JSON.stringify({ ...out, spikes: spikes.slice(0, 40) }, null, 1));
await browser.close();
