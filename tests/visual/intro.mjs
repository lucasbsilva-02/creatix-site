/**
 * Quadros da abertura v4 a cada 0,5 s (0–8 s). Uso: node tests/visual/intro.mjs [W] [H] [prefixo] [tier]
 * Saída em OUT (padrão scratchpad/v4-scene). Os arquivos seguem <prefixo>-<t>.png.
 */
import { launch, openHarness, OUT } from './lib.mjs';

const W = Number(process.argv[2] ?? 1440);
const H = Number(process.argv[3] ?? 900);
const prefix = process.argv[4] ?? `intro-${W}x${H}`;
const tier = process.argv[5] ?? (W < 700 ? 'mobile' : 'high');
const times = Array.from({ length: 17 }, (_, i) => i * 0.5);
const { browser, page, logs } = await launch({ width: W, height: H }, { touch: W < 700 });
await openHarness(page, `?tier=${tier}`);
for (const t of times) {
  await page.evaluate((v) => window.__creatixScene.introSeek(v), t);
  await page.waitForTimeout(120);
  await page.screenshot({ path: `${OUT}/${prefix}-${t.toFixed(1)}.png` });
}
console.log(logs.filter((l) => !l.includes('GPU stall')).join('\n') || 'sem erros de console');
await browser.close();
