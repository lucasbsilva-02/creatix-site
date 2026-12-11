/**
  * (variante com gancho PRE=<js> avaliado após o boot; para isolar causas)
 * Retorno à seção (PLAN-v7 §1 linha 5): o visual depois de rolar para baixo (passando pelo objeto) e voltar a um ponto
 * DENTRO da janela de formação tem de ser idêntico ao de uma carga nova rolada direto até esse ponto.
 *   node tests/visual/revisit.mjs [W] [H] [ids,separados,por,vírgula] [frações]    (OUT = pasta das capturas)
 * Para cada objeto e fração de pForm: carga nova → scrollTo(y) → estado + captura; depois, na mesma página, rolagem lenta
 * até 2 vh além da saída do objeto e de volta (passos de 40 px) até o mesmo y → estado + captura. Compara os pixels
 * (diferença média e fração de pixels > 8/255) e os estados da cena. Sai com código 1 se houver diferença.
 */
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { launch, OUT, BASE } from '../visual/lib.mjs';

const W = Number(process.argv[2] ?? 1440), H = Number(process.argv[3] ?? 900);
const ids = (process.argv[4] ?? 'ia,sites,produtos,modelos').split(',');
const fracs = (process.argv[5] ?? '0.3,0.6,0.9').split(',').map(Number);
const mobile = W < 700;
const LIVE = !!process.env.LIVE; // rolagem real (roda do mouse) com o laço da cena rodando, em vez de saltos com a cena pausada
const tag = `${W}x${H}`;

async function boot() {
  const ctx = await launch({ width: W, height: H }, { touch: mobile });
  const { page } = ctx;
  await page.goto(`${BASE}/${process.env.QUERY ?? (mobile ? "?matter=C" : "?matter=B")}`, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__creatixScene, null, { timeout: 90000 });
  await page.waitForFunction(() => !document.documentElement.classList.contains('intro'), null, { timeout: 120000 });
  await page.waitForTimeout(2000);
  await page.evaluate(() => { const s = window.__creatixScene; s.fixDpr(); s.freezeTime(true); document.documentElement.style.scrollBehavior = 'auto'; if (!window.__live) s.pause(); }, null);
  if (process.env.PRE) await page.evaluate(process.env.PRE);
  if (LIVE) { await page.evaluate(() => window.__creatixScene.resume()); }
  return ctx;
}
const settle = (page) => (LIVE ? page.waitForTimeout(1500) : page.evaluate(() => { const s = window.__creatixScene; for (let i = 0; i < 80; i++) s.step(0.05); }));
const wheelTo = async (page, y) => {
  // rolagem real: passos de roda de 100 px com 16 ms entre eles
  for (let guard = 0; guard < 400; guard++) {
    const cur = await page.evaluate(() => window.scrollY);
    const d = y - cur;
    if (Math.abs(d) < 1) break;
    await page.mouse.wheel(0, Math.max(-100, Math.min(100, d)));
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(100);
};
const jump = async (page, y) => { await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), y); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); };
const capture = async (page, name) => {
  await page.waitForTimeout(1500); // transições CSS (reveals) terminam em tempo de parede
  await settle(page);
  const state = await page.evaluate(() => window.__creatixScene.sceneState());
  const mi = await page.evaluate(() => window.__creatixScene.matterInfo());
  const buf = await page.screenshot({ path: `${OUT}/${name}.png` });
  return { state, mi, buf };
};
/** diferença de pixels entre duas capturas (ImageMagick): média normalizada (RMSE) e fração de pixels que diferem (> 3%) */
function diff(a, b) {
  const pa = `${OUT}/.cmpA.png`, pb = `${OUT}/.cmpB.png`;
  fs.writeFileSync(pa, a); fs.writeFileSync(pb, b);
  const r1 = spawnSync('compare', ['-metric', 'RMSE', pa, pb, 'null:'], { encoding: 'utf8' });
  const r2 = spawnSync('compare', ['-metric', 'AE', '-fuzz', '3%', pa, pb, 'null:'], { encoding: 'utf8' });
  const mean = Number(/\(([\d.e-]+)\)/.exec(r1.stderr)?.[1] ?? NaN);
  const n = Number(/^[\d.e+]+/.exec(r2.stderr.trim())?.[0] ?? NaN);
  return { mean, frac: n / (W * H) };
}
function stateDelta(a, b, path = '') {
  const out = [];
  if (typeof a === 'number' && typeof b === 'number') { if (Math.abs(a - b) > 1e-3 * Math.max(1, Math.abs(a))) out.push(`${path}: ${a.toFixed(4)} vs ${b.toFixed(4)}`); }
  else if (a && typeof a === 'object') {
    // objeto invisível nas duas cargas não afeta o quadro: seu estado interno não conta
    if (a.visible === false && b?.visible === false) return out;
    for (const k of Object.keys(a)) out.push(...stateDelta(a[k], b?.[k], `${path}/${k}`));
  }
  else if (a !== b) out.push(`${path}: ${a} vs ${b}`);
  return out;
}

const results = [];
// pontos-alvo: lidos de uma carga qualquer (o layout é o mesmo)
const probe = await boot();
const ys = {};
{
  const scan = await probe.page.evaluate(() => {
    const sc = window.__creatixScene, max = document.documentElement.scrollHeight - innerHeight, rows = [];
    for (let y = 0; y <= max; y += 10) { window.scrollTo({ top: y, behavior: 'instant' }); rows.push({ y, t: sc.timelines() }); }
    window.scrollTo({ top: 0, behavior: 'instant' });
    return { max, rows };
  });
  for (const id of ids) {
    const w = scan.rows.filter((r) => r.t[id].pForm > 0 && r.t[id].pForm < 1);
    const frag1 = scan.rows.find((r) => r.t[id].pFrag >= 1)?.y ?? scan.max;
    ys[id] = { pts: fracs.map((f) => w.reduce((best, r) => (Math.abs(r.t[id].pForm - f) < Math.abs(best.t[id].pForm - f) ? r : best), w[0]).y), past: Math.min(scan.max, frag1 + 2 * H) };
  }
  await probe.browser.close();
}
console.log(`[${tag}] pontos`, JSON.stringify(ys));

for (const id of ids) {
  for (let k = 0; k < fracs.length; k++) {
    const y = ys[id].pts[k], past = ys[id].past;
    // 1) carga nova direto no ponto
    const fresh = await boot();
    if (LIVE) { await fresh.page.mouse.move(40, 40); await jump(fresh.page, y); } else await jump(fresh.page, y);
    const A = await capture(fresh.page, `revisit-${tag}-${id}-${fracs[k]}-fresh`);
    await fresh.browser.close();
    // 2) desce devagar passando pelo objeto e volta devagar
    const re = await boot();
    if (LIVE) {
      await re.page.mouse.move(40, 40);
      await wheelTo(re.page, past);
      await wheelTo(re.page, y + 300);
      await wheelTo(re.page, y + 60);
      await jump(re.page, y); // fecha o último trecho no pixel exato (a roda fica suavizada pelo navegador)
    } else {
      for (let yy = 0; yy <= past; yy += 40) { await jump(re.page, yy); if (yy % 200 === 0) await re.page.evaluate(() => window.__creatixScene.step(0.016)); }
      for (let yy = past; yy >= y; yy -= 40) { await jump(re.page, yy); await re.page.evaluate(() => window.__creatixScene.step(0.016)); }
      await jump(re.page, y);
    }
    const B = await capture(re.page, `revisit-${tag}-${id}-${fracs[k]}-back`);
    await re.browser.close();
    const d = diff(A.buf, B.buf);
    const sd = stateDelta(A.state, B.state);
    const r = { id, frac: fracs[k], y, scrollY: [A.state.scrollY, B.state.scrollY], rmse: +d.mean.toFixed(5), fracPx: +d.frac.toFixed(5), stateDiffs: sd.length, sample: sd.slice(0, 6), callsA: A.mi.calls, callsB: B.mi.calls };
    results.push(r);
    console.log(JSON.stringify(r));
  }
}
fs.writeFileSync(`${OUT}/revisit-${tag}.json`, JSON.stringify(results, null, 1));
const bad = results.filter((r) => r.stateDiffs > 0 || r.fracPx > 0.0005);
console.log(bad.length ? `FALHA: ${bad.length}/${results.length} pontos diferem` : `OK: ${results.length} pontos idênticos`);
process.exit(bad.length ? 1 : 0);
