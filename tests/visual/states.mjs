/**
 * Captura cada platô de estado (0–11) no harness e mede os limites projetados de cada objeto.
 * Uso: node tests/visual/states.mjs [largura] [altura] [prefixo] [tema]
 */
import fs from 'node:fs';
import { launch, openHarness, skipIntro, gotoState, stateName, OUT } from './lib.mjs';

const W = Number(process.argv[2] ?? 1440);
const H = Number(process.argv[3] ?? 900);
const prefix = process.argv[4] ?? `${W}x${H}`;
const theme = process.argv[5] ?? '';
const touch = W < 700;
const { browser, page, logs } = await launch({ width: W, height: H }, { touch });
await openHarness(page, theme ? `?theme=${theme}` : '');
await skipIntro(page);
const report = [];
for (let n = 0; n <= 11; n++) {
  await gotoState(page, n);
  const bounds = await page.evaluate(() => window.__creatixScene.debugBounds());
  const info = await page.evaluate(() => window.__creatixScene.info());
  const file = `${OUT}/${prefix}-s${String(n).padStart(2, '0')}-${stateName(n)}.png`;
  await page.screenshot({ path: file });
  for (const b of bounds) {
    const r = b.bounds;
    const marginX = Math.min(r.x, W - (r.x + r.w)) / W;
    const marginY = Math.min(r.y, H - (r.y + r.h)) / H;
    const st = b.stage;
    const inStage = st ? r.x >= st.x - 1 && r.y >= st.y - 1 && r.x + r.w <= st.x + st.w + 1 && r.y + r.h <= st.y + st.h + 1 : null;
    report.push({ state: n, id: b.id, marginPctX: +(marginX * 100).toFixed(1), marginPctY: +(marginY * 100).toFixed(1), insideStage: inStage, calls: info.calls, tris: info.triangles, mode: info.logoMode });
  }
  if (!bounds.length) report.push({ state: n, id: '-', calls: info.calls, tris: info.triangles, mode: info.logoMode });
}
fs.writeFileSync(`${OUT}/${prefix}-report.json`, JSON.stringify(report, null, 1));
console.table(report);
console.log(logs.filter((l) => !l.includes('GPU stall')).join('\n'));
await browser.close();
