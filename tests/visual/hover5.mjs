/**
 * Hover v5 (expansão, não buraco), determinístico: o relógio é avançado com step(dt) (o renderizador por software é
 * lento demais para medir tempo real). Para cada estado: referência, aproximação (0,12 s), expandido (0,5 s e 1,0 s),
 * saída (+0,3 s, +0,6 s) e 1,5 s depois (diff de pixels contra a referência, limite 1%).
 *   node tests/visual/hover5.mjs [W] [H] [tier] [estados] [prefixo] [combo]
 */
import { execFileSync } from 'node:child_process';
import { launch, openHarness, skipIntro, gotoState, OUT } from './lib.mjs';

const W = Number(process.argv[2] ?? 1440);
const H = Number(process.argv[3] ?? 900);
const tier = process.argv[4] ?? 'high';
const states = (process.argv[5] ?? '3,5').split(',').map(Number);
const prefix = process.argv[6] ?? `hv-${W}x${H}`;
const combo = process.argv[7] ?? '';
const { browser, page, logs } = await launch({ width: W, height: H });
await openHarness(page, `?tier=${tier}&stages=0${combo ? `&matter=${combo}` : ''}`);
await skipIntro(page);
const leave = () => page.evaluate(() => document.documentElement.dispatchEvent(new PointerEvent('pointerleave')));
const adv = (sec) => page.evaluate((sec) => { for (let t = 0; t < sec - 1e-9; t += 1 / 30) window.__creatixScene.step(1 / 30); }, sec);
const out = {};
for (const n of states) {
  await page.mouse.move(2, H - 2); await leave();
  await page.evaluate(() => { window.__creatixScene.freezeTime(false); window.__creatixScene.resume(); });
  await gotoState(page, n, 600);
  await page.evaluate(() => { window.__creatixScene.freezeTime(true); window.__creatixScene.pause(); });
  await adv(2.5);
  const b = await page.evaluate(() => window.__creatixScene.debugBounds().find((x) => x.id !== 'logo')?.bounds);
  const clip = { x: Math.max(0, b.x - 40), y: Math.max(0, b.y - 40), width: 0, height: 0 };
  clip.width = Math.min(W - clip.x, b.w + 80); clip.height = Math.min(H - clip.y, b.h + 80);
  const shot = async (name) => { const f = `${OUT}/${prefix}-${n}-${name}.png`; await page.screenshot({ path: f, clip }); return f; };
  const ref = await shot('0ref');
  const x = b.x + b.w * 0.42, y = b.y + b.h * 0.42;
  await page.mouse.move(x - 40, y - 20);
  await page.mouse.move(x, y, { steps: 4 });
  const info = {};
  await adv(0.12); await shot('1approach');
  await adv(0.38); await shot('2expanded');
  info.hoverVisible = (await page.evaluate(() => window.__creatixScene.matterInfo())).hoverVisible;
  await adv(0.5); await shot('3hold');
  await page.mouse.move(2, H - 2); await leave();
  await adv(0.3); await shot('4leaving');
  await adv(0.3); await shot('5leaving2');
  await adv(0.9); const after = await shot('6after');
  info.hoverAfter = (await page.evaluate(() => window.__creatixScene.matterInfo())).hoverVisible;
  info.diffPct = execFileSync('python3', ['-W', 'ignore', 'tests/visual/diff.py', ref, after]).toString().trim();
  out[n] = info;
}
console.log(JSON.stringify(out));
console.log(logs.filter((l) => !l.includes('GPU stall')).join('\n') || 'sem erros de console');
await browser.close();
