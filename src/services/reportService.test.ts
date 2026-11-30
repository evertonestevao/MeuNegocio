import { describe, expect, it, vi } from "vitest";
import { reportPeriods } from "@/features/reports/periods";
import { NO_CARD, reportFilterSchema, type ReportFilters } from "@/features/reports/schemas";
import type { ReportRow } from "@/types/report";
import { createReportService } from "./reportService";

const CARD_A = "11111111-1111-4111-8111-111111111111";
const CARD_B = "22222222-2222-4222-8222-222222222222";
const row = (overrides: Partial<ReportRow>): ReportRow => ({ id: "x", date: "2026-11-10", direction: "out", description: "Gasto", party: null, category: null, method: "pix", cardId: null, cardName: null, installment: null, purchaseDate: null, paidOn: "2026-11-10", amountCents: 100, ...overrides });
const FILTERS: ReportFilters = { kind: "statement", from: "2026-11-01", to: "2026-11-30", includeIn: true, includeOut: true, method: "", cardIds: null };
const OWNER = { companyId: "co", role: "owner" };

function makeRepo() {
  return {
    listReceived: vi.fn(async () => [row({ direction: "in", date: "2026-11-12", amountCents: 1000 })]),
    listPaid: vi.fn(async () => [row({ amountCents: 300 }), row({ method: "credit", date: "2026-11-05", amountCents: 200 })]),
    listCardDue: vi.fn(async () => [
      row({ method: "credit", cardId: CARD_B, cardName: "Visa", amountCents: 500, paidOn: null }),
      row({ method: "credit", cardId: CARD_A, cardName: "Nubank", amountCents: 700 }),
      row({ method: "credit", amountCents: 50 }),
    ]),
  };
}

describe("relatório financeiro", () => {
  it("member e técnico não geram", async () => {
    const repo = makeRepo();
    for (const role of ["member", "technician"]) await expect(createReportService(repo).build({ companyId: "co", role }, FILTERS)).rejects.toMatchObject({ code: "forbidden" });
    expect(repo.listPaid).not.toHaveBeenCalled();
  });

  it("extrato junta entradas e saídas por data, com totais, só da empresa ativa", async () => {
    const repo = makeRepo();
    const report = await createReportService(repo).build(OWNER, FILTERS);
    expect(report.rows.map((item) => item.date)).toEqual(["2026-11-05", "2026-11-10", "2026-11-12"]);
    expect(report).toMatchObject({ inCents: 1000, outCents: 500 });
    expect(repo.listPaid).toHaveBeenCalledWith("co", "2026-11-01", "2026-11-30");
  });

  it("filtra entradas, saídas e forma", async () => {
    const service = createReportService(makeRepo());
    expect(await service.build(OWNER, { ...FILTERS, includeOut: false })).toMatchObject({ inCents: 1000, outCents: 0 });
    expect(await service.build(OWNER, { ...FILTERS, method: "credit" })).toMatchObject({ inCents: 0, outCents: 200 });
  });

  it("cartões: um grupo por cartão, sem cartão por último, e o que falta pagar", async () => {
    const report = await createReportService(makeRepo()).build(OWNER, { ...FILTERS, kind: "cards" });
    expect(report.groups.map((group) => [group.name, group.totalCents])).toEqual([["Nubank", 700], ["Visa", 500], ["Sem cartão informado", 50]]);
    expect(report).toMatchObject({ outCents: 1250, openCents: 500 });
  });

  it("cartões: aceita mais de um e o sem cartão", async () => {
    const service = createReportService(makeRepo());
    expect((await service.build(OWNER, { ...FILTERS, kind: "cards", cardIds: [CARD_A, CARD_B] })).outCents).toBe(1200);
    expect((await service.build(OWNER, { ...FILTERS, kind: "cards", cardIds: [NO_CARD] })).outCents).toBe(50);
  });

  it("recusa período invertido, longo demais e nada marcado", () => {
    const ok = (changes: Partial<ReportFilters>) => reportFilterSchema.safeParse({ ...FILTERS, ...changes }).success;
    expect(ok({})).toBe(true);
    expect(ok({ to: "2026-10-01" })).toBe(false);
    expect(ok({ to: "2028-11-30" })).toBe(false);
    expect(ok({ includeIn: false, includeOut: false })).toBe(false);
    expect(ok({ kind: "cards", cardIds: [] })).toBe(false);
  });

  it("atalhos de período, com a semana de segunda a domingo", () => {
    const periods = Object.fromEntries(reportPeriods("2026-11-29").map(({ key, from, to }) => [key, [from, to]]));
    expect(periods["this-week"]).toEqual(["2026-11-23", "2026-11-29"]);
    expect(periods["last-week"]).toEqual(["2026-11-16", "2026-11-22"]);
    expect(periods["last-month"]).toEqual(["2026-10-01", "2026-10-31"]);
  });
});
