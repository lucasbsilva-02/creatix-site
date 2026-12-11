import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  arriveG, arrivalTime, CHAIN, chainCoord, chainParams, CLICK, clickBusy, clickIdle, clickStart, clickStep, departG, exitProgress,
  flightT, FLOW, FRONT_FULL, gapA, gapParam, GAPS, hoverEase, HOVER_V7, insideEllipse, leavingFront, objectLook, objectProgress,
  phases, releaseTime, SHELL_MAX, splitCoord, stepHover, type ClickState,
} from '../src/three/flow';
import { objectTimeline, TIMELINE, type TimelineRects } from '../src/three/scrollState';
import { orderFlow, sampleSurface } from '../src/three/sampling';

const rnd = (seed: number) => { let a = seed; return () => ((a = (a * 1664525 + 1013904223) >>> 0) / 4294967296); };

describe('fluxo v7: parâmetro g por vão e coordenada da cadeia', () => {
  it('g = a·saída(A) + (1 − a)·chegada(B); o vão 0 (reservatório → 1º objeto) só depende da chegada', () => {
    expect(gapA(0)).toBe(0);
    expect(gapA(3)).toBe(FLOW.a);
    expect(gapParam(0, 0, 0)).toBe(0);
    expect(gapParam(0, 0, 0.7)).toBeCloseTo(0.7, 12);
    expect(gapParam(2, 0, 0)).toBe(0);
    expect(gapParam(2, 1, 0)).toBeCloseTo(FLOW.a, 12);
    expect(gapParam(2, 1, 1)).toBe(1);
    expect(gapParam(2, 0.5, 0)).toBeCloseTo(FLOW.a * 0.5, 12);
    // monótona nas duas entradas e limitada a [0, 1]
    for (let i = 0; i <= 10; i++) for (let k = 0; k <= 10; k++) {
      const g = gapParam(3, i / 10, k / 10);
      expect(g).toBeGreaterThanOrEqual(0);
      expect(g).toBeLessThanOrEqual(1);
      if (i < 10) expect(gapParam(3, (i + 1) / 10, k / 10)).toBeGreaterThanOrEqual(g);
      if (k < 10) expect(gapParam(3, i / 10, (k + 1) / 10)).toBeGreaterThanOrEqual(g);
    }
  });
  it('cadeia: reservatório → 6 objetos → reservatório; c inteiro = objeto k inteiro e parado', () => {
    expect(GAPS).toBe(CHAIN.length + 1);
    const none = CHAIN.map(() => ({ pForm: 0, pFrag: 0 }));
    expect(chainCoord(chainParams(none))).toBe(0);
    // k primeiros objetos formados, o resto não: c = k
    for (let k = 1; k <= 6; k++) {
      const objs = CHAIN.map((_, i) => ({ pForm: i < k ? 1 : 0, pFrag: i < k - 1 ? 1 : 0 }));
      expect(chainCoord(chainParams(objs))).toBeCloseTo(k, 12);
    }
    // último objeto fragmentado: as partículas descem ao reservatório (c = 7)
    const done = CHAIN.map(() => ({ pForm: 1, pFrag: 1 }));
    expect(chainCoord(chainParams(done))).toBeCloseTo(7, 12);
    expect(exitProgress(0)).toBe(0);
    expect(exitProgress(FLOW.a)).toBe(0);
    expect(exitProgress(1)).toBe(1);
  });
  it('splitCoord: vão e fração; os extremos não saem de [0, 6]', () => {
    expect(splitCoord(0)).toEqual({ j: 0, g: 0 });
    expect(splitCoord(2.25)).toEqual({ j: 2, g: 0.25 });
    expect(splitCoord(3)).toEqual({ j: 3, g: 0 });
    expect(splitCoord(7)).toEqual({ j: 6, g: 1 });
    expect(splitCoord(-1)).toEqual({ j: 0, g: 0 });
  });
  it('progresso do objeto: chegada e saída derivadas dos g dos vãos vizinhos; formado ⇔ pIn = 1 e mOut = 0', () => {
    const objs = CHAIN.map((_, i) => ({ pForm: i === 1 ? 0.5 : i < 1 ? 1 : 0, pFrag: i < 1 ? 1 : 0 }));
    const g = chainParams(objs);
    const pr = objectProgress(1, g);
    expect(pr.pIn).toBeCloseTo(0.5, 12);
    expect(pr.mOut).toBe(0);
    const formed = CHAIN.map((_, i) => ({ pForm: i <= 1 ? 1 : 0, pFrag: i < 1 ? 1 : 0 }));
    const pf = objectProgress(1, chainParams(formed));
    expect(pf.pIn).toBe(1);
    expect(pf.mOut).toBe(0);
    // saindo: m = g_saída / a
    const leaving = CHAIN.map((_, i) => ({ pForm: i <= 1 ? 1 : 0, pFrag: i === 1 ? 0.5 : i < 1 ? 1 : 0 }));
    expect(objectProgress(1, chainParams(leaving)).mOut).toBeCloseTo(0.5, 12);
  });
  it('determinístico e monótono na rolagem: c cresce com y e é função só do quadro (mesma entrada, mesma saída)', () => {
    const vh = 900;
    // dois objetos empilhados na página, com palcos e títulos reais da timeline
    const lay = [{ stage: 3000, stageH: 540, title: 3090, secBottom: 3900 }, { stage: 4500, stageH: 540, title: 4590, secBottom: 5400 }];
    const at = (o: (typeof lay)[number], y: number): TimelineRects => ({ vh, stageTop: o.stage - y, stageH: o.stageH, titleTop: o.title - y, sectionBottom: o.secBottom - y });
    const objs = (y: number) => lay.map((o) => objectTimeline(at(o, y), TIMELINE.desktop));
    let prev = -1;
    for (let y = 0; y <= 6500; y += 5) {
      const o = objs(y);
      const c = chainCoord(chainParams([o[0], o[1], ...Array(4).fill({ pForm: 0, pFrag: 0 })]));
      expect(c).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = c;
      expect(chainCoord(chainParams([o[0], o[1], ...Array(4).fill({ pForm: 0, pFrag: 0 })]))).toBe(c);
    }
    // descer e subir pelo mesmo y dá o mesmo c
    const f = (y: number) => { const o = objs(y); return chainCoord(chainParams([o[0], o[1], ...Array(4).fill({ pForm: 0, pFrag: 0 })])); };
    const down = [3200, 3600, 4000, 4400, 4800].map(f);
    const up = [4800, 4400, 4000, 3600, 3200].map(f).reverse();
    expect(down).toEqual(up);
  });
});

describe('fluxo v7: agendas por partícula', () => {
  it('saída de cima para baixo: quanto mais alta a partícula, mais cedo ela deixa A; sempre dentro de [0, a]', () => {
    let prev = Infinity;
    for (let h = 0; h <= 1.0001; h += 0.05) {
      const t = releaseTime(h, 0);
      expect(t).toBeLessThanOrEqual(prev + 1e-12);
      prev = t;
    }
    for (const r of [0, 0.5, 1]) for (const h of [0, 0.3, 1]) {
      const gl = departG(2, h, r);
      expect(gl).toBeGreaterThanOrEqual(0);
      expect(gl).toBeLessThanOrEqual(FLOW.a + 1e-12);
    }
    expect(departG(0, 0.2, 0.5)).toBe(0); // vão 0: o reservatório não tem fase de saída
  });
  it('chegada: voo mínimo entre gL e gR e gR ≤ 1 para qualquer partícula', () => {
    const r = rnd(7);
    for (let n = 0; n < 4000; n++) {
      const j = 1 + Math.floor(r() * 5);
      const gL = departG(j, r(), r());
      const ta = arrivalTime(r() < 0.3 ? 1 : 0, r(), r(), r(), r());
      const gR = arriveG(j, gL, ta, r());
      expect(gR).toBeLessThanOrEqual(1 + 1e-12);
      expect(gR - gL).toBeGreaterThanOrEqual(FLOW.minFlight * 0.9 - 1e-12);
    }
  });
  it('contornos pousam antes do preenchimento; o preenchimento sobe de baixo para cima; pioneiras chegam espalhadas no começo', () => {
    const r = rnd(11);
    let edge = 0, fill = 0, ne = 0, nf = 0;
    for (let n = 0; n < 4000; n++) {
      const h = r();
      const rr = [r(), r(), 0.5 + 0.5 * r()];
      edge += arrivalTime(1, h, rr[0], rr[1], rr[2]); ne++;
      fill += arrivalTime(0, h, rr[0], rr[1], rr[2]); nf++;
    }
    expect(edge / ne).toBeLessThan(fill / nf - 0.2);
    const base = (h: number) => arrivalTime(0, h, 0.5, 0.5, 0.9);
    expect(base(0.9)).toBeGreaterThan(base(0.1));
    const pion = [0, 0.01, 0.03, 0.05].map((r3) => arrivalTime(0, 0.5, 0.5, 0.5, r3));
    for (const t of pion) { expect(t).toBeGreaterThanOrEqual(0.02); expect(t).toBeLessThanOrEqual(0.22 + 1e-9); }
    expect(new Set(pion.map((x) => x.toFixed(4))).size).toBeGreaterThan(2);
  });
  it('a partícula pousa antes de a frente do preenchimento cobri-la (nunca some sem ter chegado)', () => {
    for (const h of [0, 0.2, 0.5, 0.8, 1]) {
      for (const [r1, r2, r3] of [[0, 0, 0.9], [1, 1, 0.9], [0.5, 0.5, 0.5]]) {
        const ta = arrivalTime(0, h, r1, r2, r3);
        // menor pForm em que a frente cobre h (com a banda)
        let cover = 1;
        for (let p = 0; p <= 1; p += 0.0005) if (phases(p).front >= h + FLOW.band) { cover = p; break; }
        expect(ta).toBeLessThanOrEqual(cover + 1e-9);
      }
    }
  });
  it('τ do voo: 0 antes de gL, 1 depois de gR, monótono', () => {
    expect(flightT(0.1, 0.2, 0.6)).toBe(0);
    expect(flightT(0.7, 0.2, 0.6)).toBe(1);
    let prev = -1;
    for (let g = 0.2; g <= 0.6; g += 0.01) { const t = flightT(g, 0.2, 0.6); expect(t).toBeGreaterThanOrEqual(prev); prev = t; }
  });
});

describe('fluxo v7: fases da formação (pForm)', () => {
  it('sem borda rígida e monótonas; começam e terminam onde o plano manda', () => {
    const keys = ['shell', 'front', 'volume', 'finish'] as const;
    for (const k of keys) {
      let prev = -1;
      for (let i = 0; i <= 200; i++) { const v = phases(i / 200)[k]; expect(v).toBeGreaterThanOrEqual(prev - 1e-12); prev = v; }
      expect(phases(0)[k]).toBe(0);
    }
    expect(phases(1).front).toBeCloseTo(FRONT_FULL, 12);
    expect(phases(1).volume).toBe(1);
    expect(phases(1).finish).toBe(1);
    expect(phases(1).shell).toBeCloseTo(SHELL_MAX, 12);
  });
  it('ordem das fases: casca antes do preenchimento, volume depois, acabamento só no fim e completo em pForm = 1', () => {
    const first = (k: 'shell' | 'front' | 'volume' | 'finish') => { for (let p = 0; p <= 1; p += 0.001) if (phases(p)[k] > 0.02) return p; return 1; };
    expect(first('shell')).toBeLessThan(first('front'));
    expect(first('front')).toBeLessThan(first('volume'));
    expect(first('volume')).toBeLessThan(first('finish'));
    expect(first('shell')).toBeGreaterThanOrEqual(0.28);
    expect(first('shell')).toBeLessThan(0.45);
    expect(phases(0.45).front).toBe(0); // contorno antes de qualquer preenchimento
    expect(phases(0.45).shell).toBeGreaterThan(0.05);
    expect(first('front')).toBeGreaterThanOrEqual(0.5);
    expect(phases(0.8).finish).toBe(0);
    expect(phases(0.99).finish).toBeLessThan(1);
    expect(phases(1).finish).toBe(1); // nunca instantâneo: entra em 0,82 e fecha em 1
    // o preenchimento termina antes do acabamento
    let fillEnd = 1;
    for (let p = 0; p <= 1; p += 0.001) if (phases(p).front >= FRONT_FULL - 1e-6) { fillEnd = p; break; }
    expect(fillEnd).toBeLessThan(0.9);
  });
  it('aparência do objeto: chegando usa as fases; saindo desce a frente de cima para baixo, sem casca', () => {
    const a = objectLook(0.6, 0);
    expect(a.leaving).toBe(false);
    expect(a.front).toBeCloseTo(phases(0.6).front, 12);
    const l = objectLook(1, 0.3);
    expect(l.leaving).toBe(true);
    expect(l.shell).toBe(0);
    expect(l.front).toBeCloseTo(leavingFront(0.3), 12);
    expect(leavingFront(0)).toBeCloseTo(FRONT_FULL, 12);
    expect(leavingFront(FLOW.rise)).toBe(0);
    expect(objectLook(1, 0).front).toBeCloseTo(FRONT_FULL, 12);
    expect(objectLook(1, 0).finish).toBe(1);
  });
});

describe('fluxo v7: máquina de estados do clique (fragmentação completa)', () => {
  const run = (st: ClickState, secs: number, formed = true, dt = 0.016) => {
    let s = st;
    for (let t = 0; t < secs; t += dt) s = clickStep(s, dt, formed);
    return s;
  };
  it('ocioso → fragmentando → segurando → reconstruindo → ocioso, com S 0 → 1 → 1 → 0', () => {
    let s = clickStart(clickIdle(), true);
    expect(s.phase).toBe('fragmenting');
    s = run(s, CLICK.up * 0.5);
    expect(s.phase).toBe('fragmenting');
    expect(s.S).toBeGreaterThan(0.5); // easeOut sobe rápido
    s = run(s, CLICK.up * 0.5 + 0.2);
    expect(s.phase).toBe('holding');
    expect(s.S).toBe(1);
    s = run(s, CLICK.hold);
    expect(s.phase).toBe('rebuilding');
    expect(s.S).toBeLessThan(1);
    s = run(s, CLICK.down + 0.1);
    expect(s.phase).toBe('idle');
    expect(s.S).toBe(0);
  });
  it('bloqueio: cliques durante a fragmentação não reiniciam nem quebram; nada acontece sem o objeto inteiro', () => {
    const s0 = clickStart(clickIdle(), true);
    const mid = run(s0, 1.0);
    expect(clickBusy(mid)).toBe(true);
    expect(clickStart(mid, true)).toBe(mid); // mesma referência: ignorado
    for (const ph of [run(s0, 0.2), run(s0, 0.8), run(s0, 2.5)]) expect(clickStart(ph, true)).toBe(ph);
    expect(clickStart(clickIdle(), false).phase).toBe('idle');
    expect(clickStart(clickIdle(), true, false).phase).toBe('idle'); // movimento reduzido: desligado
    // depois de terminar um novo clique funciona
    const done = run(s0, CLICK.up + CLICK.hold + CLICK.down + 0.2);
    expect(done.phase).toBe('idle');
    expect(clickStart(done, true).phase).toBe('fragmenting');
  });
  it('duração total = subida + permanência + descida e S nunca sai de [0, 1] nem sobe na descida', () => {
    let s = clickStart(clickIdle(), true);
    let t = 0, max = 0, prevS = 0, rising = true;
    while (clickBusy(s) && t < 10) {
      s = clickStep(s, 0.01, true);
      t += 0.01;
      expect(s.S).toBeGreaterThanOrEqual(0);
      expect(s.S).toBeLessThanOrEqual(1 + 1e-12);
      if (s.phase === 'rebuilding') rising = false;
      if (!rising) expect(s.S).toBeLessThanOrEqual(prevS + 1e-12);
      prevS = s.S;
      max = Math.max(max, s.S);
    }
    expect(max).toBe(1);
    expect(t).toBeGreaterThan(CLICK.up + CLICK.hold + CLICK.down - 0.05);
    expect(t).toBeLessThan(CLICK.up + CLICK.hold + CLICK.down + 0.05);
  });
  it('se o objeto deixa de estar inteiro (rolagem), recolhe em ~0,25 s e termina ocioso, sem reiniciar', () => {
    let s = run(clickStart(clickIdle(), true), 1.0);
    expect(s.S).toBe(1);
    s = run(s, CLICK.fast + 0.05, false);
    expect(s.phase).toBe('idle');
    // voltou a ficar inteiro durante o recolhimento: continua recolhendo, não reabre
    let r = run(clickStart(clickIdle(), true), 1.0);
    r = run(r, 0.1, false);
    const mid = run(r, 0.05, true);
    expect(mid.S).toBeLessThan(r.S + 1e-9);
    expect(run(mid, 0.5, true).phase).toBe('idle');
  });
  it('alvo estável: a elipse projetada do casco aceita pontos dentro e recusa fora', () => {
    const e = { cx: 500, cy: 400, rx: 200, ry: 150 };
    expect(insideEllipse(500, 400, e)).toBe(true);
    expect(insideEllipse(690, 400, e)).toBe(true);
    expect(insideEllipse(710, 400, e)).toBe(false);
    expect(insideEllipse(500, 560, e)).toBe(false);
    expect(insideEllipse(640, 500, e)).toBe(true);
  });
});

describe('fluxo v7: hover localizado', () => {
  it('parâmetros do plano: raio 0,12–0,16 R, deslocamento ≤ 0,04 R, volta em ~0,6 s', () => {
    expect(HOVER_V7.radius).toBeGreaterThanOrEqual(0.12);
    expect(HOVER_V7.radius).toBeLessThanOrEqual(0.16);
    expect(HOVER_V7.amp).toBeLessThanOrEqual(0.04);
    expect(HOVER_V7.down).toBeGreaterThanOrEqual(0.5);
    expect(HOVER_V7.down).toBeLessThanOrEqual(0.7);
    expect(HOVER_V7.reduced).toBe(0);
  });
  it('sobe rápido, volta em ~0,6 s e nada fica marcado (s = 0 no fim)', () => {
    let s = 0;
    for (let t = 0; t < HOVER_V7.up + 0.01; t += 0.01) s = stepHover(s, true, 0.01);
    expect(s).toBe(1);
    let t = 0;
    while (s > 0 && t < 5) { s = stepHover(s, false, 0.01); t += 0.01; }
    expect(t).toBeGreaterThan(0.55);
    expect(t).toBeLessThan(0.65);
    expect(s).toBe(0);
    expect(hoverEase(0)).toBe(0);
    expect(hoverEase(1)).toBe(1);
    expect(hoverEase(0.5)).toBeCloseTo(0.5, 12);
  });
});

describe('fluxo v7: amostras com a mesma chave espacial', () => {
  const up = new THREE.Vector3(0, 1, 0), right = new THREE.Vector3(1, 0, 0), view = new THREE.Vector3(0, 0, 1);
  it('o índice i vai do topo para a base em qualquer objeto: a partícula do topo de A é a do topo de B', () => {
    const A = orderFlow(sampleSurface(new THREE.BoxGeometry(2, 3, 1), 4800, 3), up, right, view, FLOW.bands);
    const B = orderFlow(sampleSurface(new THREE.TorusGeometry(1, 0.4, 24, 48), 4800, 5), up, right, view, FLOW.bands);
    for (const S of [A, B]) {
      const n = S.count, per = Math.ceil(n / FLOW.bands);
      // altura média de cada faixa decresce com o índice
      let prev = Infinity;
      for (let b = 0; b < FLOW.bands; b++) {
        let m = 0, c = 0;
        for (let i = b * per; i < Math.min(n, (b + 1) * per); i++) { m += S.h[i]; c++; }
        m /= c;
        expect(m).toBeLessThanOrEqual(prev + 1e-6);
        prev = m;
      }
      expect(S.h[0]).toBeGreaterThan(0.95);
      expect(S.h[n - 1]).toBeLessThan(0.05);
      // dentro de uma faixa, esquerda → direita
      for (let b = 0; b < FLOW.bands; b += 7) {
        let ok = 0, tot = 0;
        for (let i = b * per + 1; i < Math.min(n, (b + 1) * per); i++) { tot++; if (S.pos[i * 3] >= S.pos[(i - 1) * 3] - 1e-6) ok++; }
        expect(ok / tot).toBe(1);
      }
    }
    // correspondência: o mesmo índice é do mesmo quantil de altura nos dois objetos (as alturas absolutas diferem com a forma)
    for (let i = 0; i < A.count; i += 211) expect(Math.abs(A.h[i] - B.h[i])).toBeLessThan(0.4);
  });
  it('bordosidade: arestas vivas de um cubo valem 1 e o centro das faces, ≈ 0; silhueta de uma esfera vale > 0', () => {
    const box = orderFlow(sampleSurface(new THREE.BoxGeometry(2, 2, 2), 6000, 9), up, right, view, FLOW.bands);
    let edgeHi = 0, flatLo = 0;
    for (let i = 0; i < box.count; i++) {
      const x = Math.abs(box.pos[i * 3]), y = Math.abs(box.pos[i * 3 + 1]), z = Math.abs(box.pos[i * 3 + 2]);
      const nEdge = (x > 0.97 ? 1 : 0) + (y > 0.97 ? 1 : 0) + (z > 0.97 ? 1 : 0);
      if (nEdge >= 2 && box.edge[i] > 0.9) edgeHi++;
      if (nEdge === 1 && x < 0.5 && y < 0.5 && z < 0.5 + 1 && Math.max(x, y, z) > 0.97 && Math.min(x, y, z) < 0.4 && box.edge[i] < 0.2) flatLo++;
    }
    expect(edgeHi).toBeGreaterThan(300);
    expect(flatLo).toBeGreaterThan(100);
    const sph = orderFlow(sampleSurface(new THREE.SphereGeometry(1, 48, 32), 5000, 4), up, right, view, FLOW.bands);
    let rim = 0, front = 0;
    for (let i = 0; i < sph.count; i++) {
      if (Math.abs(sph.nrm[i * 3 + 2]) < 0.15) rim += sph.edge[i];
      if (sph.nrm[i * 3 + 2] > 0.95) front += sph.edge[i];
    }
    expect(rim).toBeGreaterThan(front * 3);
    for (let i = 0; i < sph.count; i++) { expect(sph.edge[i]).toBeGreaterThanOrEqual(0); expect(sph.edge[i]).toBeLessThanOrEqual(1); }
  });
});
