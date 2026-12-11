/**
 * Verificação na página real (index.html): abertura → hero, logo 0→1 (curva de deslocamento), seção 2 vazia,
 * construção do estado 3 e hover. node tests/visual/real.mjs [W] [H] [prefixo]
 */
import { launch, OUT, BASE } from './lib.mjs';
const W = Number(process.argv[2] ?? 1440), H = Number(process.argv[3] ?? 900), prefix = process.argv[4] ?? `real-${W}x${H}`;
const { browser, page, logs } = await launch({ width: W, height: H }, { touch: W < 700 });
await page.goto(`${BASE}/`, { waitUntil: 'load' });
await page.waitForFunction(() => !!window.__creatixScene, null, { timeout: 90000 });
const t0 = Date.now();
await page.screenshot({ path: `${OUT}/${prefix}-intro-early.png` });
await page.waitForFunction(() => !document.documentElement.classList.contains('intro'), null, { timeout: 120000 });
const introMs = Date.now() - t0;
await page.waitForTimeout(2500);
await page.screenshot({ path: `${OUT}/${prefix}-hero.png` });
const heroUi = await page.evaluate(() => ({ cls: document.documentElement.className, logo: document.documentElement.dataset.logo, h1: !!document.querySelector('h1') && getComputedStyle(document.querySelector('h1')).opacity }));
const marks = await page.evaluate(() => performance.getEntriesByType('mark').map((m) => [m.name, Math.round(m.startTime)]));
await page.evaluate(() => window.__creatixScene.fixDpr());
const settle = async () => { await page.waitForTimeout(80); await page.evaluate(() => { for (let i = 0; i < 14; i++) window.__creatixScene.step(0.05); }); };
await page.evaluate(() => window.__creatixScene.pause());
const secTop = (n) => page.evaluate((n) => { const e = document.querySelector(`section[data-state="${n}"]`); return e.getBoundingClientRect().top + window.scrollY; }, n);
const y1 = Math.round(await secTop(1) - (await page.evaluate(() => Math.max(0, innerHeight - document.querySelector('section[data-state="1"]').offsetHeight) / 2)));
const rows = [];
for (let y = 0; y <= y1; y += 10) {
  await page.evaluate((y) => window.scrollTo(0, y), y);
  await settle();
  const b = await page.evaluate(() => { const l = window.__creatixScene.debugBounds().find((x) => x.id === 'logo'); return l ? { cx: l.bounds.x + l.bounds.w / 2, cy: l.bounds.y + l.bounds.h / 2 } : null; });
  rows.push({ y, ...b });
  if (y % Math.max(10, Math.round(y1 / 8 / 10) * 10) === 0) await page.screenshot({ path: `${OUT}/${prefix}-logo-${String(y).padStart(4, '0')}.png` });
}
const d = [];
for (let i = 1; i < rows.length; i++) if (rows[i].cx != null && rows[i - 1].cx != null) d.push(Math.hypot(rows[i].cx - rows[i - 1].cx, rows[i].cy - rows[i - 1].cy));
const sd = [...d].sort((a, b) => a - b), med = sd[Math.floor(sd.length / 2)];
const logo = { y1, steps: d.length, median: +med.toFixed(2), max: +Math.max(...d).toFixed(2), ratio: +(Math.max(...d) / med).toFixed(2) };
// seção 2 e estado 3
const out = { introMs, heroUi, marks, logo };
await page.evaluate(() => window.scrollTo(0, 0));
const scrollForState = (n) => page.evaluate((n) => { const e = document.querySelector(`section[data-state="${n}"]`); const top = e.getBoundingClientRect().top + scrollY; return Math.max(0, top - Math.max(0, innerHeight - e.offsetHeight) / 2); }, n);
const y2 = await scrollForState(2), y3 = await scrollForState(3);
await page.evaluate((y) => window.scrollTo(0, y), y2); await settle(); await page.waitForTimeout(100); await settle();
out.section2 = await page.evaluate(() => ({ state: window.__creatixScene.info().state, matterVisible: window.__creatixScene.matterInfo().mainVisible, count: window.__creatixScene.matterVisible(window.__creatixScene.info().state) }));
await page.screenshot({ path: `${OUT}/${prefix}-s2.png` });
let k = 0;
for (const f of [0.35, 0.5, 0.62, 0.74, 0.85, 0.95, 1.0]) {
  await page.evaluate((y) => window.scrollTo(0, y), y2 + (y3 - y2) * f); await settle();
  await page.screenshot({ path: `${OUT}/${prefix}-build-${k++}.png` });
}
const y7 = await scrollForState(7), y8 = await scrollForState(8);
k = 0;
for (const f of [0.5, 0.65, 0.8, 0.9, 1.0]) {
  await page.evaluate((y) => window.scrollTo(0, y), y7 + (y8 - y7) * f); await settle(); await settle();
  await page.screenshot({ path: `${OUT}/${prefix}-links-${k++}.png` });
}
await page.evaluate((y) => window.scrollTo(0, y), y3); await settle(); await settle();
const bb = await page.evaluate(() => window.__creatixScene.debugBounds().find((x) => x.id !== 'logo')?.bounds);
out.state3 = { state: await page.evaluate(() => window.__creatixScene.info().state), bounds: bb && { x: Math.round(bb.x), y: Math.round(bb.y), w: Math.round(bb.w), h: Math.round(bb.h) } };
if (bb && W > 700) {
  await page.mouse.move(bb.x + bb.w * 0.4 - 30, bb.y + bb.h * 0.4);
  await page.mouse.move(bb.x + bb.w * 0.4, bb.y + bb.h * 0.4, { steps: 3 });
  await page.evaluate(() => { for (let i = 0; i < 20; i++) window.__creatixScene.step(1 / 30); });
  out.hoverVisible = (await page.evaluate(() => window.__creatixScene.matterInfo())).hoverVisible;
  await page.screenshot({ path: `${OUT}/${prefix}-hover.png` });
}
console.log(JSON.stringify(out));
console.log(logs.filter((l) => !l.includes('GPU stall')).join('\n') || 'sem erros de console');
await browser.close();
