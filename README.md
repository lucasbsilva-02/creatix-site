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
| `src/styles/main.css` | Layout, tipografia e mobile. A paleta 01 (produção) vive no bloco `@palette:01` |
| `src/theme/themes.css` | Paletas 02–06 (só o explorador importa) |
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

### Ferramentas de layout (só dev/preview)
`?stages` contorna os palcos da cena; `?noscene` não carrega o 3D (a página fica completa, com os palcos vazios).

## Antes de publicar
1. Preencha `CONTACT.email` (e, se houver, WhatsApp/Instagram/LinkedIn) em `src/config/site.ts`. Sem e-mail, o botão de envio fica desabilitado, para nunca simular um envio.
2. Adicione projetos reais em `src/content/projects.ts`.
3. Opcional: substitua o `mailto:` por um endpoint de formulário (Formspree, API própria etc.).

## Explorador de temas (uso interno)
Ferramenta privada para comparar as 6 paletas 60/30/10 do `docs/PLAN-v3.md` (01 Dark Dominant é a de produção). A logo mantém sempre o gradiente coral → magenta do manual.

- Ativado automaticamente em `npm run dev` (botão "Explorar temas" no canto inferior esquerdo, depois da abertura).
- Para um deploy de preview, defina `VITE_THEME_EXPLORER=true` **somente** no ambiente "Preview" da Vercel, com a Deployment Protection (Vercel Authentication) ligada nos previews.
- **Nunca** defina a variável em Produção. O build de produção não contém o explorador nem as paletas 02–06: a condição é substituída em tempo de build e `src/dev/themeExplorer.ts` (único a importar `themes.css` e `themes.ts`) nem é emitido. Verificação: `grep -r "Explorar temas\|Light Dominant\|Soft Gradient\|data-theme" dist/` deve retornar vazio.
- O tema escolhido fica apenas em `sessionStorage`. O relatório de contraste das 6 paletas está em `docs/palette-report.md`.
