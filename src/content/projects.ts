/**
 * Projetos e produtos exibidos na seção "Ideias que ganham forma".
 *
 * Publique apenas projetos reais e autorizados. Enquanto a lista estiver vazia, a seção mostra
 * um estado preparado para receber conteúdo, sem casos, clientes ou métricas fictícios.
 *
 * Exemplo de item:
 * {
 *   name: 'Athena',
 *   kind: 'Produto próprio',
 *   stage: 'Em desenvolvimento',
 *   summary: 'Uma frase sobre o problema que resolve.',
 *   tags: ['IA', 'Plataforma web'],
 *   url: 'https://…', // opcional
 * }
 */
export interface Project {
  name: string;
  kind: string;
  stage: string;
  summary: string;
  tags: string[];
  url?: string;
}

export const PROJECTS: Project[] = [];
