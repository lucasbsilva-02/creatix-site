/**
 * Capturas determinísticas de cada seção (para antes/depois). Requer o build `--mode development`.
 *   node tests/perf/shots.mjs --base http://localhost:5301 --out <pasta> [--mobile]
 * Fixa o relógio ocioso em t = 0 e o DPR no teto do tier, rola até cada posição, espera a mola assentar e captura.
 * Comparar com tests/perf/diff-shots.py.
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire('/home/user/creatix-site/')('playwright');
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i < 0 ? d : argv[i + 1]; };
const BASE = opt('base', 'http://localhost:5301');
const OUT = opt('out', '/tmp/claude-0/s/164995823113/scratchpad/v7-perf/shots/run');
const mobile = argv.includes('--mobile');
const WAIT = Number(opt('wait', 1800));
const ONLY = opt('only', '');
const W = mobile ? 390 : 1440, H = mobile ? 844 : 900;
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: Number(opt('dpr', mobile ? 2 : 1)), isMobile: mobile, hasTouch: mobile });
const page = await ctx.newPage();
await page.addInitScript(() => {
  Object.defineProperty(Navigator.prototype, 'hardwareConcurrency', { get: () => 8 });
  Object.defineProperty(Navigator.prototype, 'deviceMemory', { get: () => 8 });
});
await page.goto(BASE + '/', { waitUntil: 'load' });
await page.waitForFunction(() => document.documentElement.classList.contains('webgl-ready'), null, { timeout: 60000 });
await page.mouse.wheel(0, 1);
await page.waitForFunction(() => !document.documentElement.classList.contains('intro'), null, { timeout: 40000 });
await page.waitForFunction(() => window.__creatixScene.preload().allReady, null, { timeout: 60000 });
await page.waitForTimeout(1500);
await page.evaluate(() => { const e = window.__creatixExperience; e.time = 0; window.__creatixScene.freezeTime(true); window.__creatixScene.fixDpr(); });
const spots = await page.evaluate(() => {
  const out = []; const vh = innerHeight;
  const secs = [...document.querySelectorAll('section[data-state]')];
  const top = (el) => { let y = 0; for (let n = el; n; n = n.offsetParent) y += n.offsetTop; return y; };
  for (const el of secs) {
    const t = top(el), h = el.offsetHeight;
    out.push([`${String(out.length).padStart(2, '0')}-${el.id}-top`, Math.max(0, t - Math.max(0, vh - h) / 2)]);
    if (h > vh * 1.4) out.push([`${String(out.length).padStart(2, '0')}-${el.id}-mid`, t + h / 2 - vh / 2]);
    if (el.id !== 'inicio' && h > vh * 0.5) out.push([`${String(out.length).padStart(2, '0')}-${el.id}-enter`, t - vh * 0.55]);
  }
  return out;
});
for (const [name, y] of spots) {
  if (ONLY && !name.includes(ONLY)) continue;
  await page.evaluate((y) => { window.__creatixScene.resume(); window.scrollTo({ top: y, behavior: 'instant' }); }, y);
  await page.waitForTimeout(WAIT);
  await page.evaluate(() => { for (let i = 0; i < 4; i++) window.__creatixScene.renderNow(); });
  await page.screenshot({ path: `${OUT}/${name}.png` });
}
console.log(`${spots.length} capturas em ${OUT}`);
await browser.close();
