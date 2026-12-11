# Creatix: landing page

Landing page imersiva da Creatix. O símbolo oficial conduz a navegação: a abertura o desenha, ele ganha volume, vira poeira que forma cada área de atuação e se recompõe no encerramento. Sem WebGL, a página é completa com o lockup SVG oficial.

## Stack
- **Vite + TypeScript** (sem framework de UI)
- **Three.js** (carregado sob demanda, depois da primeira pintura)
- **@fontsource** Poppins / Inter (self-hosted, subset latin)
- **Vitest** para a lógica de geometria e de scroll

## Comandos
```bash
npm install
npm run dev       # desenvolvimento
npm test          # testes unitários
npm run build     # typecheck + build de produção em dist/
npm run preview   # serve o build
```

## Estrutura
| Arquivo | Função |
|---|---|
| `index.html` | 12 seções (`data-state` 0–11), palcos `[data-stage]`, lockups SVG oficiais e FAQ. Os trechos entre `<!--@lockup …-->`, `<!--@faq-->` e `<!--@jsonld-->` são **gerados** (ver abaixo) |
| `src/styles/main.css` | Camadas, superfícies (`data-ground`), cards, zonas de transição, desktop e mobile. A paleta 01 (produção) vive no bloco `@palette:01` |
| `src/theme/themes.css` | Paletas 02–10 (só o explorador importa) |
| `src/main.ts` | Navegação, etapa ativa do processo, menu mobile (folha cheia), formulário, projetos |
| `src/content/faq.ts` | Texto do FAQ (fonte única do acordeão e do JSON-LD) |
| `src/content/projects.ts` | **Projetos reais a exibir (vazio por padrão)** |
| `src/config/site.ts` | **Canais de contato (preencher antes de publicar)** |
| `src/brand/logo.ts` | Vetor oficial da marca (não editar à mão) |
| `src/three/**`, `src/sceneBridge.ts` | Cena 3D (outra trilha) |

### Scripts de apoio
```bash
# regrava lockups, FAQ e JSON-LD no index.html a partir de src/brand/logo.ts e src/content/faq.ts
node --experimental-strip-types scripts/build-static.mjs

# deriva as paletas em OKLCH, regrava main.css (@palette:01), themes.css, themes.ts e docs/palette-report.md
node scripts/palette-check.mjs --write
node scripts/palette-check.mjs          # só o resumo de contraste (sai com erro se algum par ficar abaixo da meta)
```

### Camadas, superfícies e distância de scroll (PLAN-v4 §5)
- `html` carrega a cor base; o canvas `#scene` fica em `z-index: 0`; o fundo de cada seção é um `::before` em `z-index: -1` (abaixo do canvas) e o conteúdo (`.scene > *`) em `z-index: 1`. O cabeçalho (50) e o explorador (90) ficam acima de tudo.
- Cada `section` declara seu chão em `data-ground`: `base`, `s2`, `deep`, `band` (30%) ou `contrast`. O cabeçalho assume o chão que está sob ele. Tokens novos: `--c-surface-2`, `--c-surface-deep`, `--c-card*`, `--c-band-accent`, `--c-contrast-*` (todos gerados por `scripts/palette-check.mjs`).
- A classe `.zone` cria o vão de transição (`--zone`: 66svh no desktop, 45svh no mobile; `.zone--sm`: 40/30svh) por margem, então a altura da seção continua sendo ~100svh para o `measureAnchors`; o chão da seção se estende até o meio do vão.

### Ferramentas de layout (só dev/preview)
`?stages` contorna os palcos da cena; `?noscene` não carrega o 3D (a página fica completa, com os palcos vazios).

## Antes de publicar
1. Preencha `CONTACT.email` (e, se houver, WhatsApp/Instagram/LinkedIn) em `src/config/site.ts`. Sem e-mail, o botão de envio fica desabilitado, para nunca simular um envio.
2. Adicione projetos reais em `src/content/projects.ts`.
3. Opcional: substitua o `mailto:` por um endpoint de formulário (Formspree, API própria etc.).

## Explorador de temas (uso interno)
Ferramenta privada para comparar as 10 paletas 60/30/10 (01–06 em `docs/PLAN-v3.md`, 07–10 em `docs/PLAN-v4.md`; 01 Dark Dominant é a de produção). A logo mantém sempre o gradiente coral → magenta do manual.

- Ativado automaticamente em `npm run dev` (botão "Explorar temas" no canto inferior esquerdo, depois da abertura).
- Para um deploy de preview, defina `VITE_THEME_EXPLORER=true` **somente** no ambiente "Preview" da Vercel, com a Deployment Protection (Vercel Authentication) ligada nos previews.
- **Nunca** defina a variável em Produção. O build de produção não contém o explorador nem as paletas 02–10: a condição é substituída em tempo de build e `src/dev/themeExplorer.ts` (único a importar `themes.css` e `themes.ts`) nem é emitido. Verificação: `grep -rE "Explorar temas|Light Dominant|Midnight Berry|data-theme" dist/` deve retornar vazio.
- O tema escolhido fica apenas em `sessionStorage`. O relatório de contraste das 10 paletas está em `docs/palette-report.md`.
