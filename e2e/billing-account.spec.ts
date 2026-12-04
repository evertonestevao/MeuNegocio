import { expect, test, type Page } from "@playwright/test";
import { PASSWORD, signupAndOnboard, signupWithCardlessTrial, uniqueEmail } from "./helpers";

/** Cancela pelo link discreto e o diálogo de confirmação (motivo + "entendi"). */
async function cancelSubscription(page: Page) {
  await page.getByRole("button", { name: "Quero cancelar minha assinatura" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Por que você quer cancelar?").selectOption("no_answer");
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Confirmar cancelamento" }).click();
  await expect(dialog).toBeHidden();
}

/**
 * Caminho que passa por service_role e pelos GRANTs do client: assinar (gateway
 * fake simula o webhook), cancelar, assinar de novo, exportar dados e excluir a conta.
 */
test("assinatura, reativação, exportação e exclusão de conta", async ({ page }) => {
  const email = uniqueEmail("billing");

  await signupWithCardlessTrial(page, {
    email,
    password: PASSWORD,
    name: "Usuária Billing",
    company: "Empresa Billing E2E",
  });

  await page.goto("/dashboard/billing");
  await expect(page.getByText("Plano atual:")).toBeVisible();

  await page.getByRole("button", { name: "Ativar (teste)" }).last().click();
  await expect(page.getByText("assinatura ativa")).toBeVisible();

  await cancelSubscription(page);
  await expect(page.getByText("· assinatura cancelada")).toBeVisible();
  // O período já pago continua valendo: o plano não cai para o Free na hora.
  await expect(page.getByText(/Acesso ao plano até/)).toBeVisible();
  await expect(page.getByText("Plano atual:")).not.toContainText("Gratuito");

  await page.getByRole("button", { name: "Ativar (teste)" }).last().click();
  await expect(page.getByText("assinatura ativa")).toBeVisible();

  await cancelSubscription(page);
  await expect(page.getByText("· assinatura cancelada")).toBeVisible();

  const exported = await page.request.get("/api/account/export");
  expect(exported.status()).toBe(200);
  expect((await exported.json()).account.email).toBe(email);

  await page.goto("/dashboard/settings");
  await page.getByRole("button", { name: "Excluir minha conta" }).click();
  await page.getByLabel("Digite seu e-mail para confirmar").fill(email);
  await page.getByRole("button", { name: "Excluir definitivamente" }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText("E-mail ou senha incorretos.")).toBeVisible();
});

test("health check responde sem sessão, lendo o banco como anon", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.status()).toBe(200);
});

test("plano anual tem compromisso de 12 meses: cancelar desliga só a renovação, que dá para religar", async ({ page }) => {
  await signupAndOnboard(page, {
    email: uniqueEmail("anual"),
    password: PASSWORD,
    name: "Dono Anual",
    company: "Empresa Anual E2E",
  });
  await page.goto("/dashboard/billing");
  await expect(page.getByText(/12x no cartão, total de R\$\s3\.958,80/)).toBeVisible();
  // Sem marcar o compromisso, o navegador não envia; marcado, assina.
  await page.getByRole("button", { name: "Ativar (teste)" }).first().click();
  await expect(page.getByText("Plano atual:")).not.toContainText("Anual");
  await page.getByLabel(/compromisso de 12 meses/).first().check();
  await page.getByRole("button", { name: "Ativar (teste)" }).first().click();
  await expect(page.getByText("Plano atual:")).toContainText("Anual");
  await expect(page.getByText(/parcela 2 de 12\. O ciclo vai até .* e renova sozinho/)).toBeVisible();

  await page.getByRole("button", { name: "Quero cancelar minha assinatura" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Desligar a renovação" })).toBeVisible();
  await expect(dialog).toContainText("as 11 parcelas restantes");
  await dialog.getByLabel("Por que você quer cancelar?").selectOption("no_answer");
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Confirmar cancelamento" }).click();
  await expect(page.getByText(/Renovação desligada\. Faltam 11 parcelas/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Quero cancelar minha assinatura" })).toHaveCount(0);

  await page.getByRole("button", { name: "Manter a renovação" }).click();
  await expect(page.getByText(/parcela 2 de 12\. O ciclo vai até/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Quero cancelar minha assinatura" })).toBeVisible();
});
