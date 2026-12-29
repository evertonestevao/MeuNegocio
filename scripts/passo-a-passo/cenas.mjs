// As cenas do passo a passo, na ordem do trabalho. Cada cena grava num contexto próprio. Os
// rótulos são os botões de verdade: se um mudar, a gravação para com erro, em vez de gravar errado.
import path from "node:path";
import { expect } from "playwright/test";
import { Recorder } from "./gravador.mjs";

// Gravado em 2560x1440: a câmera da montagem aproxima sem perder a nitidez.
export const DESKTOP = { width: 1280, height: 720, scale: 2 };
export const PHONE = { width: 390, height: 844, scale: 2, touch: true };

const CLIENT = "Clínica Sorriso Vivo";
const TITLE = "Instalação de 3 splits 12.000 BTUs";

/** Capítulos: o id liga o vídeo aos textos da página (src/features/walkthrough/content.ts). */
export const CHAPTERS = [
  { id: "cliente", title: "Cadastre o cliente" },
  { id: "orcamento", title: "Monte o orçamento" },
  { id: "envio", title: "Envie pelo WhatsApp" },
  { id: "aprovacao", title: "O cliente aprova pelo celular" },
  { id: "agenda", title: "Agende a equipe" },
  { id: "execucao", title: "O técnico faz o serviço pelo celular" },
  { id: "gastos", title: "Lance os gastos e veja quanto sobrou" },
  { id: "faturar", title: "Feche, fature e receba" },
];

export function scenes({ browser, baseURL, ownerState, technicianState, workDir, photo }) {
  const state = {};
  const open = (name, device, storageState) =>
    Recorder.open(browser, { name, dir: path.join(workDir, name), ...device }, { baseURL, storageState });

  return [
    async function cliente() {
      const rec = await open("cliente", DESKTOP, ownerState);
      const page = rec.page;
      await page.goto("/dashboard/clients");
      await rec.start();
      rec.caption("Em Clientes, toque em Novo cliente");
      await rec.click(page.getByRole("button", { name: "Novo cliente" }));
      rec.caption("Digite o nome do cliente e salve");
      await rec.type(page.getByLabel("Nome", { exact: true }), CLIENT);
      await rec.click(page.getByRole("button", { name: "Salvar cliente" }));
      await expect(page).toHaveURL(/\/dashboard\/clients\/[0-9a-f-]{36}/);
      rec.caption("Adicione o contato: é para o celular dele que o orçamento vai pelo WhatsApp");
      await rec.hold(0.8);
      await rec.click(page.getByRole("button", { name: "Adicionar" }).nth(0));
      const contact = page.getByRole("dialog");
      await rec.type(contact.getByLabel("Nome", { exact: true }), "Renata Moura");
      await rec.type(contact.getByLabel("Função"), "Gerente");
      await rec.type(contact.getByLabel("Telefone"), "14998123344");
      await rec.click(contact.getByRole("button", { name: /^Salvar/ }));
      await expect(contact).toBeHidden();
      rec.caption("Cadastre o local do serviço: o endereço vai para o técnico");
      await rec.hold(0.8);
      await rec.click(page.getByRole("button", { name: "Adicionar" }).nth(1));
      await rec.type(page.getByLabel("Nome do local"), "Unidade Centro");
      await rec.type(page.getByLabel("Endereço completo"), "Av. Getúlio Vargas, 1200 — Bauru/SP", { delay: 30 });
      await rec.click(page.getByRole("button", { name: "Salvar local" }));
      await expect(page.getByRole("dialog")).toBeHidden();
      await rec.hold(1.4);
      return rec.stop();
    },

    async function orcamento() {
      const rec = await open("orcamento", DESKTOP, ownerState);
      const page = rec.page;
      await page.goto("/dashboard/quotes");
      await rec.start();
      rec.caption("Em Orçamentos, toque em Novo orçamento");
      await rec.click(page.getByRole("link", { name: "Novo orçamento" }).or(page.getByRole("button", { name: "Novo orçamento" })).first());
      await expect(page).toHaveURL(/\/dashboard\/quotes\/new/);
      rec.caption("Escolha o cliente e dê um título ao serviço");
      await rec.type(page.getByLabel("Cliente", { exact: true }), "Clínica");
      await rec.click(page.getByRole("option", { name: CLIENT }));
      await rec.type(page.getByLabel("Título do serviço"), TITLE, { delay: 35 });
      rec.caption("Adicione os itens do catálogo: nome e preço já vêm prontos");
      const picker = page.getByLabel("Adicionar do catálogo");
      const valueOf = async (text) => (await picker.locator("option", { hasText: text }).getAttribute("value")) ?? "";
      await rec.choose(picker, await valueOf("Instalação de split"));
      await rec.type(page.getByLabel(/^Quantidade/).nth(0), "3");
      await rec.choose(picker, await valueOf("Kit de instalação"));
      await rec.type(page.getByLabel(/^Quantidade/).nth(1), "3");
      rec.caption("Se quiser, dê um desconto e combine a forma de pagamento");
      await rec.type(page.getByLabel("Desconto"), "90,00");
      await rec.choose(page.getByLabel("Condições de pagamento"), "entry");
      await rec.type(page.getByLabel("Entrada (R$)"), "1.000,00");
      await rec.type(page.getByLabel("Restante em quantas vezes"), "2");
      await rec.choose(page.getByLabel("Forma do restante"), "boleto");
      rec.caption("O total e a margem aparecem na hora. A margem, o cliente não vê");
      await rec.point(page.getByText("R$ 3.000,00").first());
      await rec.hold(2.2);
      rec.caption("Salve o rascunho");
      await rec.click(page.getByRole("button", { name: "Salvar rascunho" }));
      await expect(page).toHaveURL(/\/dashboard\/quotes\/[0-9a-f-]{36}/);
      state.quoteUrl = new URL(page.url()).pathname;
      await rec.hold(1.6);
      return rec.stop();
    },

    async function envio() {
      const rec = await open("envio", DESKTOP, ownerState);
      const page = rec.page;
      // O WhatsApp de verdade não abre na gravação: a conversa nova é fechada na hora.
      await rec.context.route(/https:\/\/(wa\.me|api\.whatsapp\.com|web\.whatsapp\.com)\//, (route) => route.abort());
      rec.context.on("page", (popup) => popup.close().catch(() => {}));
      await page.goto(state.quoteUrl);
      await rec.start();
      rec.caption("O orçamento já sai em PDF, com o logo da sua empresa");
      await rec.point(page.getByRole("button", { name: "Baixar PDF" }));
      await rec.hold(1.6);
      rec.caption("Enviar pelo WhatsApp abre a conversa com a mensagem e o link de aprovação");
      await rec.click(page.getByRole("link", { name: "Enviar pelo WhatsApp" }).or(page.getByRole("button", { name: "Enviar pelo WhatsApp" })).first());
      await page.waitForTimeout(1500);
      await page.reload();
      rec.caption("Pronto: agora é só esperar o cliente");
      await expect(page.getByText("Aguardando o cliente")).toBeVisible();
      await rec.point(page.getByText("Aguardando o cliente"));
      await rec.hold(2);
      state.publicLink = await page.getByRole("link", { name: "Ver como o cliente" }).getAttribute("href");
      return rec.stop();
    },

    async function aprovacao() {
      const rec = await open("aprovacao", PHONE);
      const page = rec.page;
      await page.goto(new URL(state.publicLink).pathname);
      await rec.start();
      rec.caption("O cliente abre o link no celular, sem criar conta");
      await rec.hold(2);
      rec.caption("Ele vê os itens, o total e como vai pagar");
      await rec.scrollBy(420);
      await rec.hold(1);
      await rec.scrollBy(420);
      await rec.hold(1);
      rec.caption("Para aprovar, informa o nome e assina com o dedo");
      await rec.type(page.getByLabel("Seu nome"), "Renata Moura");
      await rec.sign(page.getByLabel("Sua assinatura"));
      await rec.click(page.getByRole("button", { name: "Aprovar orçamento" }));
      await expect(page.getByRole("heading", { name: "Orçamento aprovado" })).toBeVisible();
      rec.caption("Aprovado! A resposta e a assinatura chegam na hora para você");
      await rec.reveal(page.getByRole("heading", { name: "Orçamento aprovado" }));
      await rec.hold(2.4);
      return rec.stop();
    },

    async function agenda() {
      const rec = await open("agenda", DESKTOP, ownerState);
      const page = rec.page;
      await page.goto(state.quoteUrl);
      await rec.start();
      rec.caption("Aprovado, o orçamento vira serviço. Toque em Agendar execução");
      await rec.click(page.getByRole("link", { name: "Agendar execução" }).or(page.getByRole("button", { name: "Agendar execução" })).first());
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      rec.caption("Cliente, local e orçamento já vêm preenchidos. Escolha o dia e o horário");
      await rec.set(dialog.getByLabel("Início"), "14:00");
      await rec.set(dialog.getByLabel("Término"), "16:00");
      rec.caption("Escolha quem vai. Quem já tem visita no horário fica em vermelho");
      await rec.click(dialog.getByText("Diego Souza", { exact: true }));
      await expect(dialog.getByText("Conflito de horário")).toBeVisible();
      await rec.point(dialog.getByText("Conflito de horário"));
      await rec.hold(2.2);
      rec.caption("Então vai o Carlos, que está livre");
      await rec.click(dialog.getByText("Diego Souza", { exact: true }));
      await rec.click(dialog.getByText("Carlos Silva", { exact: true }));
      await rec.click(dialog.getByRole("button", { name: "Salvar visita" }));
      await expect(dialog).toBeHidden();
      rec.caption("A visita entra na agenda da equipe e no celular do técnico");
      await rec.hold(2.4);
      return rec.stop();
    },

    async function execucao() {
      const rec = await open("execucao", PHONE, technicianState);
      const page = rec.page;
      await page.goto("/dashboard/my-visits");
      await rec.start();
      rec.caption("No celular, o técnico vê só as visitas dele");
      await rec.hold(1.4);
      await rec.click(page.getByRole("link", { name: new RegExp(CLIENT) }).first());
      rec.caption("Endereço, contato e equipe na mão. Ao chegar, toca em Cheguei");
      await rec.hold(1);
      await rec.click(page.getByRole("button", { name: /Cheguei/ }));
      rec.caption("Marca o checklist conforme o trabalho anda");
      const boxes = page.getByRole("checkbox");
      await expect(boxes.first()).toBeVisible();
      const total = await boxes.count();
      for (let index = 0; index < Math.min(total, 5); index++) await rec.click(boxes.nth(index), { pause: 200 });
      rec.caption("Tira as fotos, com legenda");
      await rec.type(page.getByLabel("Legenda da próxima foto (opcional)"), "Splits instalados na recepção", { delay: 30 });
      await rec.point(page.locator("#photo-file").locator("xpath=..").first());
      await page.locator("#photo-file").setInputFiles(photo);
      await expect(page.getByText("Splits instalados na recepção", { exact: true })).toBeVisible();
      await rec.reveal(page.getByText("Splits instalados na recepção", { exact: true }));
      await rec.hold(1.4);
      rec.caption("Conta o que foi feito e o horário real");
      await rec.type(page.getByLabel("O que foi feito"), "Instalados 3 splits de 12.000 BTUs, testados e funcionando.", { delay: 25 });
      await rec.set(page.getByLabel("Início real"), "14:00");
      await rec.set(page.getByLabel("Fim real"), "16:00");
      rec.caption("E o cliente assina na tela");
      await rec.type(page.getByLabel("Nome de quem assinou"), "Renata Moura");
      await rec.sign(page.getByLabel("Assinatura do cliente"));
      await rec.click(page.getByRole("button", { name: "Concluir ordem de serviço" }));
      await expect(page.getByRole("button", { name: "Baixar PDF" })).toBeVisible();
      rec.caption("Concluída: a ordem fica assinada, em PDF, e o escritório já vê");
      await rec.reveal(page.getByRole("button", { name: "Baixar PDF" }));
      await rec.hold(2.4);
      return rec.stop();
    },

    async function gastos() {
      const rec = await open("gastos", DESKTOP, ownerState);
      const page = rec.page;
      await page.goto("/dashboard/services");
      await rec.start();
      rec.caption("Em Serviços, cada trabalho aprovado mostra o cobrado, os custos e o que sobra");
      await rec.point(page.getByText(new RegExp(TITLE)).first());
      await rec.hold(1.8);
      rec.caption("Comprou o material do serviço? Lance o gasto nele");
      await rec.click(page.getByRole("button", { name: "Lançar gasto" }).first());
      const dialog = page.getByRole("dialog");
      await rec.type(dialog.getByLabel("Descrição"), "Tubulação de cobre, suportes e cabos");
      await rec.choose(dialog.getByLabel("Categoria"), { label: "Material" });
      await rec.type(dialog.getByRole("textbox", { name: "Valor total" }), "630,00");
      await rec.type(dialog.getByLabel("Fornecedor"), "Casa do Eletricista");
      await rec.choose(dialog.getByLabel("Forma de pagamento"), "pix");
      await rec.click(dialog.getByRole("button", { name: "Salvar gasto" }));
      await expect(dialog).toBeHidden();
      rec.caption("O resultado se atualiza: as horas da equipe e o imposto entram sozinhos");
      await page.waitForTimeout(800);
      await rec.point(page.getByText(new RegExp(TITLE)).first());
      await rec.hold(2.6);
      return rec.stop();
    },

    async function faturar() {
      const rec = await open("faturar", DESKTOP, ownerState);
      const page = rec.page;
      await page.goto("/dashboard/services");
      await rec.start();
      rec.caption("Serviço feito? Toque em Concluir e faturar");
      await rec.click(page.getByRole("button", { name: "Concluir e faturar" }).first());
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      rec.caption("A forma de pagamento combinada já vem preenchida");
      await rec.point(dialog.getByLabel("Entrada (R$)"));
      await rec.hold(1.8);
      await rec.click(dialog.getByRole("button", { name: /Fechar e faturar|Concluir e faturar/ }).last());
      await expect(dialog).toBeHidden();
      await page.goto(state.quoteUrl);
      const receipts = page.locator("[data-slot=card]").filter({ has: page.getByText("Recebimentos", { exact: true }) });
      rec.caption("A entrada já conta como recebida; as parcelas ficam a receber");
      await rec.reveal(receipts);
      await rec.hold(1.8);
      rec.caption("Quando o dinheiro entrar, é só dar baixa");
      await rec.click(receipts.getByRole("button", { name: "Dar baixa" }).first());
      await expect(receipts.getByText(/^Recebida em/)).toHaveCount(2);
      await rec.hold(1.4);
      rec.caption("E no Financeiro você vê o faturado, o que entrou e o que falta receber");
      await page.goto("/dashboard/finance");
      await rec.hold(1.2);
      await rec.scrollBy(300);
      await rec.hold(2.6);
      return rec.stop();
    },
  ];
}
