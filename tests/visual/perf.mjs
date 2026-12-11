/**
 * Tempo de frame (SwiftShader) em 300 quadros: platô, transição (rolagem 3→4) e abertura. Uso:
 *   node tests/visual/perf.mjs [W] [H] [tier]
 * Imprime mediana e p95 (ms), chamadas de desenho, triângulos e partículas.
 */
import { launch, openHarness, skipIntro, gotoState } from './lib.mjs';

const W = Number(process.argv[2] ?? 1440);
const H = Number(process.argv[3] ?? 900);
const tier = process.argv[4] ?? 'high';
const { browser, page, logs } = await launch({ width: W, height: H }, { touch: W < 700 });
await openHarness(page, `?tier=${tier}&stages=0`);

const measure = (n, scroll) => page.evaluate(([n, scroll]) => new Promise((res) => {
  const ts = [];
  let c = 0;
  const f = (t) => {
    ts.push(t);
    if (scroll) window.scrollTo(0, scroll[0] + ((scroll[1] - scroll[0]) * c) / n);
    if (++c <= n) requestAnimationFrame(f);
    else {
      const d = ts.slice(1).map((v, i) => v - ts[i]).sort((a, b) => a - b);
      const info = window.__creatixScene.info();
      res({ median: +d[Math.floor(d.length / 2)].toFixed(1), p95: +d[Math.floor(d.length * 0.95)].toFixed(1), calls: info.calls, triangles: info.triangles, dpr: info.dpr });
    }
  };
  requestAnimationFrame(f);
}), [n, scroll]);

const out = {};
await page.evaluate(() => window.__creatixScene.introRestart());
await page.waitForTimeout(500);
out.intro = await measure(300);
await skipIntro(page);
await gotoState(page, 3, 800);
out.plateau = await measure(300);
const y3 = await page.evaluate(() => window.scrollY);
const y4 = await page.evaluate(() => window.__harness.scene.scrollForState(4));
await page.evaluate(() => window.scrollTo(0, window.__harness.scene.scrollForState(3.4)));
await page.waitForTimeout(1500);
out.transition = await measure(300, [await page.evaluate(() => window.__harness.scene.scrollForState(3.2)), await page.evaluate(() => window.__harness.scene.scrollForState(3.8))]);
out.matter = await page.evaluate(() => window.__creatixScene.matterInfo());
console.log(JSON.stringify({ W, H, tier, ...out, y3, y4 }));
console.log(logs.filter((l) => !l.includes('GPU stall')).join('\n') || 'sem erros de console');
await browser.close();
