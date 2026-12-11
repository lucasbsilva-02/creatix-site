/**
 * Compara o estado do DOM dirigido pela rolagem (chão do cabeçalho, capítulo atual, etapa do processo, .is-scrolled)
 * entre dois builds, em várias posições e larguras. Uso: node tests/perf/page-state.mjs http://localhost:5303 http://localhost:5300
 */
import { createRequire } from 'node:module';
const { chromium } = createRequire('/home/user/creatix-site/')('playwright');
const [A, B] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
async function run(base, vp, mobile) {
  const ctx = await b.newContext({ viewport: vp, isMobile: mobile, hasTouch: mobile });
  const p = await ctx.newPage();
  await p.goto(base + '/?', { waitUntil: 'load' });
  await p.waitForFunction(() => !document.documentElement.classList.contains('intro'), null, { timeout: 60000 }).catch(() => {});
  await p.mouse.wheel(0, 1);
  await p.waitForFunction(() => !document.documentElement.classList.contains('intro'), null, { timeout: 40000 });
  await p.waitForTimeout(1500);
  const max = await p.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  const out = [];
  for (let y = 0; y <= max; y += 150) {
    await p.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), y);
    await p.waitForTimeout(90);
    out.push(await p.evaluate(() => [Math.round(scrollY), document.querySelector('[data-topbar]').dataset.ground, document.querySelector('.topbar').classList.contains('is-scrolled'), document.querySelector('.topnav a.is-current')?.getAttribute('href') ?? '-', [...document.querySelectorAll('[data-step]')].map((s) => (s.classList.contains('is-active') ? 'A' : s.classList.contains('is-done') ? 'd' : '.')).join('')].join('|')));
  }
  await ctx.close();
  return out;
}
for (const [name, vp, mob] of [['desktop', { width: 1440, height: 900 }, false], ['mobile', { width: 390, height: 844 }, true]]) {
  const [x, y] = [await run(A, vp, mob), await run(B, vp, mob)];
  let diff = 0;
  x.forEach((v, i) => { if (v !== y[i]) { diff++; if (diff < 6) console.log('  diferença', name, v, '→', y[i]); } });
  console.log(name, 'posições', x.length, 'diferentes', diff);
}
await b.close();
