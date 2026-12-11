/**
 * Sequências densas da matéria v5 (PLAN-v5 §9). Uso:
 *   node tests/visual/matter.mjs [W] [H] [tier] [combo] [ranges] [prefixo] [frames]
 * `ranges`: "2.3-3.2,1-2,2-3" (início-fim em estado contínuo s). Cada faixa gera `frames` quadros (padrão 12),
 * a contagem de partículas visíveis (réplica em CPU do alfa) e o tempo de frame. Saída: OUT/<prefixo>-<a>-<b>-<k>.png
 */
import { launch, openHarness, skipIntro, OUT } from './lib.mjs';

const W = Number(process.argv[2] ?? 1440);
const H = Number(process.argv[3] ?? 900);
const tier = process.argv[4] ?? (W < 700 ? 'mobile' : 'high');
const combo = process.argv[5] && process.argv[5] !== '-' ? process.argv[5] : '';
const ranges = (process.argv[6] ?? '2.3-3.2').split(',').map((r) => r.split('-').map(Number));
const prefix = process.argv[7] ?? `m-${W}x${H}`;
const frames = Number(process.argv[8] ?? 12);
const { browser, page, logs } = await launch({ width: W, height: H }, { touch: W < 700 });
await openHarness(page, `?tier=${tier}&stages=0${combo ? `&matter=${combo}` : ''}`);
await skipIntro(page);
await page.evaluate(() => window.__creatixScene.pause());
const report = [];
for (const [a, b] of ranges) {
  const row = { range: `${a}-${b}`, counts: [], frameMs: [] };
  for (let k = 0; k < frames; k++) {
    const s = a + ((b - a) * k) / (frames - 1);
    await page.evaluate((s) => window.scrollTo(0, window.__harness.scene.scrollForState(s)), s);
    await page.waitForTimeout(40);
    await page.evaluate((s) => window.__creatixScene.seek(s), s);
    await page.waitForTimeout(60);
    await page.screenshot({ path: `${OUT}/${prefix}-${a}-${b}-${String(k).padStart(2, '0')}.png` });
    const r = await page.evaluate((s) => ({ v: window.__creatixScene.matterVisible(s), ms: window.__creatixScene.info().frameMs }), s);
    row.counts.push(r.v);
    row.frameMs.push(Math.round(r.ms * 10) / 10);
  }
  report.push(row);
}
console.log(JSON.stringify(report));
console.log(logs.filter((l) => !l.includes('GPU stall')).join('\n') || 'sem erros de console');
await browser.close();
