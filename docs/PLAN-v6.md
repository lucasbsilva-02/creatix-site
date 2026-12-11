# PLAN v6 — Quinta etapa: sincronização com o scroll, logo sem fragmentação, hover do objeto inteiro, luz da marca

Base: `refino/particulas-v5` (d669985). Branch de trabalho: `refino/sync-v6`.

## 1. Auditoria (Etapa A) — por que as coisas acontecem na hora errada

| Sintoma | Causa no código |
|---|---|
| Espaço enorme entre a 1ª e a 2ª seção | `.zone--sm` = **120svh** (90svh no mobile), criado na v5 para alongar a logo 0→1. Somado ao padding do hero e da seção 1, o visitante rola ~1,5 tela vendo só a logo. |
| Objeto pronto antes do texto / desmontagem fora da tela | A formação e a fragmentação são funções do estado **global** `s` (âncoras de seção em `sceneBridge.measureAnchors` + `smoothstep(0.08, 0.92)` + mola de 0,18 s), enquanto a **posição** do objeto segue o `[data-stage]` real, que rola com a página. Os dois relógios são independentes: a janela de saída `[0, 0.42]` do vão só começa depois do platô e com `--zone` 66svh o palco já saiu da viewport quando `m` chega a 0,42; a chegada `[0.4, 1.0]` termina na âncora da seção seguinte, que não tem relação com a linha de leitura do título. A mola ainda atrasa tudo em rolagem rápida. |
| Logo cai em 3D e se desfaz | `logoFront(s)` aplica `frontFor(1, s)` no vão 1→2: a logo é tratada como mais um objeto de matéria. |
| Hover só numa região / malha continua | Desenho da v5 (§5): raycast acha um ponto, a região tem 0,2 × raio, a malha **não** é descartada (só recua 15% de luminância). Além disso o hover só liga com `|s − n| < 0.012` e `stateTarget === s`: qualquer resíduo de scroll o desliga. Ao dissolver a malha, o raycast deixaria de acertar → é preciso uma área de interação estável (proxy), senão o hover pisca. |
| Luz | `lighting.ts` mistura as cores de tema com branco (key 40%, fill 45%, rim 20%): o resultado é quase branco/neutro. |

## 2. Novo modelo de execução: uma timeline por objeto, presa ao próprio layout (Etapa B)

Equivalente a um ScrollTrigger com `scrub` sem suavização, calculado por quadro a partir de retângulos reais do DOM
(`getBoundingClientRect` do palco, do título e da seção do objeto — só para os objetos próximos da viewport).
Nada de atrasos temporais; tudo reversível; funciona com seções `sticky` (processo).

Para cada objeto `o` (software, ia, sites, produtos, processo, modelos), com `vh` = altura da viewport:

- **A — entrada/formação** `pForm ∈ [0,1]`: começa quando o topo do palco cruza `ENTER·vh` (≈ 0,95) e termina quando o
  **topo do título da seção** chega à linha de leitura `READ·vh` (desktop ≈ 0,40; mobile ≈ 0,55 — o objeto fica acima
  do texto). Como palco e título rolam juntos, `pForm = 1 − d/d0`, onde `d = titleTop − READ·vh` e `d0` é a distância
  equivalente ao início (`(ENTER·vh − (stageTop − titleTop)) − READ·vh`), com piso de **0,35 vh** de rolagem para a
  formação nunca ser comprimida em poucos pixels.
- **B — encaixe**: `pForm = 1` exatamente quando o título chega na linha de leitura: geometria completa, malha 100%,
  acabamento/reflexos (`finish`) e luz do foco completos nesse instante.
- **C — permanência**: pelo menos **0,2 vh** (mobile 0,15 vh) de rolagem com o objeto inteiro e parado.
- **D — saída/fragmentação** `pFrag ∈ [0,1]`: o máximo de dois progressos — centro do palco de `EXIT0·vh` (≈ 0,30) a
  `EXIT1·vh` (≈ 0,06), e base da seção de ≈ 0,80 vh a ≈ 0,40 vh (cobre o caso `sticky`). Começa só depois de C.
  Termina com o objeto **ainda visível** (centro do palco acima de 0, nunca fora da tela).

As constantes ficam num único objeto `TIMELINE` (por breakpoint), testadas em `tests/logic.test.ts` com retângulos
sintéticos e medidas na página real por `tests/visual/sync.mjs`, que grava o **mapa de timeline** por objeto em pixels
de scroll (entra, começa a formar, título em leitura, formado, começa a desfazer, desfeito, sai da viewport) e verifica:
`formStart ≥ stageVisible`, `|formEnd − titleRead| ≤ 2%vh`, `fragEnd < stageLeavesViewport`, hold ≥ piso.

O estado global `s` continua existindo só para o que é global (tema do chão, cabeçalho, logo 0→1, foco da luz).

## 3. Matéria por objeto

- Um conjunto de partículas por objeto (contagem por objeto = combo v5: high 40k / mobile 22k / low 12k), cada um
  com amostras da superfície (posição, normal, altura) já assadas pelo preload v5. Só os conjuntos com
  `pForm ∈ (0,1)`, `pFrag ∈ (0,1)` ou hover > 0 são desenhados.
- Formação: cada partícula sai de um ponto de origem fora da geometria (normal + radial + leve viés para baixo,
  raio ≈ 0,6–1,0 R), chega pela própria normal por uma bezier, ordem de baixo para cima (`t = h·0,85 + jitter·0,15`),
  e a malha é revelada pela frente ascendente logo atrás (mesmo `uDzMode=1`). O material/reflexos acompanham o fim.
- Fragmentação: frente descendente; as partículas deixam a superfície pela normal com expansão radial, perdem
  densidade/alpha no fim do trajeto e acompanham o objeto (são filhas da matriz do objeto, então rolam com ele).
- Sem ruído, sem teletransporte; a partícula é função analítica de `(pForm, pFrag, hover)`.
- Seção 2 (statement) continua sem partículas. A logo não tem conjunto de partículas fora da abertura.

## 4. Logo

Abertura v5 intacta. Depois: plana → 3D de forma gradual na rolagem, desce e se encaixa no palco 1, permanece sólida e
sai **rolando com a seção 1** (sem fragmentar, sem sumir de repente). Encerramento: volta plana no palco 11 (DOM), sem
partículas. Distância 0→1: `--zone-sm` 120svh → ≈ 30svh (mobile 90 → ≈ 20svh); a timeline 0→1 passa a ir do topo
(scroll 0) até o título da seção 1 chegar à linha de leitura, então a transformação continua inteira, só sem o vazio.
Critério v5 mantido: maior passo ≤ 2,5 × mediana.

## 5. Hover = fragmentação do objeto inteiro

- Área interativa estável: o objeto inteiro como unidade (raycast contra todos os `hitMeshes`/submalhas do grupo para
  entrar; depois de fragmentado, mantém-se enquanto o ponteiro estiver na elipse projetada do casco do objeto + 8% de
  folga — histerese, sem piscar).
- Funciona em qualquer ponto em que o objeto esteja formado (`pForm = 1` e `pFrag = 0`), não só num platô exato.
- `h` sobe em ≈ 0,55 s (easeOutCubic) e volta em ≈ 0,9 s (easeInOutCubic). A malha some por inteiro (dissolve global
  com borda de ruído, nada fica por trás) e as partículas do objeto ficam visíveis nas posições da superfície e se
  expandem: normal (≈ 0,22 R) + radial (≈ 0,12 R) + profundidade + leve movimento secundário lento. Sem explosão.
- Saída: partículas voltam, malha reaparece de baixo para cima, material volta.
- Toque: pulso (sobe 0,35 s, segura 0,5 s, volta 1,2 s).

## 6. Luz coral/magenta

Key coral (cor `--scene-key`/primária do tema, sem misturar com branco além de ~12%), rim magenta (secundária do tema,
pura) por trás/lateral, fill fraco coral/magenta, hemisfério quase nulo. Sombras mais profundas, highlights
controlados (tone mapping), nenhuma luz no fundo, sem bloom novo. Para não tingir tudo: a cor está na luz, os materiais
continuam neutros/escuros e a intensidade do key é ajustada para que o p99 de luminância fique ≤ 245. Respeita os 10
temas (as cores vêm do tema ativo).

## 7. Referências e componentes

Pesquisa visual real (Playwright) de HorizonX, Inspora, Affect UI, Bencho, 60fps, Board UI, Land-book, Saaspo,
footer.design, com capturas e um relatório em `docs/REFERENCES-v6.md`: exemplos concretos, o que contribuem
(composição, hierarquia, interatividade, movimento, leitura) e licença/uso comercial. Aplicação limitada ao que tem
coerência: rodapé/encerramento, estados de hover/foco dos cards e botões, tokens de easing/duração. Nenhuma
biblioteca nova, nenhum asset externo sem licença compatível.

## 8. Trilhas

- **S (sincronização)** — `scrollState.ts`, `sceneBridge.ts`, `Experience.ts`, `matter.ts`, `dissolve.ts`,
  `main.css` (só `--zone*`), testes de lógica e `tests/visual/sync.mjs`. Itens 2–5.
- **L (luz)** — `lighting.ts`, `materials.ts` (só se necessário), `dev/objects-solo.html`. Item 6.
- **R (referências)** — pesquisa + `docs/REFERENCES-v6.md` + rodapé/estados de componentes em `index.html`/`main.css`
  (fora do bloco `--zone`). Item 7.

## 9. Validação (Etapas D/E)

Página real, desktop 1440×900 e mobile 390×844: rolagem lenta (passos de 10–20 px) e rápida (saltos de 0,6 vh e
`scrollTo` direto), quadros intermediários de cada objeto em A/B/C/D, hover em cada objeto (todas as partes), logo
0→1 e saída da seção 1, distância hero→seção 2 (antes/depois), console limpo, testes, build, dist sem o explorador.
