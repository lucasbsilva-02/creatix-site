/**
 * Sincronização objeto × rolagem na página real (PLAN-v6 §2, §9). Inicie `npx vite --port 5199 --strictPort`.
 *   node tests/visual/sync.mjs [W] [H] [partes]     (OUT = pasta das capturas; partes = map,shots,hover,logo,dist)
 *
 * map   : rolagem lenta (passos de 10 px) e rápida (saltos de 0,6 vh e scrollTo direto) → mapa de timeline por objeto,
 *         em px de rolagem: palco entra, começa a formar, título na leitura, formado, permanência, começa a desfazer,
 *         desfeito, palco sai. Verifica formStart ≥ palco visível, |formEnd − titleRead| ≤ 2% vh, fragEnd antes de o
 *         palco sair e permanência ≥ piso.
 * shots : quadros A, B, C, D de cada objeto (formando 35%, 75%, inteiro, desfazendo 50%).
 * hover : entrada / permanência / saída em cada parte interativa de cada objeto.
 * logo  : logo 0→1 (deslocamento por passo) e a saída com a seção 1.
 * dist  : distância hero → seção 2 antes/depois.
 */
import fs from 'node:fs';
import { launch, OUT, BASE } from './lib.mjs';

const W = Number(process.argv[2] ?? 1440), H = Number(process.argv[3] ?? 900);
const parts = new Set((process.argv[4] ?? 'map,shots,hover,logo,dist').split(','));
const tag = `${W}x${H}`;
const mobile = W < 700;
const IDS = ['software', 'ia', 'sites', 'produtos', 'processo', 'modelos'];
const TL = mobile ? { read: 0.55, hold: 0.15, win: [0.7, 0.95] } : { read: 0.4, hold: 0.2, win: [0.78, 1.05] };

const { browser, page, logs } = await launch({ width: W, height: H }, { touch: mobile });
await page.goto(`${BASE}/`, { waitUntil: 'load' });
await page.waitForFunction(() => !!window.__creatixScene, null, { timeout: 90000 });
await page.waitForFunction(() => !document.documentElement.classList.contains('intro'), null, { timeout: 120000 });
await page.waitForTimeout(2500);
await page.evaluate(() => { window.__creatixScene.fixDpr(); document.documentElement.style.scrollBehavior = 'auto'; });
await page.evaluate(() => window.__creatixScene.pause());

const raf2 = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const go = async (y) => { await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), y); await raf2(); };
const settle = async (n = 6) => { await page.evaluate((n) => { for (let i = 0; i < n; i++) window.__creatixScene.step(0.05); }, n); };
const shot = (name, clip) => page.screenshot({ path: `${OUT}/${name}.png`, ...(clip ? { clip } : {}) });
const result = { W, H };

/* ---------------------------------------------------------------------------------- mapa de timeline */
// varredura dentro da página (uma chamada): para cada y, as timelines e as caixas dos palcos
const scan = await page.evaluate(([step]) => {
  const sc = window.__creatixScene, vh = innerHeight;
  const max = document.documentElement.scrollHeight - vh;
  const rows = [];
  for (let y = 0; y <= max; y += step) {
    window.scrollTo({ top: y, behavior: 'instant' });
    rows.push({ y, t: sc.timelines() });
  }
  window.scrollTo({ top: 0, behavior: 'instant' });
  return { vh, max, rows };
}, [10]);
fs.writeFileSync(`${OUT}/sync-scan-${tag}.json`, JSON.stringify({ vh: scan.vh, max: scan.max, n: scan.rows.length }));
const vh = scan.vh;
const firstY = (id, f) => scan.rows.find((r) => f(r.t[id]))?.y ?? null;
const map = {};
const checks = [];
for (const id of IDS) {
  const m = {
    stageEnters: firstY(id, (t) => t.stageTop < vh),
    formStart: firstY(id, (t) => t.pForm > 0),
    titleRead: firstY(id, (t) => t.titleTop <= t.read * vh),
    formEnd: firstY(id, (t) => t.pForm >= 0.999),
    fragStart: firstY(id, (t) => t.pFrag > 0.001),
    fragEnd: firstY(id, (t) => t.pFrag >= 0.999),
    stageLeaves: firstY(id, (t) => t.stageTop + t.stageH < 0),
  };
  m.hold = m.fragStart != null && m.formEnd != null ? m.fragStart - m.formEnd : null;
  map[id] = m;
  const ok = (name, v, msg) => checks.push({ id, name, ok: !!v, msg });
  // v7: janela de formação ≈ 2× a v6 (desktop ≈ 0,9–1,0 vh, mobile ≈ 0,8 vh); começa com o palco ainda abaixo da viewport
  // (as partículas já descem do objeto anterior), mas nunca antes do fim da fragmentação do anterior (menos 0,15 vh)
  const win = (m.formEnd - m.formStart) / vh;
  ok('janela de formação em vh', win >= TL.win[0] && win <= TL.win[1], `${win.toFixed(2)} vh`);
  const prev = IDS[IDS.indexOf(id) - 1];
  if (prev) ok('formação só depois da saída do anterior (−0,15 vh)', m.formStart >= map[prev].fragEnd - 0.15 * vh, `${m.formStart} vs ${map[prev].fragEnd}`);
  ok('|formEnd − titleRead| ≤ 2% vh', Math.abs(m.formEnd - m.titleRead) <= 0.02 * vh + 10, `${m.formEnd} vs ${m.titleRead}`);
  ok('fragEnd antes de o palco sair', m.fragEnd != null && (m.stageLeaves == null || m.fragEnd < m.stageLeaves), `${m.fragEnd} vs ${m.stageLeaves}`);
  ok('permanência ≥ piso', m.hold >= TL.hold * vh - 10, `${m.hold} vs ${TL.hold * vh}`);
}
result.map = map;
result.checks = checks.filter((c) => !c.ok);
console.log(`[${tag}] mapa de timeline (px de rolagem; vh = ${vh})`);
console.table(map);
console.log(result.checks.length ? 'FALHAS:\n' + result.checks.map((c) => `  ${c.id}: ${c.name} (${c.msg})`).join('\n') : 'todas as verificações do mapa passaram');

if (parts.has('map')) {
  // rolagem rápida: saltos de 0,6 vh e scrollTo direto; o resultado tem de ser igual ao da varredura lenta (função do quadro)
  const nearest = (y) => scan.rows[Math.min(scan.rows.length - 1, Math.round(y / 10))];
  const bad = [];
  const ys = [];
  for (let y = 0; y < scan.max; y += 0.6 * vh) ys.push(Math.round(y));
  for (const y of [...ys, ...ys.slice().reverse(), 123, scan.max, 17, Math.round(scan.max / 2)]) {
    await go(y);
    const t = await page.evaluate(() => window.__creatixScene.timelines());
    const ref = nearest(Math.round(y / 10) * 10);
    for (const id of IDS) {
      // a varredura é em passos de 10 px: tolerância de ~0,03 em pForm/pFrag
      const tol = 0.06;
      if (Math.abs(t[id].pForm - ref.t[id].pForm) > tol && Math.abs(Math.round(y / 10) * 10 - y) < 1) bad.push({ y, id, a: t[id].pForm, b: ref.t[id].pForm });
      if (Math.abs(t[id].pFrag - ref.t[id].pFrag) > tol && Math.abs(Math.round(y / 10) * 10 - y) < 1) bad.push({ y, id, a: t[id].pFrag, b: ref.t[id].pFrag, k: 'frag' });
    }
  }
  result.fastMismatch = bad.length;
  console.log(`rolagem rápida: ${bad.length} divergências em relação à lenta`);
  await go(0);
}

/* ------------------------------------------------------------------------------- quadros A, B, C, D */
const yWhere = (id, f, prefer = 'first') => {
  const rows = scan.rows.filter((r) => f(r.t[id]));
  if (!rows.length) return null;
  return prefer === 'first' ? rows[0].y : rows[Math.floor(rows.length / 2)].y;
};
const stageClip = async (id) => {
  const t = await page.evaluate(() => window.__creatixScene.timelines());
  const cy = t[id].stageCy;
  const h = Math.min(H, Math.max(t[id].stageH * 1.3, 420));
  const w = Math.min(W, mobile ? W : Math.max(700, h * 1.4));
  return { x: Math.max(0, Math.round(W / 2 - w / 2)), y: Math.max(0, Math.round(Math.min(H - h, cy - h / 2))), width: Math.round(w), height: Math.round(h) };
};
const frames = {};
if (parts.has('shots')) {
  for (const id of IDS) {
    const A = yWhere(id, (t) => t.pForm >= 0.35, 'first');
    const B = yWhere(id, (t) => t.pForm >= 0.75, 'first');
    const C = yWhere(id, (t) => t.pForm >= 0.999 && t.pFrag <= 0.001, 'mid');
    const D = yWhere(id, (t) => t.pFrag >= 0.5, 'first');
    frames[id] = { A, B, C, D };
    for (const [k, y] of Object.entries({ A, B, C, D })) {
      if (y == null) continue;
      await go(y);
      await settle(5);
      await shot(`sync-${tag}-${id}-${k}`);
    }
  }
  result.frames = frames;
  console.log('quadros A/B/C/D (scrollY):', JSON.stringify(frames));
}

/* ------------------------------------------------------------------------------------------------ hover */
if (parts.has('hover')) {
  const adv = (sec) => page.evaluate((sec) => { for (let t = 0; t < sec - 1e-9; t += 1 / 30) window.__creatixScene.step(1 / 30); }, sec);
  const info = () => page.evaluate(() => ({ h: window.__creatixScene.hoverInfo(), m: window.__creatixScene.matterInfo() }));
  const hov = {};
  for (const id of IDS) {
    const C = yWhere(id, (t) => t.pForm >= 0.999 && t.pFrag <= 0.001, 'mid');
    if (C == null) continue;
    await page.mouse.move(2, H - 2);
    await go(C);
    await page.evaluate(() => { window.__creatixScene.freezeTime(true); });
    await settle(4);
    const pts = await page.evaluate((id) => window.__creatixScene.hoverPoints(id), id);
    const clip = await stageClip(id);
    const rec = { parts: pts.length, perPart: [] };
    // um ponto de cada parte interativa (todas as submalhas / servidores / elos) + o centro do palco
    const targets = pts.filter((p) => p.x > 0 && p.x < W && p.y > 0 && p.y < H);
    for (let i = 0; i < Math.min(targets.length, 4); i++) {
      const p = targets[i];
      await page.mouse.move(2, H - 2);
      await adv(1.2);
      const base = await info();
      await page.mouse.move(p.x - 20, p.y - 10);
      await page.mouse.move(p.x, p.y, { steps: 3 });
      await adv(0.05);
      await shot(`sync-${tag}-${id}-hover${i}-0in`, clip);
      await adv(0.55);
      const mid = await info();
      await shot(`sync-${tag}-${id}-hover${i}-1hold`, clip);
      await adv(0.6);
      // sair
      await page.mouse.move(2, H - 2);
      await adv(0.3);
      await shot(`sync-${tag}-${id}-hover${i}-2out`, clip);
      await adv(1.0);
      const after = await info();
      rec.perPart.push({ x: Math.round(p.x), y: Math.round(p.y), entered: mid.h.S > 0.9, S: +mid.h.S.toFixed(3), idAtHover: mid.h.id, particlesOn: mid.m.active.join(','), after: after.h.S });
      if (i === 0) await shot(`sync-${tag}-${id}-hover-after`, clip);
      void base;
    }
    // hysteresis: deslizar o ponteiro por dentro do casco sem piscar
    if (targets[0]) {
      await page.mouse.move(targets[0].x, targets[0].y, { steps: 2 });
      await adv(0.7);
      let flicker = 0, prev = (await info()).h.S;
      const bb = await page.evaluate(() => window.__creatixScene.debugBounds().find((x) => x.id !== 'logo')?.bounds);
      const c = bb ? { x: bb.x, width: bb.w } : clip;
      for (let k = 0; k <= 12; k++) {
        await page.mouse.move(c.x + (c.width * (0.3 + 0.4 * k / 12)), targets[0].y);
        await adv(0.1);
        const S = (await info()).h.S;
        if (S < prev - 0.05) flicker++;
        prev = S;
      }
      rec.flicker = flicker;
    }
    await page.mouse.move(2, H - 2);
    await adv(1.2);
    await page.evaluate(() => { window.__creatixScene.freezeTime(false); });
    hov[id] = rec;
  }
  result.hover = hov;
  console.log('hover:', JSON.stringify(hov, null, 1));
}

/* ------------------------------------------------------------------------------------------ toque (pulso) */
if (parts.has('tap')) {
  const adv = (sec) => page.evaluate((sec) => { for (let t = 0; t < sec - 1e-9; t += 1 / 30) window.__creatixScene.step(1 / 30); }, sec);
  const tap = {};
  for (const id of IDS) {
    const C = yWhere(id, (t) => t.pForm >= 0.999 && t.pFrag <= 0.001, 'mid');
    if (C == null) continue;
    await go(C); await settle(4);
    const pts = await page.evaluate((id) => window.__creatixScene.hoverPoints(id), id);
    const p = pts.find((q) => q.x > 0 && q.x < W && q.y > 0 && q.y < H);
    if (!p) { tap[id] = 'sem ponto visível'; continue; }
    const clip = await stageClip(id);
    await page.evaluate(([x, y]) => window.__creatixScene.tap(x, y), [p.x, p.y]);
    await adv(0.4); const up = await page.evaluate(() => window.__creatixScene.hoverInfo().S); await shot(`sync-${tag}-${id}-tap-0up`, clip);
    await adv(0.5); const hold = await page.evaluate(() => window.__creatixScene.hoverInfo().S); await shot(`sync-${tag}-${id}-tap-1hold`, clip);
    await adv(1.3); const down = await page.evaluate(() => window.__creatixScene.hoverInfo().S); await shot(`sync-${tag}-${id}-tap-2down`, clip);
    await adv(0.6);
    tap[id] = { up: +up.toFixed(2), hold: +hold.toFixed(2), down: +down.toFixed(2), end: await page.evaluate(() => window.__creatixScene.hoverInfo().S) };
  }
  result.tap = tap;
  console.log('toque:', JSON.stringify(tap));
}

/* ------------------------------------------------------------------------------------------------- logo */
if (parts.has('logo')) {
  const y1 = Math.round(await page.evaluate(([read]) => {
    const t = document.querySelector('section[data-state="1"] h2.title');
    return t.getBoundingClientRect().top + scrollY - read * innerHeight;
  }, [TL.read]));
  await go(0);
  await settle(24);
  const rows = [];
  const step = 10;
  for (let y = 0; y <= y1 + 2.4 * vh; y += step) {
    await go(y);
    await page.evaluate(() => window.__creatixScene.renderNow());
    const b = await page.evaluate(() => {
      const l = window.__creatixScene.debugBounds().find((x) => x.id === 'logo');
      return { logo: l ? { cx: l.bounds.x + l.bounds.w / 2, cy: l.bounds.y + l.bounds.h / 2, w: l.bounds.w } : null, info: window.__creatixScene.logoInfo() };
    });
    rows.push({ y, ...b });
  }
  const d = [];
  const dd = [];
  for (let i = 1; i < rows.length; i++) {
    if (rows[i].y <= y1 && rows[i].logo && rows[i - 1].logo) d.push(Math.hypot(rows[i].logo.cx - rows[i - 1].logo.cx, rows[i].logo.cy - rows[i - 1].logo.cy));
    if (rows[i].logo && rows[i - 1].logo) dd.push(Math.hypot(rows[i].logo.cx - rows[i - 1].logo.cx, rows[i].logo.cy - rows[i - 1].logo.cy));
  }
  console.log('linhas com logo:', rows.filter((r) => r.logo).length, 'de', rows.length, JSON.stringify(rows.slice(0, 3)));
  const sd = [...d].sort((a, b) => a - b), med = sd[Math.floor(sd.length / 2)];
  // sem os 8% extremos do vão (partida e chegada suaves por construção)
  const k = Math.max(1, Math.round(d.length * 0.08));
  const inner = d.slice(k, d.length - k);
  const logo = { y1, steps: d.length, median: +med.toFixed(2), max: +Math.max(...d).toFixed(2), ratio: +(Math.max(...d) / med).toFixed(2), ratioInner: +(Math.max(...inner) / med).toFixed(2),
    visibleUntil: rows.filter((r) => r.info.visible).map((r) => r.y).pop() };
  result.logo = logo;
  console.log('logo 0→1:', JSON.stringify(logo));
  const picks = [0, 0.15, 0.3, 0.5, 0.7, 0.85, 1.0].map((f) => Math.round(f * y1));
  const exitPicks = [y1 + 0.4 * vh, y1 + 0.8 * vh, y1 + 1.2 * vh, y1 + 1.6 * vh].map(Math.round);
  let i = 0;
  for (const y of [...picks, ...exitPicks]) {
    await go(y);
    await settle(3);
    await shot(`sync-${tag}-logo-${String(i++).padStart(2, '0')}-${y}`);
  }
}

/* ------------------------------------------------------------------------------------------- distâncias */
if (parts.has('dist')) {
  const measure = () => page.evaluate(() => {
    const top = (sel) => document.querySelector(sel).getBoundingClientRect().top + scrollY;
    const r = (sel) => document.querySelector(sel).getBoundingClientRect();
    return { hero: Math.round(top('#inicio')), sec1: Math.round(top('#sobre')), sec2: Math.round(top('#servicos')), heroH: Math.round(r('#inicio').height), sec1H: Math.round(r('#sobre').height), doc: document.documentElement.scrollHeight };
  });
  const after = await measure();
  await page.evaluate((m) => document.documentElement.style.setProperty('--zone-sm', m ? '90svh' : '120svh'), mobile);
  await raf2();
  const before = await measure();
  await page.evaluate(() => document.documentElement.style.removeProperty('--zone-sm'));
  await raf2();
  result.dist = { before, after, heroToSec2Before: before.sec2 - before.hero, heroToSec2After: after.sec2 - after.hero, heroToSec1Before: before.sec1 - before.hero, heroToSec1After: after.sec1 - after.hero };
  console.log('hero→seção 2 (px):', JSON.stringify(result.dist));
}

fs.writeFileSync(`${OUT}/sync-result-${tag}.json`, JSON.stringify(result, null, 1));
const errs = logs.filter((l) => !l.includes('GPU stall'));
console.log(errs.join('\n') || 'sem erros de console');
await browser.close();
