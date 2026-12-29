import video from "./video.json";

/**
 * Passo a passo em vídeo (`/passo-a-passo` e a Central de Ajuda). O vídeo e os tempos dos capítulos
 * saem de `scripts/passo-a-passo/gravar.mjs`, que grava o sistema de verdade; o texto de cada
 * capítulo fica aqui, com os nomes exatos dos botões. Mudou um botão do fluxo? Grave de novo e
 * atualize o texto no mesmo commit (ver CLAUDE.md).
 */
export type WalkthroughChapter = { id: string; title: string; start: number; summary: string; steps: string[] };

export const walkthroughIntro = {
  title: "Passo a passo: do orçamento ao dinheiro no caixa",
  description:
    "Um serviço inteiro, nas telas de verdade do sistema: o cliente cadastrado, o orçamento aprovado pelo celular, a equipe na rua, os gastos e o recebimento. Os dados do vídeo são fictícios.",
};

export const CHAPTER_TEXTS: Record<string, { summary: string; steps: string[] }> = {
  cliente: {
    summary: "O cliente, o contato e o local do serviço ficam guardados para os próximos orçamentos.",
    steps: [
      "Em Clientes, toque em Novo cliente, digite o nome e toque em Salvar cliente.",
      "Em Contatos, toque em Adicionar e informe o nome e o celular: é para ele que o orçamento vai pelo WhatsApp.",
      "Em Locais de atendimento, toque em Adicionar e informe o endereço: ele aparece para o técnico na visita.",
    ],
  },
  orcamento: {
    summary: "Monte o orçamento com os itens do catálogo, o desconto e a forma de pagamento combinada.",
    steps: [
      "Em Orçamentos, toque em Novo orçamento, escolha o cliente e escreva o título do serviço.",
      "Em Adicionar do catálogo, escolha os itens: nome e preço já vêm prontos. Ajuste a quantidade.",
      "Se quiser, dê desconto e escolha as Condições de pagamento, como Entrada + parcelas.",
      "Confira o total e a margem (só você vê a margem) e toque em Salvar rascunho.",
    ],
  },
  envio: {
    summary: "O orçamento sai em PDF com o seu logo, ou pelo WhatsApp com o link para o cliente aprovar.",
    steps: [
      "No orçamento, Baixar PDF gera o arquivo com o logo da empresa.",
      "Enviar pelo WhatsApp abre a conversa com a mensagem pronta e o link de aprovação; você confirma o envio.",
      "O orçamento passa para Aguardando o cliente.",
    ],
  },
  aprovacao: {
    summary: "O cliente abre o link no celular, sem criar conta, e aprova assinando com o dedo.",
    steps: [
      "Ele vê os itens, o total e as condições de pagamento.",
      "Para aprovar, informa o nome, assina no quadro e toca em Aprovar orçamento.",
      "A aprovação e a assinatura aparecem na hora no orçamento.",
    ],
  },
  agenda: {
    summary: "Aprovado, o orçamento vira serviço. Agende a execução e escale a equipe sem choque de horário.",
    steps: [
      "No orçamento aprovado, toque em Agendar execução: cliente, local e orçamento já vêm preenchidos.",
      "Escolha a data, o início e o término.",
      "Em Quem vai, quem já tem visita no horário fica em vermelho, com o aviso Conflito de horário.",
      "Toque em Salvar visita: ela entra na agenda e no celular do técnico.",
    ],
  },
  execucao: {
    summary: "No celular, o técnico faz o checklist, tira as fotos e colhe a assinatura do cliente.",
    steps: [
      "Em Minhas visitas, ele abre a visita e toca em Cheguei.",
      "Marca o checklist e envia as fotos, com legenda.",
      "Preenche O que foi feito, o Início real e o Fim real.",
      "O cliente assina na tela, e ele toca em Concluir ordem de serviço. A ordem sai em PDF e não muda mais.",
    ],
  },
  gastos: {
    summary: "Cada gasto lançado no serviço entra no resultado dele, junto das horas da equipe.",
    steps: [
      "Em Serviços, cada serviço mostra o cobrado, os gastos até agora e o resultado.",
      "Toque em Lançar gasto, informe a descrição, a categoria, o valor, o fornecedor e a forma de pagamento.",
      "As horas da equipe e o imposto estimado entram sozinhos no custo.",
    ],
  },
  faturar: {
    summary: "Feche o serviço com o pagamento combinado e dê baixa quando o dinheiro entrar.",
    steps: [
      "Em Serviços, toque em Concluir e faturar: a forma de pagamento combinada já vem preenchida.",
      "A entrada conta como recebida e as parcelas ficam a receber, com o vencimento.",
      "Quando o dinheiro entrar, toque em Dar baixa.",
      "No Financeiro, veja o faturado, o que entrou e o que falta receber.",
    ],
  },
};

export const walkthroughVideo = { src: video.src, poster: video.poster, captions: video.captions, duration: video.duration };

export const walkthroughChapters: WalkthroughChapter[] = video.chapters.map((chapter) => ({
  ...chapter,
  summary: CHAPTER_TEXTS[chapter.id]?.summary ?? "",
  steps: CHAPTER_TEXTS[chapter.id]?.steps ?? [],
}));

/** 75 → "1:15". */
export function formatChapterTime(seconds: number): string {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** Capítulo em que o vídeo está, pelo tempo. */
export function chapterAt(chapters: { start: number }[], time: number): number {
  let current = 0;
  chapters.forEach((chapter, index) => {
    if (time >= chapter.start) current = index;
  });
  return current;
}
