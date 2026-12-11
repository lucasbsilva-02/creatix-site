# PLAN v7 — Sexta etapa: formação lenta, hover × clique, fluxo contínuo de partículas, estados reversíveis, desempenho

Base: `refino/sync-v6` (48e5bb8). Branch: `refino/fluxo-v7`.

## 1. Auditoria (Etapa A)

| Pedido | Situação na v6 | Causa |
|---|---|---|
| Formação lenta | ≈ 0,5 vh de rolagem (≈ 450 px desktop) do topo do palco a 0,95 vh até o título a 0,40 vh; piso de 0,35 vh | A janela começa só quando o palco entra; todas as fases (chegada, malha, acabamento) cabem nela; o acabamento (`finish`) entra em `smoothstep(0.55, FULL)` da frente, perto do fim |
| Contornos antes do preenchimento | não existe | a malha é revelada por uma frente de altura única; não há fase de contorno |
| Hover localizado | v6 transformou o hover na fragmentação total | decisão da v6 (pedido da 5ª etapa), agora invertida |
| Clique = fragmentação | não existe | só hover/toque |
| Continuidade A → B | cada objeto tem um conjunto próprio de partículas; A some com fade, B nasce de uma casca em volta | arquitetura "um `THREE.Points` por objeto" da v6 |
| Retorno à seção "já formado" | a investigar e provar na Trilha P | hipóteses: (a) objetos fora de `neededObjects` não recalculam a timeline e guardam frente/hover antigos; (b) reversão de `pFrag` reconstrói o objeto (esperado), mas a leitura do visitante é "pronto"; (c) `reveal`/IntersectionObserver ou cache de bake marcam "pronto" |
| Travamentos | a medir (Trilha Q) | candidatos: `getBoundingClientRect` por quadro (layout forçado depois de mudanças de classe), sombra 2048 re-renderizada todo quadro, vários `Points` + dissolve com ruído em todos os materiais, DPR alto em canvas de viewport inteira, listeners de scroll/mouse duplicados, render contínuo sem mudança |

## 2. Nova lógica de partículas — um sistema persistente

- **Uma população** de N partículas (combo atual: high 40k / mobile 22k / low 12k) num único `THREE.Points`
  (1 draw call). Cada partícula tem id fixo `i`.
- **Destinos**: cada objeto j tem N amostras da superfície (posição, normal, altura, "borda") em espaço local,
  assadas no preload (Worker/idle, como hoje). Atributos por objeto em textura de dados (N × 6 objetos) ou
  atributos `aPosJ`; o shader recebe as matrizes ao vivo de A e B.
- **Correspondência**: a amostra i de cada objeto é ordenada pelo mesmo critério espacial (altura de tela, depois x),
  então a partícula do topo de A vai para o topo de B — trajetórias que não se cruzam, fluxo organizado.
- **Parâmetro único por vão** `g ∈ [0,1]` entre o início da fragmentação de A e o fim da formação de B, ambos dados
  pelas timelines por objeto da v6 (DOM real). Cada partícula tem `gL_i` (sai de A, de cima para baixo) e `gR_i`
  (chega a B, contornos/borda primeiro, depois baixo para cima): `gR_i − gL_i ≥` voo mínimo. Posição: em A antes de
  `gL_i`; bezier descendente (normal de A → curva para baixo com pequena variação de profundidade → normal de B) com
  `τ = ease((g − gL_i)/(gR_i − gL_i))`; em B depois de `gR_i`. Função analítica de `g` → determinística e reversível.
- **Primeiro objeto**: vem de um reservatório abaixo da viewport. **Último** (modelos): desce e volta ao reservatório.
  Seção 2 continua sem partículas; a logo continua fora do sistema.
- **Estados** (derivados, não guardados): construindo, formado, fragmentando, em trânsito, aguardando, reconstruindo
  (clique). Nenhum estado depende de evento de entrada na viewport.

## 3. Formação mais lenta e em fases

Janela de formação ≈ 2× a da v6 (alvo ≈ 0,9–1,0 vh de rolagem no desktop, ≈ 0,8 vh no mobile), começando com o
trânsito vindo de A (as partículas já estão visíveis no caminho) e terminando no título em leitura. Fases dentro de
`pForm` (sem bordas rígidas):

1. 0,00–0,25 primeiras partículas chegando (densidade baixa, chegada espalhada no tempo).
2. 0,15–0,45 geometria inicial: partículas de borda/contorno pousam primeiro.
3. 0,30–0,60 contornos: a malha aparece como casca de contorno (fresnel/linhas de aresta, alpha baixo).
4. 0,50–0,85 preenchimento: a frente ascendente revela a malha sólida atrás das partículas.
5. 0,75–0,95 volume: sombras e oclusão entram.
6. 0,85–1,00 acabamento: reflexos/env e intensidade da luz de foco chegam ao final em `pForm = 1`.

## 4. Interações

- **Hover**: região circular pequena (≈ 0,12–0,16 R) sob o cursor, acompanhando-o; deslocamento de vértices pela
  normal (≤ 0,04 R) e um punhado de partículas locais da própria população; volta em ≈ 0,6 s; nada permanente.
- **Clique**: fragmentação completa (o efeito de hover da v6): malha some, todas as partículas do objeto se expandem,
  seguram, reconstroem de baixo para cima. Máquina de estados com bloqueio (cliques durante a animação são ignorados
  ou estendem a permanência; nunca reiniciam). Toque no mobile = clique. Reduced motion: sem fragmentação.

## 5. Desempenho (Trilha Q)

Medir antes (baseline v6) e depois: tempo de script por quadro, layout/estilo forçados, draw calls, triângulos,
programas, tempo de GPU estimado, longos tasks, FPS durante rolagem contínua, em desktop e mobile emulado com
throttling de CPU 4×. Depois: rects de DOM medidos uma vez por quadro numa fase só de leitura, sem layout forçado;
sombra só atualizada quando objeto/luz mudam; render sob demanda quando nada muda; DPR adaptativo por tempo de quadro;
objetos fora da região relevante sem update/draw; merges de geometria/instancing onde houver repetição; listeners
passivos e únicos.

## 6. Trilhas

- **P (partículas, interações, estados)**: `matter.ts`, `scrollState.ts`, `Experience.ts`, `dissolve.ts`,
  `sampling.ts`, testes de lógica, `tests/visual/*`.
- **Q (desempenho)**: diagnóstico completo + `docs/PERF-v7.md`; implementa o que estiver fora dos arquivos de P
  (`sceneBridge.ts`, `main.ts`, `lighting.ts`, `materials.ts`, `objects/*.ts`, CSS); as mudanças em `Experience.ts`
  ficam descritas e são aplicadas sobre a Trilha P numa segunda passada.
