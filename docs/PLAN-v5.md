# Creatix — Refino v5: partículas com propósito, abertura como loading, logo no scroll

Branch: `refino/particulas-v5`, criado a partir de `refino/motion-v4`.

- Nada vai para a `main` e nada é publicado sem autorização.
- Os PLAN-v3 e PLAN-v4 continuam valendo onde não forem substituídos aqui.
- **Princípio:** cada partícula conta uma parte da história. Sem formação com propósito, não há partícula na tela.

## 1. Diagnóstico da v4

| Problema relatado | Causa provável no código |
|---|---|
| A abertura "vai e volta" e muda de direção de forma brusca. | `IntroMatter` move bandas rígidas por trajetórias com hélices e ruído. A poeira em vórtice (`dust.ts`) gira em sentido próprio. São dois sistemas com movimentos independentes. |
| A espiral é branca e separada do resto. | A poeira em vórtice tem cor pálida e escala própria, e existe um papel de cor branco (`r[4] = 0xffffff`) em `matter.ts`. |
| A logo "aparece" em vez de ser construída. | As partículas pousam e uma malha plana cobre tudo em 0,5 s (`solidStart`–`solidEnd`). O wordmark só faz um wipe de CSS. |
| Não há loading real. | Toda a amostragem (7 conjuntos) roda de forma síncrona no construtor. A abertura não espera nem acompanha nada. |
| A logo salta no scroll entre 0 e 1. | A zona é curta (`--zone-sm` de 40svh) e o `logoVolume` usa `smoothstep(0.08, 0.6)`, o que comprime volume, luz e posição em poucos pixels de scroll. |
| A seção 2 (statement) tem granulado. | A poeira mostra a "nuvem" em `CLOUD_STATES = [2, 9]`, e a matéria passa por lá sem formar nada. |
| O objeto chega quase pronto. | A formação está concentrada no meio do vão e a revelação usa ruído sem direção. |
| O hover parece um pedaço arrancado. | O hover faz `discard` na malha e as partículas formam uma bola. |
| Os elos têm pinos. | Há "pinos" decorativos em `objects/modelos.ts`. |

## 2. Abertura v5 (também é o loading)

Cerca de 7,5–9 s quando os recursos ficam prontos a tempo. Qualquer input pula; reduced motion pula.

**Um único sistema de partículas do início ao fim:**

- A poeira em vórtice sai da abertura.
- O papel branco é removido.
- As partículas usam só as cores do símbolo, com o gradiente oficial.
- **Posições analíticas:** a posição de cada partícula é uma função contínua do tempo. Não há integração nem ruído que inverta a direção. A velocidade ao longo do fluxo é sempre positiva (monotônica); oscilações laterais são pequenas e lentas.

### Fases

| Fase | Tempo | O que acontece |
|---|---|---|
| P1 Surgimento | 0–1,8 s | Fundo liso. As partículas nascem uma a uma, com o nascimento distribuído pela semente ao longo de 1,6 s. Saem de pontos esparsos e são atraídas para uma região de reunião no alto (cerca de 25% do topo, levemente à esquerda), entrando num fluxo comum. |
| P2 Espiral | 1,4–3,6 s | O fluxo se enrola numa espiral 3D (tubo helicoidal) formada pelas mesmas partículas. O raio aperta de forma progressiva. A espiral se constrói (cresce ao longo do eixo); não surge pronta. |
| P3 Trajetória | 3,2–5,6 s | A espiral vira uma "serpente" que percorre um spline definido: desce pela lateral direita e faz uma curva ampla até o centro, onde a logo se forma. A cabeça lidera e a cauda segue (offset por partícula ao longo do spline). O raio da hélice diminui perto do destino. |
| P4 Formação | 5,0–7,4 s | As partículas pousam em amostras do lockup oficial (símbolo e wordmark: `SYMBOL_PATHS` e `WORDMARK_PATH`), no retângulo da logo de abertura. A ordem segue a linha-centro do símbolo e depois as letras do wordmark, da esquerda para a direita. A forma ganha densidade de maneira visível. No fim, o SVG plano oficial entra por baixo, alinhado ao pixel, e as partículas encolhem para dentro dele em 0,4 s. A logo nunca é 3D aqui. |
| **Gate de loading** | — | A conclusão de P4 espera o `criticalReady`. Se ele não estiver pronto, a formação para em cerca de 85% e as partículas "respiram" no lugar (sem ir e voltar). O limite é de mais 6 s, depois segue de qualquer forma. Se estiver pronto antes, não há espera. |
| P5 Finalização | logo completa + 0,5 s | Pausa. Um brilho sutil: um reflexo especular estreito, na diagonal, varre o lockup em 0,8 s, com opacidade ≤ 0,3 e sem flash nem glow. Pausa de 0,3 s. Depois um FLIP leva o lockup do retângulo de abertura (maior e centrado) ao retângulo do hero, em 1,2 s com `easeInOutCubic`. **Só então** o header e o texto do hero entram (stagger de 0,6 s). |

### Pré-carregamento

**Críticos** (`criticalReady`):

- chunk three e `Experience`;
- amostras da logo e do lockup;
- objeto, amostras e rank do estado 3 (próxima formação);
- compilação de shaders (`renderer.compile` da cena com os materiais em uso);
- texturas compartilhadas.

**Tardios:** os objetos e amostras dos estados 4–8, gerados em fatias com `requestIdleCallback` (≤ 8 ms por fatia) depois de `criticalReady`, na ordem de uso.

**Sem bloqueio:** se o visitante chegar antes de um objeto estar pronto, o objeto entra sem a formação por partículas (fade simples). Nada trava a navegação.

**Medição:** marcar `performance.mark` em `scene-start`, `critical-ready`, `intro-done` e `all-ready`, e reportar.

## 3. Logo no scroll (estado 0 → 1)

- A zona de transição antes de "sobre" passa a cerca de 120svh no desktop e cerca de 90svh no mobile (trilha P).
- Um único progresso `p` (0..1) cobre o vão inteiro, com easing `easeInOutSine`. Volume, perspectiva (rotação), luz e posição derivam todos de `p` e são distribuídos por toda a distância.
  - A posição percorre uma bezier suave entre o centro do hero e o palco 1, sem linha reta nem atalho.
  - A troca do SVG para o WebGL no início acontece com p = 0, alinhada ao pixel, sem dissolução.
- **Critério:** em passos de scroll de 10 px, o deslocamento máximo da logo por passo é ≤ 2,5× a mediana. Não pode haver salto.

## 4. Lógica de formação (matéria v5)

Cada partícula guarda:

- origem;
- destino (superfície ou volume do objeto, com normal);
- trajetória (curva definida por partícula);
- tempo de chegada;
- estado: formando, formada, dispersando ou reconstruindo.

**Seção 2 (statement "Software sob medida…"):** zero partículas e zero poeira no platô.

- **1→2:** as partículas da logo 3D se soltam por camadas e descem em fluxo coeso para um "reservatório" logo abaixo da borda inferior da viewport.
- **No platô 2:** nada visível.
- **2→3:** o fluxo sobe do reservatório até o palco 3.

**Construção de baixo para cima** (padrão para todos os objetos; caso de referência: estado 3, servidores):

- `h` é a altura normalizada da amostra no eixo vertical de tela do objeto (depois da rotação-base).
- A chegada da partícula i acontece em `t_i = h_i·0,85 + jitter·0,15`.
- Cada partícula viaja do reservatório ao destino por uma curva com desaceleração final (`easeOutCubic`) e pousa na superfície pela normal. Ela não atravessa o objeto: o último trecho vem de fora, ao longo da normal.
- **Malha:** frente de construção ascendente. O fragmento aparece se `y_local < frente − banda·ruído`, com uma banda fina de 4–6% de transição. Acima da frente só há partículas pousando; abaixo, o material sólido. Por isso o visitante vê camadas se acumulando.
- **Ritmo pelo scroll:** a chegada começa na aproximação (s ≈ 2,35). A construção ocupa s de 2,5 a 3,15, ou seja, termina já com a seção na tela: o visitante encontra o objeto em formação.

**Dispersão:** é o inverso da construção. As partículas saem pela normal, de cima para baixo, por camadas, e entram em fluxo coeso. A reconstrução (scroll para trás) é exatamente o caminho inverso, porque tudo é função de `s`.

**Partículas:**

- disco suave com borda definida e sombreamento lambert pela normal da amostra;
- cor do papel do material;
- blending normal.
- Combinações de quantidade e tamanho comparadas visualmente:

| Combinação | Quantidade | Tamanho (px CSS) |
|---|---|---|
| A | 90k | 1,5 |
| B | 40k | 2,4 |
| C | 22k | 3,2 |
| D | 12k | 4,2 |

- Escolher pela legibilidade da forma em construção e pelo tempo de frame.
- No mobile, a mesma lógica com uma combinação mais leve.

## 5. Hover: expansão, não buraco

- A malha não é descartada.
- As partículas da região nascem na própria superfície, sob o cursor. Elas se expandem pela normal (amplitude de cerca de 0,35R × força × perfil gaussiano) e se afastam um pouco na direção radial a partir do ponto de impacto, com variação de profundidade e um movimento secundário lento de rotação em torno da normal.
- Na região, a malha fica levemente "aberta": recuo de luminância de até 15%, sem furo. Lê-se como material que se desprende, mas a forma do objeto continua inteira.
- O retorno é suave (cerca de 0,9 s), sem resíduo.
- O toque no mobile mantém o pulso.

## 6. Objetos e luz

- A luz fica mais dramática:
  - key mais direcional, com sombra mais definida (shadow map de 2048 no high, raio menor);
  - fill mais baixo, para mais contraste;
  - rim seletivo (só silhueta, sem luz no fundo);
  - `environmentIntensity` em cerca de 0,3 no escuro e 0,4 no claro;
  - key e fill menos saturados, para o metal ler como metal.
- Os objetos ficam cerca de 10–12% maiores, ainda dentro dos palcos.
- **Elos:**
  - remover todos os pinos e pregos;
  - a conexão acontece só pela geometria (um elo passa pelo vão do outro), com espessura e contato plausíveis e sem interpenetração no repouso;
  - aproximação ligada ao scroll: o elo B entra girado em 90°, atravessa o vão de A e assenta entrelaçado.

## 7. Página (trilha P)

- Remover todas as eyebrows e identificadores decorativos:
  - "Serviço 0N de 04";
  - as metas "01 — Software" nos cards;
  - "01 — Sob demanda", "02 — Parceria";
  - "ENTREGAS";
  - os números dos pilares.
- Manter a numeração do processo (01–05 tem função de sequência).
- Zona antes de "sobre" de cerca de 120svh (cerca de 90 no mobile).

## 8. Propriedade dos arquivos

| Trilha | Arquivos |
|---|---|
| I (abertura e loading) | `src/three/intro.ts`, `src/three/ribbon.ts`, `src/sceneBridge.ts`, o bloco da abertura em `Experience.ts` (setup, tick e conclusão da intro, preload e idle), o bloco CSS da abertura e do lockup em `main.css` (seção "Abertura") e o código da intro em `main.ts` |
| M (matéria, formação, hover, logo no scroll) | `src/three/matter.ts`, `sampling.ts`, `dissolve.ts`, `scrollState.ts`, `dust.ts`, `logo3d.ts` e o restante de `Experience.ts`, `tests/logic.test.ts`, `tests/visual/**` |
| O (objetos e luz) | `src/three/lighting.ts`, `materials.ts`, `objects.ts`, `objects/**`, `fit.ts`, `tests/objects.test.ts` |
| P (página) | `index.html` (exceto o bloco do lockup de abertura), `main.css` (exceto o bloco da abertura), `scripts/build-static.mjs`, `tests/page.test.ts` |

## 9. Validação

Capturas em sequência densa (a cada 0,25 s na abertura e 12 quadros por transição), em desktop e 390×844.

**Abertura:**

- a poeira surge aos poucos;
- a espiral é feita das mesmas partículas;
- o movimento é monotônico: medir o ângulo da velocidade média do fluxo por quadro e confirmar que não há inversão maior que 90°;
- a trajetória pela lateral é contínua;
- a logo é construída de fato;
- o brilho é sutil;
- o FLIP acontece e a UI só aparece depois.

**Demais pontos:**

- **Logo no scroll:** curva de deslocamento por passo, sem salto.
- **Seção 2:** zero partículas visíveis no platô (contagem).
- **Estado 3:** 12 quadros de 2,3 a 3,2 mostrando a construção por camadas.
- **Hover:** expansão visível, forma preservada e retorno limpo (diff ≤ 1% depois de 1,5 s).
- **Elos:** sem pinos.

**Medições:** tempo de frame, marcas de carregamento e tempo até `critical-ready`.
