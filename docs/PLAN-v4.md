# Creatix — Refino v4: motion, matéria, objetos de produto, interação, cards e ritmo

Branch: `refino/motion-v4`, criado a partir de `refino/identidade-v3`.

- Nada vai para a `main` e nada é publicado em produção sem autorização.
- Pushes geram apenas previews protegidos pela Vercel Authentication.
- O explorador fica ativo só em dev e no Preview, com `VITE_THEME_EXPLORER` e import dinâmico.

O PLAN-v3 continua valendo, inclusive a logo oficial, o contrato de palcos e as paletas 01–06. Este documento só acrescenta e substitui o que está dito aqui.

Trilhas:

| Trilha | Escopo |
|---|---|
| **A** | Página: cards, superfícies, ritmo, distância de scroll, paletas 07–10, explorador com 10 temas. |
| **B1** | Matéria: sistema de partículas, formação e fragmentação, abertura em partículas, mouse, hover, timing. |
| **B2** | Objetos: modelagem de produto, materiais PBR, texturas procedurais. |

---

## 1. Auditoria (v3, capturas em `scratchpad/v3-int/`)

### Motion

- **Abertura curta e apressada.** Dura 5,4 s e o desenho do símbolo leva só 1,65 s, então não se percebe a construção.
- **Abertura em duas camadas.** A faixa é uma malha sólida (`ribbon.ts`) com poeira por cima. São dois elementos diferentes, o que o brief rejeita.
- **Transições curtas.** Elas acontecem em `smoothstep(0.12, 0.88)` do vão entre âncoras. As seções têm cerca de 1 viewport, então um scroll curto completa a troca inteira.
- **Sem suavização.** O estado segue o scroll cru e não há amortecimento.

### Formação dos objetos

- A troca é uma **dissolução por limiar de ruído** (`dissolve.ts`, discard) mais uma poeira genérica com 14k pontos, que só têm alfa na metade do vão.
- O objeto "aparece" como um recorte de ruído. Ninguém percebe matéria se organizando: não há contorno, preenchimento nem densificação.

### Objetos

- Eles são primitivas arredondadas combinadas: lajes, esferas e bastões, cubos, cilindros e anéis.
- Não têm detalhe de produto: sem bevel real com espessura, junções, furação, parafusos, grade de ventilação, conectores, telas ou rótulos.
- Há um único material por papel, quase plástico fosco. Por isso parecem "AI slop".

### Composição

- Os objetos estão bem contidos nos palcos (v3), mas a relação com o texto é sempre "texto de um lado, objeto do outro".
- O processo põe o objeto acima do texto. O modelo põe os anéis pequenos e centrados acima dos cards.

### Página

- Cada entrega é uma linha de lista; as etapas são texto em coluna e os modelos são duas colunas de texto.
- Todo o site está sobre o mesmo fundo; só o FAQ é uma faixa clara.

---

## 2. Referências: conclusões

### iTask: lido em markdown e capturado em navegador real (`scratchpad/ref/itask-*.png`)

- **Cards das frentes:**
  - linha meta com número e categoria (`01 · DEVOPS`);
  - pictograma pequeno no canto;
  - título H3 e descrição de uma frase;
  - indicador em destaque (prazo típico);
  - stack em chips e o link "Ver o serviço →".
- **Processo:** uma linha horizontal com 5 nós numerados (círculo e traço). Cada etapa tem título, descrição e um rótulo curto de status ("gratuito", "toda semana").
- **Cases:**
  - pictograma do setor;
  - meta com setor e período;
  - cliente (sob sigilo), resultado numa frase e stack;
  - o link "Ler o case".
- **Ritmo:** seções claras quentes, uma faixa escura isolada para os números, grades com contagens diferentes (4, 3 e 9) e seções de texto puro entre elas.

### Ateliware (só renderiza em navegador real)

- Cases em cards altos, com foto e um chip de setor sobre a imagem.
- Seções escuras alternam com uma faixa magenta sólida antes do rodapé.
- A expertise aparece em abas com chips de tecnologia.

### nZest

- Indisponível: o certificado SSL é inválido (erro 526 da Cloudflare). Não foi possível consultar.

### Aplicação na Creatix

- **Anatomia de card com hierarquia real:** meta, título, descrição e uma informação complementar.
- **Contagens diferentes por seção.** Nem tudo vira card.
- **Faixas cromáticas sólidas** para criar pausas.
- **Sem números inventados.** Prazo típico, stack e cases da iTask são dados reais deles. Na Creatix só usamos informação que já está no conteúdo aprovado.
- **Cases:** não existem cases reais publicáveis. A seção de produtos próprios mantém a mensagem "serão apresentados quando publicados". Não criamos cards de case fictícios.

---

## 3. Direção de motion

### Princípios

1. **Lento e contemplativo.**
   - Cada transformação tem fases legíveis: soltar, migrar, contornar, preencher, densificar, solidificar e acabar.
   - Nenhum movimento começa ou termina em degrau.
2. **Curvas.**
   - Entradas: `easeInOutCubic` misturado com seno (já em `intro.ts`).
   - Migrações longas: `easeInOutQuint`.
   - Assentamentos: um spring criticamente amortecido, sem overshoot visível.
3. **Scroll amortecido, não atrasado.**
   - O estado contínuo `s` passa por uma mola criticamente amortecida com meia-vida de cerca de 0,18 s.
   - Em salto de âncora (>1,5 estados), a mola acelera para não arrastar.
4. **Mais distância de scroll por transformação.**
   - Entre seções com objeto há uma zona de transição de cerca de 60–80 svh (trilha A).
   - Em `stateFromScroll`, o platô fica em `smoothstep(0.08, 0.92)` (trilha B1).
   - Meta: uma transformação completa leva cerca de 1,4 viewport de rolagem no desktop e cerca de 1,1 no mobile.

### Abertura v4 (cerca de 8,0 s; qualquer input pula; reduced motion pula)

| t (s) | O que acontece |
|---|---|
| 0–0,5 | Cor base pura. |
| 0,5–2,2 | A poeira aparece rarefeita e começa a girar (a nuvem continua sendo o único elemento difuso). |
| 1,2–4,6 | **A faixa é a própria matéria.** Partículas se alinham em fluxos e formam 2–3 faixas helicoidais. A faixa principal tem densidade de superfície contínua, com cerca de 30–60k partículas no high: espessura, largura e variação de profundidade com perspectiva. As secundárias são mais finas. Não existe malha sólida de faixa: `ribbon.ts` deixa de ser malha e vira trajetória. |
| 4,2–6,4 | As faixas convergem e "escrevem" o símbolo ao longo da linha-centro oficial (`SYMBOL_CENTERLINES`). As partículas pousam em amostras da superfície do símbolo e a densidade fecha a forma. |
| 6,4–7,0 | A superfície solidifica: o símbolo plano (unlit, `uFlat`) cobre as partículas, que somem nele. |
| 7,0 | Troca para o SVG, alinhada ao pixel (mecanismo da v3), e o wordmark se revela (clip-path, 0,8 s). |
| 7,9–8,0 | Fim. O header e a página aparecem (`intro-out`). |

- **Fallback:** a cena não ficou pronta em 2,0 s → abertura CSS (já existe; ajustar os tempos para 2,0 s).

### Formação e fragmentação: um único sistema ("matéria")

Um `THREE.Points` global com shader próprio, quantidade por tier:

| Tier | Partículas |
|---|---|
| high | ~90k |
| mobile | ~36k |
| low | ~16k |

**Atributos e buffers:**

- Cada partícula tem dois alvos, `from` e `to`, com posição local mais normal. Cada alvo vem com o índice do objeto, para pegar a matriz de mundo dele via uniform.
- Cada partícula tem também:
  - `rank`: 0 para contorno ou aresta, até 1 para o interior;
  - `seed`;
  - `role`: o papel de cor.
- As amostras ficam pré-calculadas por objeto e reaproveitadas.
  - **Distribuição:** 22% sobre arestas vivas (`EdgesGeometry` a 25°), com `rank` próximo de 0, e 78% por área na superfície, com `rank` igual à distância normalizada à aresta mais próxima, mais ruído.
  - **Limite de memória:** cerca de 40 MB de buffers no high.

**Fases dentro de uma transição** (de `m = 0` a `m = 1`, com atraso por partícula vindo de `seed`):

| Fase | m | O que acontece |
|---|---|---|
| Soltar | 0–0,30 | O objeto de origem "descasca": a máscara de revelação recua de dentro para fora, e cada região que some libera suas partículas exatamente da superfície. Elas descolam pela normal e entram num ruído de curl. |
| Migrar | 0,25–0,55 | A nuvem atravessa até o palco de destino, por uma curva em S (bezier com controle deslocado em z). |
| Contornar | 0,50–0,70 | As partículas de `rank` baixo chegam primeiro: aparecem arestas e silhueta. |
| Preencher | 0,62–0,85 | O interior chega por `rank`; a superfície ganha densidade. |
| Solidificar | 0,80–0,95 | A malha aparece por uma máscara de revelação que cresce a partir das arestas (limiar = `rank` local mais ruído), não por fade. As partículas sob a área revelada somem nela. |
| Acabar | 0,90–1,0 | Sombras e reflexos entram (a intensidade do env e das sombras do objeto segue a solidez). |

**Visual das partículas:**

- Tamanho de 1,2–2,0 px CSS, conforme a distância.
- Blending normal (não aditivo), com depth test.
- Cor = cor do papel no tema × iluminação lambert simples (key e fill), usando a normal da amostra.
- Assim elas parecem fragmentos da superfície, não luz. Sem núcleos brancos e sem bloom.

**Platôs e reversibilidade:**

- Nos platôs o alfa das partículas é 0, exceto nas regiões de hover.
- Tudo é função de `s` e o processo é reversível.

**Poeira:**

- Continua sendo um sistema separado (`dust.ts`) e é a única coisa difusa.
- Fica bem mais discreta nas transições, porque a matéria agora carrega a transformação.

### Mouse (só desktop, com pointer fine)

- **Rotação-alvo:** yaw de ±0,14 rad e pitch de ±0,09 rad a partir da posição do cursor normalizada à viewport.
- **Translação:** ±1,5% do palco.
- **Amortecimento:** exponencial com lambda 3,5/s.
- **Parallax interno:** cada objeto expõe `parts` com `depth` entre -1 e 1. As subpartes deslocam de `depth × 0,04 × raio` na direção do cursor, para que a composição não se mova como uma imagem plana.
- **Limites rígidos (clamp)** e retorno suave quando o cursor sai da janela.
- Desligado com reduced motion e em touch.

### Fragmentação localizada por hover

- **Raycast:**
  - feito com `THREE.Raycaster` contra as malhas do objeto ativo, a no máximo um por frame e só quando o ponteiro se moveu;
  - o ponto de impacto é guardado em coordenadas locais do objeto;
  - fica desligado na logo e durante transições.
- **Comportamento:**
  - o centro da região acompanha o ponto por amortecimento (lambda 9/s);
  - o raio é de cerca de 0,16 × o raio do objeto;
  - a força entra em cerca de 0,35 s e sai em cerca de 0,9 s.
- **Malha:** faz discard na região dentro de `raio × (0,75 + 0,5 × ruído3D)`, uma borda orgânica, mas controlada.
- **Partículas:** as amostras do objeto ativo dentro da região ficam visíveis e se deslocam pela normal em `amp × (1 − d/r)² × força`, com uma deriva de curl pequena. Quando a força cai, elas voltam exatamente às posições de origem.
- **Garantias:**
  - nada fica para trás;
  - o estado de referência é a própria amostra.
- **Touch:** um toque sobre o objeto dispara um pulso no ponto, com subida de 0,25 s, sustentação de 0,4 s e retorno de 1,2 s. Não depende de hover.
- **Reduced motion:** sem fragmentação.

---

## 4. Objetos: direção de produto

**Princípio:** cada objeto tem que parecer projetado e fabricado. Isso significa:

- proporções de produto real;
- arestas com chanfro ou bevel;
- espessuras de chapa;
- junções e frestas de painel;
- furação, fixações, conectores e rótulos discretos;
- 2–4 materiais distintos por objeto;
- sombra de contato.

**Ferramenta:**

- Blender não está disponível neste ambiente. A modelagem será procedural em three.js: `ExtrudeGeometry` com bevel, `LatheGeometry`, `RoundedBoxGeometry` e instancing para elementos repetidos.
- A estrutura fica preparada para trocar por GLB depois (cada objeto num módulo próprio).

**Materiais (PBR):**

- **Alumínio anodizado escovado:** metalness 0,85, roughness de 0,32–0,4 e normal map anisotrópico procedural.
- **Polímero fosco texturizado:** roughness de 0,6–0,75, micro-relevo procedural e metalness 0,05.
- **Cerâmica ou laca:** `MeshPhysicalMaterial` com clearcoat de 0,6–0,8.
- **Borracha:** roughness 0,9.
- **Placa de circuito:** máscara de solda vinho e clearcoat.
- **Tela:** emissivo baixo (≤ 0,35) com conteúdo desenhado em canvas, tingido pelo tema.

Regras:

- Sem vidro, sem cromado espelhado e nada estourado.
- Cores: só das variáveis `--scene-*` do tema (objeto, objeto-2, acentos). Metais são tingidos com a cor do objeto. Nada de cinza neutro, azul, verde ou amarelo: até o "dourado" de conectores vira cobre-rosado.
- **Texturas procedurais:** gerar uma vez num canvas de 512 px no high e 256 px no mobile, e compartilhar entre os objetos: escovado, micro-ruído e grade hexagonal.

| Estado | Objeto | Leitura |
|---|---|---|
| 3 Software | **Servidores de rack, 3 unidades (2U, 1U, 2U)** levemente desalinhadas em profundidade. Frente de alumínio escovado com grade hexagonal perfurada (normal e alpha map), baias de disco com gavetas e puxadores, orelhas de rack com furos, LEDs de status discretos (acento), frestas de painel e corpo de chapa com dobra visível. | sistemas que rodam a operação |
| 4 IA | **Módulo de computação (placa)**: PCB vinho com clearcoat e trilhas em relevo; SoC central com dissipador de alumínio aletado; 4 chips de memória; capacitores; conector de borda cobre-rosado. Dois módulos satélites (sensor e I/O) ligados por cabos flat curvos. | módulos interconectados, automação |
| 5 Sites | **Notebook aberto (cerca de 115°) + smartphone em pé ao lado.** Teclado instanciado, trackpad e dobradiça. A tela mostra uma landing page cujos blocos (hero, card e CTA) saem levemente da tela em camadas com profundidade, que são as `parts` do parallax. | sites e páginas que convertem |
| 6 Produtos | **Dispositivo modular**: 4 módulos com chanfros, frestas e pinos de encaixe montando um produto único sobre uma base; um módulo ligeiramente deslocado, encaixando. | módulos que formam um produto |
| 7 Processo | **Trilho usinado** com 5 estações (discos fresados com 1–5 marcas gravadas). A etapa ativa sobe e ganha anodizado coral (acento); as outras ficam em alumínio tingido. | etapas em sequência |
| 8 Modelos | **Dois elos de corrente entrelaçados** (perfil retangular arredondado extrudado numa pista oval): um em cerâmica fosca (sob demanda) e um em metal anodizado com acento (parceria). | duas formas de trabalhar que se encaixam |

**Orçamento por objeto:**

- high: ≤ 18 draw calls e ≤ 45k triângulos;
- mobile: ≤ 12 draw calls e ≤ 18k triângulos.

**Sombra de contato:** um plano com textura radial escura (multiplicativa, sem cor) sob cada objeto, que acompanha a solidez. Não é glow.

---

## 5. Página: cards, superfícies e ritmo (trilha A)

### Camadas (contrato com B1)

- O canvas passa a ser transparente (`alpha: true`, clear com alfa 0) e fica em `z-index: 0`.
- O fundo de cada seção pinta abaixo dele e o conteúdo (`.scene > *`) fica em `position: relative; z-index: 1`.
- O `html` e o `body` levam a cor base. Assim, superfícies cromáticas sólidas funcionam com objetos 3D por cima.

### Ritmo de superfícies

- Nenhuma seção usa glow ou gradiente de fundo.
- Ordem proposta, que a trilha A pode refinar:

| # | Seção | Superfície | Composição |
|---|---|---|---|
| 0 | início | base | lockup plano (intro) |
| 1 | sobre | base | logo 3D, com os pilares em cards finos de 3 colunas |
| 2 | serviços | **faixa 30%** (contraste) | tipografia dominante, sem objeto |
| 3–6 | serviços | base / **surface-2** alternando 3–4 e 5–6 | objeto e cards de entregas |
| 7 | processo | **surface profunda** | 5 cards em linha conectada (estilo trilho, ecoando o objeto) |
| 8 | modelos | base | 2 cards comerciais contrastantes |
| 9 | soluções | base | tipografia dominante |
| 10 | dúvidas | **faixa 30%** clara | sem mudança |
| 11 | contato | **surface de contraste** | lockup plano e formulário |

### Cards

- **Entregas de cada serviço** (4 por serviço, em grade 2×2; no mobile, 1 coluna):
  - meta `01 — Software`, título da entrega, uma frase de descrição;
  - informação complementar: "Para quem" ou "Resultado", sem números inventados.
  - Superfície levemente elevada (surface-2), raio de 2–4 px, filete superior de 2 px no acento só no card em foco ou hover.
  - Sem ícones genéricos: no máximo um pictograma geométrico desenhado em SVG por serviço, derivado do objeto 3D.
- **Processo:**
  - 5 cards numerados, conectados por um trilho horizontal com nós (no mobile, vertical);
  - cada card com número, nome, explicação e "Você recebe" como rodapé;
  - a etapa ativa (`setHighlight`) destaca o card e a estação do objeto.
- **Modelos:**
  - **01 Sob demanda:** card sólido em surface com borda simples. Leva a lista "Como funciona" com 3 itens (você apresenta, nós estruturamos, escopo, prazo e investimento definidos na proposta) e o CTA.
  - **02 Parceria:** card em superfície de contraste (30%) com filete em gradiente no topo. Leva "Como funciona" com 3 itens, sem prometer investimento, participação ou receita ("condições avaliadas individualmente") e o CTA primário.
  - A diferença entre os dois cards precisa ser evidente.
- **Pilares (sobre):** 3 cards finos sem fundo, com divisória superior, número e título.

### Distância de scroll

- Seções com objeto ficam com `min-height: 100svh` e ganham `padding-block` para criar a zona de transição de cerca de 60–80 svh entre o fim do texto de uma e o início da seguinte. No mobile, a zona é de cerca de 45 svh.
- As âncoras continuam medidas pelo `sceneBridge` (`measureAnchors`).

### Paletas 07–10

Acrescentar estas paletas; com isso o explorador fica com 10 temas.

| # | Nome | 60% | 30% | 10% | Texto | Texto 2 |
|---|---|---|---|---|---|---|
| 07 | Midnight Berry | #2B1223 | #5B2443 | gradiente #F04D4D→#E6007E | #F7DCE5 | #E9A9BF |
| 08 | Dark Coral | #32171B | #71333A | #F04D4D e #E6007E | #FCE1D9 | #EBA0A0 |
| 09 | Plum Nocturne | #24111F | #69234D | gradiente | #F6DCE9 | #E9A9BF |
| 10 | Ruby Shadow | #35151D | #843A4D | gradiente | #FBE8EC | #EBA0A0 |

- Gerar o restante dos tokens (`--c-*` e `--scene-*`) com `scripts/palette-check.mjs`.
- Nas paletas escuras, os 30% são superfícies (faixas e cards), não texto. Os textos usam os valores dados.
- Contraste AA verificado.

---

## 6. Contrato entre as trilhas

### Propriedade dos arquivos

| Trilha | Arquivos |
|---|---|
| A | `index.html`, `src/main.ts`, `src/styles/**`, `src/theme/**`, `src/dev/**`, `src/content/**`, `scripts/**`, `tests/page.test.ts`, `README.md` |
| B1 | `src/three/**` exceto os de B2, `src/sceneBridge.ts`, `tests/logic.test.ts`, `tests/visual/**`, `dev/scene-harness.html` |
| B2 | `src/three/objects.ts`, `src/three/objects/**` (novo), `src/three/materials.ts` (novo), `tests/objects.test.ts` (novo) |

### Interface `SolidObject` (B2 implementa, B1 consome)

Mantém a forma atual e acrescenta:

```ts
interface SolidObject {
  // … campos atuais (id, pivot, group, dz, surface, hull, radius, fitMode, setColors, update, setHighlight, sample, dispose)
  /** geometria mesclada de amostragem, no espaço do grupo: position, normal e 'role' (float 0..3: obj, obj2, accA, accB) */
  surface: THREE.BufferGeometry;
  /** subconjuntos para parallax interno; depth em [-1, 1] (negativo = atrás) */
  parts: { object: THREE.Object3D; depth: number }[];
  /** malhas que recebem raycast (sem instancing pesado; pode ser um proxy simplificado invisível) */
  hitMeshes: THREE.Mesh[];
}
```

- **Materiais:** todo material de B2 passa por `dissolvable(mat, dz)`, e toda malha com sombra usa `dissolveDepthMaterial(dz)`.
  - B1 estende `dissolve.ts`, mantendo as assinaturas, com a máscara de revelação por `rank` e ruído e com a região de hover.
  - B2 não escreve `onBeforeCompile` próprio. Se precisar de um mapa, usa as propriedades padrão do material (`normalMap`, `roughnessMap`, `alphaMap`, `emissiveMap`).
  - `dissolvable` aceita `MeshStandardMaterial` e `MeshPhysicalMaterial`.
- **Revelação:** `dz.uDissolve` continua sendo 0 = sólido e 1 = sumiu. B1 passa a dirigir a máscara com um atributo ou varying de distância à aresta, calculado no shader a partir de `uDzCenter` e do ruído. B2 não precisa fornecer nada além do `surface` com normais.
- **Cor:** `setColors(SceneColors)` continua sendo a única via de tema. Se B2 precisar de variações (por exemplo, metal tingido), deriva de `cols.object` e `cols.object2`.

---

## 7. Validação (H)

Medir com capturas no navegador (SwiftShader):

- desktop em 1440×900, 1280×720 e 1920×1080;
- mobile em 390×844, 360×640 e 430×932.

Checklist:

- **Abertura:** frames a cada 0,5 s. A faixa precisa ser feita só de partículas (sem malha), o símbolo é escrito e há troca para o SVG.
- **Transições:** sequências de 8 frames em cada vão (s = i + k/8), mostrando as fases soltar, migrar, contornar, preencher e solidificar.
- **Densidade:** contagem de partículas visíveis no pico de cada transição maior que 60% do total do tier.
- **Hover:**
  - mover o mouse sobre o objeto em 6 pontos;
  - verificar que a região some só localmente e que nenhuma partícula fica fora após 1,5 s sem hover;
  - diff de pixels contra o platô ≤ 1%.
- **Mouse:** a rotação fica dentro dos limites e o parallax interno é visível (diff entre camadas).
- **Objetos:** close-ups de 600 px de cada objeto, com materiais distintos visíveis, sem estouro (p99 de luminância < 250 em fundo escuro) e com sombra de contato.
- **Paletas:** 10 temas × 3 estados; contraste AA.
- **Fallbacks:** reduced motion, sem WebGL e cena atrasada.
- **Performance:** tempo de frame medido; draw calls e triângulos por objeto dentro do orçamento.
- **Build:** typecheck, testes, build e grep do `dist` (sem explorador nem nomes de paletas extras).
