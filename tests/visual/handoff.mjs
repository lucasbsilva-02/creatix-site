/**
 * Diferença de pixels na troca WebGL → SVG oficial (estados 0 e 11).
 * Captura o símbolo com data-logo=webgl (malha plana visível) e com data-logo=dom (SVG) e compara a região.
 * Uso: node tests/visual/handoff.mjs [largura] [altura] [dpr]
 */
import fs from 'node:fs';
import { launch, openHarness, skipIntro, gotoState, OUT } from './lib.mjs';

const W = Number(process.argv[2] ?? 1440);
const H = Number(process.argv[3] ?? 900);
const DPR = Number(process.argv[4] ?? 1);
const { browser, page, logs } = await launch({ width: W, height: H }, { dpr: DPR, touch: W < 700 });
await openHarness(page, process.env.TIER ? '?tier=' + process.env.TIER : '');
await skipIntro(page);

const out = {};
for (const n of [0, 11]) {
  await gotoState(page, n, 800);
  const rect = await page.evaluate((n) => {
    const r = document.querySelector(`[data-stage="${n}"]`).getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  }, n);
  const pad = 6;
  const clip = {
    x: Math.max(0, Math.floor(rect.x - pad)),
    y: Math.max(0, Math.floor(rect.y - pad)),
    width: Math.ceil(rect.w + pad * 2),
    height: Math.ceil(rect.h + pad * 2),
  };
  // o SVG precisa estar visível só no modo dom; a travada impede a troca automática durante a captura
  await page.evaluate(() => window.__creatixScene.lockLogo('webgl'));
  await page.waitForTimeout(300);
  const mode1 = await page.evaluate(() => document.documentElement.dataset.logo);
  const a = await page.screenshot({ clip });
  await page.evaluate(() => window.__creatixScene.lockLogo('dom'));
  await page.waitForTimeout(300);
  const mode2 = await page.evaluate(() => document.documentElement.dataset.logo);
  const b = await page.screenshot({ clip });
  await page.evaluate(() => window.__creatixScene.lockLogo(null));
  fs.writeFileSync(`${OUT}/handoff-${W}x${H}@${DPR}-s${n}-webgl.png`, a);
  fs.writeFileSync(`${OUT}/handoff-${W}x${H}@${DPR}-s${n}-dom.png`, b);
  const res = await page.evaluate(
    async ([aB64, bB64]) => {
      const load = (b64) =>
        new Promise((res) => {
          const im = new Image();
          im.onload = () => res(im);
          im.src = 'data:image/png;base64,' + b64;
        });
      const [ia, ib] = await Promise.all([load(aB64), load(bB64)]);
      const w = ia.width, h = ia.height;
      const get = (im) => {
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(im, 0, 0);
        return g.getImageData(0, 0, w, h).data;
      };
      const A = get(ia), B = get(ib);
      const bg = [A[0], A[1], A[2]];
      const out = document.createElement('canvas');
      out.width = w; out.height = h;
      const og = out.getContext('2d');
      const od = og.createImageData(w, h);
      let region = 0, symbol = 0, diff = 0, diffStrong = 0, maxD = 0;
      // centróide ponderado pela cobertura: revela deslocamento/escala sub-pixel entre os dois modos
      const cen = (D) => {
        let sx = 0, sy = 0, sw = 0, x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const wgt = Math.min(1, Math.max(Math.abs(D[i] - bg[0]), Math.abs(D[i + 1] - bg[1]), Math.abs(D[i + 2] - bg[2])) / 200);
          sx += x * wgt; sy += y * wgt; sw += wgt;
          if (wgt > 0.5) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        }
        return { cx: sx / sw, cy: sy / sw, area: sw, bbox: [x0, y0, x1, y1] };
      };
      const ca = cen(A), cb = cen(B);
      for (let i = 0; i < A.length; i += 4) {
        const d = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2]));
        const isSym = Math.max(Math.abs(A[i] - bg[0]), Math.abs(A[i + 1] - bg[1]), Math.abs(A[i + 2] - bg[2])) > 30 ||
          Math.max(Math.abs(B[i] - bg[0]), Math.abs(B[i + 1] - bg[1]), Math.abs(B[i + 2] - bg[2])) > 30;
        region++;
        if (isSym) symbol++;
        maxD = Math.max(maxD, d);
        if (d > 24) diff++;
        if (d > 48) diffStrong++;
        const v = Math.min(255, d * 4);
        od.data[i] = v; od.data[i + 1] = d > 24 ? 40 : 0; od.data[i + 2] = d > 24 ? 80 : 0; od.data[i + 3] = 255;
      }
      og.putImageData(od, 0, 0);
      return { ca, cb, region, symbol, diff, diffStrong, maxD, diffPng: out.toDataURL('image/png') };
    },
    [a.toString('base64'), b.toString('base64')],
  );
  fs.writeFileSync(`${OUT}/handoff-${W}x${H}@${DPR}-s${n}-diff.png`, Buffer.from(res.diffPng.split(',')[1], 'base64'));
  out[n] = {
    modes: [mode1, mode2],
    regionPx: res.region,
    symbolPx: res.symbol,
    diffPx: res.diff,
    diffStrongPx: res.diffStrong,
    diffStrongPctOfRegion: +((100 * res.diffStrong) / res.region).toFixed(3),
    centroidShiftPx: [+(res.ca.cx - res.cb.cx).toFixed(3), +(res.ca.cy - res.cb.cy).toFixed(3)],
    areaRatio: +(res.ca.area / res.cb.area).toFixed(4),
    diffPctOfRegion: +((100 * res.diff) / res.region).toFixed(3),
    diffPctOfSymbol: +((100 * res.diff) / Math.max(1, res.symbol)).toFixed(3),
    maxChannelDiff: res.maxD,
  };
}
fs.writeFileSync(`${OUT}/handoff-${W}x${H}@${DPR}.json`, JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
console.log(logs.filter((l) => !l.includes('GPU stall')).join('\n'));
await browser.close();
