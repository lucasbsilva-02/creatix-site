/**
 * Custo de quadro por seção, com recursos ligados/desligados (estimativa de GPU sob SwiftShader). Requer o build
 * `--mode development` (window.__creatixExperience / __creatixScene). Uso:
 *   BASE=http://localhost:5301 node tests/perf/gpu-sections.mjs [--label x] [--w 1440 --h 900] [--dpr 2] [--mobile] [--step 700]
 *       [--configs base,noshadow,nomatter,nodust,nosolids,dpr1,dpr1.5,nofx]
 *
 * Em cada posição de rolagem: espera a mola assentar, pausa o loop e mede N quadros de `renderNow()` (avança a
 * simulação + desenha) seguidos de uma readPixels 1×1 (que espera a GPU). jsMs = tempo da chamada (script + enfileiramento); gpuMs = tempo de
 * espera da readPixels (trabalho do processo de GPU, que no SwiftShader roda em CPU). Não é tempo de GPU real.
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire('/home/user/creatix-site/')('playwright');
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i < 0 ? d : argv[i + 1]; };
const BASE = process.env.BASE ?? 'http://localhost:5301';
const OUT = process.env.OUT ?? '/tmp/claude-0/s/164995823113/scratchpad/v7-perf';
const mobile = argv.includes('--mobile');
const W = Number(opt('w', mobile ? 390 : 1440)), H = Number(opt('h', mobile ? 844 : 900));
const DPR = Number(opt('dpr', mobile ? 2 : 2));
const STEP = Number(opt('step', 700));
const label = opt('label', 'gpu-sections');
const CONFIGS = String(opt('configs', 'base,noshadow,nomatter,nodust,nosolids,dpr1,nofx')).split(',');

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, hasTouch: mobile, isMobile: mobile });
const page = await ctx.newPage();
await page.addInitScript(() => {
  Object.defineProperty(Navigator.prototype, 'hardwareConcurrency', { get: () => 8 });
  Object.defineProperty(Navigator.prototype, 'deviceMemory', { get: () => 8 });
});
await page.goto(BASE + '/', { waitUntil: 'load' });
await page.waitForFunction(() => document.documentElement.classList.contains('webgl-ready'), null, { timeout: 60000 });
await page.mouse.wheel(0, 1);
await page.waitForFunction(() => !document.documentElement.classList.contains('intro'), null, { timeout: 40000 });
await page.waitForTimeout(3000);
await page.evaluate(() => { const e = window.__creatixExperience; e.grace = Infinity; e.setDpr(e.dprCap); });
const total = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
const ys = []; for (let y = 0; y <= total; y += STEP) ys.push(y);

// aplica uma configuração (idempotente: restaura antes)
async function apply(cfg) {
  await page.evaluate((cfg) => {
    const e = window.__creatixExperience;
    const hide = (o, v) => Object.defineProperty(o, 'visible', { get: () => !v, set() { if (!v) o.__v = true; }, configurable: true });
    const restore = (o) => { try { delete o.visible; o.visible = true; } catch {} };
    e.rig.key.castShadow = !!e.tier.shadow;
    restore(e.matter.group); restore(e.dust.points); for (const s of e.solids.values()) restore(s.pivot);
    e.rig.rim.visible = true; e.rig.kick.visible = true; e.rig.fill.visible = true; e.rig.hemi.visible = true;
    if (!e.__env0) e.__env0 = e.scene.environment;
    e.scene.environment = e.__env0;
    const mats = [];
    for (const o of e.solids.values()) o.group.traverse((c) => { if (c.isMesh && c.material && !c.userData.proxy) mats.push(c.material); });
    for (const m of new Set(mats)) {
      m.__n ??= m.normalMap; m.__r ??= m.roughnessMap;
      const want = cfg === 'nomaps' ? null : m.__n, wantR = cfg === 'nomaps' ? null : m.__r;
      if (m.normalMap !== want || m.roughnessMap !== wantR) { m.normalMap = want; m.roughnessMap = wantR; m.needsUpdate = true; }
    }
    e.setDpr(e.dprCap);
    if (cfg === 'noshadow') e.rig.key.castShadow = false;
    if (cfg === 'nomatter') hide(e.matter.group, true);
    if (cfg === 'nodust') hide(e.dust.points, true);
    if (cfg === 'nosolids') for (const s of e.solids.values()) hide(s.pivot, true);
    for (const o of e.solids.values()) o.group.traverse((c) => { if (c.name === 'contact-shadow') c.visible = cfg !== 'nocontact'; });
    const sm = e.rig.key.shadow;
    const wantSize = cfg === 'shadow1024' ? 1024 : (e.__sz ??= sm.mapSize.x);
    if (sm.mapSize.x !== wantSize) { sm.mapSize.set(wantSize, wantSize); sm.map?.dispose(); sm.map = null; }
    const texs = new Set(); for (const m of mats) for (const k of ['normalMap', 'roughnessMap', 'alphaMap']) if (m[k]) texs.add(m[k]);
    for (const t of texs) { t.__a ??= t.anisotropy; const w = cfg === 'aniso1' ? 1 : t.__a; if (t.anisotropy !== w) { t.anisotropy = w; t.dispose(); } }
    if (cfg === 'noenv') e.scene.environment = null;
    if (cfg === 'nolights') { e.rig.rim.visible = false; e.rig.kick.visible = false; e.rig.fill.visible = false; e.rig.hemi.visible = false; }
    if (cfg === 'dpr1') e.setDpr(1);
    if (cfg === 'dpr1.5') e.setDpr(Math.min(1.5, e.dprCap));
    if (cfg === 'nofx') { e.rig.key.castShadow = false; hide(e.matter.group, true); hide(e.dust.points, true); }
  }, cfg);
}
const rows = [];
for (const y of ys) {
  await page.evaluate((y) => { window.__creatixScene.resume(); window.scrollTo({ top: y, behavior: 'instant' }); }, y);
  await page.waitForTimeout(1600);
  await page.evaluate(() => window.__creatixScene.pause());
  const row = { y, state: await page.evaluate(() => +window.__creatixScene.info().state.toFixed(2)) };
  for (const cfg of CONFIGS) {
    await apply(cfg);
    const r = await page.evaluate(() => {
      const e = window.__creatixExperience, gl = e.renderer.getContext();
      const js = [], gpu = [], px = new Uint8Array(4);
      for (let i = 0; i < 16; i++) {
        const t0 = performance.now();
        window.__creatixScene.renderNow();
        const t1 = performance.now();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // força a espera da GPU (finish() não bloqueia no Chrome)
        const t2 = performance.now();
        if (i >= 4) { js.push(t1 - t0); gpu.push(t2 - t1); }
      }
      const med = (a) => a.reduce((x, y) => x + y, 0) / a.length; // média (a política de sombra alterna quadros; a mediana esconderia isso)
      const ri = e.renderer.info.render;
      return { js: +med(js).toFixed(2), gpu: +med(gpu).toFixed(2), calls: ri.calls, tris: ri.triangles, pts: ri.points, cw: e.renderer.domElement.width, ch: e.renderer.domElement.height };
    });
    row[cfg] = r;
  }
  rows.push(row);
  console.log(`${String(y).padStart(6)} s=${String(row.state).padStart(5)} ` + CONFIGS.map((c) => `${c}:${row[c].js}+${row[c].gpu}`).join('  ') + `  calls=${row[CONFIGS[0]].calls} tris=${row[CONFIGS[0]].tris}`);
}
fs.writeFileSync(`${OUT}/${label}.json`, JSON.stringify({ W, H, DPR, rows }, null, 1));
const avg = (c, k) => rows.reduce((a, r) => a + r[c][k], 0) / rows.length;
console.log('\nmédia  ' + CONFIGS.map((c) => `${c}: js ${avg(c, 'js').toFixed(2)} gpu ${avg(c, 'gpu').toFixed(2)}`).join(' | '));
await browser.close();
