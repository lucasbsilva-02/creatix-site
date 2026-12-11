# REFERENCES v6: pesquisa visual e o que foi aplicado

Pesquisa feita em navegador real (Playwright/Chromium, 1440×900, `deviceScaleFactor` 1) em 9 sites, com capturas da
página inicial, de duas posições de rolagem e de exemplos internos. As capturas ficam em
`/tmp/claude-0/s/164995823113/scratchpad/v6-ref/` (folhas de contato `sheet1.png` a `sheet4.png`; antes/depois do
rodapé e dos cards em `before-sheet.png` e `after-sheet.png`). Nada foi copiado: nem código, nem assets, nem texto.
Nenhuma biblioteca foi instalada.

Legenda dos eixos: **Comp** composição, **Hier** hierarquia, **Int** interatividade, **Mov** movimento, **Leit**
leitura, **Org** organização do conteúdo.

## 01 HorizonX (horizonx.so): acessível

- **Exemplos vistos:** `/explore/maison-arc-gallery` (landing 3D de moda: corredor de museu com roupas penduradas como
  quadros), `/explore/liquid-glass` (kit de vidro translúcido com widget de agenda e barra de assistente),
  `/tools/plasma-orb` (esfera de plasma WebGL com painel lateral de parâmetros: energia, brilho, cor, "reage ao
  ponteiro" ligado/desligado), `/pricing`.
- **Comp:** página de detalhe com um bloco claro e arredondado (título, uma frase, ação) e, logo abaixo, a pré-visualização em
  largura total; o objeto é o herói e a interface fica quieta em volta. **Hier:** título grande, uma linha de apoio,
  uma só ação primária. **Int:** painel de parâmetros ao vivo ao lado do objeto (arrastar, pausar, reagir ao ponteiro).
  **Mov:** o objeto 3D carrega o movimento; a interface não anima. **Org:** biblioteca, depois detalhe, depois download.
- **Aplicável:** a ideia de "objeto como herói e interface calada" já é o princípio da Creatix; o parâmetro "reage ao
  ponteiro" confirma que a reação ao hover deve ser uma propriedade explícita do objeto, não um efeito global. **Não
  aplicável:** estética clara/branca, painéis de configuração, preços.
- **Licença:** o FAQ de `/pricing` diz "HorizonX products include a commercial license at no extra cost" (uso pessoal,
  de cliente e comercial; pacotes open source mantêm a licença do autor; o acesso exige assinatura). Fora de assinatura:
  **não verificado — não usar assets**. Nenhum asset usado.

## 02 Inspora (inspora.design): parcialmente acessível

- **Exemplos vistos:** mural de posts na página inicial (agente com notas, "Lift to pay", "Hold to delete project",
  ícones, painel de agentes). As páginas internas (`/posts/...`, `/websites`, `/info`) responderam **429** à automação;
  registrado, sem tentativa de contornar.
- **Comp:** mural em colunas de alturas livres, fundo neutro, cada peça é uma "janela" escura ou clara. **Hier:** nada
  compete com a peça; só categoria (filtros em linha) e autor. **Int:** filtro por categoria (Web, Branding, Produto,
  Motion, 3D). **Org:** categoria como único eixo de navegação.
- **Aplicável:** filtros mínimos em linha como modelo de navegação enxuta; cantos pequenos e consistentes. **Não
  aplicável:** mural, conteúdo de terceiros, o anúncio patrocinado em rosa.
- **Licença:** curadoria de trabalhos de terceiros. Termos **não verificados — não usar assets**.

## 03 Affect UI (affectui.com): acessível

- **Exemplos vistos:** `/components/belief-trail`, `/components/agent-consensus` (pré-visualização ao vivo com abas
  Preview/Code e opções de estilo), home ("UI for AI agents": título de uma linha, subtítulo, dois botões).
- **Comp:** home centrada e muito arejada; detalhe com barra lateral e canvas de preview. **Hier:** botão primário
  escuro cheio e secundário claro de mesmo tamanho: a diferença de peso é a hierarquia. **Int:** estados de
  foco/hover discretos; os componentes mostram sempre estados (carregando, em execução, concluído). **Mov:** linhas que
  se movem e se acomodam ao mudar de voto, sem bounce. **Org:** nome do componente, uma frase, preview.
- **Aplicável:** par de botões primário/secundário com a mesma altura e pesos diferentes (já é o caso na Creatix);
  mostrar estado em vez de explicá-lo. **Não aplicável:** UI de agentes, tema claro, logos de clientes (a Creatix não
  tem clientes publicáveis).
- **Licença:** `/license` (lida): itens Pro podem ser usados em projetos pessoais, comerciais e de clientes, "the only
  thing you can't do is pass on the Pro source itself". Exige licença Pro. **Nenhum asset ou código usado.**

## 04 Bencho (bencho.dev): acessível, foco em hover de objeto e partículas

- **Exemplos vistos:** `/blocks/slingshot` (objeto circular arrastável com parâmetros `Power`, `Bounce`, `Volume`),
  `/blocks/heat-word` (pontos que ficam "quentes" e se fundem como gotas conforme o cursor passa; parâmetros `Shape`,
  `Heat`, `Area`, `Softness`), `/blocks/card-swap` (pilha de cartões que troca a ordem), `/blocks/eye-tracker` (olhos
  que seguem o cursor; `Follow`, `Bounce`, `Size`). Todos têm o mesmo painel: Preview/Code, parâmetros nomeados, play.
- **Comp:** palco neutro com um único objeto no centro. **Hier:** o objeto é a única coisa com contraste. **Int:**
  o aprendizado central para a Creatix: cada micro-interação expõe poucos parâmetros físicos nomeados (alcance do
  campo `Area`, intensidade `Heat`, maciez `Softness`, retorno elástico `Bounce`). Ou seja, hover de partículas é um
  campo com raio, falloff suave e retorno amortecido, não um liga/desliga. **Mov:** retorno com mola curta; o efeito
  começa no ponto do cursor e se propaga com atraso por elemento. **Leit:** o efeito acontece sobre o objeto inteiro,
  nunca sobre uma peça isolada.
- **Aplicável (para a trilha S/L, objetos 3D):** hover como campo de influência com raio e queda suave, aplicado ao
  objeto inteiro; retorno amortecido (mola curta, sem oscilar mais de uma vez); intensidade proporcional à distância.
  Para a UI (esta trilha): estados `press` curtos e retorno com a mesma curva. **Não aplicável:** painel de
  parâmetros, áudio/sons, os blocos em si.
- **Licença:** `/licence` (lida): blocos gratuitos são **MIT** (uso comercial, sem atribuição; mantém o aviso de
  copyright em cópias substanciais); blocos Pro podem ser usados em trabalho de cliente, mas não repassados "as
  themselves" nem em kits/bibliotecas/templates. **Nenhum bloco copiado; só o princípio de interação.**

## 05 60fps (60fps.design): acessível, sem login para ver as páginas públicas

- **Exemplos vistos:** `/shots/plasma-button-color-error-animation` (botão que vira gradiente fluido vermelho/laranja
  ao errar, movimento "lento e orgânico"), `/shots/threads-custom-reactions-preview-animation`, sheet de teclado
  numérico (Cash App) e transições de bottom sheet; `/motion` (catálogo de padrões). Cada tomada vem com descrição
  textual do movimento.
- **Comp:** grade de telas de celular sobre fundo neutro, o app é a imagem. **Hier:** nome do app + nome da
  interação. **Mov:** o site descreve movimento qualitativamente (lento, orgânico, imediato); os números abaixo são a leitura da Creatix, não valores publicados pelo site: durações curtas para resposta ao toque (~100–150 ms), 200–300 ms para
  mudança de estado, 400–600 ms só para entrada de elementos grandes; curvas com saída suave (desaceleração) e nunca
  `linear`; erro e confirmação usam o mesmo ritmo, só muda a cor. **Int:** o estado pressionado é imediato e
  levemente menor (`scale` ~0,97–0,98), o retorno é mais lento que a ida.
- **Aplicável:** tokens de duração/curva (ver "Aplicado"), estado `:active` com escala 0,98, retorno mais lento do que
  a ida. **Não aplicável:** moldura de iPhone, conteúdo dos apps, o gradiente plasma do botão (seria um brilho
  decorativo).
- **Licença:** `/terms` (lida): uso permitido "for your own work… and to build your own products with"; **proíbe**
  baixar/copiar a biblioteca em massa, revender ou montar biblioteca própria com o conteúdo. Vídeos e textos são dos
  apps/autor: **não usar assets**. Só o princípio foi usado.

## 06 Board UI (boardui.com): acessível

- **Exemplos vistos:** `/components` (Fundamentos: Cor, Tipografia; abaixo, Generative UI), `/templates/marketing`
  (dashboard com cards de KPI, funil, gráfico de rosca e de barras), home com "React Design System".
- **Comp:** cards de mesma altura em grade, raio pequeno e consistente, bordas finas. **Hier:** número grande, rótulo
  pequeno, delta em cor. **Int:** os componentes mostram todos os estados lado a lado (default, hover, focus,
  selected, disabled), e o foco é um anel visível de 2 px com offset. **Leit:** tokens de tipo com uma escala curta
  (Display, Title, Headline, Body, Mono). **Org:** fundação (cor, tipo) antes de componentes antes de templates.
- **Aplicável:** foco sempre visível com offset; hover só em dispositivos com cursor; card em foco recebe o mesmo
  tratamento do card em hover; escala tipográfica curta. **Não aplicável:** paleta azul, gráficos, dashboards.
- **Licença:** `/license` (lida): fonte gratuita sob **MIT**; versões pagas permitem trabalho de cliente mas proíbem
  redistribuir o código ou vender templates. **Nenhum código usado.**

## 07 Land-book (land-book.com): bloqueado

- **Resultado:** HTTP **403** ("Just a moment..."), desafio de bot do Cloudflare. Não tentei contornar. Sem capturas
  úteis; sem conclusões novas além do que a v4 já registrou sobre alternância de fundos e títulos grandes. Licença:
  **não verificado — não usar assets**.

## 08 Saaspo (saaspo.com): bloqueado

- **Resultado:** HTTP **429** ("Vercel Security Checkpoint"). Não tentei contornar. Sem conclusões. Licença: **não
  verificado — não usar assets**.

## 09 footer.design: acessível, a referência mais útil para esta etapa

- **Exemplos vistos:** galeria geral e filtros `Typographic`, `Grid`, `Dark`, `Large Type`. Rodapés concretos:
  **Baseten** (wordmark enorme cortado nas bordas sobre preto), **TerraFirma** (logo grande centrado sobre foto
  escura), **Nothin'** (palavra gigante na base, links pequenos em colunas acima), **Aperios Design** (tipografia
  gigante cortada na margem), **Heron AI** (grade de colunas de links sobre um logotipo em contorno), **Lantern**
  (azul chapado com logo colossal), **Tactile UI** e **Scootch** (grade densa de links em tipo pequeno).
- **Comp:** o padrão dominante é "logo/nome em escala enorme + colunas de links em tipo pequeno + linha de base com
  direitos". **Hier:** só dois tamanhos, o gigante e o pequeno. **Int:** links com sublinhado que cresce no hover.
  **Mov:** quase nenhum; o impacto vem da escala. **Leit:** links curtos em colunas de 3 a 5 itens. **Org:** marca,
  navegação, contato, base.
- **Aplicável:** rodapé escuro em grade de 3 colunas com o logo oficial plano em escala grande, navegação em tipo
  médio, canais de contato quando existirem e uma linha de base. **Não aplicável:** wordmark cortado nas bordas (o
  logo oficial não pode ser recortado nem recolorido), cores berrantes, ilustrações.
- **Licença:** `/info`: projeto de curadoria de terceiros, sem termos de reuso. **Não verificado — não usar assets.**

## Aplicado na Creatix (priorizado)

1. **Rodapé tipográfico em grade (footer.design, Board UI):** fundo `--c-surface-deep` (ameixa escuro, nem preto puro
   nem branco), logo oficial plano **inalterado**, só maior (180–340 px); três colunas (marca, navegação, canais) que
   viram marca em linha própria e duas colunas no celular (390 px); navegação reaproveita as âncoras já existentes
   (nenhum texto novo além de "Voltar ao topo"); canais de contato continuam preenchidos pelo código existente e a
   coluna some se não houver canais (nada inventado). O lockup `data-stage="11"` do fechamento não foi tocado.
2. **Tokens de movimento (60fps, Board UI):** `--ease-out`, `--ease-in-out`, `--ease-press` e `--dur-press` 110 ms,
   `--dur-fast` 180 ms, `--dur-base` 260 ms, `--dur-slow` 480 ms; aplicados às transições existentes de menu, setas,
   passos do processo, citação e links (substituindo `0.2s/0.25s/0.3s` soltos). Transições de intro/hero e a revelação
   de seções ficaram como estavam (pertencem a outras trilhas).
3. **Botões:** hover só com cursor fino (brilho +7%, sobe 1 px; o fantasma ganha borda de acento), `:active` com
   `scale(0.98)` e retorno mais lento, `:focus-visible` com anel de 2 px e offset, sem flash de toque no celular.
4. **Cards (`.dcard`):** hover/foco com filete de acento que cresce da esquerda, borda de acento e elevação de 2 px
   (só com cursor); foco por teclado recebe o filete e a borda sem movimento.
5. **Links do rodapé:** sublinhado de 1 px em gradiente que cresce da esquerda, o mesmo gesto do menu do cabeçalho.
6. **`prefers-reduced-motion`:** transições de botões, cards e links do rodapé reduzidas a ~0 e sem deslocamento.

Não feito: aplicação do campo de influência de hover (Bencho) aos objetos 3D (pertence às trilhas S/L; fica como
princípio registrado acima), Land-book e Saaspo (bloqueados), páginas internas do Inspora (429).
