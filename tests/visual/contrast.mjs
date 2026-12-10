/**
 * Mede, no estado 1, o contraste da logo 3D: luminância da face frontal iluminada vs. as laterais (extrusão)
 * e a fração de pixels estourados (R=G=B=255). A máscara de tipo de face vem de um segundo render de debug.
 * Uso: node tests/visual/contrast.mjs [largura] [altura] [tema]
 */
import fs from 'node:fs';
import { launch, openHarness, skipIntro, gotoState, OUT } from './lib.mjs';

const W = Number(process.argv[2] ?? 1440);
const H = Number(process.argv[3] ?? 900);
const theme = process.argv[4] ?? '';
const { browser, page, logs } = await launch({ width: W, height: H }, { touch: W < 700 });
await openHarness(page, theme ? `?theme=${theme}` : '');
await skipIntro(page);
await gotoState(page, 1, 1500);

const result = await page.evaluate(() => {
  const api = window.__creatixScene;
  const cv = document.getElementById('scene');
  const grab = () => {
    const c = document.createElement('canvas');
    c.width = cv.width;
    c.height = cv.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(cv, 0, 0);
    return g.getImageData(0, 0, c.width, c.height).data;
  };
  api.renderNow();
  const a = grab();
  api.logoMask(true);
  const m = grab();
  api.logoMask(false);
  const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const face = [], bevel = [], side = [];
  let clipped = 0, logoPx = 0;
  for (let i = 0; i < a.length; i += 4) {
    const mr = m[i], mg = m[i + 1], mb = m[i + 2];
    // pixels de borda (mistura de máscaras) são ignorados
    const pure = (mr > 240 && mg < 15 && mb < 15) || (mg > 240 && mr < 15 && mb < 15) || (mb > 240 && mr < 15 && mg < 15);
    if (!pure) continue;
    logoPx++;
    const L = lum(a[i], a[i + 1], a[i + 2]);
    if (a[i] >= 254 && a[i + 1] >= 254 && a[i + 2] >= 254) clipped++;
    if (mr > 240) face.push(L);
    else if (mg > 240) bevel.push(L);
    else side.push(L);
  }
  const pct = (arr, p) => {
    const s = [...arr].sort((x, y) => x - y);
    return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0;
  };
  const mean = (arr) => (arr.length ? arr.reduce((x, y) => x + y, 0) / arr.length : 0);
  return {
    pixels: { logo: logoPx, face: face.length, bevel: bevel.length, side: side.length },
    clippedPct: (100 * clipped) / Math.max(1, logoPx),
    faceMean: mean(face), faceP90: pct(face, 0.9), faceP50: pct(face, 0.5),
    sideMean: mean(side), sideP05: pct(side, 0.05), sideP50: pct(side, 0.5),
    bevelMean: mean(bevel),
  };
});
result.ratioMeanFaceOverDarkestSide = result.faceMean / Math.max(1, result.sideP05);
result.ratioFaceP90OverSideP05 = result.faceP90 / Math.max(1, result.sideP05);
result.ratioFaceMeanOverSideMean = result.faceMean / Math.max(1, result.sideMean);
fs.writeFileSync(`${OUT}/contrast-${W}x${H}${theme ? '-t' + theme : ''}.json`, JSON.stringify(result, null, 1));
console.log(JSON.stringify(result, null, 1));
await page.screenshot({ path: `${OUT}/contrast-state1-${W}x${H}${theme ? '-t' + theme : ''}.png` });
console.log(logs.filter((l) => !l.includes('GPU stall')).join('\n'));
await browser.close();
