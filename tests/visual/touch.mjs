/**
 * Toque (pulso) e movimento reduzido. Uso: node tests/visual/touch.mjs [prefixo]
 * Toque: sobe 0,25 s, segura 0,4 s, volta em 1,2 s; depois nada fica para trás.
 * Reduced motion: sem abertura, sem hover/pulso, sem seguir o mouse.
 */
import { launch, openHarness, skipIntro, gotoState, OUT } from './lib.mjs';

const prefix = process.argv[2] ?? 'touch';
{
  const { browser, ctx, page, logs } = await launch({ width: 390, height: 844 }, { touch: true });
  await openHarness(page, '?tier=mobile&stages=0');
  await skipIntro(page);
  await gotoState(page, 3, 1200);
  const b = await page.evaluate(() => window.__creatixScene.debugBounds().find((x) => x.id !== 'logo')?.bounds);
  const x = b.x + b.w * 0.5, y = b.y + b.h * 0.45;
  const clip = { x: Math.max(0, b.x - 20), y: Math.max(0, b.y - 20), width: Math.min(390, b.w + 40), height: b.h + 40 };
  await page.screenshot({ path: `${OUT}/${prefix}-ref.png`, clip });
  await page.touchscreen.tap(x, y);
  const seen = [];
  for (const [name, wait] of [['rise', 300], ['hold', 350], ['ret', 600], ['gone', 1800]]) {
    await page.waitForTimeout(wait);
    const info = await page.evaluate(() => window.__creatixScene.matterInfo());
    seen.push({ name, hover: info.hoverVisible });
    await page.screenshot({ path: `${OUT}/${prefix}-${name}.png`, clip });
  }
  console.log('touch', JSON.stringify(seen), logs.filter((l) => !l.includes('GPU stall')).join('|') || 'sem erros');
  await browser.close();
}
{
  const { browser, page, logs } = await launch({ width: 1440, height: 900 }, { reducedMotion: true });
  await openHarness(page, '?tier=high&stages=0');
  await page.waitForTimeout(800);
  const cls = await page.evaluate(() => ({ intro: document.documentElement.classList.contains('intro'), logo: document.documentElement.dataset.logo }));
  await gotoState(page, 3, 800);
  const b = await page.evaluate(() => window.__creatixScene.debugBounds().find((x) => x.id !== 'logo')?.bounds);
  await page.mouse.move(b.x + b.w / 2, b.y + b.h / 2, { steps: 5 });
  await page.waitForTimeout(900);
  const info = await page.evaluate(() => window.__creatixScene.matterInfo());
  console.log('reduced', JSON.stringify({ cls, hoverVisible: info.hoverVisible, introParticles: info.introParticles }), logs.filter((l) => !l.includes('GPU stall')).join('|') || 'sem erros');
  await page.screenshot({ path: `${OUT}/${prefix}-reduced.png` });
  await browser.close();
}
