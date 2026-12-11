/**
 * Medição de desempenho da página inteira (Playwright + CDP). Uso:
 *   BASE=http://localhost:5300 node tests/perf/measure.mjs --label base-desktop [--w 1440 --h 900] [--mobile] [--cpu 4]
 *        [--speed 1500] [--toggle noshadow,dpr1,nomatter,nodust,nosolids] [--profile] [--trace]
 *
 * BASE:  build de produção (sem ganchos de debug) ou build `--mode development` (expõe window.__creatixScene e
 *        window.__creatixExperience, necessários para --toggle e renderer.info).
 * Saída: JSON em OUT (padrão /tmp/claude-0/s/164995823113/scratchpad/v7-perf/<label>.json) e resumo no stdout.
 *
 * ATENÇÃO: o CSS tem `html { scroll-behavior: smooth }`; todo scrollTo programático usa behavior:"instant" (senão a rolagem anima e a medição é inválida).
 * O que mede durante uma rolagem contínua (rAF + scrollTo) pela página toda, depois da abertura:
 *  - distribuição dos deltas de rAF (mediana, p95, p99, >16,7/33/50 ms) e FPS efetivo;
 *  - long tasks (PerformanceObserver), Performance.getMetrics (ScriptDuration, LayoutDuration, RecalcStyleDuration,
 *    LayoutCount, RecalcStyleCount, TaskDuration);
 *  - ganchos injetados: nº de rAF registrados por quadro, listeners de scroll/wheel/pointer/resize, chamadas a
 *    getBoundingClientRect / offsetHeight / getComputedStyle por quadro, drawElements/drawArrays por quadro,
 *    quadros com passe de sombra (framebuffer não nulo), useProgram, tamanho do canvas, DPR;
 *  - perfil de CPU (Profiler) com as funções de maior tempo próprio (--profile);
 *  - trace (Tracing) com a soma de tempo por thread (renderer main, compositor, raster, CrGpuMain) (--trace).
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire('/home/user/creatix-site/');
const { chromium } = require('playwright');

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i < 0 ? d : (argv[i + 1]?.startsWith('--') || argv[i + 1] === undefined ? true : argv[i + 1]); };
const has = (k) => argv.includes(`--${k}`);

const BASE = process.env.BASE ?? 'http://localhost:5300';
const OUT = process.env.OUT ?? '/tmp/claude-0/s/164995823113/scratchpad/v7-perf';
const label = opt('label', 'run');
const mobile = has('mobile');
const W = Number(opt('w', mobile ? 390 : 1440));
const H = Number(opt('h', mobile ? 844 : 900));
const CPU = Number(opt('cpu', 1));
const SPEEDS = String(opt('speed', '1500,300')).split(',').map(Number);
const TOGGLES = String(opt('toggle', '')).split(',').filter(Boolean);
const query = String(opt('q', ''));
const DPR = Number(opt('dpr', mobile ? 2 : 1));
fs.mkdirSync(OUT, { recursive: true });

const GL_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

/** Ganchos injetados antes de qualquer script da página. */
const INIT = (hc) => {
  // o sandbox tem 4 núcleos => detectTier() escolheria 'low'; simula máquina real (hc núcleos, 8 GB)
  Object.defineProperty(Navigator.prototype, 'hardwareConcurrency', { get: () => hc.cores, configurable: true });
  Object.defineProperty(Navigator.prototype, 'deviceMemory', { get: () => hc.mem, configurable: true });
  const S = (window.__perf = {
    frameNo: 0, rafRegs: 0, rafPerFrame: [], rects: 0, offs: 0, cs: 0, rectsPerFrame: [], offsPerFrame: [],
    draws: 0, drawsPerFrame: [], shadowFrames: 0, fboDraws: 0, programs: 0, useProgram: 0, listeners: {}, long: [],
    cur: { rafRegs: 0, rects: 0, offs: 0, draws: 0, fbo: 0 }, collecting: false, rafLoops: new Set(),
  });
  const origRAF = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => {
    S.rafRegs++; S.cur.rafRegs++;
    return origRAF((t) => cb(t));
  };
  const origAdd = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, fn, o) {
    if (['scroll', 'wheel', 'pointermove', 'pointerdown', 'mousemove', 'resize', 'touchstart', 'touchmove'].includes(type)) {
      const who = this === window ? 'window' : this === document ? 'document' : this.nodeName ?? 'target';
      const passive = o && typeof o === 'object' ? !!o.passive : false;
      const k = `${who}:${type}${passive ? ':passive' : ''}`;
      S.listeners[k] = (S.listeners[k] ?? 0) + 1;
    }
    return origAdd.call(this, type, fn, o);
  };
  const origRect = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function () { S.rects++; S.cur.rects++; return origRect.call(this); };
  for (const prop of ['offsetHeight', 'offsetWidth', 'offsetTop', 'clientHeight', 'clientWidth', 'scrollHeight']) {
    const d = Object.getOwnPropertyDescriptor(HTMLElement.prototype, prop) ?? Object.getOwnPropertyDescriptor(Element.prototype, prop);
    if (!d?.get) continue;
    Object.defineProperty(HTMLElement.prototype, prop, { get() { S.offs++; S.cur.offs++; return d.get.call(this); }, configurable: true });
  }
  const origCS = window.getComputedStyle;
  window.getComputedStyle = function (...a) { S.cs++; return origCS.apply(this, a); };
  for (const proto of [WebGL2RenderingContext.prototype]) {
    for (const fn of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const o = proto[fn];
      proto[fn] = function (...a) {
        S.draws++; S.cur.draws++;
        if (this.__fbo) S.cur.fbo++;
        return o.apply(this, a);
      };
    }
    const bf = proto.bindFramebuffer;
    proto.bindFramebuffer = function (t, f) { this.__fbo = !!f; return bf.call(this, t, f); };
    const up = proto.useProgram;
    proto.useProgram = function (p) { S.useProgram++; return up.call(this, p); };
    const lp = proto.linkProgram;
    proto.linkProgram = function (p) { S.programs++; return lp.call(this, p); };
  }
  new PerformanceObserver((l) => { for (const e of l.getEntries()) S.long.push([+e.startTime.toFixed(1), +e.duration.toFixed(1)]); }).observe({ entryTypes: ['longtask'] });
};

const pct = (a, p) => a[Math.min(a.length - 1, Math.floor(a.length * p))];
const r1 = (v) => +v.toFixed(1);

async function main() {
  const browser = await chromium.launch({ args: GL_ARGS });
  const ctx = await browser.newContext({
    viewport: { width: W, height: H }, deviceScaleFactor: DPR, hasTouch: mobile, isMobile: mobile,
    userAgent: mobile ? 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Mobile Safari/537.36' : undefined,
  });
  const page = await ctx.newPage();
  const logs = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(`[${m.type()}] ${m.text().slice(0, 200)}`); });
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  await page.addInitScript(INIT, { cores: Number(opt('cores', 8)), mem: Number(opt('mem', 8)) });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  const result = { label, base: BASE, viewport: [W, H], dpr: DPR, cpu: CPU, toggles: TOGGLES, runs: {} };

  const t0 = Date.now();
  await page.goto(`${BASE}/${query}`, { waitUntil: 'load' });
  // espera o chunk 3D e o fim da abertura (wheel pula)
  await page.waitForFunction(() => document.documentElement.classList.contains('webgl-ready') || document.documentElement.classList.contains('no-webgl'), null, { timeout: 60000 });
  await page.mouse.move(W / 2, H / 2);
  await page.mouse.wheel(0, 1);
  await page.waitForFunction(() => !document.documentElement.classList.contains('intro'), null, { timeout: 40000 });
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(2500);
  result.tIntroDoneMs = Date.now() - t0;
  result.webgl = await page.evaluate(() => !document.documentElement.classList.contains('no-webgl'));
  result.page = await page.evaluate(() => ({
    scrollHeight: document.documentElement.scrollHeight, listeners: window.__perf.listeners, rafRegsTotal: window.__perf.rafRegs,
    programsLinked: window.__perf.programs, canvas: (() => { const c = document.querySelector('#scene'); return c ? { w: c.width, h: c.height, cssW: c.clientWidth, cssH: c.clientHeight } : null; })(),
    tierHint: { hc: navigator.hardwareConcurrency, mem: navigator.deviceMemory }, imgs: document.images.length, fonts: [...document.fonts].filter((f) => f.status === 'loaded').length,
  }));

  if (TOGGLES.length) {
    await page.evaluate((tg) => {
      if (tg.includes('nocanvas')) { const st = document.createElement('style'); st.textContent = '#scene{display:none!important}'; document.head.appendChild(st); }
      if (tg.includes('nofixed')) { const st = document.createElement('style'); st.textContent = '.topbar{display:none!important}'; document.head.appendChild(st); }
    }, TOGGLES);
    const ok = await page.evaluate((tg) => {
      const e = window.__creatixExperience;
      if (!e) return tg.every((t) => t === 'nocanvas' || t === 'nofixed');
      if (tg.includes('noshadow')) e.rig.key.castShadow = false;
      if (tg.includes('fixdpr')) { e.grace = 1e9; e.setDpr(e.dprCap); }
      if (tg.includes('dpr1')) { e.dprCap = 1; e.setDpr(1); e.grace = 1e9; }
      const hide = (obj) => Object.defineProperty(obj, 'visible', { get: () => false, set() {}, configurable: true });
      if (tg.includes('nomatter')) hide(e.matter.group);
      if (tg.includes('nodust')) hide(e.dust.points);
      if (tg.includes('nosolids')) for (const o of e.solids.values()) hide(o.pivot);
      if (tg.includes('nologo')) hide(e.logoMesh);
      if (tg.includes('nolights')) { e.rig.rim.visible = false; e.rig.kick.visible = false; }
      return true;
    }, TOGGLES);
    if (!ok) console.warn('toggles exigem o build de desenvolvimento (window.__creatixExperience)');
    await page.waitForTimeout(1500);
  }

  if (CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });

  const total = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));

  for (const speed of SPEEDS) {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.waitForTimeout(1200);
    await page.evaluate(() => {
      const S = window.__perf;
      S.long.length = 0; S.cur = { rafRegs: 0, rects: 0, offs: 0, draws: 0, fbo: 0 };
      S.rafPerFrame = []; S.rectsPerFrame = []; S.offsPerFrame = []; S.drawsPerFrame = []; S.fboPerFrame = []; S.cs0 = S.cs; S.draws0 = S.draws;
    });
    const m0 = await metrics();
    if (has('profile')) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start'); }
    if (has('trace')) await cdp.send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline,gpu,viz,cc,benchmark', transferMode: 'ReturnAsStream' });
    const run = await page.evaluate(([total, speed]) => new Promise((resolve) => {
      const S = window.__perf;
      const ts = []; const marks = [];
      const t0 = performance.now();
      const step = (t) => {
        // contadores do quadro anterior
        S.rafPerFrame.push(S.cur.rafRegs); S.rectsPerFrame.push(S.cur.rects); S.offsPerFrame.push(S.cur.offs); S.drawsPerFrame.push(S.cur.draws); S.fboPerFrame.push(S.cur.fbo);
        S.cur = { rafRegs: 0, rects: 0, offs: 0, draws: 0, fbo: 0 };
        ts.push(t);
        const y = Math.min(total, ((t - t0) / 1000) * speed);
        window.scrollTo({ top: y, behavior: 'instant' });
        if (y < total) requestAnimationFrame(step);
        else resolve({ ts, long: S.long.slice() });
      };
      requestAnimationFrame(step);
    }), [total, speed]);
    let prof = null;
    if (has('profile')) prof = (await cdp.send('Profiler.stop')).profile;
    let traceSummary = null;
    if (has('trace')) {
      const done = new Promise((res) => cdp.once('Tracing.tracingComplete', res));
      await cdp.send('Tracing.end');
      const { stream } = await done;
      let data = '';
      for (;;) { const c = await cdp.send('IO.read', { handle: stream }); data += c.data; if (c.eof) break; }
      traceSummary = summarizeTrace(JSON.parse(data));
    }
    const m1 = await metrics();
    const d = run.ts.slice(1).map((v, i) => v - run.ts[i]);
    const sorted = [...d].sort((a, b) => a - b);
    const durS = (run.ts[run.ts.length - 1] - run.ts[0]) / 1000;
    const stat = await page.evaluate(() => {
      const S = window.__perf;
      const sum = (a) => a.reduce((x, y) => x + y, 0);
      const e = window.__creatixScene;
      return {
        rafPerFrame: sum(S.rafPerFrame) / S.rafPerFrame.length, rectsPerFrame: sum(S.rectsPerFrame) / S.rectsPerFrame.length,
        offsPerFrame: sum(S.offsPerFrame) / S.offsPerFrame.length, csPerFrame: (S.cs - S.cs0) / S.rafPerFrame.length,
        drawsPerFrame: sum(S.drawsPerFrame) / S.drawsPerFrame.length, framesWithDraws: S.drawsPerFrame.filter((n) => n > 0).length,
        framesWithShadowPass: S.fboPerFrame.filter((n) => n > 0).length, framesTotal: S.rafPerFrame.length,
        sceneInfo: e ? e.info() : null,
        canvas: (() => { const c = document.querySelector('#scene'); return { w: c.width, h: c.height }; })(),
      };
    });
    const nF = d.length;
    const delta = (k) => (m1[k] - m0[k]);
    result.runs[`speed${speed}`] = {
      seconds: r1(durS), frames: nF, fps: r1(nF / durS),
      frameMs: { median: r1(pct(sorted, 0.5)), p90: r1(pct(sorted, 0.9)), p95: r1(pct(sorted, 0.95)), p99: r1(pct(sorted, 0.99)), max: r1(sorted[sorted.length - 1]) },
      over: { '>16.7': d.filter((v) => v > 16.7 * 1.2).length, '>33': d.filter((v) => v > 33).length, '>50': d.filter((v) => v > 50).length, '>100': d.filter((v) => v > 100).length },
      longTasks: { count: run.long.length, totalMs: r1(run.long.reduce((a, b) => a + b[1], 0)), maxMs: run.long.length ? Math.max(...run.long.map((l) => l[1])) : 0 },
      cdpPerFrame: {
        scriptMs: r1((delta('ScriptDuration') * 1000) / nF), layoutMs: r1((delta('LayoutDuration') * 1000) / nF), styleMs: r1((delta('RecalcStyleDuration') * 1000) / nF),
        taskMs: r1((delta('TaskDuration') * 1000) / nF), layouts: +(delta('LayoutCount') / nF).toFixed(2), recalcs: +(delta('RecalcStyleCount') / nF).toFixed(2),
      },
      cdpTotals: { script: r1(delta('ScriptDuration') * 1000), layout: r1(delta('LayoutDuration') * 1000), style: r1(delta('RecalcStyleDuration') * 1000), task: r1(delta('TaskDuration') * 1000) },
      ...stat,
      cpuProfileTop: prof ? topFunctions(prof, 18) : undefined,
      trace: traceSummary ?? undefined,
    };
  }
  result.logs = logs.slice(0, 8);
  fs.writeFileSync(`${OUT}/${label}.json`, JSON.stringify(result, null, 1));
  console.log(JSON.stringify({ ...result, runs: Object.fromEntries(Object.entries(result.runs).map(([k, v]) => [k, { ...v, cpuProfileTop: undefined, trace: undefined }])) }, null, 1));
  for (const [k, v] of Object.entries(result.runs)) {
    if (v.cpuProfileTop) console.log(`\n== perfil de CPU (${k}) ==\n` + v.cpuProfileTop.map((f) => `${String(f.selfMs).padStart(8)} ms  ${f.name}  ${f.url}:${f.line}`).join('\n'));
    if (v.trace) console.log(`\n== trace (${k}) ==\n` + JSON.stringify(v.trace, null, 1));
  }
  await browser.close();
}

function topFunctions(profile, n) {
  const self = new Map();
  const nodes = new Map(profile.nodes.map((nd) => [nd.id, nd]));
  const dt = profile.timeDeltas;
  for (let i = 0; i < profile.samples.length; i++) {
    const id = profile.samples[i];
    self.set(id, (self.get(id) ?? 0) + (dt[i] ?? 0));
  }
  const agg = new Map();
  for (const [id, us] of self) {
    const cf = nodes.get(id).callFrame;
    const k = `${cf.functionName || '(anon)'}|${cf.url.split('/').pop()}|${cf.lineNumber}`;
    agg.set(k, (agg.get(k) ?? 0) + us / 1000);
  }
  return [...agg.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, ms]) => {
    const [name, url, line] = k.split('|');
    return { name, url, line: +line, selfMs: r1(ms) };
  });
}

function summarizeTrace(trace) {
  const events = trace.traceEvents ?? trace;
  const names = new Map();
  for (const e of events) if (e.ph === 'M' && e.name === 'thread_name') names.set(`${e.pid}:${e.tid}`, e.args.name);
  const byThread = new Map();
  let t0 = Infinity, t1 = -Infinity;
  for (const e of events) {
    if (e.ph !== 'X' || !e.dur) continue;
    const th = names.get(`${e.pid}:${e.tid}`) ?? `${e.pid}:${e.tid}`;
    t0 = Math.min(t0, e.ts); t1 = Math.max(t1, e.ts + e.dur);
    if (e.name === 'ThreadControllerImpl::RunTask' || e.name === 'ThreadPool_RunTask' || /^(RunTask|TaskQueueManager)/.test(e.name)) continue;
    const o = byThread.get(th) ?? { ms: 0, top: new Map() };
    // só eventos de nível raiz de trabalho: somar tudo duplicaria aninhados; usamos RunTask para o total
    byThread.set(th, o);
  }
  // total por thread = soma de RunTask (nível raiz)
  const tot = new Map();
  const nameTot = new Map();
  for (const e of events) {
    if (e.ph !== 'X' || !e.dur) continue;
    const th = names.get(`${e.pid}:${e.tid}`) ?? `${e.pid}:${e.tid}`;
    if (e.name === 'ThreadControllerImpl::RunTask' || e.name === 'ThreadPool_RunTask') tot.set(th, (tot.get(th) ?? 0) + e.dur / 1000);
    else if (/^(FunctionCall|UpdateLayoutTree|Layout|Paint|PrePaint|Layerize|Commit|RasterTask|ImageDecodeTask|GPUTask|DrawFrame|EvaluateScript|HitTest|IntersectionObserverController::computeIntersections|UpdateLayer|CompositeLayers|FireAnimationFrame|MinorGC|MajorGC|V8\.GC)/.test(e.name)) {
      const k = `${th} / ${e.name}`;
      nameTot.set(k, (nameTot.get(k) ?? 0) + e.dur / 1000);
    }
  }
  const spanMs = (t1 - t0) / 1000;
  return {
    spanMs: r1(spanMs),
    busyMsByThread: Object.fromEntries([...tot.entries()].filter(([, v]) => v > 5).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => [k, r1(v)])),
    topEvents: Object.fromEntries([...nameTot.entries()].sort((a, b) => b[1] - a[1]).slice(0, 18).map(([k, v]) => [k, r1(v)])),
  };
}

await main();
