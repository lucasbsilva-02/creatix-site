# Creatix: landing page

Landing page imersiva da Creatix. A logo é reconstruída como geometria 3D real e conduz toda a navegação: uma faixa atravessa a tela e se torna o símbolo, ganha volume, se fragmenta em partículas que formam cada área de atuação e se recompõe no encerramento.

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
| `src/three/logoPath.ts` | Linha central do símbolo, reconstruída do manual de marca (IoU 0,956 com a máscara original) |
| `src/three/ribbon.ts` | Malha de fita com seção retangular + shader (desenho, dissolução, iluminação) |
| `src/three/formations.ts` | Amostragem de partículas na superfície da logo e as 9 formações |
| `src/three/particles.ts` | Partículas na GPU: formações numa textura float, interpolação no vertex shader |
| `src/three/scrollState.ts` | Scroll → estado narrativo contínuo (0–10), poses (x, y, z, rotação, escala) e parâmetros por estado |
| `src/three/lighting.ts` | Modelo de luz (principal, contorno, preenchimento) compartilhado por logo e partículas; cena padrão (tema 01) |
| `src/three/Experience.ts` | Renderer, intro da faixa, qualidade adaptativa, pausa em aba oculta |
| `src/main.ts` | UI: intro, navegação, etapas, CTAs, formulário, carregamento do 3D |
| `src/config/site.ts` | **Canais de contato (preencher antes de publicar)** |
| `src/content/projects.ts` | **Projetos reais a exibir (vazio por padrão)** |

## Antes de publicar
1. Preencha `CONTACT.email` (e, se houver, WhatsApp/Instagram/LinkedIn) em `src/config/site.ts`. Sem e-mail, o botão de envio fica desabilitado, para nunca simular um envio.
2. Adicione projetos reais em `src/content/projects.ts` (ex.: Athena, com estágio real).
3. Opcional: substitua o `mailto:` por um endpoint de formulário (Formspree, API própria etc.).

## Explorador de temas (uso interno)
Ferramenta privada para comparar 4 paletas (01 Creatix Original, 02 Obsidiana, 03 Deep Plum, 04 Light Contrast). A logo mantém sempre o gradiente coral → magenta.

- Ativado automaticamente em `npm run dev` (botão "Explorar temas" no canto inferior esquerdo, depois da intro).
- Para um deploy de preview, defina `VITE_THEME_EXPLORER=true` **somente** no ambiente "Preview" da Vercel, com a Deployment Protection (Vercel Authentication) ligada nos previews, para que só membros autenticados do time abram a página.
- **Nunca** defina a variável em Produção. O build de produção não contém o explorador nem as paletas alternativas: a condição é substituída em tempo de build e o módulo `src/dev/themeExplorer.ts` (que é o único a importar `src/theme/themes.ts`) nem é emitido. Verificação: `grep -r "Explorar temas\|Obsidiana\|Deep Plum" dist/` deve retornar vazio.
- O tema escolhido fica apenas em `sessionStorage`.
