import { faq } from "@/features/marketing/content";

/**
 * Textos que só a apresentação (`/apresentacao`) usa. Todo o resto vem de
 * `src/features/marketing/content.ts`, o mesmo arquivo da página inicial: mudou lá, muda aqui.
 * Só o que o sistema faz hoje (ver CLAUDE.md).
 */
export const presentationIntro = {
  hint: "Role a página ou use as setas para avançar",
};

export const presentationHeadings = {
  pains: "Se a sua empresa roda no WhatsApp e no caderno, você conhece isto",
  journey: "Um serviço, do começo ao fim",
  numbers: "Decida olhando os números da sua empresa",
  numbersNote: "Um exemplo do que você acompanha no dia a dia. Os valores são fictícios, não são resultado de clientes.",
  benefits: "O que o sistema faz",
  faq: "Perguntas que sempre aparecem",
  closing: "Tire sua empresa do caderno",
  closingDescription: "Veja o sistema funcionando e monte o primeiro orçamento da sua empresa.",
};

/**
 * Dúvidas mostradas na apresentação, pelo começo exato da pergunta em `faq`. O teste
 * `presentationContent.test.ts` falha se uma delas deixar de existir na página inicial.
 */
export const PRESENTATION_FAQ_QUESTIONS = [
  "Preciso instalar alguma coisa?",
  "Meu cliente precisa criar conta para aprovar o orçamento?",
  "O técnico consegue ver preços e o financeiro?",
  "Funciona sem internet?",
  "Emite nota fiscal?",
  "Dá para testar antes de assinar?",
];

export function presentationFaq() {
  return PRESENTATION_FAQ_QUESTIONS.flatMap((question) => faq.filter((item) => item.question === question));
}
