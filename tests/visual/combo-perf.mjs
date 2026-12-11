/** Tempo de frame por combinação (A–D) em s dado: step() + readPixels síncrono. node combo-perf.mjs [W] [H] [tier] [s] */
import { launch, openHarness, skipIntro } from './lib.mjs';
const W = Number(process.argv[2] ?? 1440), H = Number(process.argv[3] ?? 900), tier = process.argv[4] ?? 'high', S = Number(process.argv[5] ?? 2.75);
const res = {};
for (const c of ['A', 'B', 'C', 'D']) {
  const { browser, page } = await launch({ width: W, height: H }, { touch: W < 700 });
  await openHarness(page, `?tier=${tier}&stages=0&matter=${c}`);
  await skipIntro(page);
  await page.evaluate(() => window.__creatixScene.pause());
  await page.evaluate((s) => window.__creatixScene.seek(s), S);
  const t = await page.evaluate(() => {
    const cv = document.querySelector('#scene'); const gl = cv.getContext('webgl2'); const px = new Uint8Array(4); const a = [];
    for (let i = 0; i < 14; i++) { const t0 = performance.now(); window.__creatixScene.step(0.016); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); a.push(performance.now() - t0); }
    a.sort((x, y) => x - y); return { med: a[7], p95: a[12] };
  });
  res[c] = { med: Math.round(t.med), p95: Math.round(t.p95) };
  await browser.close();
}
console.log(JSON.stringify(res));
