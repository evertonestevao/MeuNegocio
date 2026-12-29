// Prepara, sem gravar, a empresa fictícia do passo a passo: dona, técnico, equipe, catálogo e a
// visita que vai mostrar o conflito de horário. Tudo no Supabase LOCAL, com e-mails únicos.
import { expect } from "playwright/test";

export const PASSWORD = "senha-passo-a-passo-123";
export const COMPANY = "Clima Norte Refrigeração";

const unique = (prefix) => `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e4)}@passo-a-passo.local`;

export function today() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

async function signup(page, { email, name, company }) {
  await page.goto("/comecar");
  await page.getByLabel("Seu nome").fill(name);
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByRole("checkbox", { name: /Li e aceito/ }).check();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page).toHaveURL(/\/comecar\/senha/);
  await page.getByLabel("Senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Criar conta e escolher o plano" }).click();
  await expect(page).toHaveURL(/\/assinar/);
  await page.getByRole("radio", { name: /(^|\s)Mensal R\$/ }).click();
  await page.getByRole("button", { name: "Começar agora: 14 dias grátis" }).click();
  await expect(page).toHaveURL(/\/onboarding/);
  await page.getByLabel("Nome da empresa").fill(company);
  await page.getByLabel("Telefone ou WhatsApp").fill("(14) 99999-0000");
  await page.getByRole("checkbox", { name: /Declaro que sou responsável/ }).check();
  await page.getByRole("button", { name: "Concluir e entrar no sistema" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

async function catalogItem(page, kind, { name, mode = "fixed", price, cost }) {
  await page.goto(`/dashboard/catalog?kind=${kind}`);
  await page.getByRole("button", { name: kind === "service" ? "Novo serviço" : "Novo produto" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nome").fill(name);
  const howToCharge = dialog.getByLabel("Como cobrar");
  if (await howToCharge.count()) await howToCharge.selectOption(mode);
  await dialog.getByLabel(mode === "hourly" ? "Preço por hora" : "Preço de venda").fill(price);
  if (cost) await dialog.getByLabel(/^Custo/).fill(cost);
  await dialog.getByRole("button", { name: "Salvar" }).click();
  await expect(dialog).toBeHidden();
}

async function client(page, name, phone, location, address) {
  await page.goto("/dashboard/clients");
  await page.getByRole("button", { name: "Novo cliente" }).click();
  await page.getByLabel("Nome", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Salvar cliente" }).click();
  await expect(page).toHaveURL(/\/dashboard\/clients\/[0-9a-f-]{36}/);
  await page.getByRole("button", { name: "Adicionar" }).nth(1).click();
  await page.getByLabel("Nome do local").fill(location);
  await page.getByLabel("Endereço completo").fill(address);
  await page.getByRole("button", { name: "Salvar local" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
}

async function employee(page, name, hourlyPay) {
  await page.goto("/dashboard/team");
  await page.getByRole("button", { name: "Nova pessoa" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nome").fill(name);
  await dialog.getByLabel("Contrato").selectOption("pj");
  await dialog.getByLabel("Valor pago por hora").fill(hourlyPay);
  await dialog.getByRole("button", { name: "Salvar" }).click();
  await expect(dialog).toBeHidden();
}

/** Devolve os estados de login da dona e do técnico, para as cenas abrirem já dentro do sistema. */
export async function prepare(browser, baseURL) {
  const ownerEmail = unique("dona");
  const technicianEmail = unique("tecnico");
  const ownerContext = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
  const owner = await ownerContext.newPage();
  owner.setDefaultTimeout(30_000);
  await signup(owner, { email: ownerEmail, name: "Marina Alves", company: COMPANY });
  // Os 14 dias grátis do Mensal já liberam o link de aprovação, a ordem de serviço e as horas.

  const technicianContext = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
  const technician = await technicianContext.newPage();
  technician.setDefaultTimeout(30_000);
  await signup(technician, { email: technicianEmail, name: "Carlos Silva", company: "Carlos Silva Serviços" });

  await owner.goto("/dashboard/members");
  await owner.getByLabel("E-mail").fill(technicianEmail);
  await owner.getByLabel("Papel").selectOption("technician");
  await owner.getByRole("button", { name: "Enviar convite" }).click();
  await expect(owner.getByText("Convite enviado")).toBeVisible();
  await technician.goto("/dashboard/settings");
  globalThis.__ppDebugPages = [owner, technician];
  await technician.getByRole("button", { name: /Aceitar/ }).click();
  await expect(technician.getByRole("button", { name: /Aceitar/ })).toBeHidden();
  await technician.getByRole("button", { name: /Carlos Silva Serviços/ }).click();
  await technician.getByRole("menuitem", { name: new RegExp(COMPANY) }).click();
  await expect(technician.getByRole("button", { name: new RegExp(COMPANY) })).toBeVisible();

  await owner.goto("/dashboard/settings");
  await owner.getByLabel("Arquivo do logo").setInputFiles("public/demo/logo-refrigeracao-exemplo.png");
  await expect(owner.getByRole("button", { name: "Trocar logo" })).toBeVisible();

  await employee(owner, "Carlos Silva", "45,00");
  await owner.getByRole("button", { name: "Editar Carlos Silva" }).click();
  await owner.getByRole("dialog").getByLabel("Usuário vinculado").selectOption({ label: "Carlos Silva" });
  await owner.getByRole("dialog").getByRole("button", { name: "Salvar" }).click();
  await expect(owner.getByRole("dialog")).toBeHidden();
  await employee(owner, "Diego Souza", "40,00");

  await catalogItem(owner, "service", { name: "Instalação de split 12.000 BTUs", price: "650,00", cost: "150,00" });
  await catalogItem(owner, "product", { name: "Kit de instalação (tubulação e suporte)", price: "380,00", cost: "210,00" });

  // Diego já está na padaria à tarde: a agenda vai avisar do conflito.
  await client(owner, "Padaria Pão Dourado", "(14) 3222-1100", "Loja Centro", "Rua Batista de Carvalho, 450 — Bauru/SP");
  await owner.goto(`/dashboard/schedule?d=${today()}`);
  await owner.getByRole("button", { name: "Nova visita", exact: true }).click();
  const dialog = owner.getByRole("dialog");
  await dialog.getByLabel("Cliente").selectOption({ label: "Padaria Pão Dourado" });
  await dialog.getByLabel("Local", { exact: true }).selectOption({ label: "Loja Centro" });
  await dialog.getByLabel("Data").fill(today());
  await dialog.getByLabel("Início").fill("13:00");
  await dialog.getByLabel("Término").fill("15:00");
  await dialog.getByText("Diego Souza", { exact: true }).click();
  await dialog.getByRole("button", { name: "Salvar visita" }).click();
  await expect(dialog).toBeHidden();

  const ownerState = await ownerContext.storageState();
  const technicianState = await technicianContext.storageState();
  await ownerContext.close();
  await technicianContext.close();
  return { ownerState, technicianState };
}
