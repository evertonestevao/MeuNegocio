import { describe, expect, it } from "vitest";
import { billingSummary, invoiceNumbersText, measurementResultCents, percentOfContract, resultBaseCents } from "./billing";

describe("billingSummary", () => {
  it("obra de 100 mil com aditivo de 10 mil e duas medições", () => {
    const summary = billingSummary({
      totalCents: 10_000_000,
      addendaCents: 1_000_000,
      status: "approved",
      revenues: [{ amount_cents: 3_000_000 }, { amount_cents: 2_000_000 }],
    });
    expect(summary).toEqual({ contractedCents: 11_000_000, billedCents: 5_000_000, remainingCents: 6_000_000, billedPercent: 45, partial: true });
  });

  it("aprovado sem faturamento: saldo é o contratado e não é parcial", () => {
    expect(billingSummary({ totalCents: 5000, addendaCents: 0, status: "approved", revenues: [] })).toMatchObject({ remainingCents: 5000, partial: false, billedPercent: 0 });
  });

  it("concluído com menos não deixa saldo", () => {
    expect(billingSummary({ totalCents: 10_000, addendaCents: 0, status: "closed", revenues: [{ amount_cents: 9_000 }] })).toMatchObject({
      remainingCents: 0,
      partial: false,
      billedPercent: 90,
    });
  });
});

describe("percentOfContract", () => {
  it("arredonda ao centavo", () => {
    expect(percentOfContract(10_000_000, 30)).toBe(3_000_000);
    expect(percentOfContract(1001, 33.3)).toBe(333);
  });

  it("zero ou inválido vira zero", () => {
    expect(percentOfContract(1000, 0)).toBe(0);
    expect(percentOfContract(1000, Number.NaN)).toBe(0);
  });
});

describe("resultado por medição", () => {
  it("medição de 30% leva 30% do resultado", () => {
    expect(measurementResultCents(2_000_000, 3_000_000, 10_000_000)).toBe(600_000);
  });

  it("faturamento único leva o resultado inteiro", () => {
    expect(measurementResultCents(-50_000, 9_000, 9_000)).toBe(-50_000);
  });

  it("base: contratado em andamento, faturado depois de concluído", () => {
    expect(resultBaseCents({ contractedCents: 10_000, billedCents: 4_000, closed: false })).toBe(10_000);
    expect(resultBaseCents({ contractedCents: 10_000, billedCents: 9_000, closed: true })).toBe(9_000);
  });
});

describe("invoiceNumbersText", () => {
  it("junta as notas sem repetir", () => {
    expect(invoiceNumbersText([{ invoice_number: "101" }, { invoice_number: null }, { invoice_number: "102" }, { invoice_number: "101" }, { invoice_number: "103" }])).toBe("101, 102 e 103");
    expect(invoiceNumbersText([{ invoice_number: "55" }])).toBe("55");
    expect(invoiceNumbersText([{ invoice_number: null }])).toBeNull();
  });
});

describe("resultado das medições do mês", () => {
  it("obra em andamento: cada medição leva a parte dela do resultado sobre o contratado", async () => {
    const { serviceResultBases, revenueResults } = await import("./billing");
    const revenues = [
      { id: "r1", quote_id: "obra", amount_cents: 30_000, quote_status: "approved", contracted_cents: 100_000 },
      { id: "r2", quote_id: "obra", amount_cents: 20_000, quote_status: "approved", contracted_cents: 100_000 },
      { id: "r3", quote_id: "unico", amount_cents: 5_000, quote_status: "closed", contracted_cents: 6_000 },
    ];
    const bases = serviceResultBases(revenues, new Map([["obra", 50_000], ["unico", 5_000]]));
    expect(bases).toEqual(new Map([["obra", 100_000], ["unico", 5_000]]));
    const results = revenueResults(revenues, new Map([["obra", 25_000], ["unico", 1_000]]), bases);
    expect(results).toEqual(new Map([["r1", 7_500], ["r2", 5_000], ["r3", 1_000]]));
  });

  it("sem resultado calculado, vale o próprio valor", async () => {
    const { revenueResults } = await import("./billing");
    expect(revenueResults([{ id: "r", quote_id: "q", amount_cents: 300 }], new Map(), new Map())).toEqual(new Map([["r", 300]]));
  });
});
