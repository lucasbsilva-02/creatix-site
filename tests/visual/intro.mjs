/** Quadros da intro nos instantes 0.5/1.5/2.5/3.5/4.5/5.5 s. Uso: node tests/visual/intro.mjs [W] [H] [prefixo] */
import { launch, openHarness, OUT } from './lib.mjs';

const W = Number(process.argv[2] ?? 1440);
const H = Number(process.argv[3] ?? 900);
const prefix = process.argv[4] ?? `intro-${W}x${H}`;
const times = [0.5, 1.5, 2.5, 3.5, 4.5, 5.5];
const { browser, page, logs } = await launch({ width: W, height: H }, { touch: W < 700 });
await openHarness(page);
for (const t of times) {
  await page.evaluate((v) => window.__creatixScene.introSeek(v), t);
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${OUT}/${prefix}-${t}.png` });
}
console.log(logs.filter((l) => !l.includes('GPU stall')).join('\n') || 'sem erros de console');
await browser.close();
