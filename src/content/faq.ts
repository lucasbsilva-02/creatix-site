/**
 * FAQ (PLAN-v3 §4, seção 10). Fonte única: o acordeão do index.html e o JSON-LD (FAQPage) são
 * gerados daqui por `node --experimental-strip-types scripts/build-static.mjs`.
 */
export interface Faq {
  q: string;
  a: string;
}

export const FAQ: Faq[] = [
  {
    q: 'Que tipos de sistemas a Creatix desenvolve?',
    a: 'Sistemas web, painéis de gestão, portais, integrações entre sistemas, automações com inteligência artificial e produtos digitais. Se o seu caso não estiver nessa lista, vale conversar: o diagnóstico mostra se faz sentido.',
  },
  {
    q: 'A Creatix também cria sites e landing pages?',
    a: 'Sim. Desenvolvemos landing pages de campanha, sites institucionais e páginas com formulários integrados a e-mail e CRM.',
  },
  {
    q: 'Preciso entender de tecnologia para contratar?',
    a: 'Não. Você explica o problema com as suas palavras; traduzir isso em escopo, arquitetura e tecnologia é responsabilidade nossa.',
  },
  {
    q: 'Como funciona um projeto sob demanda?',
    a: 'Começa por um diagnóstico do problema. Depois, você recebe uma proposta com escopo, etapas, prazo e investimento. Com a proposta aprovada, o desenvolvimento acontece em etapas, com entregas para validação.',
  },
  {
    q: 'Quanto custa um projeto?',
    a: 'Depende do escopo: funcionalidades, integrações e perfis de uso. O valor é apresentado na proposta, antes do início do desenvolvimento.',
  },
  {
    q: 'Como funciona a parceria de desenvolvimento?',
    a: 'Você traz uma oportunidade de negócio e a Creatix participa da estruturação e do desenvolvimento do produto. Responsabilidades, participação e condições comerciais são definidas individualmente em cada parceria. Não é desenvolvimento gratuito nem oferta de investimento.',
  },
  {
    q: 'Como apresentar uma oportunidade de negócio?',
    a: 'Pelo formulário de contato, escolhendo a opção de parceria. Conte qual problema o produto resolve, para quem e em que estágio está a ideia.',
  },
];
