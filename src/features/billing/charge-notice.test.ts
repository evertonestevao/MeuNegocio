import { describe, expect, it } from "vitest";
import { nextChargeNotice } from "./charge-notice";

const base = {
  status: "trialing" as const,
  renews: true,
  cancel_at_period_end: false,
  current_period_end: "2026-11-13T19:53:01Z",
  term_ends_at: null,
  external_subscription_id: "sub_1",
};
const text = (value: string | null) => value?.replace(/\u00a0/g, " ") ?? null;
const NOW = new Date("2026-11-01T12:00:00Z");

describe("próxima cobrança", () => {
  it("no teste com cartão, diz quando e quanto será a primeira cobrança", () => {
    expect(text(nextChargeNotice(base, 37_990))).toBe("Teste grátis até 13/11/2026. A primeira cobrança, de R$ 379,90, será nessa data. Cancele antes e não pague nada.");
  });

  it("no plano em ciclo, o teste mostra a parcela, não o total do ciclo", () => {
    expect(text(nextChargeNotice({ ...base, term_ends_at: "2027-11-13T00:00:00Z" }, 32_990, 12))).toContain("de R$ 329,90");
  });

  it("assinatura ativa mostra a data e o valor da próxima cobrança", () => {
    expect(text(nextChargeNotice({ ...base, status: "active" }, 37_990))).toBe("Próxima cobrança em 13/11/2026, de R$ 379,90.");
  });

  it("plano em ciclo mostra a parcela que vem e até quando vai o ciclo", () => {
    // Pagas 2 de 12: a próxima é a 3ª.
    const active = { ...base, status: "active" as const, current_period_end: "2026-12-10T00:00:00Z", term_ends_at: "2027-10-10T00:00:00Z" };
    expect(nextChargeNotice(active, 32_990, 12, NOW)).toBe("Próxima cobrança em 10/12/2026: parcela 3 de 12. O ciclo vai até 10/10/2027 e renova sozinho.");
    expect(nextChargeNotice({ ...active, current_period_end: "2027-10-10T00:00:00Z" }, 32_990, 12, NOW)).toBe(
      "Próxima cobrança em 10/10/2027, que abre um novo ciclo de 12 meses.",
    );
  });

  it("renovação desligada: as parcelas que faltam e até quando vai o plano", () => {
    const ending = { ...base, status: "active" as const, renews: false, current_period_end: "2026-12-10T00:00:00Z", term_ends_at: "2027-02-10T00:00:00Z" };
    expect(text(nextChargeNotice(ending, 32_990, 12, NOW))).toBe("Renovação desligada. Faltam 2 parcelas de R$ 329,90, a próxima em 10/12/2026. O plano vai até 10/02/2027.");
    expect(text(nextChargeNotice({ ...ending, current_period_end: "2027-01-10T00:00:00Z" }, 32_990, 12, NOW))).toContain("Falta 1 parcela de");
    expect(nextChargeNotice({ ...ending, current_period_end: "2027-02-10T00:00:00Z" }, 32_990, 12, NOW)).toBe(
      "Renovação desligada. O plano já está pago até 10/02/2027 e não há novas cobranças.",
    );
  });

  it("sem cobrança à frente, não diz nada", () => {
    expect(nextChargeNotice({ ...base, renews: false }, 37_990)).toBeNull();
    expect(nextChargeNotice({ ...base, cancel_at_period_end: true }, 37_990)).toBeNull();
    expect(nextChargeNotice({ ...base, status: "canceled" }, 37_990)).toBeNull();
    expect(nextChargeNotice(null, 37_990)).toBeNull();
  });
});
