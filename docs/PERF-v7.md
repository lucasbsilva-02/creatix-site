# PERF-v7: diagnóstico de desempenho e correções (Trilha Q)

Base medida: `27a0006` (docs: PLAN-v7). Escopo de arquivos da trilha: `src/main.ts`, `src/sceneBridge.ts`,
`src/three/lighting.ts`, `materials.ts`, `objects.ts`, `objects/*.ts`, `src/styles/*.css`, `index.html`.
`Experience.ts`, `matter.ts`, `scrollState.ts`, `dissolve.ts` e `sampling.ts` são da Trilha P: o que cabe a eles está na §5.

## 0. Resumo executivo

1. **O engasgo vem da GPU, não do JavaScript nem do CSS.** Com a rolagem real (quadro a quadro), o script custa
   0,7–1,4 ms por quadro no desktop (3–6 ms no mobile com CPU 4×) e o layout/estilo quase nada, enquanto o processo de
   GPU gasta 13–20 ms por quadro (SwiftShader, ver §6) e a thread principal fica bloqueada no `Commit` esperando por ele.
   Escondendo só o `<canvas>`, a página inteira (DOM + CSS) volta a 59 fps com 0,44 ms de GPU por quadro.
2. **Dentro da cena, quem custa é o preenchimento de pixels dos objetos sólidos** (PBR + ambiente + mapas normais +
   sombra, por pixel): 94–99 % do tempo de GPU dos quadros com objeto (`nosolids`: 201 → 11 ms) e **proporcional aos
   pixels** (DPR 2 → 1 = −62 %). Draw calls (≤ 33) e triângulos (≤ 52 mil) não são o problema; poeira é irrelevante
   (−1 %); partículas de formação custam 8–43 % só nos quadros de transição; o passe de sombra, 13–28 %.
3. **Engasgos pontuais de primeiro uso** (50–210 ms) quando um objeto/shader aparece pela primeira vez, e tarefas únicas
   de pré-carga de 80–400 ms numa só fatia.
4. Corrigido nos meus arquivos: leituras de DOM da rolagem (55 → 30 `getBoundingClientRect`/quadro), um único
   laço/rAF e escrita só quando muda, política de sombra (`autoUpdate = false`, ~50 % menos passes de sombra em
   rolagem, imagem idêntica), geração de texturas 31 % mais rápida (dados idênticos bit a bit), anisotropia por tier.
   Mudanças em `Experience.ts` (resolução adaptativa por orçamento de pixels, render sob demanda, leituras em fase
   única, etc.) estão especificadas na §5 com código.

## 1. Método

Ferramentas (todas em `tests/perf/`, executam com `createRequire('/home/user/creatix-site/')('playwright')`):

| Script | Para quê |
|---|---|
| `measure.mjs` | rolagem contínua pela página inteira (rAF + `scrollTo({behavior:'instant'})`, 1500 e 400–500 px/s) com CDP: `Performance.getMetrics`, `Profiler` (perfil de CPU), `Tracing` (tempo por thread: `CrGpuMain/GPUTask`, `CrRendererMain/Commit`, `FireAnimationFrame`), long tasks, ganchos injetados (nº de rAF por quadro, listeners, `getBoundingClientRect`/`offset*`/`getComputedStyle` por quadro, draw calls, passes de sombra por FBO, programas ligados). `--mobile --cpu 4` emula 390×844 com `Emulation.setCPUThrottlingRate` 4×. `--toggle` (build de desenvolvimento) liga/desliga recursos |
| `gpu-sections.mjs` | custo por seção e por recurso: posiciona a página, pausa o loop e mede `renderNow()` + `readPixels` 1×1 (espera a GPU). Estima a GPU por **ablação** (sombras, partículas, poeira, objetos, DPR 1) |
| `hitches.mjs` | rola logo depois da abertura, sem esperar o pré-carregamento, e lista os quadros longos com o que mudou em `renderer.info` (programas/texturas/geometrias) |
| `shots.mjs` + `diff-shots.py` | capturas determinísticas (relógio ocioso em 0, DPR fixo) por seção e diferença de pixels antes/depois |
| `shadow-skip.mjs` | prova que o quadro com mapa de sombra reaproveitado é idêntico ao redesenho completo |
| `page-state.mjs` | compara chão do cabeçalho, capítulo, etapa e `.is-scrolled` entre dois builds em várias posições |
| `build-cost.test.ts` | tempo de construção das texturas/objetos e **hash** dos dados das texturas (garante que otimizações não mudam pixels) |

Builds: produção (`npm run build`, sem ganchos de depuração) e um build `vite build --mode development` que expõe
`window.__creatixScene` e `window.__creatixExperience` (gancho `import.meta.env.DEV` novo em `sceneBridge.ts`; sai do build
de produção). Servidos com `vite preview` (`--bypass-lock` para duas portas).

**Armadilha encontrada (importante para quem medir depois):** o CSS tem `html { scroll-behavior: smooth }`. Um
`window.scrollTo(0, y)` por quadro vira rolagem suavizada que reinicia a cada chamada, a página quase não anda e a cena
parece "leve". Todas as medições abaixo usam `behavior: 'instant'`. (Uma primeira rodada com `scrollTo(0, y)` mostrou
1 draw call por quadro e foi descartada.)

**O sandbox tem 4 núcleos**, e `detectTier()` escolhe `low` (sem sombras, DPR 1,25) para `hardwareConcurrency ≤ 4`. Os
scripts forçam `hardwareConcurrency = 8` e `deviceMemory = 8` (tier `high` no desktop, `mobile` no 390×844), que é o que um
notebook ou celular de verdade reporta.

## 2. Linha de base (commit 27a0006)

### 2.1 Cena no tier `high` (desktop 1440×900)

* Por seção: 1 a 33 draw calls (3 na logo, 18–33 por objeto), até **52 243 triângulos** (processo), 17 → 23 programas
  de shader depois de percorrer a página, 25 texturas e ~80 geometrias na GPU. Partículas: 40 000 pontos (um `Points`
  por objeto em transição). Mobile: ≤ 19 draw calls e ≤ 13 907 triângulos.
* Canvas: 1440×900 em DPR 1; 2880×1800 (5,2 Mpx, MSAA) em DPR 2; no mobile 780×1688 (DPR 2). Mapa de sombra 2048²
  (`high` pede 1024 e `lighting.ts` sobe para 2048), PCF.
* Sombra: o mapa é redesenhado **todo quadro** em que a logo ou um objeto existem (passes de sombra em 32 % dos
  quadros da rolagem, que são os quadros com objeto).

### 2.2 Rolagem contínua (produção, SwiftShader; ver caveats §6)

| Cenário | fps | p50 / p95 / p99 / máx (ms) | quadros > 33 ms | long tasks | script/quadro | GPU task/quadro | Commit/quadro |
|---|---|---|---|---|---|---|---|
| Desktop DPR 1, 1500 px/s | 33,0 | 16,7 / 100 / 300 / 400 | 66 de 373 | 32 (4,8 s) | 1,7 ms | 17,9 ms | 20,2 ms |
| Desktop DPR 1, 400 px/s | 39,7 | 16,7 / 83 / 167 / 200 | 250 de 1685 | 121 (13,3 s) | 1,0 ms | 13,6 ms | 16,5 ms |
| Desktop DPR 2 (canvas ≤ 2160×1350 após adaptação), 1500 px/s | 25,4 | 16,7 / 167 / 333 / 483 | 75 de 287 | 40 | 3,2 ms | 26,2 ms | 29,6 ms |
| Mobile 390×844 DPR 2, CPU 4×, 1500 px/s | 27,9 | 16,7 / 83 / 417 / 617 | 109 de 306 | 28 | 5,4 ms | 15,6 ms | 23,5 ms |
| Mobile CPU 4×, 500 px/s | 48,6 | 16,7 / 50 / 83 / 117 | 174 de 1595 | 77 | 2,9 ms | 5,8 ms | 10,6 ms |

(`script/quadro` = `ScriptDuration` do CDP por quadro; `GPU task` = soma de `CrGpuMain/GPUTask` do trace por quadro.)

### 2.3 Thread principal, por quadro

* `ScriptDuration` 0,7–1,7 ms (desktop), 2,9–5,4 ms (mobile 4×). No perfil de CPU, o JS da página é desprezível; o que
  domina é `(program)` (código nativo/driver de GL e espera) e `(idle)`. Funções de JS mais caras: `getBoundingClientRect`
  (0,03–0,4 ms/quadro, o 4× mobile quadruplica), `neededObjects` (0,4 ms/quadro no mobile 4×), `updateMatrixWorld`,
  `pose`, internos do Three (`renderBufferDirect`).
* **Layout forçado: não medido** (`LayoutDuration` ≈ 0; 0,03–0,1 layouts por quadro; 0,5–1,1 recálculos de estilo por
  quadro somando 0,1–0,3 ms). Os `getBoundingClientRect` leem layout limpo. O risco existe (a abertura escreve variáveis
  CSS; `setLogoMode` escreve `dataset.logo`), mas hoje não vira custo.
* Leituras de DOM: **55 `getBoundingClientRect` por quadro** (29 em `Experience`: `neededObjects` 6, `updateTimelines` 18, palcos
  0/1/11, título 1, `flatFit`; 26 em `main.ts`: `currentChapter` 12, `updateGround` 12, `activeStep` 1–2).
  `getComputedStyle`/`offset*`: 0 por quadro.
* Laços: **3 rAF por quadro** (rolagem em `main.ts`, `tick` da cena e o do `setState`).
* Listeners (após a abertura): `scroll` 1 (passivo), `wheel`/`touchstart` removidos ao fim da abertura, `resize` 2
  (`main.ts` e `Experience`) + `ResizeObserver` em `body` (que dobrava `measure()` + `onScroll()` junto com o `resize`),
  `pointermove`/`pointerdown` passivos 1 cada. Nada de `scroll`/`mousemove` duplicado.
* CSS: `#scene` é `position: fixed` (camada de composição própria), o cabeçalho também; **sem** `backdrop-filter`,
  `filter: blur`, `mix-blend-mode` ou imagens (0 `<img>`); `will-change` só no lockup da abertura. Custo medido: com o
  `<canvas>` escondido (`display:none`) a página a 2520×1575 roda a 59,4 fps, `GPUTask` 0,44 ms/quadro, `Commit` 0,41 ms.
* Fontes: 5 arquivos woff2 (Poppins 600/700, Inter 400/500/600), `font-display: swap`; sem imagens. Chunks: `Experience`
  733 kB (203 kB gzip), `sampleWorker` 113 kB, `index` 16 kB, CSS 36 kB (8 kB gzip). O chunk 3D carrega depois do `load` + idle.

### 2.4 Custo de GPU por recurso (ablação; `gpu-sections.mjs`, DPR 2, canvas 2880×1800, média dos 9 pontos com objeto)

Tempo médio por quadro no processo de GPU (SwiftShader, só vale como proporção):

| Configuração | ms/quadro | Variação |
|---|---|---|
| base (tudo ligado) | 200,8 | |
| sem sombra (`key.castShadow = false`) | 168,7 | **−16 %** (−13 a −28 % por seção) |
| sem partículas de formação | 191,2 | −5 % médio; −20 a −43 % nas transições com 40 mil pontos |
| sem poeira | 79,4 vs 80,6 (todas as posições) | −1 % |
| sem objetos sólidos | 10,7 | **−95 %** |
| DPR 1 em vez de 2 | 76,4 | **−62 %** |

Ablações de material em 3 pontos de objeto (base 170/177/284 ms): sem IBL (`scene.environment = null`) −26 a −36 %;
sem mapas normal/rugosidade −24 a −35 %; sem as 3 luzes secundárias −5 a −9 %; anisotropia 4 → 1 −10 a −14 %; mapa de
sombra 2048 → 1024 −8 a −23 %; plano de sombra de contato (material físico) ≈ 0 %.

### 2.5 Engasgos de primeiro uso e tarefas únicas

* Rolagem logo após a abertura (`hitches.mjs`): primeiro quadro de rolagem 100–167 ms de CPU de cena (programa novo:
  `17 → 18` programas); depois 41–85 ms quando entram objetos (`software` e `ia`: texturas 6→16, geometrias 3→20); mobile 4×:
  60–211 ms. Total ~35 quadros > 60 ms numa passada de 1500 px/s, parte deles já sem JS (compilação/envio de GL e
  `getProgramInfoLog`: 164 ms no perfil de 11 s).
* Pré-carga em fatias grandes (`__creatixScene.preload().stats`): `software:mesh` **402 ms** (310 ms são as texturas
  procedurais de 512 px), `software:formation` **392 ms**, `ia:formation` 193 ms, `sites` 152, `produtos` 139, `modelos` 91,
  `processo:mesh` 69 ms. Cada uma é uma única tarefa na thread principal (≥ 4 quadros perdidos se cair durante a rolagem).
  `critical-ready` aos 2,9 s, `all-ready` aos 5,1 s no sandbox.

## 3. Gargalos reais, em ordem

| # | Gargalo | Evidência | Quem corrige |
|---|---|---|---|
| 1 | **Preenchimento de pixels dos objetos sólidos** (PBR + IBL + mapas + sombra recebida) num canvas de até 5,2 Mpx com MSAA | `nosolids` −95 %; DPR 2→1 −62 %; quadros de objeto 100–360 ms vs 0,3 ms sem objeto; `Commit` 15–30 ms bloqueando a thread principal | Experience (orçamento de pixels, MSAA/DPR), materiais |
| 2 | Passe de sombra 2048² todo quadro (e sombra recebida) | −13 a −28 % nos quadros de objeto; 32 % dos quadros de rolagem têm passe de sombra | **corrigido** (lighting.ts); `shadowEvery` e ganchos para Experience |
| 3 | Partículas de formação (40 mil pontos aditivos grandes) nas transições | −20 a −43 % nas posições de formação | Trilha P (matter.ts) |
| 4 | Primeiro uso: compilação de shader, envio de texturas/geometrias e tarefas de pré-carga de 80–400 ms | §2.5; 35 quadros > 60 ms na rolagem fria | parcial (texturas −31 %); resto em Experience/matter (§5 E7) |
| 5 | Adaptação de DPR reativa e lenta (1 s de janela, passos de 0,25, sobe de volta) | em DPR 2 o canvas caiu para 2160×1350 durante a rolagem (realocação de MSAA = engasgo) | Experience (§5 E1) |
| 6 | Trabalho de DOM por quadro: 55 leituras de rect, 3 laços de rAF | 0,03–0,4 ms/quadro, não é gargalo hoje; risco de layout forçado | **corrigido** em `main.ts` (26 leituras → 0); 29 em Experience (§5 E2) |
| 7 | Render contínuo com rotação ociosa quando nada rola | quadros de objeto com 0 interação ainda custam o quadro inteiro | Experience (§5 E3) |
| – | CSS (camadas, blur, will-change), imagens, fontes, listeners | medido ≈ 0 | nada a fazer |

## 4. O que foi corrigido (meus arquivos) e resultado

### 4.1 `src/main.ts`: rolagem sem leituras de layout

* Geometria da página (topo/fundo de seções de capítulo e de chão, seção do processo, etapas, meia altura do cabeçalho)
  é medida **uma vez** (boot, `resize`, `ResizeObserver` do corpo, `document.fonts.ready`) em coordenadas de documento
  (`offsetTop` encadeado). O tratador de rolagem só lê `scrollY` e faz aritmética. Antes: 26 `getBoundingClientRect` por quadro
  (`currentChapter`, `updateGround`, `activeStep`); agora 0.
* Um único rAF por rolagem (já era coalescido); `resize` + `ResizeObserver` + fontes passam por um único `requestMeasure`
  (antes cada um chamava `measure()` e `onScroll()` separados e na hora).
* Escritas só quando mudam (`is-scrolled` com valor guardado; `data-ground` já era comparado).
* Verificado: `page-state.mjs` compara chão, capítulo atual, etapa e `is-scrolled` em 114 posições (desktop) e 110 (mobile)
  entre o build base e o novo: **0 diferenças**.

### 4.2 `src/three/lighting.ts`: política do mapa de sombra

`key.shadow.autoUpdate = false`. O mapa só é redesenhado quando a forma da luz muda (escala 1 %, azimute 0,25°, drama
0,03, comparados com o último redesenho), no salto de foco (> 0,5 r), em `markShadowDirty()` ou a cada `shadowEvery`
quadros (padrão 2). Nos quadros em que o mapa é reaproveitado, a matriz da sombra é deslocada pela translação do foco
(a luz acompanha o objeto, então a translação preserva o mapa; o ajuste roda no `onBeforeRender` da sonda de ambiente,
antes do primeiro objeto iluminado). `shadowEvery = 1` volta ao comportamento anterior.

* Prova: `shadow-skip.mjs` captura o framebuffer num quadro reaproveitado e no redesenho completo da mesma pose, em 8 posições
  com objeto: diferença **0 pixels** (máx 0). Com a matriz sabotada em 0,4 u a diferença passa a 1,8 % dos pixels (o
  teste enxerga o erro). Testes unitários em `tests/lighting.test.ts` (alternância, matriz deslocada, forçamentos).
* Efeito: razão de redesenho em rolagem 100 % → 52 % (`shadowWhy`); quadros com passe de sombra na rolagem de 400 px/s
  476 → 288 (de ~1700); GPU média dos quadros de objeto 200,8 → 190,3 ms (−5 %, o teto com `noshadow` é −16 %).

### 4.3 `src/three/materials.ts`

* Geração das texturas procedurais sem closure por pixel e sem alocar o array de centros do hexágono por pixel:
  **307 → 213 ms** (512 px), 99 → 71 ms (256), 37 → 21 ms (128), com **hash idêntico** de todas as 24 texturas
  (`tests/perf/build-cost.test.ts`). Fica na tarefa crítica `software:mesh`.
* Anisotropia proporcional à resolução: 4 (512 px, desktop sem mudança), 2 (256 px, mobile), 1 (128 px, low). Diferença de pixels no
  mobile: ≤ 0,002 % dos pixels acima de 12/255 (máx 51 em 0,001 %).

### 4.4 `src/sceneBridge.ts`

Só o gancho de desenvolvimento (`window.__creatixExperience`, `import.meta.env.DEV`), sem custo em produção.

### 4.5 O que **não** foi mexido, e por quê

* `objects.ts`/`objects/*.ts`: já mesclam as geometrias por material (`mergeGeometries`) e instanciam as repetições
  (`InstancedMesh`); ≤ 33 draw calls e 52 mil triângulos medidos; mesclar mais não muda o gargalo (pixels).
* CSS: nenhuma regra custa (medido). `content-visibility`/`contain` não tem o que ganhar e arrisca as medições de layout.
* `index.html`: sem imagens; fontes vêm do CSS empacotado (nome com hash), então `preload` de fonte exigiria plugin.
  O chunk 3D já é carregado em idle depois do `load`, por decisão da abertura.
* Sombra 2048 → 1024, anisotropia 4 → 1 no desktop e simplificar PBR dariam −8 a −35 % de GPU nos objetos, mas mudam a imagem;
  ficam como opções para a Trilha P/produto decidirem com captura lado a lado.

### 4.6 Antes × depois (mesmas condições; build de desenvolvimento para os dois, DPR fixo)

| Medida | Antes | Depois |
|---|---|---|
| `getBoundingClientRect` por quadro (rolagem) | 54,9 | **30,0** |
| Desktop DPR 1, 400 px/s: fps / p95 | 39,8 / 83,3 ms | **41,7 / 66,7 ms** |
| Desktop DPR 1, 400 px/s: `GPUTask`/quadro, `Commit`/quadro | 13,5 / 16,2 ms | **12,5 / 14,8 ms** |
| Desktop DPR 1, 1500 px/s: fps / script por quadro | 30,1 / 2,0 ms | **34,6 / 1,4 ms** |
| Quadros com passe de sombra (400 px/s) | 476 de 1689 | **288 de 1768** |
| Mobile 4×, 500 px/s: fps / p50 / p95 | 30,1 / 33,3 / 83,3 ms | **37,6 / 16,7 / 66,7 ms** |
| Mobile 4×, 500 px/s: script por quadro | 4,2 ms | **3,0 ms** |
| Mobile 4×, 1500 px/s: fps / p95 | 23,8 / 117 ms | **29,4 / 83 ms** |
| GPU por quadro de objeto (desktop DPR 2, ablação) | 200,8 | **190,3** |
| GPU por quadro de objeto (mobile) | 70,9 | **69,3** |
| Geração de texturas 512 px | 307 ms | **213 ms** |
| Engasgos de primeiro uso (`hitches.mjs`, quadros > 8 ms de JS) | 4 (desktop), 13 (mobile) | 4, 11 (sem mudança material: depende de Experience) |

Variação entre rodadas no SwiftShader é alta (±5–10 %); as tendências acima se repetiram em duas rodadas (rodada de
produção e rodada de desenvolvimento). **O ganho grande de GPU depende de Experience** (§5): o orçamento de pixels sozinho
vale −40 a −60 % nos quadros de objeto; render sob demanda corta o resto.

### 4.7 Qualidade visual

`shots.mjs` (relógio ocioso congelado em 0, DPR fixo, 1800 ms de assentamento) em 24 posições (1440×900) e 30 (390×844 DPR 2):

* Desktop: 21 de 24 capturas com diferença **0,000 %** acima de 12/255 (máx 0–9); 2 capturas do processo diferem 0,02–0,06 %
  (máx 107) porque as molas dos discos ainda convergiam em número de quadros diferente; recapturadas com 7 s de espera ficam
  idênticas (máx 1). Soma de todas as capturas: 0,081 % de um quadro.
* Mobile: 21 de 30 idênticas; as demais ≤ 0,002 % dos pixels (anisotropia 2 em vez de 4: máx 51 em 0,001 % do quadro).
* Capturas: `/tmp/claude-0/s/164995823113/scratchpad/v7-perf/shots/before-desktop`, `after-desktop`, `before-mobile`,
  `after-mobile` (+ `diff-*.png`, `sheet-desktop.png`, `sheet-mobile.png`, `cmp-processo2.png`). Conferidas a olho.

## 5. Experience.ts: mudanças a aplicar sobre a Trilha P

Estado: aplicado na segunda passada (§8), com as adaptações ao código novo da Trilha P (E1, E2 parcial, E3, E4, E5, E6 parcial, E7 parcial; E8 não se aplica). O texto abaixo é a especificação original. Cada item cita o que foi medido, o trecho de
`Experience.ts` de hoje e o código proposto. Ordem = prioridade (maior efeito medido primeiro).

### E1. Resolução adaptativa por orçamento de pixels, reativa e com histerese (maior efeito medido)

Evidência: o custo de GPU dos objetos é proporcional ao nº de pixels (DPR 2 → 1: −63 % no `gpu-sections`; objetos
somem do quadro e o custo cai 88 %). Hoje `TIERS.high.dpr = 2` (canvas 2880×1800 num MacBook = 5,2 Mpx com MSAA) e o
monitor só reage depois de **1 s inteiro** de mediana > 22 ms, em passos de 0,25, e **sobe de novo** depois de 3 janelas
boas, o que causa vaivém (cada `setPixelRatio` realoca o drawing buffer e o MSAA: um engasgo por si só).

```ts
// 1) teto por orçamento de pixels, não só por DPR: o custo de fragmento é ~ w·h·dpr²
const PIXEL_BUDGET = { high: 2.6e6, mobile: 1.5e6, low: 0.9e6 } as const; // px físicos
private dprFor(tier: Tier, w: number, h: number, cap: number) {
  return Math.max(1, Math.min(cap, Math.sqrt(PIXEL_BUDGET[tier] / (w * h))));
}
// no construtor e em resize(): this.dprCap = Math.min(devicePixelRatio, this.dprFor(opts.tier, w, h, TIERS[tier].dpr))
// (1440×900 → 1,41; 1920×1080 → 1,12; 390×844 mobile → 2,0 (0,33 Mpx ×4 = 1,3 Mpx))

// 2) degraus discretos (menos realocações) e decisão por tempo REAL de quadro (rAF), não por dt limitado a 50 ms
private static readonly STEPS = [2, 1.5, 1.25, 1];
private ft = new Float32Array(30); private fti = 0; private lastRaf = 0; private cooldown = 0; private goodRun = 0;
private monitor(now: number) {
  const d = now - this.lastRaf; this.lastRaf = now;
  if (d > 250 || document.hidden || this.grace > 0) return;           // ignora pausas / carga inicial
  this.ft[this.fti++ % 30] = d;
  if (this.fti < 30 || (this.fti % 10)) return;                        // decide a cada 10 quadros
  const s = [...this.ft].sort((a, b) => a - b);
  const p75 = s[22], med = s[15];
  if (this.cooldown > 0) { this.cooldown--; return; }
  const i = Experience.STEPS.findIndex((v) => v <= this.dpr + 1e-3);
  if (p75 > 22 && i < Experience.STEPS.length - 1) { this.applyDpr(Experience.STEPS[i + 1]); this.cooldown = 3; this.goodRun = 0; }
  else if (med < 13 && p75 < 15 && ++this.goodRun >= 12 && i > 0 && Experience.STEPS[i - 1] <= this.dprCap) {
    this.applyDpr(Experience.STEPS[i - 1]); this.cooldown = 6; this.goodRun = 0;  // sobe só após ~4 s limpos e 1 degrau
  } else if (med >= 13) this.goodRun = 0;
}
```

Observação de qualidade: o degrau 1,5 em tela retina é indistinguível em movimento; em repouso (sem rolagem por
300 ms) o mesmo código pode subir um degrau e voltar a descer ao rolar (opcional, só depois de medir o custo da realocação).

### E2. Leituras de DOM em uma única fase por quadro; sem layout forçado

Evidência: 29 `getBoundingClientRect` por quadro só em `Experience` (`neededObjects` 6, `updateTimelines` 18, `stageRect`
0/1/11, `title1`, `flatFit`). Em quadro limpo cada leitura custa ~0,03 ms (perfil de CPU), então não é o gargalo hoje, mas
qualquer escrita de estilo antes da leitura (a abertura escreve variáveis CSS; `setLogoMode` escreve `dataset.logo`)
vira layout forçado, e no mobile com CPU 4× o custo quadruplica. O arranjo seguro é ler tudo no início do quadro:

```ts
interface DomFrame { y: number; vw: number; vh: number; stage: Map<number, DOMRect>; title: Map<number, number>; sec: Map<number, DOMRect>; }
private dom: DomFrame = { y: 0, vw: 0, vh: 0, stage: new Map(), title: new Map(), sec: new Map() };

/** FASE DE LEITURA: nenhuma escrita no DOM acima desta chamada, nenhuma leitura abaixo dela. */
private readDom() {
  const d = this.dom;
  d.y = window.scrollY; d.vw = window.innerWidth; d.vh = window.innerHeight;
  for (const n of this.watchedStages) d.stage.set(n, this.stageEl(n)!.getBoundingClientRect()); // 0,1,3..8,11
  // título e seção não são sticky: posição de documento medida no ResizeObserver, derivada de scrollY aqui
  for (const [n, g] of this.docGeo) { d.title.set(n, g.titleTop - d.y); d.sec.set(n, { top: g.secTop - d.y, bottom: g.secBottom - d.y } as DOMRect); }
}
// advance(): this.readDom(); … toda a simulação usa this.dom … ; ao final, UMA fase de escrita (dataset.logo,
// variáveis CSS da abertura). neededObjects/updateTimelines/pose/flatFit passam a ler de this.dom (29 → 9 leituras).
```

`docGeo` (topo/fundo de documento de seção e título de cada objeto) vem de um `ResizeObserver` em `document.body`
+ `resize` + `document.fonts.ready`, o mesmo padrão que `src/main.ts` passou a usar (ver §4). Só os palcos (`stage`)
continuam lidos por quadro porque o do processo é `position: sticky`.

### E3. Render sob demanda e ritmo reduzido quando só a rotação ociosa muda

Evidência: `tick` desenha todo quadro em que algum objeto está visível, mesmo parado (o `idle` roda continuamente).
Sem rolagem, mouse ou transição, o conteúdo muda ~0,3°/s.

```ts
private lastY = -1; private lastDrawn = 0; private moving = 0;
private tick = (now: number) => {
  if (!this.running) return;
  const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000)); this.last = now;
  if (!this.paused) {
    const y = window.scrollY;
    const scrolled = y !== this.lastY; this.lastY = y;
    if (scrolled) this.moving = 0.25;               // s de "em movimento" depois da última rolagem
    else this.moving = Math.max(0, this.moving - dt);
    const active = this.moving > 0 || this.interacting() || !this.introDone || this.spring.v !== 0 || this.dirty;
    // parado: só a rotação ociosa muda → 30 fps basta (metade do custo de GPU e de script); reduced motion: 0
    const idleStep = this.opts.reducedMotion ? Infinity : 1 / 30;
    if (active || now - this.lastDrawn >= idleStep * 1000 - 2) {
      this.lastDrawn = now;
      const t0 = performance.now();
      if (this.advance(active ? dt : (now - this.lastAdv) / 1000)) { this.renderer.render(this.scene, this.camera); this.lastFrameMs = performance.now() - t0; this.monitor(now); }
      this.lastAdv = now;
    }
  }
  this.raf = requestAnimationFrame(this.tick);
};
```

(`lastAdv` guarda o instante da última simulação para o `dt` ficar correto nos quadros pulados.) O gate de
"nada mudou" que já existe em `advance` (FAQ, logo em DOM) permanece.

### E4. Sombra: ligar os ganchos de `lighting.ts`

`LightRig` já deixa `shadow.autoUpdate = false` e decide sozinho quando redesenhar o mapa (translação do foco reaproveita
o mapa com a matriz deslocada; forma/foco novos redesenham; a cada `shadowEvery` quadros em repouso). O que falta em
`Experience`:

```ts
// onde algo que projeta sombra muda SEM mudar a pose da luz:
this.rig.markShadowDirty();   // (a) hover começa/termina (updateHoverState), (b) refreshTheme(), (c) setHighlight() do processo,
                              // (d) seek()/renderNow()/introSeek() de depuração, (e) o objeto entra no estado 'present'
// durante a abertura (a logo gira rápido): this.rig.shadowEvery = inIntro ? 1 : 2;
```

Se a Trilha P trocar o passe de dissolução por outro mecanismo, vale manter `markShadowDirty()` em todo quadro em que
`uDzFront`/`uDzHG` mudarem mais que ~0,02.

### E5. `applyFinish` sem `traverse` por quadro

`applyFinish(o, k)` percorre o grafo do objeto (`group.traverse`) para cada objeto visível em todo quadro, e escreve
`envMapIntensity` mesmo sem mudança. Guardar a lista de materiais e o valor base uma vez e só escrever quando `k` muda:

```ts
// no cache por objeto (criado quando o objeto é construído)
interface FinishCache { mats: THREE.MeshStandardMaterial[]; base: number[]; k: number }
private finish = new Map<string, FinishCache>();
private applyFinish(id: string, o: SolidLike, k: number) {
  let c = this.finish.get(id);
  if (!c) {
    const mats = new Set<THREE.MeshStandardMaterial>();
    o.group.traverse((n) => { const m = (n as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.isMeshStandardMaterial) mats.add(m); });
    c = { mats: [...mats], base: [...mats].map((m) => m.envMapIntensity), k: -1 };
    this.finish.set(id, c);
  }
  if (Math.abs(c.k - k) < 1e-3) return;          // 0,1 % de diferença é invisível
  c.k = k;
  c.mats.forEach((m, i) => { m.envMapIntensity = c!.base[i] * (0.25 + 0.75 * k); });
}
```

### E6. Pular update/draw de objetos fora da região relevante

Já existe parte (`need`/`present`), mas: (a) `this.world.updateMatrixWorld(true)` percorre a cena inteira (≈ 100 nós de
objetos invisíveis e as partículas); marcar `matrixWorldAutoUpdate = false` nos pivôs ocultos (`o.pivot.visible = false`
já os exclui do desenho, mas não da atualização de matrizes) e chamar `o.pivot.updateMatrixWorld(true)` só dos visíveis;
(b) `this.dust.setMatrix`/`placeObject` para objetos sem `tl` (faz 8 `applyMatrix4` por objeto por quadro): sair cedo
quando `!need`; (c) alocações por quadro em `pose` (`new Vector3/Quaternion` no `cloudM.compose`, `focus.c.clone()`): hoistar.

### E7. Longos trabalhos únicos e primeiro uso

Evidência (§2.5): tarefas de pré-carga de 80–400 ms numa só fatia (`software:mesh` 402 ms, `software:formation` 392 ms,
`ia:formation` 193 ms…), e engasgos de 50–210 ms no primeiro quadro em que um objeto/programa aparece (programas
17→22, texturas 4→25, geometrias 2→80 durante a primeira rolagem).

* `bakeObjectFormation` (ordenar 12–40 mil amostras por altura e gravar texturas de dados): fazer a ordenação no
  `sampleWorker` (devolver posições/normais já permutadas) e gravar as texturas em fatias ≤ 4 ms.
* `compileObject`/`compileVisible`: trocar `renderer.compile` por `await renderer.compileAsync(scene, camera)`
  (usa `KHR_parallel_shader_compile` em GPU real; o SwiftShader não tem a extensão) para os objetos tardios.
* Subir texturas e volumes antes do primeiro desenho: `renderer.initTexture(tex)` para cada textura do `MatSet`
  e para `uDzRank`, em fatias de idle, junto da tarefa `:compile`.
* `startScene` pré-aquecer o próximo objeto (`needed` já usa `top < vh*2.2`; subir para `vh*3` no mobile CPU lento).

### E8. Um único rAF

Hoje há 3 laços por quadro (rolagem em `main.ts`, `tick` da cena, e o rAF do `setState`). Com `Experience` expondo
`onFrame(cb)`, `main.ts` poderia rodar seu trabalho de DOM dentro do `tick` (antes de `readDom()`), sem rAF próprio.
Ganho pequeno (≈ 0,05 ms por quadro), mas elimina uma fonte de ordem indefinida entre leitura e escrita.

## 6. Caveats do SwiftShader (e do harness)

* O Chromium sem GPU usa SwiftShader: o "processo de GPU" é CPU. Tempos absolutos (100–350 ms por quadro de objeto) não
  valem para GPU real; valem as **proporções** (ablação, escala por pixel) e a forma do gargalo. Em GPU real, MSAA, clear e
  composição do canvas são baratos; o preenchimento de pixels de PBR/IBL/sombra continua proporcional a `largura × altura × DPR²`.
* A thread principal fica em `Commit` esperando o SwiftShader; numa GPU real isso desaparece. Por isso separei: **script/layout/estilo**
  (CDP, perfil) = custo de thread principal; **`CrGpuMain/GPUTask`** (trace) = custo de GPU; `readPixels` em `gpu-sections` isola o custo de GPU.
* `rAF` em modo headless fica travado em múltiplos de 16,7 ms; os percentis são por isso discretos.
* `KHR_parallel_shader_compile` não existe no SwiftShader; em GPU real a compilação não bloqueia (E7 usa isso).
* Os testes forçam 8 núcleos. Em máquinas com ≤ 4 núcleos a página usa o tier `low` (sem sombra), que não foi medido aqui.
* Ruído: ±5–10 % entre rodadas; só conclusões que se repetiram foram incluídas. Números de "antes" e "depois" são da mesma máquina, na mesma sessão.
* Medições não incluem toque real no celular nem rolagem por compositor (wheel): o `scrollTo` por quadro força a rolagem a
  passar pela thread principal, o que é o pior caso para o JS da página.

## 7. Como reproduzir

```
npm run build && NODE_ENV=development npx vite build --mode development --outDir /tmp/dist-dev
npx vite preview --port 5300 --strictPort &                      # produção
npx vite preview --port 5301 --strictPort --bypass-lock --outDir /tmp/dist-dev &   # com ganchos
BASE=http://localhost:5300 node tests/perf/measure.mjs --label x --speed 1500,400 --trace --profile
BASE=http://localhost:5300 node tests/perf/measure.mjs --label m --mobile --cpu 4 --speed 1500,500 --trace --profile
BASE=http://localhost:5301 node tests/perf/gpu-sections.mjs --configs base,noshadow,nomatter,nosolids,dpr1
BASE=http://localhost:5301 node tests/perf/hitches.mjs [--mobile --cpu 4]
BASE=http://localhost:5301 node tests/perf/shots.mjs --out <pasta> [--mobile]; python3 tests/perf/diff-shots.py <antes> <depois>
```


## 8. Segunda passada: sobre 139f7f6 (Experience.ts, lighting.ts, objects.ts, materials.ts)

Base: `139f7f6` (Trilha P: uma única `Points` persistente, hover/clique, timelines em DOM). Mesmas ferramentas, mesmas condições
(build de desenvolvimento nos dois lados, SwiftShader, tier forçado como `high`/`mobile`). `matter.ts` não precisou mudar
(a matéria já é 1 draw call).

### 8.1 O que foi aplicado

| Item | O que mudou |
|---|---|
| E1 orçamento de pixels | `TIERS.high.dpr` 2 → 1,5; `budget` por tier (3,2 Mpx high, 1,6 Mpx mobile, 1,0 Mpx low): `dprCap = min(dpr do aparelho, teto, sqrt(budget/(w·h)))`, recalculado no `resize`. MSAA só quando o teto é ≤ 1,25 (atributo do contexto, decidido na criação): retina e celular (DPR ≥ 1,5) ficam sem MSAA, tela 1× mantém. Monitor adaptativo novo: degraus [teto, 1,5, 1,25, 1], tempo real de rAF, janela de 30 quadros avaliada a cada 10 (desce com p75 > 22 ms; sobe só após 12 avaliações limpas), pausa de 3/6 avaliações depois de cada troca, ignora quadros ociosos |
| E2 leituras de DOM | cache de `getBoundingClientRect` por quadro (limpo no início de `advance`): 31 → 22 leituras/quadro. Não cheguei a 9 porque título e seção de cada objeto não podem ser derivados do palco (o título do processo é sticky e o `translateY` do reveal varia no tempo) |
| E3 render sob demanda | quadros cheios só com rolagem (últimos 0,3 s), abertura, mola, hover, clique, cursor, seguir o mouse ou evento recente (`wake` de 0,4 s em `dirty = true`); parada, a cena só desenha a 30 quadros/s (rotação ociosa) e com movimento reduzido não desenha. `dt` acumulado nos quadros pulados |
| E4 sombra | `LightRig.setShadowContent(sig)` (assinatura de frente/casca/clique/hover/tempo/seguir) e `aim(..., drift)`: o reaproveitamento do mapa só vale com a cena em movimento; no primeiro quadro parado o mapa é redesenhado uma vez com os parâmetros finais. `markShadowDirty()` em `setHighlight` |
| E5 acabamento | `applyFinish` sem `traverse`: materiais coletados uma vez, escrita só quando `finish` muda; a sombra de contato é reaplicada todo quadro (o `update` do objeto a reescreve) |
| E6 | alocações por quadro removidas (`cloudM.compose`, `focus.c.clone()`) |
| E7 | `warmTextures`: sobe os mapas e o volume de rank dos objetos tardios para a GPU no fim da tarefa `:rank` (ocioso), em vez de no primeiro quadro visível |
| E8 | não se aplica: só resta 1 rAF próprio de `main.ts` (coalescido, só com rolagem) e o `tick` da cena; os "3 laços" medidos incluem o rAF do próprio harness |

### 8.2 Causa do resíduo do retorno (revisit) em pForm 0,9: não era a sombra

O diff de 0,3 % (desktop, ia) e 1,0 % (mobile, ia) de `tests/visual/revisit.mjs` não mudava com `shadowEvery = 1`, sem sombra
(`castShadow = false`) nem sem matéria (`tests/perf/revisit-probe.mjs` com `PRE=`). Comparando todo o estado da cena e dos
materiais do objeto nos dois caminhos (carga nova × descer e voltar), a única diferença era a **opacidade da sombra de
contato**: `applyFinish` guardava `userData.opBase = m.opacity` na PRIMEIRA chamada, e nesse momento o `update` do objeto já
tinha escrito `0,62 · clamp(1 − uDissolve·1,5)`. Numa carga nova com salto até o ponto o objeto já está formado (base 0,62);
rolando de cima para baixo o objeto é "posado" muito antes de se formar (dissolução 1) e a base fica **0 para sempre**: a
sombra de contato nunca aparecia na rolagem normal. Correção: base fixa `CONTACT_OPACITY = 0,62` (exportada de `materials.ts`,
usada por `objects.ts` e `Experience.ts`).

Consequência visual (intencional, é o visual do "carga nova" que a Trilha P já tomava como referência): a sombra de contato
elíptica sob cada objeto agora aparece também ao rolar normalmente (`shots2/cmp-ia-d1.png`, 0,24 % dos pixels no desktop).

`revisit.mjs` depois da correção: desktop 1440×900, ia/sites/produtos/modelos × 0,3/0,6/0,9 = 12 pontos, diferença 0,000 %
(maior RMSE 0,00003); mobile 390×844, ia/modelos = 6 pontos, 0,000 %. Antes: 0,313 % e 1,044 % no pior ponto.

### 8.3 Números, antes (139f7f6) → depois

Rolagem contínua, `measure.mjs`, SwiftShader (dev build, mesmos parâmetros dos baselines da §2; ruído ±5–10 %):

| Cenário | fps | p95 (ms) | p99 (ms) | quadros > 33 ms | GPU/quadro | rects/quadro |
|---|---|---|---|---|---|---|
| Desktop DPR 1, 1500 px/s | 25,5 → 26,2 | 116,7 → 116,7 | 450 → 433 | 84 → 88 | 27,7 → 26,4 | 31,1 → 22,1 |
| Desktop DPR 1, 400 px/s | 32,9 → 32,8 | 100 → 100 | 133 → 117 | 432 → 440 | 20,6 → 20,6 | 30,9 → 22,0 |
| Desktop DPR 2 (adaptativo), 1500 px/s | 21,3 → 27,0 | 166,8 → 100 | 433 → 300 | 75/241 → 93/306 | 31,4 → 24,8 | |
| Desktop DPR 2 (adaptativo), 400 px/s | 32,7 → 37,7 | 100 → 83,3 | 117 → 100 | 439/1389 → 422/1598 | 20,3 → 17,3 | |
| Mobile 4× CPU, DPR 2 fixo, 1500 px/s | 18,6 → 20,2 | 150 → 133 | 533 → 500 | 118/204 → 136/221 | 28,9 → 24,6 | 31,8 → 22,6 |
| Mobile 4× CPU, DPR 2 fixo, 500 px/s | 22,8 → 23,9 | 116,7 → 99,9 | 167 → 150 | 452/749 → 627/784 | 22,2 → 19,1 | 31,1 → 22,1 |

Custo de GPU por quadro (`gpu-sections.mjs`, canvas DPR 2, média das 24 posições, ms no processo de GPU do SwiftShader):
**95,6 → 44,4 (−54 %)**; sem sombra 84,4 → 39,2; sem sólidos 17,0 → 6,4; DPR 1 forçado 35,5 → 23,8 (sem MSAA). Isto é o efeito
do teto 1,5 + sem MSAA em tela retina (2160×1350 em vez de 2880×1800).

Engasgos de primeiro uso (`hitches.mjs`): desktop pico de JS 157 → 85 ms (4 picos > 8 ms em ambos); mobile 4× 103 → 77 ms
(11 → 12 picos). Menos pico, mas o resto do primeiro uso (envio de geometrias e compilação de programas) continua.

Honestidade sobre os números: em tela 1× (DPR 1) nada do orçamento de pixels atua (o canvas já é 1440×900 com MSAA), e as
métricas ficaram dentro do ruído; o ganho de GPU é da retina (DPR 2 → 1,5 sem MSAA) e do render sob demanda quando parado.
O gargalo restante em 1× é o custo por pixel do material (IBL, mapas, sombra), mantido por decisão de visual.

### 8.4 Visual (antes 139f7f6 × depois), `/tmp/claude-0/s/164995823113/scratchpad/v7-perf/shots2/`

* Desktop DPR 1 (24 capturas): 17 idênticas; diferem a sombra de contato (ia 0,24 %, processo 0,14–0,34 %, modelos 0,04 %) e,
  no processo, o assentamento das molas.
* Desktop DPR 2 (`base-d2` 2880×1800 MSAA × `new-d2` 2160×1350 sem MSAA, esticado): até 2 % dos pixels acima de 12/255,
  nas bordas e nas partículas; lado a lado (`crop-sw-d2.png`) equivalente, ligeiramente mais suave.
* Mobile (30 capturas, DPR 2, MSAA desligado): até 1,3 % dos pixels nas bordas; sem diferença de composição.
* Fluxo/hover/clique (`tests/visual/flow.mjs`, ia): hover segue o cursor, clique fragmenta e recompõe (`flow2/1440x900/sheet-click-ia.png`).

### 8.5 Reproduzir

`tests/perf/revisit-probe.mjs` (revisit com `PRE=<js>` para isolar causas) e `tests/perf/shots.mjs --dpr 2`.
