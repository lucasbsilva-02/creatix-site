/**
 * Hover localizado e seguir o mouse. Uso: node tests/visual/hover.mjs [W] [H] [tier] [estados] [prefixo]
 * Para cada estado: platô de referência, 6 pontos de hover sobre o objeto (recorte em torno do objeto),
 * extremos do mouse (canto sup. esq. e inf. dir.) e retorno após 1,5 s sem hover (para o diff contra o platô).
 * Imprime o estado das partículas de hover; o diff de pixels é calculado por tests/visual/diff.py.
 */
import { launch, openHarness, skipIntro, gotoState, OUT } from './lib.mjs';

const W = Number(process.argv[2] ?? 1440);
const H = Number(process.argv[3] ?? 900);
const tier = process.argv[4] ?? 'high';
const states = (process.argv[5] ?? '3,4,5').split(',').map(Number);
const prefix = process.argv[6] ?? `hov-${W}x${H}`;
const { browser, page, logs } = await launch({ width: W, height: H });
await openHarness(page, `?tier=${tier}&stages=0`);
await skipIntro(page);
await page.evaluate(() => window.__creatixScene.freezeTime(true));
const leave = () => page.evaluate(() => document.documentElement.dispatchEvent(new PointerEvent('pointerleave')));
const out = {};
for (const n of states) {
  await page.mouse.move(2, H - 2);
  await leave();
  await gotoState(page, n, 1500);
  const b = await page.evaluate(() => window.__creatixScene.debugBounds().find((x) => x.id !== 'logo')?.bounds);
  const clip = { x: Math.max(0, b.x - 40), y: Math.max(0, b.y - 40), width: Math.min(W, b.w + 80), height: Math.min(H, b.h + 80) };
  clip.width = Math.min(clip.width, W - clip.x); clip.height = Math.min(clip.height, H - clip.y);
  await page.screenshot({ path: `${OUT}/${prefix}-${n}-ref.png`, clip });
  const pts = [[0.25, 0.3], [0.5, 0.3], [0.75, 0.3], [0.3, 0.7], [0.5, 0.55], [0.7, 0.7]].map(([u, v]) => [b.x + b.w * u, b.y + b.h * v]);
  out[n] = { clip, hits: [] };
  let k = 0;
  for (const [x, y] of pts) {
    await page.mouse.move(x - 30, y - 10);
    await page.mouse.move(x, y, { steps: 6 });
    await page.waitForTimeout(1100);
    const info = await page.evaluate(() => window.__creatixScene.matterInfo());
    out[n].hits.push({ x: Math.round(x), y: Math.round(y), hover: info.hoverVisible });
    await page.screenshot({ path: `${OUT}/${prefix}-${n}-p${k}.png`, clip });
    k++;
  }
  // extremos do mouse
  for (const [name, x, y] of [['tl', 4, 4], ['br', W - 4, H - 4]]) {
    await page.mouse.move(x, y, { steps: 8 });
    await page.waitForTimeout(1800);
    await page.screenshot({ path: `${OUT}/${prefix}-${n}-follow-${name}.png`, clip });
  }
  // sem hover: sai da janela e espera 1,5 s
  await page.mouse.move(2, H - 2);
  await leave();
  await page.waitForTimeout(1800);
  await page.screenshot({ path: `${OUT}/${prefix}-${n}-after.png`, clip });
  out[n].afterHover = (await page.evaluate(() => window.__creatixScene.matterInfo())).hoverVisible;
}
console.log(JSON.stringify(out));
console.log(logs.filter((l) => !l.includes('GPU stall')).join('\n') || 'sem erros de console');
await browser.close();
