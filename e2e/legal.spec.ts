import { expect, test } from "@playwright/test";

/** As políticas falam do produto e não se apresentam ao cliente como texto de exemplo. */
test("privacidade cobre os dados coletados em campo, sem aviso de exemplo", async ({ page }) => {
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Política de Privacidade");
  await expect(page.getByText(/texto de exemplo|sem valor jurídico/i)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /Fotos e assinaturas/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Link de aprovação/ })).toBeVisible();
  await expect(page.getByText(/a empresa é a controladora/)).toBeVisible();
});

test("reembolso explica o cancelamento, sem aviso de exemplo", async ({ page }) => {
  await page.goto("/refund");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Política de Reembolso");
  await expect(page.getByText(/texto de exemplo|sem valor jurídico/i)).toHaveCount(0);
  await expect(page.getByText(/continua até o fim do período já pago/)).toBeVisible();
  await expect(page.getByRole("heading", { name: /dados sem assinatura/ })).toBeVisible();
});
