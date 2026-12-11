/**
 * Sequências de 8 quadros dentro de transições (s = i + k/8). Uso:
 *   node tests/visual/transitions.mjs [W] [H] [tier] [i,i,...] [prefixo]
 * Rola a página até o ponto do estado (inversa de stateFromScroll) e fixa o estado exato com seek().
 */
import { launch, openHarness, skipIntro, OUT } from './lib.mjs';

const W = Number(process.argv[2] ?? 1440);
const H = Number(process.argv[3] ?? 900);
const tier = process.argv[4] ?? (W < 700 ? 'mobile' : 'high');
const list = (process.argv[5] ?? '1,2,3,4,8,10').split(',').map(Number);
const prefix = process.argv[6] ?? `tr-${W}x${H}`;
const { browser, page, logs } = await launch({ width: W, height: H }, { touch: W < 700 });
await openHarness(page, `?tier=${tier}&stages=0`);
await skipIntro(page);
await page.evaluate(() => window.__creatixScene.pause());
const peaks = [];
for (const i of list) {
  let peak = 0;
  for (let k = 0; k <= 8; k++) {
    const s = i + k / 8;
    await page.evaluate((s) => window.scrollTo(0, window.__harness.scene.scrollForState(s)), s);
    await page.waitForTimeout(60);
    await page.evaluate((s) => window.__creatixScene.seek(s), s);
    await page.waitForTimeout(80);
    await page.screenshot({ path: `${OUT}/${prefix}-${i}-${k}.png` });
    const v = await page.evaluate((s) => window.__creatixScene.matterVisible(s), s);
    peak = Math.max(peak, v);
  }
  const info = await page.evaluate(() => window.__creatixScene.matterInfo());
  peaks.push({ transition: `${i}->${i + 1}`, peakVisible: peak, total: info.particles, pct: Math.round((100 * peak) / info.particles) });
}
console.log(JSON.stringify(peaks));
console.log(logs.filter((l) => !l.includes('GPU stall')).join('\n') || 'sem erros de console');
await browser.close();
