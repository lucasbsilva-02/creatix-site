/**
 * Verifica a política de sombra: durante uma rolagem, para num quadro em que o mapa foi REAPROVEITADO (matriz
 * deslocada), captura; depois força o redesenho completo da mesma pose e captura de novo. Diferença esperada ≈ 0.
 *   BASE=http://localhost:5304 node tests/perf/shadow-skip.mjs [--y 3800] [--out dir]
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire('/home/user/creatix-site/')('playwright');
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i < 0 ? d : argv[i + 1]; };
const BASE = process.env.BASE ?? 'http://localhost:5304';
const OUT = opt('out', '/tmp/claude-0/s/164995823113/scratchpad/v7-perf/shots/shadow-skip');
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'hardwareConcurrency', { get: () => 8 }); Object.defineProperty(Navigator.prototype, 'deviceMemory', { get: () => 8 }); });
await p.goto(BASE + '/', { waitUntil: 'load' });
await p.waitForFunction(() => document.documentElement.classList.contains('webgl-ready'), null, { timeout: 60000 });
await p.mouse.wheel(0, 1);
await p.waitForFunction(() => !document.documentElement.classList.contains('intro'), null, { timeout: 40000 });
await p.waitForFunction(() => window.__creatixScene.preload().allReady, null, { timeout: 60000 });
await p.evaluate(() => { const e = window.__creatixExperience; e.time = 0; window.__creatixScene.freezeTime(true); window.__creatixScene.fixDpr(); });
const ys = String(opt('y', '3800,5600,7400,9000')).split(',').map(Number);
for (const y0 of ys) {
  await p.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), y0);
  await p.waitForTimeout(1500);
  const info = await p.evaluate((y0) => new Promise((res) => {
    const e = window.__creatixExperience; let y = y0; let n = 0;
    const step = () => {
      y += 12; window.scrollTo({ top: y, behavior: 'instant' });
      requestAnimationFrame(() => requestAnimationFrame(() => {
        // quadro com mapa reaproveitado?
        if (++n > 6 && e.rig.shadowTick !== 0) { window.__creatixScene.pause(); res({ y, tick: e.rig.shadowTick, upd: e.rig.shadowUpdates, calls: e.rig.shadowWhy.calls }); } else step();
      }));
    };
    step();
  }), y0);
  // compara o framebuffer (readPixels logo após o desenho): quadro com mapa reaproveitado × redesenho completo da mesma pose
  const diff = await p.evaluate((sabotage) => {
    const e = window.__creatixExperience, S = window.__creatixScene, gl = e.renderer.getContext();
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const grab = () => { const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
    e.rig.shadowEvery = 1000;
    if (sabotage) e.rig.baseC.x += 0.4;
    const u0 = e.rig.shadowUpdates;
    S.renderNow(); // aim → sem redesenho (tick ≠ 0): matriz deslocada
    const skipped = e.rig.shadowUpdates === u0;
    const A = grab();
    if (sabotage) e.rig.baseC.x -= 0.4;
    e.rig.markShadowDirty(); S.renderNow(); // redesenho completo
    const B = grab();
    let n12 = 0, n3 = 0, mx = 0;
    for (let i = 0; i < A.length; i += 4) { const d = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2]), Math.abs(A[i + 3] - B[i + 3])); if (d > 12) n12++; if (d > 3) n3++; if (d > mx) mx = d; }
    e.rig.shadowEvery = 2;
    let sumA = 0; for (let i = 0; i < A.length; i += 97) sumA += A[i];
    return { sumA, skipped, pct12: +(100 * n12 / (w * h)).toFixed(4), pct3: +(100 * n3 / (w * h)).toFixed(4), max: mx };
  }, !!process.env.SABOTAGE);
  console.log('quadro reaproveitado × completo', y0, JSON.stringify(diff));
  await p.evaluate(() => window.__creatixScene.resume());
  console.log(y0, JSON.stringify(info));
}
await b.close();
