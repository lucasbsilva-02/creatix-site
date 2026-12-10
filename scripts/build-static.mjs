#!/usr/bin/env node
/**
 * Regrava no index.html os trechos gerados a partir de dados oficiais (nunca desenhados à mão):
 *   <!--@lockup nome-->...<!--/@-->   lockup SVG (símbolo + wordmark) de src/brand/logo.ts
 *   <!--@faq-->...<!--/@-->           acordeão de dúvidas (src/content/faq.ts)
 *   <!--@jsonld-->...<!--/@-->        FAQPage JSON-LD (mesmo texto do acordeão)
 *
 * Uso: node --experimental-strip-types scripts/build-static.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const logo = await import(pathToFileURL(join(ROOT, 'src/brand/logo.ts')).href);
const { FAQ } = await import(pathToFileURL(join(ROOT, 'src/content/faq.ts')).href);

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const f2 = (n) => String(+n.toFixed(2));

/** Lockup composto: o símbolo é um <svg> próprio (palco da cena) e o wordmark outro, alinhados pelas medidas oficiais. */
function lockup(name, { prefix, stage, mod }) {
  const sym = logo
    .symbolSvg({ idPrefix: prefix, className: 'lockup__symbol' })
    .replace(' role="img" aria-label="Creatix"', ` aria-hidden="true" focusable="false"${stage != null ? ` data-stage="${stage}"` : ''}`);
  const w = logo.WORDMARK_BOX;
  const word = `<svg class="lockup__word" xmlns="http://www.w3.org/2000/svg" viewBox="${f2(w.x)} ${f2(w.y)} ${f2(w.w)} ${f2(w.h)}" aria-hidden="true" focusable="false"><path d="${logo.WORDMARK_PATH}" fill-rule="evenodd"/></svg>`;
  const [, , lw, lh] = logo.LOCKUP_VIEWBOX;
  const sb = logo.SYMBOL_BOX_IN_LOCKUP;
  const pct = (v, t) => `${((v / t) * 100).toFixed(4)}%`;
  const style = [
    `--lk-ar:${f2(lw)}/${f2(lh)}`,
    `--lk-sw:${pct(sb.w, lw)}`,
    `--lk-sh:${pct(sb.h, lh)}`,
    `--lk-sx:${pct(sb.x, lw)}`,
    `--lk-sy:${pct(sb.y, lh)}`,
    `--lk-ww:${pct(w.w, lw)}`,
    `--lk-wh:${pct(w.h, lh)}`,
    `--lk-wx:${pct(w.x, lw)}`,
    `--lk-wy:${pct(w.y, lh)}`,
  ].join(';');
  return `<div class="lockup lockup--${mod}" role="img" aria-label="Creatix" style="${style}">${sym}${word}</div>`;
}

const LOCKUPS = {
  header: { prefix: 'lk-hd', mod: 'header' },
  hero: { prefix: 'lk-hero', stage: 0, mod: 'hero' },
  end: { prefix: 'lk-end', stage: 11, mod: 'end' },
  footer: { prefix: 'lk-ft', mod: 'footer' },
};

const faqHtml = FAQ.map(
  (f) => `<details class="qa">
            <summary class="qa__q"><span>${esc(f.q)}</span></summary>
            <p class="qa__a">${esc(f.a)}</p>
          </details>`,
).join('\n          ');

const jsonld = `<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: FAQ.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
})}</script>`;

const file = join(ROOT, 'index.html');
let html = readFileSync(file, 'utf8');
const re = (key) => new RegExp(`<!--@${key}-->[\\s\\S]*?<!--/@-->`, 'g');
for (const [name, cfg] of Object.entries(LOCKUPS)) {
  const r = re(`lockup ${name}`);
  if (!r.test(html)) throw new Error(`marcador lockup ${name} ausente`);
  html = html.replace(re(`lockup ${name}`), () => `<!--@lockup ${name}-->${lockup(name, cfg)}<!--/@-->`);
}
if (!re('faq').test(html)) throw new Error('marcador faq ausente');
html = html.replace(re('faq'), () => `<!--@faq-->\n          ${faqHtml}\n          <!--/@-->`);
if (!re('jsonld').test(html)) throw new Error('marcador jsonld ausente');
html = html.replace(re('jsonld'), () => `<!--@jsonld-->${jsonld}<!--/@-->`);
writeFileSync(file, html);
console.log('index.html atualizado (lockups, faq, jsonld)');
