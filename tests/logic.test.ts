import { describe, expect, it } from 'vitest';
import {
  fitSphereToRect, fitPointsToRect, projectSphereBounds, projectPx, unprojectPx, fallbackRect, validRect,
  type CamParams, type Rect, type Viewport,
} from '../src/three/fit';
import {
  BUILD, bezier2, dustAlpha, dustPair, easeInOutSine, finishFromFront, FLIGHT_PAD, FORMATIONS, FRONT_FULL, formTime, fragTime, frontArriving, frontLeaving,
  logoFront, logoPath, logoProgress, logoScrollProgress, logoVolume, objectFront, objectTimeline, STATE_COUNT, STATE_FORMATION, STATE_OBJECT,
  stateFromScroll, stepSpring, TIMELINE, timelineFor, type Anchor, type TimelineRects,
} from '../src/three/scrollState';
import { buildRankVolume, orderByHeight, sampleSurface } from '../src/three/sampling';
import { Matter, MATTER_COMBOS, MATTER_COUNT, MATTER_FORMATIONS } from '../src/three/matter';
import { buildPhaseTable, FLOW, helixRadius, landingTime, phaseAt, s0, s0Inv, SnakePath, SNAKE_CONTROLS } from '../src/three/ribbon';
import { INTRO, gradientAt, introDomState, openingRect, sampleMask } from '../src/three/intro';
import * as THREE from 'three';
import { cloudSamples, vortexSamples, DUST_COUNT } from '../src/three/dust';
import { buildSolid, QUALITY } from '../src/three/objects';
import { buildLogoGeometry, centerlinePointAt, flattenPath, LOGO_W, symbolPathBounds } from '../src/three/logo3d';

const CAM: CamParams = { fov: 35, z: 10 };
const ASPECTS: [string, number, number][] = [
  ['16:9', 1600, 900], ['4:3', 1200, 900], ['21:9', 2100, 900], ['9:19.5', 390, 845], ['9:16', 450, 800],
];

/** Verificação independente: pontos da superfície da esfera (fibonacci) projetados caem dentro do retângulo. */
function sphereInsideBruteForce(c: { x: number; y: number; z: number }, r: number, vp: Viewport, rect: Rect) {
  const n = 2000;
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const rr = Math.sqrt(1 - y * y);
    const th = i * 2.399963;
    const q = projectPx({ x: c.x + Math.cos(th) * rr * r, y: c.y + y * r, z: c.z + Math.sin(th) * rr * r }, vp, CAM);
    if (q.x < rect.x - 1 || q.x > rect.x + rect.w + 1 || q.y < rect.y - 1 || q.y > rect.y + rect.h + 1) return false;
  }
  return true;
}

describe('fitSphereToRect', () => {
  for (const [name, w, h] of ASPECTS) {
    it(`cabe no retângulo e o preenche (${name})`, () => {
      const vp = { w, h };
      const rect: Rect = { x: w * 0.5, y: h * 0.18, w: w * 0.42, h: h * 0.62 };
      const fit = fitSphereToRect(1, rect, vp, CAM, 0);
      const b = projectSphereBounds(fit.position, fit.scale, vp, CAM);
      expect(b.x).toBeGreaterThanOrEqual(rect.x - 0.5);
      expect(b.y).toBeGreaterThanOrEqual(rect.y - 0.5);
      expect(b.x + b.w).toBeLessThanOrEqual(rect.x + rect.w + 0.5);
      expect(b.y + b.h).toBeLessThanOrEqual(rect.y + rect.h + 0.5);
      // preenche a dimensão limitante
      const fillX = b.w / rect.w, fillY = b.h / rect.h;
      expect(Math.max(fillX, fillY)).toBeGreaterThan(0.98);
      // centrado
      expect(Math.abs(b.x + b.w / 2 - (rect.x + rect.w / 2))).toBeLessThan(1);
      expect(Math.abs(b.y + b.h / 2 - (rect.y + rect.h / 2))).toBeLessThan(1);
      expect(sphereInsideBruteForce(fit.position, fit.scale, vp, rect)).toBe(true);
    });
  }
  it('retângulo mínimo e valores finitos', () => {
    const fit = fitSphereToRect(2, { x: 10, y: 10, w: 4, h: 4 }, { w: 400, h: 400 }, CAM, 0);
    expect(Number.isFinite(fit.scale)).toBe(true);
    expect(fit.scale).toBeGreaterThan(0);
  });
  it('unproject/project são inversas', () => {
    const vp = { w: 1440, h: 900 };
    const p = unprojectPx(300, 200, 0, vp, CAM);
    const q = projectPx(p, vp, CAM);
    expect(q.x).toBeCloseTo(300, 4);
    expect(q.y).toBeCloseTo(200, 4);
  });
  it('fitPointsToRect mantém os cantos dentro', () => {
    const pts: number[] = [];
    for (const x of [-1, 1]) for (const y of [-0.5, 0.5]) for (const z of [-0.7, 0.7]) pts.push(x, y, z);
    const vp = { w: 1440, h: 900 };
    const rect: Rect = { x: 720, y: 160, w: 640, h: 580 };
    const fit = fitPointsToRect(pts, rect, vp, CAM, 0);
    const b = fit.projected;
    expect(b.x).toBeGreaterThanOrEqual(rect.x - 0.5);
    expect(b.x + b.w).toBeLessThanOrEqual(rect.x + rect.w + 0.5);
    expect(b.y).toBeGreaterThanOrEqual(rect.y - 0.5);
    expect(b.y + b.h).toBeLessThanOrEqual(rect.y + rect.h + 0.5);
  });
  it('retângulos inválidos caem no fallback', () => {
    expect(validRect({ x: 0, y: 0, w: 0, h: 10 })).toBe(false);
    expect(validRect(null)).toBe(false);
    const f = fallbackRect({ w: 1000, h: 500 });
    expect(validRect(f)).toBe(true);
  });
});

describe('stateFromScroll (12 estados)', () => {
  const anchors: Anchor[] = Array.from({ length: STATE_COUNT }, (_, i) => ({ state: i, scroll: i * 1000 }));
  it('tem 12 estados', () => {
    expect(STATE_COUNT).toBe(12);
    expect(STATE_OBJECT).toHaveLength(12);
    expect(STATE_FORMATION).toHaveLength(12);
  });
  it('é igual ao índice nas âncoras e fica nos limites', () => {
    for (let i = 0; i < STATE_COUNT; i++) expect(stateFromScroll(i * 1000, anchors)).toBe(i);
    expect(stateFromScroll(-500, anchors)).toBe(0);
    expect(stateFromScroll(99999, anchors)).toBe(11);
  });
  it('é monotônico e tem platô perto das âncoras', () => {
    let prev = -1;
    for (let s = 0; s <= 11000; s += 25) {
      const v = stateFromScroll(s, anchors);
      expect(v).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = v;
    }
    expect(stateFromScroll(3050, anchors)).toBeCloseTo(3, 3);
  });
});

describe('poeira', () => {
  it('v5: nenhuma poeira em lugar algum (statement limpo, sem véu nas transições)', () => {
    for (let s = 0; s <= 11; s += 0.05) expect(dustAlpha(s)).toBe(0);
    for (const st of [2, 9]) expect(dustAlpha(st)).toBe(0);
  });
  it('contagens por tier', () => {
    expect(DUST_COUNT).toEqual({ high: 14000, mobile: 6000, low: 3000 });
  });
  it('par de formações é válido', () => {
    for (let s = 0; s <= 11; s += 0.25) {
      const p = dustPair(s);
      expect(FORMATIONS).toContain(p.from);
      expect(FORMATIONS).toContain(p.to);
      expect(p.mix).toBeGreaterThanOrEqual(0);
      expect(p.mix).toBeLessThanOrEqual(1);
    }
  });
});

describe('logo e entrega plana', () => {
  it('v6: a logo nunca fragmenta (frente sempre inteira) e é plana sem rolagem', () => {
    for (const x of [0, 0.5, 1, 1.5, 2, 6, 10, 11]) expect(logoFront(x)).toBe(FRONT_FULL);
    expect(logoVolume(0)).toBe(0);
    expect(logoVolume(1)).toBeCloseTo(1, 12);
  });
  it('v6: a MATTER não tem formação da logo (só os seis objetos)', () => {
    expect(MATTER_FORMATIONS).toEqual(['software', 'ia', 'sites', 'produtos', 'processo', 'modelos']);
  });
  it('logo 0→1 linear na rolagem: 0 no topo, 1 quando o título da seção 1 chega à linha de leitura', () => {
    const vh = 900, t = TIMELINE.desktop;
    // título a 1500 px do topo da página: chega em read·vh quando scroll = 1500 − 360
    const titleAt = (y: number) => 1500 - y;
    expect(logoScrollProgress(0, titleAt(0), vh, t)).toBe(0);
    const end = 1500 - t.read * vh;
    expect(logoScrollProgress(end, titleAt(end), vh, t)).toBeCloseTo(1, 9);
    expect(logoScrollProgress(end / 2, titleAt(end / 2), vh, t)).toBeCloseTo(0.5, 9);
    expect(logoScrollProgress(end * 3, titleAt(end * 3), vh, t)).toBe(1);
  });
  it('logo 0→1: um único p (easeInOutSine) por todo o vão, monotônico, sem platô', () => {
    expect(logoProgress(0)).toBe(0);
    expect(logoProgress(1)).toBeCloseTo(1, 12);
    expect(logoProgress(0.5)).toBeCloseTo(0.5, 12);
    expect(easeInOutSine(0.25)).toBeCloseTo(0.1464466, 6);
    let prev = -1;
    for (let i = 0; i <= 100; i++) {
      const v = logoProgress(i / 100);
      expect(v).toBeGreaterThan(prev - 1e-12);
      prev = v;
    }
    // volume = p (não é mais comprimido em 8%–60% do vão)
    for (const x of [0.1, 0.3, 0.7, 0.9]) expect(logoVolume(x)).toBeCloseTo(logoProgress(x), 12);
    expect(logoProgress(0.3)).toBeLessThan(0.3);
    expect(logoProgress(0.9)).toBeGreaterThan(0.9);
  });
  it('a rolagem do vão 0→1 é linear no estado (sem platô que comprima a logo)', () => {
    const an: Anchor[] = [{ state: 0, scroll: 0 }, { state: 1, scroll: 1200 }, { state: 2, scroll: 2200 }];
    for (const f of [0.02, 0.1, 0.37, 0.8]) expect(stateFromScroll(1200 * f, an)).toBeCloseTo(f, 9);
    // o vão 1→2 mantém o platô
    expect(stateFromScroll(1200 + 60, an)).toBeLessThan(1.01);
  });
  it('trajetória da logo: bezier que começa e termina nos extremos, suave (sem reta) e robusta à distância', () => {
    const a = { x: 0, y: 0 }, b = { x: 4, y: -6 };
    for (const k of [0.4, 1, 3]) {
      const bb = { x: b.x * k, y: b.y * k };
      expect(logoPath(a, bb, 0)).toEqual(a);
      const e = logoPath(a, bb, 1);
      expect(e.x).toBeCloseTo(bb.x, 9);
      expect(e.y).toBeCloseTo(bb.y, 9);
      // curva de verdade: o ponto médio sai da reta entre as pontas
      const m = logoPath(a, bb, 0.5), line = { x: bb.x / 2, y: bb.y / 2 };
      expect(Math.hypot(m.x - line.x, m.y - line.y)).toBeGreaterThan(0.05 * Math.hypot(bb.x, bb.y));
    }
    expect(bezier2(a, a, b, b, 0.5).x).toBeCloseTo(2, 9);
  });
  it('deslocamento por passo de scroll da logo: máx ≤ 2,5× a mediana (modelo, sem os extremos suaves)', () => {
    const a = { x: 0, y: 0 }, b = { x: 5, y: -7 };
    const steps = 120;
    const d: number[] = [];
    let prev = logoPath(a, b, logoProgress(0));
    for (let i = 1; i <= steps; i++) {
      const q = logoPath(a, b, logoProgress(i / steps));
      d.push(Math.hypot(q.x - prev.x, q.y - prev.y));
      prev = q;
    }
    const med = [...d].sort((x, y) => x - y)[Math.floor(d.length / 2)];
    expect(Math.max(...d)).toBeLessThanOrEqual(2.5 * med);
  });
  it('geometria da logo é construída com topologia idêntica A/B e dentro da largura', () => {
    const g = buildLogoGeometry({ bevelSegments: 2, tolerance: 0.2 });
    expect(g.attributes.position.count).toBeGreaterThan(100);
    expect(g.attributes.aFlat).toBeDefined();
    expect(g.attributes.aFlat.count).toBe(g.attributes.position.count);
    g.computeBoundingBox();
    const bb = g.boundingBox!;
    expect(bb.max.x - bb.min.x).toBeLessThan(LOGO_W * 1.05);
    expect(bb.max.x - bb.min.x).toBeGreaterThan(LOGO_W * 0.95);
    for (const v of g.attributes.position.array) expect(Number.isFinite(v)).toBe(true);
  });
  it('contorno achatado e linha central finitos', () => {
    const b = symbolPathBounds();
    expect(b[2]).toBeGreaterThan(0);
    for (const u of [0, 0.25, 0.5, 0.75, 1]) {
      const p = centerlinePointAt(u);
      expect(Number.isFinite(p.x) && Number.isFinite(p.y) && p.hw > 0).toBe(true);
    }
    expect(flattenPath('M0 0 L10 0 L10 10 Z')[0].length).toBeGreaterThanOrEqual(3);
  });
});

describe('formações', () => {
  const finite = (a: ArrayLike<number>) => { for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false; return true; };
  it('nuvem e vórtice finitos e limitados', () => {
    for (const a of [cloudSamples(2000), vortexSamples(2000)]) {
      expect(a.length).toBe(6000);
      expect(finite(a)).toBe(true);
      for (let i = 0; i < a.length; i++) expect(Math.abs(a[i])).toBeLessThan(60);
    }
  });
  for (const id of ['software', 'ia', 'sites', 'produtos', 'processo', 'modelos'] as const) {
    it(`objeto ${id}: amostras finitas, caixa e chamadas de desenho`, () => {
      const o = buildSolid(id, QUALITY.low, false);
      const s = o.sample(500, 3);
      expect(s.length).toBe(1500);
      expect(finite(s)).toBe(true);
      expect(finite(o.hull)).toBe(true);
      expect(o.hull.length).toBe(24);
      expect(o.radius).toBeGreaterThan(0);
      o.update(0.016, 1, false);
      o.dispose();
    });
  }
});

describe('plateau e mola (v4)', () => {
  const anchors: Anchor[] = [{ state: 1, scroll: 0 }, { state: 2, scroll: 1000 }];
  it('platô em smoothstep(0.08, 0.92): ~0 e ~1 nas pontas, meio no meio', () => {
    expect(stateFromScroll(60, anchors) - 1).toBeLessThan(0.01);
    expect(stateFromScroll(940, anchors) - 1).toBeGreaterThan(0.99);
    expect(stateFromScroll(500, anchors) - 1).toBeCloseTo(0.5, 6);
    // a transformação ocupa 84% do vão (v3: 76%)
    expect(stateFromScroll(100, anchors) - 1).toBeGreaterThan(0.001);
  });
  it('mola criticamente amortecida: sem overshoot e meia-vida ≈ 0,18 s', () => {
    const sp = { x: 0, v: 0 };
    let maxX = 0, tHalf = -1;
    for (let i = 1; i <= 600; i++) {
      stepSpring(sp, 1, 1 / 120);
      maxX = Math.max(maxX, sp.x);
      if (tHalf < 0 && sp.x >= 0.5) tHalf = i / 120;
    }
    expect(maxX).toBeLessThanOrEqual(1 + 1e-9);
    expect(sp.x).toBe(1);
    expect(tHalf).toBeGreaterThan(0.1);
    expect(tHalf).toBeLessThan(0.3);
  });
  it('mola é estável com dt grande e acelera em saltos de âncora (> 1,5 estados)', () => {
    const a = { x: 0, v: 0 }, b = { x: 0, v: 0 };
    stepSpring(a, 1, 0.5);
    expect(Number.isFinite(a.x)).toBe(true);
    // fração percorrida em 0,18 s: salto grande > salto pequeno
    const frac = (d: number) => { const s = { x: 0, v: 0 }; for (let i = 0; i < 18; i++) stepSpring(s, d, 0.01); return s.x / d; };
    expect(frac(8)).toBeGreaterThan(frac(1) + 0.05);
    stepSpring(b, 0, 0.016);
    expect(b.x).toBe(0);
  });
});

describe('matéria v6: timelines por objeto', () => {
  const vh = 900;
  /** palco e título rolam juntos: posições na página (px) → retângulos no quadro de rolagem `y` */
  const layout = (o: { stage: number; stageH: number; title: number; secBottom: number; pinned?: boolean }) => (y: number): TimelineRects => ({
    vh, stageTop: o.stage - y, stageH: o.stageH, titleTop: o.title - y, sectionBottom: o.secBottom - y, pinned: o.pinned,
  });
  const scan = (at: (y: number) => TimelineRects, t = TIMELINE.desktop, y1 = 6000) => {
    const rows: { y: number; pForm: number; pFrag: number }[] = [];
    for (let y = 0; y <= y1; y += 2) { const r = objectTimeline(at(y), t); rows.push({ y, pForm: r.pForm, pFrag: r.pFrag }); }
    return rows;
  };
  const first = (rows: { y: number; pForm: number; pFrag: number }[], f: (r: { pForm: number; pFrag: number }) => boolean) => rows.find(f)?.y ?? NaN;
  // seção desktop típica: palco à direita centrado, título 0,25 vh abaixo do topo da seção de 1 vh
  const sec = { stage: 2500 + 150, stageH: 540, title: 2500 + 240, secBottom: 2500 + 900 };

  it('constantes por breakpoint: desktop e mobile (< 700 px)', () => {
    expect(timelineFor(1440)).toBe(TIMELINE.desktop);
    expect(timelineFor(699)).toBe(TIMELINE.mobile);
    expect(timelineFor(700)).toBe(TIMELINE.desktop);
    expect(TIMELINE.desktop.enter).toBeCloseTo(0.95, 9);
    expect(TIMELINE.desktop.read).toBeCloseTo(0.4, 9);
    expect(TIMELINE.mobile.read).toBeCloseTo(0.55, 9);
    expect(TIMELINE.desktop.floorForm).toBeCloseTo(0.35, 9);
    expect(TIMELINE.desktop.hold).toBeCloseTo(0.2, 9);
    expect(TIMELINE.mobile.hold).toBeCloseTo(0.15, 9);
  });
  it('formação: começa com o palco já visível, termina exatamente quando o título chega à linha de leitura', () => {
    const at = layout(sec);
    const rows = scan(at);
    const t = TIMELINE.desktop;
    const yStart = first(rows, (r) => r.pForm > 0);
    const yEnd = first(rows, (r) => r.pForm >= 1);
    const stageVisible = sec.stage - vh;
    expect(yStart).toBeGreaterThanOrEqual(stageVisible);
    expect(Math.abs(at(yEnd).titleTop - t.read * vh)).toBeLessThanOrEqual(2);
    // monotônica e reversível (função pura do quadro)
    for (let i = 1; i < rows.length; i++) if (rows[i].y < yEnd) expect(rows[i].pForm).toBeGreaterThanOrEqual(rows[i - 1].pForm - 1e-12);
    expect(objectTimeline(at(1900), t)).toEqual(objectTimeline(at(1900), t));
  });
  it('permanência ≥ 0,2 vh, saída termina com o palco ainda na viewport e nunca antes do fim da formação', () => {
    for (const [t, lay] of [[TIMELINE.desktop, sec], [TIMELINE.mobile, { stage: 2500 + 80, stageH: 280, title: 2500 + 440, secBottom: 2500 + 1300 }]] as const) {
      const at = layout(lay);
      const rows = scan(at, t);
      const yForm = first(rows, (r) => r.pForm >= 1);
      const yFrag0 = first(rows, (r) => r.pFrag > 0);
      const yFrag1 = first(rows, (r) => r.pFrag >= 1);
      expect(yFrag0 - yForm).toBeGreaterThanOrEqual(t.hold * vh - 2);
      const end = at(yFrag1);
      expect(end.stageTop + end.stageH / 2).toBeGreaterThan(0);
      expect(end.stageTop + end.stageH).toBeGreaterThan(0);
      // pFrag é monotônica
      let prev = 0;
      for (const r of rows) { expect(r.pFrag).toBeGreaterThanOrEqual(prev - 1e-12); prev = r.pFrag; }
    }
  });
  it('piso de 0,35 vh: título acima do palco não comprime a formação', () => {
    const t = TIMELINE.desktop;
    const lay = { stage: 3000 + 400, stageH: 400, title: 3000, secBottom: 3000 + 900 };
    const rows = scan(layout(lay), t);
    const len = first(rows, (r) => r.pForm >= 1) - first(rows, (r) => r.pForm > 0);
    expect(len).toBeGreaterThanOrEqual(t.floorForm * vh - 3);
  });
  it('seção sticky (processo): o título fixo não trava a saída pela base da seção', () => {
    // seção de 2,5 vh; o painel gruda no topo por 1,5 vh e depois sobe com a seção
    const secTop = 3000, secH = 2.5 * vh, panel = vh;
    const at = (y: number): TimelineRects => {
      const stuck = Math.min(Math.max(y - secTop, 0), secH - panel);
      const off = secTop + stuck - y; // topo do painel na viewport
      return { vh, stageTop: off + 0.33 * vh, stageH: 0.25 * vh, titleTop: off + 0.08 * vh, sectionBottom: secTop + secH - y, pinned: true };
    };
    const rows = scan(at, TIMELINE.desktop, 6500);
    const yForm = first(rows, (r) => r.pForm >= 1);
    const yFrag1 = first(rows, (r) => r.pFrag >= 1);
    expect(yForm).toBeLessThan(secTop);
    expect(rows.find((r) => r.y === secTop + 1.2 * vh)?.pFrag).toBe(0); // inteiro durante a fixação
    const end = at(yFrag1);
    expect(end.stageTop + end.stageH).toBeGreaterThan(0);
  });
  it('frente da malha: 0 sem formação, FRONT_FULL exatamente em pForm = 1 (acabamento completo) e 0 em pFrag = 1', () => {
    expect(objectFront(0, 0)).toBe(0);
    expect(objectFront(1, 0)).toBeCloseTo(FRONT_FULL, 12);
    expect(finishFromFront(objectFront(1, 0))).toBe(1);
    expect(objectFront(1, 1)).toBe(0);
    expect(objectFront(1, 1e-6)).toBeCloseTo(FRONT_FULL, 3);
    let prev = -1;
    for (let i = 0; i <= 100; i++) { const v = objectFront(i / 100, 0); expect(v).toBeGreaterThanOrEqual(prev - 1e-12); prev = v; }
    prev = 99;
    for (let i = 0; i <= 100; i++) { const v = objectFront(1, i / 100); expect(v).toBeLessThanOrEqual(prev + 1e-12); prev = v; }
  });
  it('tempo da matéria: nenhuma partícula antes de pForm = 0 e o último voo termina em pForm = 1 / pFrag = 1', () => {
    expect(formTime(0)).toBeCloseTo(-FLIGHT_PAD, 12);
    expect(formTime(1)).toBe(1);
    expect(fragTime(0)).toBe(0);
    expect(fragTime(1)).toBeCloseTo(1 + FLIGHT_PAD, 12);
    // chegada mais tardia (h = topo, jitter máx.) + voo mais longo (1,1) cabe em tempo ≤ 1; saída idem
    const flightMax = BUILD.flight * 1.1;
    expect(BUILD.rise + BUILD.jitter).toBeCloseTo(1, 9);
    expect(flightMax).toBeLessThanOrEqual(FLIGHT_PAD + 1e-12);
  });
  it('as partículas chegam antes da malha cobri-las e saem depois que a frente passa', () => {
    // em h normalizada: chegada tB = h·0,85 + jitter·r (≤ 0,15 de folga) e a frente cobre h em 0,15 + 0,85 h
    for (const h of [0, 0.25, 0.5, 0.75, 1]) {
      for (const r of [0, 0.5, 1]) {
        const tB = (h / FRONT_FULL) * BUILD.rise + r * BUILD.jitter;
        const cover = BUILD.jitter + BUILD.rise * (h / FRONT_FULL);
        expect(tB).toBeLessThanOrEqual(cover + 1e-9);
        expect(frontArriving(cover + 1e-6)).toBeGreaterThanOrEqual(h - 1e-3);
        const t0 = (1 - h / FRONT_FULL) * BUILD.rise + r * BUILD.jitter;
        expect(frontLeaving(t0 + 1e-6)).toBeLessThanOrEqual(h + BUILD.jitter * FRONT_FULL + 1e-3);
      }
    }
  });
  it('só os conjuntos com formação, fragmentação ou hover em curso são desenhados (platôs e seção 2: nenhum)', () => {
    expect(Matter.isActive({ pForm: 0, pFrag: 0, hover: 0 })).toBe(false);
    expect(Matter.isActive({ pForm: 1, pFrag: 0, hover: 0 })).toBe(false);
    expect(Matter.isActive({ pForm: 1, pFrag: 1, hover: 0 })).toBe(false);
    expect(Matter.isActive({ pForm: 0.4, pFrag: 0, hover: 0 })).toBe(true);
    expect(Matter.isActive({ pForm: 1, pFrag: 0.2, hover: 0 })).toBe(true);
    expect(Matter.isActive({ pForm: 1, pFrag: 0, hover: 0.3 })).toBe(true);
  });
  it('ordenação por altura: índice cresce com h (+1) ou decresce (-1); permutação sem perda', () => {
    const set = sampleSurface(new THREE.BoxGeometry(1, 3, 1), 2000, 9);
    const up = new THREE.Vector3(0, 1, 0);
    const asc = orderByHeight(set, up, 1), desc = orderByHeight(set, up, -1);
    const corr = (h: Float32Array, sign: number) => { let ok = 0; for (let i = 1; i < h.length; i++) if ((h[i] - h[i - 1]) * sign >= -0.03) ok++; return ok / (h.length - 1); };
    expect(corr(asc.h, 1)).toBeGreaterThan(0.99);
    expect(corr(desc.h, -1)).toBeGreaterThan(0.99);
    const sum = (a: Float32Array) => a.reduce((x, y) => x + y, 0);
    expect(sum(asc.set.pos)).toBeCloseTo(sum(set.pos), 2);
    expect(asc.set.count).toBe(set.count);
  });
  it('constantes da frente (PLAN-v5 §4 mantidas)', () => {
    expect(BUILD.rise).toBeCloseTo(0.85, 9);
    expect(BUILD.jitter).toBeCloseTo(0.15, 9);
    expect(BUILD.band).toBeGreaterThanOrEqual(0.04);
    expect(BUILD.band).toBeLessThanOrEqual(0.06);
  });
});

describe('matéria: amostragem genérica', () => {
  const box = () => new THREE.BoxGeometry(2, 1, 1);
  it('contagens por tier', () => {
    expect(MATTER_COUNT.high).toBeLessThanOrEqual(MATTER_COUNT.mobile * 2.5);
    expect(MATTER_COUNT.low).toBeLessThanOrEqual(MATTER_COUNT.mobile);
    expect(MATTER_COMBOS.A).toEqual({ count: 90000, px: 1.5 });
    expect(MATTER_COMBOS.D).toEqual({ count: 12000, px: 4.2 });
    // só objetos têm camada de textura; o reservatório é procedural
    expect(MATTER_FORMATIONS).not.toContain('cloud');
  });
  it('22% sobre arestas vivas (rank ≈ 0) e o resto por área com rank em [0,1]', () => {
    const set = sampleSurface(box(), 4000, 1);
    expect(set.count).toBe(4000);
    expect(set.edgeShare).toBeCloseTo(0.22, 2);
    const low = Array.from(set.rank).filter((r) => r < 0.04).length;
    expect(low / 4000).toBeGreaterThan(0.2);
    for (const r of set.rank) { expect(r).toBeGreaterThanOrEqual(0); expect(r).toBeLessThanOrEqual(1); }
    // normais unitárias
    for (let i = 0; i < 200; i++) expect(Math.hypot(set.nrm[i * 3], set.nrm[i * 3 + 1], set.nrm[i * 3 + 2])).toBeCloseTo(1, 3);
  });
  it('amostras ficam na superfície (caixa) e o rank cresce com a distância à aresta', () => {
    const set = sampleSurface(box(), 6000, 2);
    let n = 0, sumNear = 0, cntNear = 0, sumFar = 0, cntFar = 0;
    for (let i = 0; i < set.count; i++) {
      const x = Math.abs(set.pos[i * 3]), y = Math.abs(set.pos[i * 3 + 1]), z = Math.abs(set.pos[i * 3 + 2]);
      const onFace = Math.abs(x - 1) < 1e-4 || Math.abs(y - 0.5) < 1e-4 || Math.abs(z - 0.5) < 1e-4;
      if (!onFace) n++;
      // face frontal (+z): distância ao contorno
      if (Math.abs(z - 0.5) < 1e-4) {
        const d = Math.min(1 - x, 0.5 - y);
        if (d < 0.08) { sumNear += set.rank[i]; cntNear++; }
        if (d > 0.3) { sumFar += set.rank[i]; cntFar++; }
      }
    }
    expect(n).toBe(0);
    expect(sumFar / cntFar).toBeGreaterThan(sumNear / cntNear + 0.2);
  });
  it('geometria arredondada (sem arestas a 25°) afrouxa o ângulo e ainda acha contorno', () => {
    const sph = new THREE.CapsuleGeometry(0.5, 1, 6, 16);
    const set = sampleSurface(sph, 3000, 3);
    expect(Number.isFinite(set.radius)).toBe(true);
    expect(set.edgeAngle).toBeLessThanOrEqual(25);
  });
  it('lê o atributo role e calcula normais quando faltam', () => {
    const g = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
    g.deleteAttribute('normal');
    g.deleteAttribute('uv');
    const role = new Float32Array(g.getAttribute('position').count).fill(2);
    g.setAttribute('role', new THREE.BufferAttribute(role, 1));
    const set = sampleSurface(g, 500, 4);
    expect(Array.from(set.role).every((r) => r === 2)).toBe(true);
    expect(Math.hypot(set.nrm[0], set.nrm[1], set.nrm[2])).toBeCloseTo(1, 3);
  });
  it('volume de rank 3D: valores em [0,255] e arestas mais baixas que o interior', () => {
    const set = sampleSurface(box(), 8000, 5);
    const vol = buildRankVolume(set, 16);
    const data = vol.tex.image.data as Uint8Array;
    expect(data.length).toBe(16 * 16 * 16);
    expect(Math.min(...data)).toBeLessThan(40);
    expect(Math.max(...data)).toBeGreaterThan(200);
  });
});

describe('abertura v5 (partículas)', () => {
  it('linha do tempo: P1–P4 em ~5,8 s, brilho 0,5 s depois da logo, FLIP de 1,2 s e entrega em ≈ 9 s', () => {
    expect(INTRO.landEnd).toBeCloseTo(FLOW.tf + FLOW.spread, 6);
    expect(INTRO.glintStart - INTRO.shrinkEnd).toBeCloseTo(0.5, 6);
    expect(INTRO.glintEnd - INTRO.glintStart).toBeCloseTo(0.8, 6);
    expect(INTRO.flipStart - INTRO.glintEnd).toBeCloseTo(0.3, 6);
    expect(INTRO.flipEnd - INTRO.flipStart).toBeCloseTo(1.2, 6);
    expect(INTRO.done).toBeCloseTo(INTRO.flipEnd, 6);
    expect(INTRO.done).toBeLessThan(9.5);
    expect(INTRO.holdAt).toBeLessThan(INTRO.landEnd);
    expect(INTRO.holdAt).toBeGreaterThan(INTRO.landEnd * 0.8);
    expect(INTRO.holdMax).toBe(6);
  });
  it('estado do DOM: lockup plano só depois do pouso, brilho ≤ 0,3 de opacidade, FLIP de 0 a 1', () => {
    expect(introDomState(INTRO.landEnd - 0.2).lockup).toBe(0);
    expect(introDomState(INTRO.solidFadeEnd).lockup).toBe(1);
    expect(introDomState(INTRO.glintStart - 0.01).glint).toBe(-1);
    expect(introDomState(INTRO.glintStart + 0.4).glint).toBeCloseTo(0.5, 6);
    expect(introDomState(INTRO.flipStart).flip).toBe(0);
    expect(introDomState(INTRO.flipEnd).flip).toBe(1);
    let prev = -1;
    for (let t = INTRO.flipStart; t <= INTRO.flipEnd; t += 0.02) { const f = introDomState(t).flip; expect(f).toBeGreaterThanOrEqual(prev); prev = f; }
    expect(introDomState(0).shrink).toBe(1);
    expect(introDomState(INTRO.shrinkEnd).shrink).toBeCloseTo(0, 6);
  });
  it('retângulo de abertura: maior que o do hero, centrado e dentro da viewport', () => {
    for (const [vw, vh, hw] of [[1440, 900, 560], [390, 844, 304], [1920, 1080, 560]]) {
      const hero = { x: 100, y: 120, w: hw, h: (hw * 290) / 1451 };
      const r = openingRect(hero, vw, vh);
      expect(r.w).toBeGreaterThanOrEqual(hero.w);
      expect(r.w).toBeLessThanOrEqual(vw * 0.88 + 1e-6);
      expect(r.w / r.h).toBeCloseTo(hero.w / hero.h, 6);
      expect(r.x + r.w / 2).toBeCloseTo(vw / 2, 6);
      expect(r.y + r.h / 2).toBeCloseTo(vh / 2, 6);
    }
  });
  it('fluxo: σ(t) é monotônico e contínuo para toda partícula (sem inversão), de 0 a 1', () => {
    expect(s0(-10)).toBe(0);
    expect(s0(FLOW.tf)).toBe(1);
    for (const delta of [0, 0.5, 1, 2]) {
      let prev = s0(-delta);
      for (let t = 0.01; t <= FLOW.tf + FLOW.spread + 0.5; t += 0.01) {
        const v = s0(t - delta);
        expect(v).toBeGreaterThanOrEqual(prev - 1e-9);
        expect(v - prev).toBeLessThan(0.02);
        prev = v;
      }
    }
    // a bisseção inverte o perfil
    expect(s0(s0Inv(0.6))).toBeCloseTo(0.6, 3);
  });
  it('serpente: spline contínuo, termina no destino e a hélice aperta ao longo do trajeto', () => {
    const ctrl = SNAKE_CONTROLS.map((p, i, a) => (i === a.length - 1 ? { x: 720, y: 450 } : { x: p.x * 1440, y: p.y * 900 }));
    const path = new SnakePath(ctrl);
    const out = { x: 0, y: 0, tx: 0, ty: 0 };
    path.at(1, out);
    expect(out.x).toBeCloseTo(720, 0);
    expect(out.y).toBeCloseTo(450, 0);
    // a lateral direita é percorrida antes de a curva chegar ao centro (x máximo no meio do trajeto)
    let maxX = 0, at = 0;
    for (let s = 0; s <= 1; s += 0.01) { path.at(s, out); if (out.x > maxX) { maxX = out.x; at = s; } }
    expect(maxX).toBeGreaterThan(1440 * 0.88);
    expect(at).toBeGreaterThan(0.3);
    expect(at).toBeLessThan(0.7);
    let prevStep = 0;
    let px = ctrl[0].x, py = ctrl[0].y;
    path.at(0, out); px = out.x; py = out.y;
    for (let s = 0.01; s <= 1; s += 0.01) {
      path.at(s, out);
      const step = Math.hypot(out.x - px, out.y - py);
      expect(step).toBeGreaterThan(0);
      if (prevStep) expect(step / prevStep).toBeLessThan(1.6);
      prevStep = step; px = out.x; py = out.y;
    }
    expect(helixRadius(1)).toBeLessThan(helixRadius(0) * 0.3);
    const tab = buildPhaseTable(path.length / 900);
    expect(phaseAt(tab, 1)).toBeGreaterThan(phaseAt(tab, 0.5));
  });
  it('pouso por ordem: a fração 0,85 chega antes do fim e o gate fica dentro da formação', () => {
    expect(landingTime(0)).toBeLessThan(landingTime(0.5));
    expect(landingTime(0.5)).toBeLessThan(landingTime(1));
    expect(landingTime(1)).toBeLessThanOrEqual(INTRO.landEnd + 1e-6);
  });
  it('amostragem de máscara: só dentro da forma e sem repetir pixels', () => {
    const w = 40, h = 10;
    const mask = new Uint8Array(w * h);
    for (let y = 2; y < 8; y++) for (let x = 10; x < 30; x++) mask[y * w + x] = 255;
    let seed = 7;
    const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const s = sampleMask(mask, w, 50, rng);
    const seen = new Set<number>();
    for (let i = 0; i < 50; i++) {
      expect(s.x[i]).toBeGreaterThanOrEqual(10); expect(s.x[i]).toBeLessThan(30);
      expect(s.y[i]).toBeGreaterThanOrEqual(2); expect(s.y[i]).toBeLessThan(8);
      seen.add(Math.floor(s.y[i]) * w + Math.floor(s.x[i]));
    }
    expect(seen.size).toBe(50);
  });
  it('gradiente oficial em sRGB 0..1', () => {
    const c = gradientAt(100, 150);
    for (const v of c) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
  });
});
