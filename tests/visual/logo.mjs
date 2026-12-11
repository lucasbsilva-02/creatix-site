/**
 * Logo no scroll 0→1 (PLAN-v5 §3): deslocamento do centro da logo por passo de scroll (padrão 10 px) e quadros de amostra.
 *   node tests/visual/logo.mjs [W] [H] [passo] [prefixo] [quadros]
 * Critério: deslocamento máximo por passo ≤ 2,5 × a mediana, sem saltos. Imprime JSON com a curva.
 */
import { launch, openHarness, skipIntro, OUT } from './lib.mjs';

const W = Number(process.argv[2] ?? 1440);
const H = Number(process.argv[3] ?? 900);
const step = Number(process.argv[4] ?? 10);
const prefix = process.argv[5] ?? `logo-${W}x${H}`;
const shots = Number(process.argv[6] ?? 12);
const { browser, page, logs } = await launch({ width: W, height: H }, { touch: W < 700 });
await openHarness(page, `?tier=${W < 700 ? 'mobile' : 'high'}&stages=0`);
await skipIntro(page);
await page.evaluate(() => window.__creatixScene.pause());
// tabela scroll → s (inversa de scrollForState)
const table = await page.evaluate(() => {
  const out = [];
  for (let i = 0; i <= 400; i++) { const s = i / 400; out.push([window.__harness.scene.scrollForState(s), s]); }
  return out;
});
const y1 = table[table.length - 1][0];
const sOf = (y) => {
  if (y <= table[0][0]) return 0;
  for (let i = 1; i < table.length; i++) if (y <= table[i][0]) { const [ya, sa] = table[i - 1], [yb, sb] = table[i]; return yb === ya ? sb : sa + ((y - ya) / (yb - ya)) * (sb - sa); }
  return 1;
};
const rows = [];
const total = Math.floor(y1 / step);
const shotAt = new Set(Array.from({ length: shots }, (_, k) => Math.round((total * k) / (shots - 1))));
for (let k = 0; k <= total; k++) {
  const y = k * step;
  const s = sOf(y);
  await page.evaluate((y) => window.scrollTo(0, y), y);
  await page.evaluate((s) => window.__creatixScene.seek(s), s);
  const b = await page.evaluate(() => {
    const l = window.__creatixScene.debugBounds().find((x) => x.id === 'logo');
    const mode = window.__creatixScene.info().logoMode;
    return l ? { cx: l.bounds.x + l.bounds.w / 2, cy: l.bounds.y + l.bounds.h / 2, w: l.bounds.w, mode } : { mode };
  });
  rows.push({ y, s: +s.toFixed(4), ...b });
  if (shotAt.has(k)) await page.screenshot({ path: `${OUT}/${prefix}-${String(shotAt.size && [...shotAt].indexOf(k)).padStart(2, '0')}.png` });
}
const d = [];
for (let i = 1; i < rows.length; i++) if (rows[i].cx !== undefined && rows[i - 1].cx !== undefined) d.push(Math.hypot(rows[i].cx - rows[i - 1].cx, rows[i].cy - rows[i - 1].cy));
const sorted = [...d].sort((a, b) => a - b);
const med = sorted[Math.floor(sorted.length / 2)];
const max = Math.max(...d);
console.log(JSON.stringify({ steps: d.length, step, scrollSpan: Math.round(y1), medianPx: +med.toFixed(3), maxPx: +max.toFixed(3), ratio: +(max / med).toFixed(2), p95: +sorted[Math.floor(sorted.length * 0.95)].toFixed(3), firstModes: rows.slice(0, 3).map((r) => r.mode) }));
console.log(JSON.stringify(rows.filter((_, i) => i % Math.ceil(rows.length / 24) === 0).map((r) => [r.y, r.s, Math.round(r.cx ?? -1), Math.round(r.cy ?? -1), Math.round(r.w ?? -1)])));
console.log(logs.filter((l) => !l.includes('GPU stall')).join('\n') || 'sem erros de console');
await browser.close();
