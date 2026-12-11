/**
 * Fluxo contínuo de partículas, formação em fases, hover e clique na página real (PLAN-v7 §2–4).
 * Inicie `npx vite --port 5199 --strictPort`.
 *   node tests/visual/flow.mjs [W] [H] [partes]     (OUT = pasta; partes = transfer,reverse,jumps,hover,click,mem,info)
 *
 * transfer : rolagem lenta (passo STEP px, padrão 30) por cada vão A → B, do começo da saída de A ao fim da formação de B;
 *            um quadro por passo + folha de contato por vão (montage do ImageMagick).
 * reverse  : o mesmo vão no sentido inverso (a folha deve ser a imagem espelhada no tempo: o fluxo corre ao contrário).
 * jumps    : saltos de 0,6 vh e scrollTo direto; compara com a varredura lenta (estado da cena).
 * hover    : cursor em 3 pontos de cada objeto inteiro (quadros e informação de raycast/cursor).
 * click    : clique em cada objeto e quadros em 0; 0,2; 0,5; 1,0; 1,5; 2,5; 3,5 s; segundo clique durante a fragmentação.
 * info     : chamadas de desenho (matterInfo) ao longo da página.
 */
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { launch, OUT, BASE } from './lib.mjs';

const W = Number(process.argv[2] ?? 1440), H = Number(process.argv[3] ?? 900);
const parts = new Set((process.argv[4] ?? 'transfer,reverse,jumps,hover,click,info').split(','));
const STEP = Number(process.env.STEP ?? 30);
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const tag = `${W}x${H}`;
const mobile = W < 700;
const IDS = ['software', 'ia', 'sites', 'produtos', 'processo', 'modelos'];
const dir = `${OUT}/${tag}`;
fs.mkdirSync(dir, { recursive: true });

const { browser, page, logs } = await launch({ width: W, height: H }, { touch: mobile });
await page.goto(`${BASE}/${process.env.QUERY ?? (mobile ? "?matter=C" : "?matter=B")}`, { waitUntil: "load" });
await page.waitForFunction(() => !!window.__creatixScene, null, { timeout: 90000 });
await page.waitForFunction(() => !document.documentElement.classList.contains('intro'), null, { timeout: 120000 });
await page.waitForTimeout(2500);
await page.evaluate(() => { const s = window.__creatixScene; s.fixDpr(); s.freezeTime(true); document.documentElement.style.scrollBehavior = 'auto'; s.pause(); });

const raf2 = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const go = async (y) => { await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), y); await raf2(); };
const stepScene = (n = 4, dt = 0.05) => page.evaluate(([n, dt]) => { for (let i = 0; i < n; i++) window.__creatixScene.step(dt); }, [n, dt]);
const shot = (name) => page.screenshot({ path: `${dir}/${name}.png` });
const sheet = (prefix, files, cols, name, label = true) => {
  if (!files.length) return;
  const args = [...files.map((f) => `${dir}/${f}`), '-tile', `${cols}x`, '-geometry', `${Math.round(W / cols < 330 ? 330 : W / cols)}x+3+3`, '-background', '#0b0b0b'];
  if (label) args.unshift('-label', '%t', '-pointsize', '14', '-fill', 'white');
  spawnSync('montage', [...args, `${dir}/${name}.png`]);
};

const scan = await page.evaluate(([step]) => {
  const sc = window.__creatixScene, vh = innerHeight;
  const max = document.documentElement.scrollHeight - vh;
  const rows = [];
  for (let y = 0; y <= max; y += step) { window.scrollTo({ top: y, behavior: 'instant' }); rows.push({ y, t: sc.timelines() }); }
  window.scrollTo({ top: 0, behavior: 'instant' });
  return { vh, max, rows };
}, [10]);
const firstY = (id, f) => scan.rows.find((r) => f(r.t[id]))?.y ?? null;
const lastY = (id, f) => [...scan.rows].reverse().find((r) => f(r.t[id]))?.y ?? null;
const map = {};
for (const id of IDS) map[id] = { fragStart: firstY(id, (t) => t.pFrag > 0.001), fragEnd: firstY(id, (t) => t.pFrag >= 0.999), formStart: firstY(id, (t) => t.pForm > 0), formEnd: firstY(id, (t) => t.pForm >= 0.999) };
fs.writeFileSync(`${dir}/map.json`, JSON.stringify(map, null, 1));
const gapRange = (k) => {
  // vão k → k+1 (k = -1: reservatório → 1º objeto; k = 5: último → reservatório)
  const A = k >= 0 ? map[IDS[k]] : null, B = k < 5 ? map[IDS[k + 1]] : null;
  const y0 = A ? A.fragStart - 0.1 * scan.vh : B.formStart - 0.1 * scan.vh;
  const y1 = B ? B.formEnd + 0.05 * scan.vh : A.fragEnd + 0.1 * scan.vh;
  return [Math.max(0, Math.round(y0)), Math.min(scan.max, Math.round(y1))];
};

async function frame(prefix, y, i) {
  await go(y);
  await stepScene(3);
  const name = `${prefix}-${String(i).padStart(3, '0')}-y${y}`;
  await shot(name);
  return name + '.png';
}

const report = { W, H, map };
if (parts.has('transfer') || parts.has('reverse')) {
  for (let k = -1; k <= 5; k++) {
    if (ONLY && !ONLY.includes(String(k))) continue;
    const [y0, y1] = gapRange(k);
    const ys = []; for (let y = y0; y <= y1; y += STEP) ys.push(y);
    const gname = `gap${k + 1}`;
    if (parts.has('transfer')) {
      const files = [];
      for (let i = 0; i < ys.length; i++) files.push(await frame(`${gname}-f`, ys[i], i));
      sheet(gname, files, mobile ? 8 : 5, `sheet-${gname}-fwd`);
      // metadados por quadro (c da cadeia)
      report[gname] = { y0, y1, frames: ys.length };
    }
    if (parts.has('reverse')) {
      const files = [];
      await go(Math.min(scan.max, y1 + 200));
      await stepScene(6);
      for (let i = ys.length - 1; i >= 0; i--) files.push(await frame(`${gname}-r`, ys[i], ys.length - 1 - i));
      sheet(gname, files, mobile ? 8 : 5, `sheet-${gname}-rev`);
    }
  }
}

if (parts.has('jumps')) {
  const bad = [];
  const ys = []; for (let y = 0; y < scan.max; y += 0.6 * scan.vh) ys.push(Math.round(y));
  const sig = async () => page.evaluate(() => { const s = window.__creatixScene.sceneState(); return JSON.stringify({ m: s.matter, t: s.timelines }); });
  for (const y of [...ys, ...ys.slice().reverse(), 123, scan.max, 17]) {
    await go(y); await stepScene(2);
    const a = await sig();
    await go(0); await go(y); await stepScene(2);
    const b = await sig();
    if (a !== b) bad.push(y);
  }
  report.jumpMismatch = bad;
  console.log('saltos: divergências', bad.length);
}

if (parts.has('hover') || parts.has('click')) {
  for (const id of IDS) {
    if (ONLY && !ONLY.includes(id)) continue;
    const m = map[id];
    // meio da permanência: objeto inteiro
    const yHold = Math.round((m.formEnd + Math.min(m.fragStart, m.formEnd + 0.2 * scan.vh)) / 2);
    await go(yHold); await stepScene(6);
    const b = await page.evaluate((id) => window.__creatixScene.debugBounds().find((o) => o.id === id)?.bounds, id);
    if (!b) { console.log('sem bounds para', id); continue; }
    const pts = [[0.3, 0.35], [0.5, 0.5], [0.7, 0.65]].map(([u, v]) => ({ x: Math.round(b.x + b.w * u), y: Math.round(b.y + b.h * v) }));
    if (parts.has('hover')) {
      const files = [];
      for (let i = 0; i < pts.length; i++) {
        await page.evaluate(([x, y]) => window.__creatixScene.pointer(x, y, true), [pts[i].x, pts[i].y]);
        await stepScene(10, 0.03);
        const hi = await page.evaluate(() => window.__creatixScene.hoverInfo());
        console.log(`hover ${id} #${i}`, JSON.stringify(hi));
        const name = `hover-${id}-${i}`;
        await page.screenshot({ path: `${dir}/${name}.png`, clip: { x: Math.max(0, Math.round(b.x - 40)), y: Math.max(0, Math.round(b.y - 40)), width: Math.min(W, Math.round(b.w + 80)), height: Math.min(H, Math.round(b.h + 80)) } });
        files.push(name + '.png');
      }
      await page.evaluate(() => window.__creatixScene.pointer(5, 5, false));
      await stepScene(30, 0.03);
      sheet('hover', files, 3, `sheet-hover-${id}`);
    }
    if (parts.has('click')) {
      // acha um ponto que acerta
      let hit = null;
      for (const p of [...pts, { x: Math.round(b.x + b.w / 2), y: Math.round(b.y + b.h * 0.4) }]) {
        await page.evaluate(([x, y]) => window.__creatixScene.tap(x, y), [p.x, p.y]);
        await stepScene(1, 0.016);
        const st = await page.evaluate(() => window.__creatixScene.clickState());
        if (st[id]) { hit = p; break; }
      }
      if (!hit) { console.log('clique não acertou', id); continue; }
      await go(yHold); await stepScene(100, 0.05); // zera (clique anterior termina em ~3 s)
      await page.evaluate(([x, y]) => window.__creatixScene.tap(x, y), [hit.x, hit.y]);
      const times = [0, 0.2, 0.5, 1.0, 1.5, 2.5, 3.5];
      const files = [];
      let t = 0;
      const clip = { x: Math.max(0, Math.round(b.x - 60)), y: Math.max(0, Math.round(b.y - 60)), width: Math.min(W, Math.round(b.w + 120)), height: Math.min(H, Math.round(b.h + 120)) };
      for (const tt of times) {
        const dt = tt - t;
        if (dt > 0) { const n = Math.max(1, Math.round(dt / 0.016)); await page.evaluate(([n, d]) => { for (let i = 0; i < n; i++) window.__creatixScene.step(d); }, [n, dt / n]); }
        else await stepScene(1, 0.0001);
        t = tt;
        const name = `click-${id}-t${tt.toFixed(1)}`;
        await page.screenshot({ path: `${dir}/${name}.png`, clip });
        files.push(name + '.png');
        if (tt === 0.5) { // segundo clique durante a fragmentação: deve ser ignorado
          await page.evaluate(([x, y]) => window.__creatixScene.tap(x, y), [hit.x, hit.y]);
          await stepScene(1, 0.0001);
          const st = await page.evaluate(() => window.__creatixScene.clickState());
          report[`lock-${id}`] = st[id];
        }
      }
      sheet('click', files, 4, `sheet-click-${id}`);
    }
  }
}

if (parts.has('info')) {
  const rows = [];
  for (let y = 0; y <= scan.max; y += Math.round(scan.vh * 0.25)) {
    await go(y); await stepScene(2);
    const mi = await page.evaluate(() => window.__creatixScene.matterInfo());
    rows.push({ y, calls: mi.calls, active: mi.active.join(',') });
  }
  report.draw = rows;
  const calls = rows.map((r) => r.calls);
  console.log(`chamadas de desenho: máx ${Math.max(...calls)}, mediana ${calls.sort((a, b) => a - b)[Math.floor(calls.length / 2)]}`);
}

fs.writeFileSync(`${dir}/flow-report.json`, JSON.stringify(report, null, 1));
const errs = logs.filter((l) => !/GPU stall|KHR_parallel|GL Driver/.test(l));
console.log(errs.length ? 'CONSOLE:\n' + errs.join('\n') : 'console limpo');
await browser.close();
