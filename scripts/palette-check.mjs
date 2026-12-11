#!/usr/bin/env node
/**
 * Paletas v3 da Creatix: derivação em OKLCH + relatório de contraste.
 *
 *   node scripts/palette-check.mjs           imprime o relatório (stdout)
 *   node scripts/palette-check.mjs --write   regrava:
 *        - o bloco `@palette:01` de src/styles/main.css (tema de produção)
 *        - src/theme/themes.css (temas 02-10, só carregado pelo explorador)
 *        - src/theme/themes.ts (metadados do explorador)
 *        - docs/palette-report.md
 *
 * As cores 60/30/10 vêm do docs/PLAN-v3.md §5 (01-06) e do docs/PLAN-v4.md §5 (07-10). Todo o resto é derivado aqui, uma vez, em OKLCH
 * (matizes coral ~20° e magenta ~355°), e gravado como hex literal. Nada de azul, cinza ou verde.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/* ------------------------------------------------------------------ cor */

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const hexToRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const rgbToHex = (rgb) => '#' + rgb.map((v) => Math.round(clamp01(v) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();

function rgbToOklab([r, g, b]) {
  const [lr, lg, lb] = [r, g, b].map(toLin);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
function oklabToLinRgb([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}
const inGamut = (lin) => lin.every((v) => v >= -0.0005 && v <= 1.0005);

const hexToOklch = (hex) => {
  const [L, a, b] = rgbToOklab(hexToRgb(hex));
  return { L, C: Math.hypot(a, b), h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 };
};
/** OKLCH -> hex; reduz o croma até caber no sRGB. */
function oklch(L, C, h) {
  const rad = (h * Math.PI) / 180;
  let c = C;
  for (let i = 0; i < 40; i++) {
    const lin = oklabToLinRgb([L, c * Math.cos(rad), c * Math.sin(rad)]);
    if (inGamut(lin)) return rgbToHex(lin.map(toSrgb));
    c *= 0.93;
  }
  return rgbToHex(oklabToLinRgb([L, 0, 0]).map(toSrgb));
}
const lum = (hex) => {
  const [r, g, b] = hexToRgb(hex).map(toLin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
/** mistura em OKLab (t = parte de b). */
function mix(a, b, t) {
  const A = rgbToOklab(hexToRgb(a));
  const B = rgbToOklab(hexToRgb(b));
  const lin = oklabToLinRgb(A.map((v, i) => v + (B[i] - v) * t));
  return rgbToHex(lin.map((v) => toSrgb(clamp01(v))));
}
/** Menor/maior L (conforme `dir`) em que o contraste contra `bg` alcança `target`, mantendo C e h. */
function fitL(C, h, bgs, target, dir /* 'darker' | 'lighter' */, from) {
  const ok = (L) => bgs.every((bg) => contrast(oklch(L, C, h), bg) >= target);
  let lo = dir === 'darker' ? 0 : from;
  let hi = dir === 'darker' ? from : 1;
  if (dir === 'darker') {
    // procura o maior L (mais próximo de `from`) que ainda passa
    if (ok(from)) return oklch(from, C, h);
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (ok(mid)) lo = mid;
      else hi = mid;
    }
    return oklch(lo, C, h);
  }
  if (ok(from)) return oklch(from, C, h);
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (ok(mid)) hi = mid;
    else lo = mid;
  }
  return oklch(hi, C, h);
}

/* ------------------------------------------------------------------ paletas (PLAN-v3 §5) */

const GA = '#F04D4D';
const GB = '#E6007E';
export const PALETTES = [
  { id: '01', name: 'Dark Dominant', base: '#351324', second: '#F7DCE5', a: GA, b: GB, scheme: 'dark' },
  { id: '02', name: 'Light Dominant', base: '#FBE8EC', second: '#7B234D', a: GA, b: GB, scheme: 'light' },
  { id: '03', name: 'Coral Creative', base: '#FCE1D9', second: '#D63F49', a: GB, b: GB, scheme: 'light' },
  { id: '04', name: 'Magenta Creative', base: '#F6DCE9', second: '#A51B60', a: GA, b: GA, scheme: 'light' },
  { id: '05', name: 'Berry Contrast', base: '#42152F', second: '#E9A9BF', a: GA, b: GB, scheme: 'dark' },
  { id: '06', name: 'Soft Gradient', base: '#F8E4EA', second: '#EBA0A0', a: GB, b: GB, scheme: 'light' },
  // v4 (PLAN-v4 §5): nas escuras 07-10 a 30% é superfície (faixas e cards), não texto; texto e texto 2 vêm do plano
  { id: '07', name: 'Midnight Berry', base: '#2B1223', second: '#5B2443', a: GA, b: GB, scheme: 'dark', text: '#F7DCE5', text2: '#E9A9BF' },
  { id: '08', name: 'Dark Coral', base: '#32171B', second: '#71333A', a: GA, b: GB, scheme: 'dark', text: '#FCE1D9', text2: '#EBA0A0' },
  { id: '09', name: 'Plum Nocturne', base: '#24111F', second: '#69234D', a: GA, b: GB, scheme: 'dark', text: '#F6DCE9', text2: '#E9A9BF' },
  { id: '10', name: 'Ruby Shadow', base: '#35151D', second: '#843A4D', a: GA, b: GB, scheme: 'dark', text: '#FBE8EC', text2: '#EBA0A0' },
];

const WORDMARK = { dark: '#F3F4F6', light: '#1F2937' }; // cores do manual

/** Clareia (dL > 0) ou escurece a cor mantendo o matiz; o croma acompanha `cs`. */
function shift(hex, dL, cs = 1) {
  const o = hexToOklch(hex);
  return oklch(Math.min(0.99, Math.max(0.08, o.L + dL)), o.C * cs, o.h);
}

function derive(p) {
  const dark = p.scheme === 'dark';
  const s = hexToOklch(p.second);
  const bs = hexToOklch(p.base);
  const hS = s.h; // ~350-20
  const hB = bs.h;
  const notes = [];
  const t = {};

  t.base = p.base;
  t.second = p.second;

  /* ---- superfícies (v4): sólidas e cromáticas, sem gradiente ---- */
  if (dark) {
    t.surface = oklch(bs.L + 0.05, bs.C * 0.95, hB);
    t.surface2 = oklch(bs.L + 0.04, bs.C * 1.1, hB); // seções alternadas (serviços 4 e 6)
    t.surfaceDeep = oklch(Math.max(0.1, bs.L - 0.045), bs.C * 0.95, hB); // processo
  } else {
    const weak = contrast(p.second, p.base) < 2;
    t.surface = mix(p.base, p.second, weak ? 0.22 : 0.1);
    t.surface2 = mix(p.base, p.second, weak ? 0.2 : 0.08);
    t.surfaceDeep = mix(p.base, p.second, weak ? 0.4 : 0.17);
  }
  // cards: um degrau acima do chão onde estão (claro: mais claro; escuro: mais claro também)
  const card = (g) => shift(g, dark ? 0.04 : 0.03, dark ? 1 : 0.8);
  t.card = card(p.base);
  t.card2 = card(t.surface2);
  t.cardDeep = card(t.surfaceDeep);
  const grounds = [t.base, t.surface, t.surface2, t.surfaceDeep, t.card, t.card2, t.cardDeep];

  if (dark) {
    t.text = p.text ?? oklch(Math.max(0.9, s.L), Math.min(0.045, s.C), hS);
    t.heading = p.text ?? p.second;
    const want = p.text2 ?? oklch(0.6, 0.05, hS);
    const wl = hexToOklch(want);
    t.muted = fitL(wl.C, wl.h, grounds, 5, 'lighter', p.text2 ? wl.L : 0.6);
    if (p.text2 && t.muted !== want.toUpperCase()) notes.push(`texto 2 ajustado em L (${wl.L.toFixed(2)} → ${hexToOklch(t.muted).L.toFixed(2)}) para AA nas superfícies`);
  } else {
    t.text = fitL(0.07, hS, [t.base], 11, 'darker', 0.3);
    const secondOk = contrast(p.second, t.base) >= 4.5;
    t.heading = secondOk ? p.second : fitL(0.12, hS, [t.base], 8, 'darker', 0.4);
    if (!secondOk) notes.push('30% fraca demais para texto/títulos: títulos usam tom profundo derivado; a 30% vai para faixa e superfícies');
    t.muted = fitL(0.055, hS, grounds, 5.2, 'darker', 0.5);
  }
  t.line = mix(t.base, t.text, 0.2);

  // faixa (seções 2 e 10) = cor 30%
  let bandBg = p.second;
  let bandText;
  const pale = oklch(0.95, 0.02, hS);
  const deep = oklch(0.2, 0.05, hS);
  const ptxt = p.text && contrast(p.text, bandBg) >= 7 ? p.text : null;
  if (ptxt) {
    bandText = ptxt;
  } else if (contrast(deep, bandBg) >= 7) {
    bandText = deep;
  } else if (contrast(pale, bandBg) >= 7) {
    bandText = pale;
  } else {
    // cor 30% de meio-tom: aprofunda a faixa até o texto claro passar com folga
    const o = hexToOklch(p.second);
    let L = o.L;
    while (L > 0.2 && contrast(pale, oklch(L, o.C, o.h)) < 7) L -= 0.005;
    bandBg = oklch(L, o.C, o.h);
    bandText = pale;
    notes.push(`faixa usa a 30% aprofundada (L ${o.L.toFixed(2)} → ${L.toFixed(2)}) para garantir contraste do texto`);
  }
  const bandIsDark = lum(bandBg) < 0.3;
  t.bandBg = bandBg;
  t.bandText = bandText;
  t.bandMuted = fitL(0.05, hS, [bandBg], 5.4, bandIsDark ? 'lighter' : 'darker', bandIsDark ? 0.7 : 0.45);
  if (p.text2 && bandIsDark && contrast(p.text2, bandBg) >= 5.4) t.bandMuted = p.text2;

  // superfície de contraste (contato e card da parceria)
  let cBg;
  if (dark && !bandIsDark) {
    // 30% clara (01, 05): a superfície de contraste é um vinho de meio-tom
    cBg = oklch(0.36, 0.115, hB);
  } else if (dark) {
    // 30% já é a superfície escura (07-10): versão mais viva, puxada para o acento
    cBg = mix(bandBg, p.b, 0.2);
  } else {
    cBg = shift(bandBg, -0.07, 1.05); // claras: a 30% aprofundada
  }
  const cPale = oklch(0.96, 0.02, hS);
  const cDeep = oklch(0.2, 0.05, hS);
  const cLight = lum(cBg) < 0.3;
  {
    // garante AA folgado do texto da superfície de contraste
    const o = hexToOklch(cBg);
    let L = o.L;
    const txt = cLight ? cPale : cDeep;
    for (let i = 0; i < 200 && contrast(txt, oklch(L, o.C, o.h)) < 8; i++) L += cLight ? -0.004 : 0.004;
    cBg = oklch(L, o.C, o.h);
  }
  t.contrastBg = cBg;
  t.contrastText = cLight ? cPale : cDeep;
  t.contrastMuted = fitL(0.05, hS, [cBg], 5.4, cLight ? 'lighter' : 'darker', cLight ? 0.8 : 0.4);
  t.contrastWordmark = contrast(WORDMARK.dark, cBg) >= contrast(WORDMARK.light, cBg) ? WORDMARK.dark : WORDMARK.light;

  t.a = p.a;
  t.b = p.b;
  const gradient = p.a !== p.b;

  // acento usado como texto (em todos os chãos da paleta)
  const ac = hexToOklch(dark ? p.a : p.b);
  t.accentText = fitL(ac.C, ac.h, grounds, 4.6, dark ? 'lighter' : 'darker', ac.L);
  if (t.accentText !== (dark ? p.a : p.b).toUpperCase()) notes.push(`acento como texto ajustado em L (${ac.L.toFixed(2)} → ${hexToOklch(t.accentText).L.toFixed(2)})`);
  const acB = hexToOklch(p.a === p.b ? p.a : (cLight ? p.a : p.b));
  t.bandAccent = fitL(acB.C, acB.h, [bandBg], 4.6, bandIsDark ? 'lighter' : 'darker', acB.L);
  t.contrastAccent = fitL(acB.C, acB.h, [cBg], 4.6, cLight ? 'lighter' : 'darker', acB.L);

  // botão primário
  const bgs = gradient ? [p.a, p.b] : [p.a];
  const white = '#FFFFFF';
  const deepText = (() => {
    let L = 0.3;
    const h = hexToOklch(p.b).h;
    const ok = (l) => bgs.every((bg) => contrast(oklch(l, 0.04, h), bg) >= 4.6);
    while (L > 0.04 && !ok(L)) L -= 0.002;
    return oklch(L, 0.04, h);
  })();
  const minC = (txt) => Math.min(...bgs.map((bg) => contrast(txt, bg)));
  let btnText = deepText;
  let btnBgs = [...bgs];
  if (minC(deepText) < 4.8 && minC(white) > minC(deepText)) btnText = white;
  if (minC(btnText) < 4.6 && !gradient) {
    // cor única: ajusta só o L do fundo, mantendo matiz e croma
    const o = hexToOklch(p.a);
    const light = btnText === white;
    let L = o.L;
    for (let i = 0; i < 200 && contrast(btnText, oklch(L, o.C, o.h)) < 4.7; i++) L += light ? -0.003 : 0.003;
    btnBgs = [oklch(L, o.C, o.h)];
    notes.push(`botão: fundo ajustado em L (${o.L.toFixed(2)} → ${L.toFixed(2)}) para texto ${light ? 'claro' : 'escuro'} ≥ 4.5`);
  }
  t.btnText = btnText;
  t.btnBg = gradient ? `linear-gradient(105deg, ${p.a}, ${p.b})` : btnBgs[0];
  t.btnBgs = btnBgs;
  t.accentGrad = gradient ? `linear-gradient(90deg, ${p.a}, ${p.b})` : p.a;
  t.focus = t.accentText;
  t.wordmark = WORDMARK[p.scheme];

  /* ---- cena (nunca azul nem cinza: matizes ~340-40° com croma mínimo) ---- */
  if (dark) {
    t.sceneObject = oklch(0.6, Math.min(0.12, Math.max(0.09, s.C * 0.8)), hS);
    t.sceneObject2 = oklch(0.44, Math.min(0.1, Math.max(0.075, s.C * 0.7)), hS);
    t.sceneKey = oklch(0.96, 0.03, 40);
    t.sceneRim = oklch(0.88, Math.min(0.07, Math.max(0.045, s.C)), hS);
    t.sceneFill = oklch(0.5, 0.08, 15);
    t.sceneDust = oklch(0.82, 0.05, hS);
  } else {
    const o = hexToOklch(p.second);
    t.sceneObject = oklch(0.6, Math.min(0.14, Math.max(0.08, o.C)), o.h);
    t.sceneObject2 = oklch(0.44, Math.min(0.12, Math.max(0.07, o.C)), o.h);
    t.sceneKey = oklch(0.99, 0.01, 30);
    t.sceneRim = oklch(Math.min(0.72, o.L + 0.05), Math.min(0.12, o.C), o.h);
    t.sceneFill = oklch(0.78, 0.07, 20);
    t.sceneDust = oklch(Math.max(0.35, bs.L - 0.28), 0.09, hS);
  }
  t.sceneAccentA = p.a;
  t.sceneAccentB = p.b;
  t.notes = notes;
  return t;
}

/* ------------------------------------------------------------------ saída CSS */

function cssBlock(p, t, selector, indent = '') {
  const L = (k, v) => `${indent}  --${k}: ${v};`;
  return [
    `${indent}${selector} {`,
    L('c-base', t.base),
    L('c-second', t.second),
    L('c-text', t.text),
    L('c-heading', t.heading),
    L('c-muted', t.muted),
    L('c-line', t.line),
    L('c-surface', t.surface),
    L('c-surface-2', t.surface2),
    L('c-surface-deep', t.surfaceDeep),
    L('c-card', t.card),
    L('c-card-2', t.card2),
    L('c-card-deep', t.cardDeep),
    L('c-band-bg', t.bandBg),
    L('c-band-text', t.bandText),
    L('c-band-muted', t.bandMuted),
    L('c-band-accent', t.bandAccent),
    L('c-contrast-bg', t.contrastBg),
    L('c-contrast-text', t.contrastText),
    L('c-contrast-muted', t.contrastMuted),
    L('c-contrast-accent', t.contrastAccent),
    L('c-contrast-wordmark', t.contrastWordmark),
    L('c-accent-a', t.a),
    L('c-accent-b', t.b),
    L('c-accent-text', t.accentText),
    L('c-accent-grad', t.accentGrad),
    L('c-btn-bg', t.btnBg),
    L('c-btn-text', t.btnText),
    L('c-focus', t.focus),
    L('c-wordmark', t.wordmark),
    L('scene-scheme', p.scheme),
    L('scene-object', t.sceneObject),
    L('scene-object-2', t.sceneObject2),
    L('scene-accent-a', t.sceneAccentA),
    L('scene-accent-b', t.sceneAccentB),
    L('scene-key', t.sceneKey),
    L('scene-rim', t.sceneRim),
    L('scene-fill', t.sceneFill),
    L('scene-dust', t.sceneDust),
    `${indent}  color-scheme: ${p.scheme};`,
    `${indent}}`,
  ].join('\n');
}

/* ------------------------------------------------------------------ relatório */

function pairs(p, t) {
  const R = [];
  const add = (name, fg, bg, min, note = '') => R.push({ name, fg, bg, ratio: contrast(fg, bg), min, note });
  add('texto / base', t.text, t.base, 4.5);
  add('título / base', t.heading, t.base, 3, 'título grande');
  add('muted / base', t.muted, t.base, 4.5);
  add('muted / surface', t.muted, t.surface, 4.5);
  add('texto / surface', t.text, t.surface, 4.5);
  add('texto / surface-2', t.text, t.surface2, 4.5);
  add('muted / surface-2', t.muted, t.surface2, 4.5);
  add('título / surface-deep', t.heading, t.surfaceDeep, 3, 'título grande');
  add('texto / surface-deep', t.text, t.surfaceDeep, 4.5);
  add('muted / surface-deep', t.muted, t.surfaceDeep, 4.5);
  add('texto / card', t.text, t.card, 4.5);
  add('muted / card', t.muted, t.card, 4.5);
  add('texto / card-2', t.text, t.card2, 4.5);
  add('muted / card-2', t.muted, t.card2, 4.5);
  add('texto / card-deep', t.text, t.cardDeep, 4.5);
  add('muted / card-deep', t.muted, t.cardDeep, 4.5);
  add('acento-texto / surface-2', t.accentText, t.surface2, 4.5);
  add('acento-texto / surface-deep', t.accentText, t.surfaceDeep, 4.5);
  add('acento-texto / card', t.accentText, t.card, 4.5);
  add('acento-texto / card-deep', t.accentText, t.cardDeep, 4.5);
  add('faixa: acento / fundo', t.bandAccent, t.bandBg, 4.5);
  add('contraste: texto / fundo', t.contrastText, t.contrastBg, 4.5);
  add('contraste: muted / fundo', t.contrastMuted, t.contrastBg, 4.5);
  add('contraste: acento / fundo', t.contrastAccent, t.contrastBg, 4.5);
  add('contraste: wordmark / fundo', t.contrastWordmark, t.contrastBg, 4.5);
  add('botão (ponta 1) / contraste (borda do card)', t.a, t.contrastBg, 0, 'decorativo: filete do card da parceria');
  add('faixa: texto / fundo', t.bandText, t.bandBg, 4.5);
  add('faixa: muted / fundo', t.bandMuted, t.bandBg, 4.5);
  add('botão: texto / fundo (ponta 1)', t.btnText, t.btnBgs[0], 4.5);
  if (t.btnBgs[1]) add('botão: texto / fundo (ponta 2)', t.btnText, t.btnBgs[1], 4.5);
  add('acento-texto / base', t.accentText, t.base, 4.5);
  add('acento-texto / surface', t.accentText, t.surface, 4.5);
  add('foco / base', t.focus, t.base, 3, 'componente de UI');
  add('foco / faixa', t.bandText, t.bandBg, 3, 'na faixa o anel usa o texto da faixa');
  add('wordmark / base', t.wordmark, t.base, 4.5);
  add('acento-a (sublinhado ativo) / base', t.a, t.base, 0, 'decorativo: o item ativo também muda a cor do texto');
  add('acento-b (sublinhado ativo) / base', t.b, t.base, 0, 'decorativo: idem');
  return R;
}

const pass = (r) => r.ratio >= r.min;

function report(all) {
  const lines = [];
  lines.push('# Relatório de contraste das paletas (v3 + v4)');
  lines.push('');
  lines.push('Gerado por `node scripts/palette-check.mjs --write`. WCAG 2.x, razão de luminância relativa.');
  lines.push('Metas: texto e botões ≥ 4,5:1; títulos grandes (≥ 24px) ≥ 3:1; componentes/gráficos ≥ 3:1.');
  lines.push('');
  let fails = 0;
  for (const { p, t, rows } of all) {
    lines.push(`## ${p.id} · ${p.name} (${p.scheme === 'dark' ? 'escuro' : 'claro'})`);
    lines.push('');
    lines.push(`60% \`${p.base}\` · 30% \`${p.second}\` · 10% \`${p.a === p.b ? p.a : `${p.a} → ${p.b}`}\``);
    lines.push('');
    lines.push('| Par | Cores | Razão | Meta | OK |');
    lines.push('|---|---|---:|---:|:-:|');
    for (const r of rows) {
      if (!pass(r)) fails++;
      lines.push(`| ${r.name} | \`${r.fg}\` sobre \`${r.bg}\` | ${r.ratio.toFixed(2)} | ${r.min} | ${pass(r) ? 'sim' : '**NÃO**'} |`);
    }
    if (t.notes.length) {
      lines.push('');
      for (const n of t.notes) lines.push(`- Nota: ${n}.`);
    }
    lines.push('');
  }
  lines.push(`**Resumo:** ${all.length} paletas, ${all.reduce((n, a) => n + a.rows.length, 0)} pares, ${fails} abaixo da meta.`);
  lines.push('');
  return { text: lines.join('\n'), fails };
}

/* ------------------------------------------------------------------ themes.ts */

function themesTs() {
  const items = PALETTES.map(
    (p) => `  { id: '${p.id}', name: '${p.id} ${p.name}', scheme: '${p.scheme}', swatches: ['${p.base}', '${p.second}', '${p.a === p.b ? p.a : `linear-gradient(90deg, ${p.a}, ${p.b})`}'], themeColor: '${p.base}' },`,
  ).join('\n');
  return `/**
 * Temas do explorador interno (GERADO por scripts/palette-check.mjs; não editar à mão).
 * NÃO importar daqui no código de produção: só \`src/dev/themeExplorer.ts\` e \`src/theme/applyTheme.ts\`.
 * O tema 01 vive em \`:root\` (main.css); os temas 02-10 vivem em \`themes.css\`.
 */
export interface Theme {
  id: string;
  name: string;
  scheme: 'dark' | 'light';
  /** 60% base, 30% secundária, 10% acento (cor ou gradiente CSS), para o painel */
  swatches: [string, string, string];
  /** cor da barra do navegador (= 60%) */
  themeColor: string;
}

export const THEMES: Theme[] = [
${items}
];

export const DEFAULT_THEME = THEMES[0];
`;
}

/* ------------------------------------------------------------------ main */

const all = PALETTES.map((p) => {
  const t = derive(p);
  return { p, t, rows: pairs(p, t) };
});
const { text, fails } = report(all);

if (process.argv.includes('--write')) {
  const cssPath = join(ROOT, 'src/styles/main.css');
  let css = readFileSync(cssPath, 'utf8');
  const first = all[0];
  const block = `/* @palette:01 begin (gerado por scripts/palette-check.mjs) */\n${cssBlock(first.p, first.t, ':root')}\n/* @palette:01 end */`;
  if (!/\/\* @palette:01 begin[\s\S]*?@palette:01 end \*\//.test(css)) throw new Error('marcadores @palette:01 ausentes em main.css');
  css = css.replace(/\/\* @palette:01 begin[\s\S]*?@palette:01 end \*\//, () => block);
  writeFileSync(cssPath, css);

  const themes = all
    .slice(1)
    .map(({ p, t }) => `/* ${p.id} · ${p.name} */\n${cssBlock(p, t, `html[data-theme='${p.id}']`)}`)
    .join('\n\n');
  writeFileSync(
    join(ROOT, 'src/theme/themes.css'),
    `/**\n * Paletas 02-10 (GERADO por scripts/palette-check.mjs). Importado SOMENTE por src/dev/themeExplorer.ts:\n * não existe no build de produção. A paleta 01 vive em :root (main.css).\n */\n${themes}\n`,
  );
  writeFileSync(join(ROOT, 'src/theme/themes.ts'), themesTs());
  writeFileSync(join(ROOT, 'docs/palette-report.md'), text);
  console.log('gravado: main.css (@palette:01), themes.css, themes.ts, docs/palette-report.md');
}

// resumo no terminal
for (const { p, t, rows } of all) {
  const bad = rows.filter((r) => !pass(r));
  console.log(`${p.id} ${p.name}: ${rows.length - bad.length}/${rows.length} ok`);
  for (const r of bad) console.log(`   FALHA ${r.name}: ${r.ratio.toFixed(2)} < ${r.min} (${r.fg} / ${r.bg})`);
  for (const n of t.notes) console.log(`   nota: ${n}`);
}
if (fails) process.exitCode = 1;
