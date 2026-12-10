# Creatix — Refino v3: identidade, motion, arquitetura comercial e mobile

Branch: `refino/identidade-v3`. Nada vai para a `main` e nada é publicado em produção sem autorização.

Pushes de branch geram apenas previews protegidos (Vercel Authentication). O explorador fica ativo só no Preview.

Direção e arquitetura (Opus). Implementação em trilhas (Sonnet):

- **A0**: assets da marca.
- **A**: página.
- **B**: cena 3D.

---

## 1. Auditoria da versão atual (produção, commit e439fcb)

### Identidade da logo — problemas graves

1. **Cruzamento errado.** O símbolo foi reconstruído como um traço contínuo com "trama" no cruzamento. No manual, o traço superior do laço **termina num corte diagonal com um vão** antes da haste ascendente: o traço passa "por baixo".
   - O site atual não tem esse vão. Isso altera a identidade.
2. **Espessura uniforme.** A reconstrução usa espessura constante, mas o original tem ombros mais arredondados no laço.
   - IoU medido contra o raster oficial de 1304 px: 0,932 (a melhor reconstrução paramétrica chega a 0,947). Não é fiel o suficiente.
3. **Wordmark ausente.** A versão principal do manual inclui o wordmark "creatix", que não aparece no site.
   - A abertura e o encerramento usam a logo em 3D. O manual exige a logo plana nesses momentos.
4. **Nenhum vetor oficial.** O manual (Canva, 17 páginas) só contém rasters: lockup 1521×507 na p.11, 1304×435 na p.17 e 869×290; símbolo 461×308 na p.16.
   - Os rasters têm máscara alfa limpa (smask). O vetor oficial precisa ser **traçado do raster de maior resolução** e validado por IoU.

### 3D e luz

5. **Objetos cortados.** Objetos grandes demais e cortados pela viewport: painéis do software (direita), cubo do produto (canto inferior direito), browser das landing pages (esquerda), último nó do processo.
6. **Nuvens em vez de sólidos.** Todos os objetos de serviço são nuvens de partículas aditivas com núcleos brancos estourados: "massas de luz", sem estrutura sólida.
7. **Luz de preenchimento azulada** (`#8E9CC8`): cor fora da identidade. A logo 3D tem contraste fraco entre face iluminada e lateral.
8. **Fundo:** já está plano (ok). Manter.

### Página

9. **Serviços sem entregas.** Ficaram abstratos demais: o corte de redundância eliminou as entregas concretas.
10. **Falta conteúdo comercial:**
    - não há "para quem é";
    - não há "o que você recebe" por etapa;
    - não há FAQ;
    - a seção de projetos está vazia.
11. **Paleta base:** charcoal `#1F2937` (azul-acinzentado), fora da nova regra de cores.
12. **Mobile:**
    - objetos pequenos e apagados;
    - processo longo;
    - hero sem a marca oficial;
    - a sensação é de desktop reduzido.

### Inconsistências entre materiais (sinalizar ao cliente)

- **Proposta:**
  - **Manual:** a Creatix "transforma projetos desenvolvidos e validados em soluções reutilizáveis… sem a imprevisibilidade do desenvolvimento sob demanda". O conceito é "Criar uma vez. Adaptar. Reutilizar. Escalar."
  - **Briefing:** destaca desenvolvimento sob demanda + parceria.
  - **Decisão:** a página apresenta os modelos do briefing e uma seção "Soluções próprias" com o conceito oficial do manual.
- **Processo:**
  - **Manual:** modelo consultivo de 4 passos (diagnóstico → configuração guiada → treinamento real → acompanhamento 30 dias).
  - **Briefing:** 5 etapas.
  - **Decisão:** usar as 5 etapas do briefing. "Acompanhamento 30 dias" não é prometido (precisa de confirmação comercial).
- **Cores:**
  - **Paletas novas:** usam `#F04D4D` / `#E6007E`.
  - **Manual:** coral `#F4614A` / magenta `#E91E8C`.
  - **Decisão:** a **logo** mantém `#F4614A` / `#E91E8C` (manual). Os acentos da interface usam os valores de cada paleta.
- **Fundo claro:** o manual não define a versão da logo para fundo claro ("ainda é necessário definir mais variações").
  - **Decisão:** em fundos claros o wordmark usa o charcoal do próprio manual (`#1F2937`); em fundos escuros, o light do manual (`#F3F4F6`). O símbolo mantém sempre o gradiente.
- **Instagram:** o perfil conectado ao Metricool é o pessoal do fundador (`https_lucasbarros`), não o da Creatix. Foi usado só como referência de tom (direto, prático, sem promessas exageradas, sinaliza exemplos hipotéticos).
  - O conteúdo pessoal (ex.: projeto "Vem Pedroca") **não** é apresentado como projeto da Creatix.
- **Referência NEKXO:** não há registro do projeto NEKXO nesta sessão. O método aplicado é o descrito no briefing (auditoria visual → plano → trilhas → validação no navegador → iteração).

---

## 2. Pesquisa de referências — conclusões

- **Lidas:** Pitang, iTask e Site Sob Medida.
- **Inacessíveis:** Ateliware (verificação anti-bot) e nZest (HTTP 526).

| Prática | Origem | Aplicação honesta na Creatix |
|---|---|---|
| "Para quem é" explícito por serviço | Site Sob Medida | Uma frase de público em cada serviço |
| Entregas típicas concretas | Site Sob Medida, iTask | 4 entregas por serviço, sem jargão |
| Processo numerado com o que o cliente recebe | iTask, Site Sob Medida | 5 etapas + "Você recebe" |
| Proposta escrita com escopo e investimento antes do início | Site Sob Medida + manual ("Previsibilidade") | Pilar e FAQ |
| FAQ que elimina objeções (preço, prazo, precisa saber tecnologia?) | iTask, Site Sob Medida | 7 perguntas, acordeão |
| Separar serviço sob demanda de produtos próprios | Pitang (Soluções/Labs), iTask (Produtos) | Seção "Soluções próprias" com o conceito oficial, sem inventar produtos |
| IA como aplicação concreta, não "IA para tudo" | Site Sob Medida, iTask | Entregas de IA específicas |
| Poucas CTAs, sempre os mesmos dois caminhos | Hick | "Desenvolver um projeto" / "Apresentar uma oportunidade de parceria" |

**Não fazer:**
- logos, depoimentos, números ou cases inventados;
- prazos em semanas sem base;
- "código é seu", "diagnóstico gratuito" ou "resposta em 1 dia útil" sem confirmação comercial (sinalizar como sugestão).

---

## 3. Direção de arte

### Princípios

- **Fundo plano** sempre (cor base do tema).
- **Luz só nos objetos.** Nenhum glow, nenhum gradiente ambiental, nenhum halo.
- **Objetos sólidos**, com geometria legível, sombras próprias e material acetinado (sem vidro/espelho).
- **Poeira:** a nuvem de partículas é o único elemento difuso. Aparece na abertura e como matéria de transição entre objetos; quase zero nos platôs.
- **Escala:** os objetos cabem em caixas de palco (`[data-stage]`) definidas pelo layout CSS. Nunca ultrapassam a viewport e nunca cobrem texto.
- **Tipografia:**
  - Poppins 700 nos títulos (manual), Inter 400/500 no texto.
  - Títulos grandes em sentence case, com quebras intencionais.
  - Nenhuma eyebrow.

### Sequência da logo

1. **Abertura:**
   - dust + faixas em espiral convergem;
   - a faixa principal desenha o símbolo;
   - o símbolo assenta **plano**, de frente, sem luz;
   - troca exata para o SVG oficial;
   - o wordmark é revelado.
2. **Hero:** lockup oficial plano (SVG no DOM).
3. **Quem somos:** o símbolo se descola do SVG, ganha volume (extrusão do contorno oficial) e luz dramática.
4. **Serviços:** o símbolo se desfaz em poeira, e a poeira forma os objetos sólidos.
5. **Encerramento:** a poeira volta a formar o símbolo, que achata, perde a luz e encaixa exatamente no SVG oficial plano do encerramento. O wordmark é revelado.

---

## 4. Arquitetura de informação e copy (PT-BR, final)

Estados narrativos (`section[data-state]`) 0–11:

| N | id | Composição | Objeto (cena) |
|---|---|---|---|
| 0 | `inicio` | F: lockup oficial central, título abaixo | logo plana (DOM) |
| 1 | `sobre` | B: texto à esquerda, logo 3D à direita | logo 3D, luz dramática |
| 2 | `servicos` | E: tipografia dominante | poeira (transição) |
| 3 | `software` | B: texto à esquerda, objeto à direita | módulos empilhados |
| 4 | `ia` | B espelhada: objeto à esquerda, texto à direita | estrutura de nós |
| 5 | `sites` | D: texto no topo à esquerda, objeto em primeiro plano embaixo à direita | interface em camadas |
| 6 | `produtos` | A: objeto centralizado acima, texto centralizado abaixo | cubo modular |
| 7 | `processo` | F: título no topo, objeto na largura, etapas abaixo | 5 degraus |
| 8 | `modelos` | Split: título, objeto central pequeno, duas colunas | anéis entrelaçados |
| 9 | `solucoes` | E: tipografia dominante | poeira (converge) |
| 10 | `duvidas` | Faixa invertida opaca (cor 30%), acordeão | nenhum |
| 11 | `contato` | A: lockup oficial plano, título, 2 CTAs, formulário | logo plana (DOM) |

### Header

- Esquerda: lockup pequeno (símbolo + wordmark, altura 22px).
- Centro: "O que fazemos" (#servicos), "Como trabalhamos" (#processo), "Modelos" (#modelos), "Dúvidas" (#duvidas).
- Direita: botão "Fale com a Creatix" (#contato).
- Altura 56px (52px mobile), transparente, sem faixa.
- No mobile: lockup pequeno + botão "Contato" + menu em folha cheia (alvos de 48px).

### Copy

**0 · inicio**
- h1: "Ideias em movimento." / "Tecnologia em transformação." (2ª linha em acento)
- lead: "Desenvolvemos sistemas, automações com inteligência artificial, sites e produtos digitais para empresas e empreendedores."

**1 · sobre**
- h2: "Tecnologia sob medida," / "construída para evoluir."
- lead: "A Creatix une estratégia, design e engenharia para desenvolver soluções que resolvem problemas reais da operação e que se adaptam conforme o negócio cresce."
- Pilares (do manual). Lista de 3 itens, título curto + uma linha, sem ícones:
  - **Previsibilidade**: "Você sabe o que está contratando: escopo, etapas e investimento definidos antes do início."
  - **Adaptabilidade**: "A solução se ajusta à realidade do seu negócio, e não o contrário."
  - **Escalabilidade**: "Tecnologia pensada para crescer sem que a sua estrutura precise crescer na mesma proporção."

**2 · servicos** (h2 visualmente oculto "O que fazemos")
- Lista-título gigante; cada linha é link para a seção: "Software sob medida." / "Inteligência artificial." / "Sites e landing pages." / "Produtos digitais."

**3 · software**
- h2: "Sistemas sob medida para a sua operação."
- para quem: "Para empresas com processos em planilhas, sistemas que não conversam entre si ou rotinas que dependem de retrabalho."
- Entregas:
  - Sistemas web e painéis de gestão
  - Portais para clientes e parceiros
  - Integrações entre sistemas e APIs
  - Módulos sob medida para ERP e CRM

**4 · ia**
- h2: "Inteligência artificial aplicada ao dia a dia."
- para quem: "Para equipes que perdem tempo com tarefas repetitivas, atendimento manual ou documentos que precisam ser lidos e organizados."
- Entregas:
  - Assistentes e agentes conectados aos dados da empresa
  - Automação de fluxos e rotinas
  - Leitura e extração de dados de documentos
  - Integração com canais de atendimento

**5 · sites**
- h2: "Sites e landing pages que explicam e convertem."
- para quem: "Para marcas que precisam apresentar o que fazem com clareza e transformar visitas em contatos."
- Entregas:
  - Landing pages de campanha e captação
  - Sites institucionais
  - Formulários integrados a e-mail e CRM
  - Desempenho, acessibilidade e SEO técnico

**6 · produtos**
- h2: "Da ideia ao produto digital."
- para quem: "Para quem quer tirar um produto do papel com escopo claro e validar a proposta antes de investir em tudo."
- Entregas:
  - Descoberta e definição de escopo
  - MVP para validar a proposta
  - Plataformas SaaS
  - Evolução contínua após o lançamento

**7 · processo**
- h2: "Não começamos pelo código." / "Começamos pelo problema." (2ª linha acento)
- Etapas (nome, uma linha, "Você recebe"):

| # | Etapa | Linha | Você recebe |
|---|---|---|---|
| 01 | Diagnóstico | Entendemos o cenário, o problema e o que precisa mudar. | entendimento claro do problema e do escopo inicial. |
| 02 | Planejamento | Definimos escopo, etapas, arquitetura e prioridades. | uma proposta com escopo, prazo e investimento. |
| 03 | Desenvolvimento | Construímos em etapas, com validações ao longo do caminho. | entregas parciais para acompanhar e validar. |
| 04 | Implementação | Publicamos, integramos e preparamos a equipe para usar. | a solução em operação e a equipe orientada. |
| 05 | Evolução | Acompanhamos o uso e planejamos melhorias. | um plano com os próximos passos. |

**8 · modelos**
- h2: "Duas formas de trabalhar com a Creatix."
- **01 Desenvolvimento sob demanda**
  - para quem: "Para empresas e empreendedores que precisam contratar uma solução tecnológica personalizada."
  - linha: "Você apresenta o desafio. Nós estruturamos e desenvolvemos a solução, com escopo e investimento definidos em proposta."
  - botão ghost "Quero desenvolver um projeto" (`data-intent="projeto"`).
- **02 Parceria de desenvolvimento e comercialização**
  - para quem: "Para pessoas e empresas que têm uma oportunidade de negócio e querem desenvolver um produto digital em conjunto com a Creatix."
  - `<details>` "Como funciona a parceria", com os 5 passos atuais e a nota **literal**: "Não é desenvolvimento gratuito nem oferta de investimento. Responsabilidades, participação e condições comerciais são definidas individualmente para cada parceria."
  - botão primário "Quero apresentar uma oportunidade" (`data-intent="parceria"`), fora do details.

**9 · solucoes**
- Título tipográfico dominante (conceito oficial do manual), 4 linhas: "Criar uma vez." / "Adaptar." / "Reutilizar." / "Escalar."
- texto: "Além dos projetos sob demanda, a Creatix transforma soluções desenvolvidas e validadas em produtos reutilizáveis, que podem ser adaptados para diferentes negócios com mais rapidez e previsibilidade."
- nota: "Os primeiros produtos e projetos serão apresentados aqui assim que forem publicados." Renderizado a partir de `PROJECTS` quando houver itens.

**10 · duvidas** — h2 "Dúvidas frequentes". Acordeão `<details>`, um aberto por vez é opcional; todos fechados de início.
1. **Que tipos de sistemas a Creatix desenvolve?**
   "Sistemas web, painéis de gestão, portais, integrações entre sistemas, automações com inteligência artificial e produtos digitais. Se o seu caso não estiver nessa lista, vale conversar: o diagnóstico mostra se faz sentido."
2. **A Creatix também cria sites e landing pages?**
   "Sim. Desenvolvemos landing pages de campanha, sites institucionais e páginas com formulários integrados a e-mail e CRM."
3. **Preciso entender de tecnologia para contratar?**
   "Não. Você explica o problema com as suas palavras; traduzir isso em escopo, arquitetura e tecnologia é responsabilidade nossa."
4. **Como funciona um projeto sob demanda?**
   "Começa por um diagnóstico do problema. Depois, você recebe uma proposta com escopo, etapas, prazo e investimento. Com a proposta aprovada, o desenvolvimento acontece em etapas, com entregas para validação."
5. **Quanto custa um projeto?**
   "Depende do escopo: funcionalidades, integrações e perfis de uso. O valor é apresentado na proposta, antes do início do desenvolvimento."
6. **Como funciona a parceria de desenvolvimento?**
   "Você traz uma oportunidade de negócio e a Creatix participa da estruturação e do desenvolvimento do produto. Responsabilidades, participação e condições comerciais são definidas individualmente em cada parceria. Não é desenvolvimento gratuito nem oferta de investimento."
7. **Como apresentar uma oportunidade de negócio?**
   "Pelo formulário de contato, escolhendo a opção de parceria. Conte qual problema o produto resolve, para quem e em que estágio está a ideia."

**11 · contato**
- lockup oficial plano acima;
- h2: "Sua próxima ideia pode ser o nosso próximo projeto.";
- CTAs:
  - primária "Desenvolver um projeto";
  - ghost "Apresentar uma oportunidade de parceria";
- formulário atual (manter a lógica Postel já implementada).

**Rodapé:** lockup pequeno + "© 2026 Creatix" + canais (quando configurados).

---

## 5. Paletas: 6 identidades independentes (60/30/10)

Regras:
- Somente tons derivados de coral/magenta. Nada de azul, navy, cinza, verde ou amarelo.
- Sem branco/preto puros como cores principais.
- Derivar tons em OKLCH dentro dos matizes ~15–30° (coral) e ~350–5° (magenta).
- **Contraste:**
  - texto corrido ≥ 4,5:1;
  - títulos ≥ 24px ≥ 3:1;
  - botões ≥ 4,5:1;
  - foco visível.

| # | Nome | 60% base | 30% secundária | 10% acento | Esquema |
|---|---|---|---|---|---|
| 01 | Dark Dominant (**padrão de produção**) | `#351324` | `#F7DCE5` | gradiente `#F04D4D`→`#E6007E` | escuro |
| 02 | Light Dominant | `#FBE8EC` | `#7B234D` | gradiente `#F04D4D`→`#E6007E` | claro |
| 03 | Coral Creative | `#FCE1D9` | `#D63F49` | `#E6007E` | claro |
| 04 | Magenta Creative | `#F6DCE9` | `#A51B60` | `#F04D4D` | claro |
| 05 | Berry Contrast | `#42152F` | `#E9A9BF` | gradiente `#F04D4D`→`#E6007E` | escuro |
| 06 | Soft Gradient | `#F8E4EA` | `#EBA0A0` | `#E6007E` | claro |

**Tokens** (todas as paletas definem todos):

```
--c-base       60%: fundo plano da página e cor de limpeza do canvas
--c-second     30%: cor secundária da paleta
--c-text       texto corrido
--c-heading    títulos
--c-muted      texto secundário
--c-line       divisórias 1px
--c-surface    superfícies: inputs, painéis do details, menu mobile
--c-band-bg    faixa invertida (FAQ), usa a cor 30%
--c-band-text  texto na faixa invertida
--c-band-muted texto secundário na faixa invertida
--c-accent-a   ponta 1 do acento 10%
--c-accent-b   ponta 2 do acento 10% (= a quando o acento é cor única)
--c-accent-text  acento quando usado como texto (contraste garantido)
--c-btn-bg       fundo do botão primário (pode ser gradiente)
--c-btn-text     texto do botão primário
--c-focus        anel de foco
--c-wordmark     #F3F4F6 (esquemas escuros) ou #1F2937 (esquemas claros), cores do manual
--scene-scheme   dark | light
--scene-object   albedo principal dos objetos sólidos (derivado da 30%/base)
--scene-object-2 albedo secundário
--scene-accent-a / --scene-accent-b  partes de acento dos objetos
--scene-key / --scene-rim / --scene-fill  cores das luzes (tons quentes, nunca azuis)
--scene-dust     cor da poeira
```

- Nas paletas claras com 30% clara demais para texto (03, 06), o texto usa um tom profundo derivado do matiz e a 30% vai para superfícies/faixas.
- A 30% aparece em: títulos (paletas escuras), faixa do FAQ, superfícies, rodapé.
- A 10% aparece em: botão primário, sublinhado ativo da navegação, número da etapa ativa, foco, acentos de objeto e no máximo uma palavra de título por seção.

**Distribuição de código:**
- O tema 01 vive em `:root` no `main.css` (produção).
- Os temas 02–06 vivem em `src/theme/themes.css` (seletores `html[data-theme="0N"]`), importado **somente** pelo explorador (chunk dinâmico).
- O explorador:
  - define `data-theme`;
  - grava em `sessionStorage`;
  - dispara `document.dispatchEvent(new Event('creatix:themechange'))`.

---

## 6. Contrato entre as trilhas A (página) e B (cena)

1. **Arquivos.**
   - **Trilha A:** `index.html`, `src/main.ts`, `src/styles/**`, `src/theme/**`, `src/dev/**`, `src/content/**`, `src/config/**`, `src/brand/**` (via A0), `public/**`, `README.md`.
   - **Trilha B:** `src/three/**`, `src/sceneBridge.ts`, `tests/**`.
2. **Estados.** `section[data-state="N"]`, N = 0..11 na tabela acima, na ordem do documento.
3. **Palcos.**
   - Cada estado com objeto (1, 3, 4, 5, 6, 7, 8) contém `<div class="stage" data-stage="N" aria-hidden="true"></div>`. O CSS (A) posiciona e dimensiona a caixa onde o objeto deve caber:
     - dentro da viewport no platô da seção;
     - longe do texto;
     - responsivo.
   - Estados de poeira (2, 9): `data-stage` cobre a área da seção.
   - **Estados 0 e 11:** o palco é o próprio SVG do símbolo do lockup (`.lockup__symbol[data-stage="0"]` e `[data-stage="11"]`). A cena encaixa o símbolo plano **exatamente** sobre ele, mapeando o `viewBox` do SVG para o retângulo da tela.
   - A cena lê `getBoundingClientRect()` dos palcos a cada frame.
4. **Classes no `<html>`** (B controla, A estiliza):
   - `intro`: só a abertura é visível. O CSS esconde header/main/footer, **exceto** `#inicio .lockup`, que fica no lugar com o símbolo invisível e o wordmark recortado.
   - `intro-out` (900ms): header e título entram.
   - `lockup-reveal`: CSS revela o wordmark (clip-path da esquerda para a direita, 600ms, ease-out). Vale para os lockups do hero e do encerramento (o do encerramento usa `[data-reveal]` quando a cena sinaliza).
   - `data-logo="dom" | "webgl"`:
     - com `dom`, `.lockup__symbol` fica visível (SVG oficial);
     - com `webgl`, fica `opacity: 0` e a cena desenha o símbolo.
     - Sem WebGL ou com movimento reduzido: sempre `dom`.
5. **Tema.**
   - A cena lê as variáveis `--c-base` e `--scene-*` via `getComputedStyle(document.documentElement)` ao iniciar e a cada `creatix:themechange`.
   - `Experience.refreshTheme()` não recebe parâmetros.
6. **Etapa ativa do processo:** `sceneBridge.setHighlight(n)`.
7. **Assets da marca (A0):** `src/brand/logo.ts` exporta:
   - `SYMBOL_VIEWBOX` (`[x, y, w, h]`);
   - `SYMBOL_PATHS` (array de `{ d, fill }`), mantendo as peças separadas onde houver vão;
   - `SYMBOL_GRADIENT` (`x1 y1 x2 y2` em unidades do viewBox + stops);
   - `WORDMARK_PATH`, `LOCKUP_VIEWBOX` e o offset do wordmark;
   - `SYMBOL_CENTERLINE` (polilinha ordenada do traço, para o efeito de desenho da abertura);
   - `lockupSvg({ wordmarkColor, idPrefix })`, que gera o markup.

   Os mesmos dados alimentam o DOM e a cena 3D (extrusão do contorno oficial).

---

## 7. Abertura (inspiração: boot do Xbox 360, sem copiar)

**Elementos do boot usados como inspiração:**
- trilhas que entram da profundidade em espiral ao redor da câmera;
- convergência para um ponto;
- câmera avançando suavemente;
- formação do símbolo no centro;
- revelação do nome da marca ao lado;
- ritmo calmo.

**Não usar:** verde, esfera/orbe, som, glow, flash branco ou o símbolo do Xbox.

**Duração total:** ≤ 6,5 s, nunca alongada artificialmente. Qualquer wheel/touch/tecla acelera a abertura (×4).

**Etapas:**
1. **0–0,3 s:** cor base pura.
2. **0,3–3,0 s:**
   - poeira (milhares de partículas pequenas e opacas, sem halo) gira num vórtice vindo de z profundo em direção ao centro do palco 0;
   - 3 a 4 faixas finas e sólidas, no gradiente da marca, fosco e sem glow, varrem trajetórias helicoidais ao redor da câmera, com paralaxe;
   - a câmera avança devagar com leve rolagem (±3°) que se desfaz.
3. **2,4–4,4 s:**
   - a faixa principal desenha o símbolo (revelação ao longo de `SYMBOL_CENTERLINE`);
   - as outras faixas se desfazem em poeira, que pousa sobre o contorno e some.
4. **4,4–4,9 s:**
   - o símbolo fica plano, de frente, sem luz, com o gradiente oficial;
   - troca para o SVG (`data-logo="dom"`), alinhado ao pixel;
   - `lockup-reveal`: o wordmark entra.
5. **5,0–5,6 s:** pausa.
6. **5,6 s:** `intro-out`; o header e o título do hero entram.

**Carregamento:**
- A abertura começa assim que o chunk 3D estiver pronto (carrega em paralelo com fontes e página).
- Se não ficar pronto em 1,5 s: o CSS faz uma abertura curta (o símbolo SVG aparece com fade e o wordmark é revelado) e a UI entra. A cena assume depois, sem refazer a abertura.

**Movimento reduzido:** o lockup SVG aparece com fade de 400 ms, sem animação de wordmark; a UI entra em 800 ms; nada de vórtice.

---

## 8. Validação (G)

**Telas:**

| Desktop | Mobile |
|---|---|
| 1440×900 | 360×640 |
| 1280×720 | 375×667 |
| 1920×1080 | 390×844 |
| 1024×768 | 430×932 |

**Checagens:**
- Nenhum overflow horizontal: `document.documentElement.scrollWidth <= innerWidth` em todas as larguras.
- Bounding box projetado de cada objeto dentro da viewport e fora das caixas de texto (teste automatizado com Playwright).
- Abertura sem nenhuma UI sobreposta (quadros em 0,5 / 1,5 / 2,5 / 3,5 / 4,5 s).
- Troca WebGL→SVG sem salto: diferença de pixels na região do símbolo ≤ 2% no frame da troca.
- 6 temas: capturas de 4 seções por tema; contraste calculado de todos os pares de tokens (script node com relatório).
- Navegação e FAQ por teclado.
- Formulário: estados idle, erro e sucesso.
- `prefers-reduced-motion`.
- Fallback sem WebGL.
- Tempo de frame no scroll (mediana e p95).
- Dist de produção sem "Explorar temas" e sem os temas 02–06.
