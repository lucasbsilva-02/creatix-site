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
| `src/three/scrollState.ts` | Scroll → estado narrativo contínuo (0–10), poses e parâmetros por estado |
| `src/three/Experience.ts` | Renderer, intro da faixa, qualidade adaptativa, pausa em aba oculta |
| `src/main.ts` | UI: navegação, progresso, etapas, CTAs, formulário, carregamento do 3D |
| `src/config/site.ts` | **Canais de contato (preencher antes de publicar)** |
| `src/content/projects.ts` | **Projetos reais a exibir (vazio por padrão)** |

## Antes de publicar
1. Preencha `CONTACT.email` (e, se houver, WhatsApp/Instagram/LinkedIn) em `src/config/site.ts`. Sem e-mail, o botão de envio fica desabilitado, para nunca simular um envio.
2. Adicione projetos reais em `src/content/projects.ts` (ex.: Athena, com estágio real).
3. Opcional: substitua o `mailto:` por um endpoint de formulário (Formspree, API própria etc.).
