import { describe, expect, it } from "vitest";
import { activePlanHighlight, isPlanOnSale, planAvailabilityNotice, planSaleStatus } from "./planHighlight";

describe("selo do plano", () => {
  it("sem data, aparece sempre", () => {
    expect(activePlanHighlight({ highlight_label: "Promocional", highlight_until: null }, "2026-12-07")).toBe("Promocional");
  });

  it("vale até o fim do dia informado e some no dia seguinte", () => {
    const plan = { highlight_label: "Promocional", highlight_until: "2026-12-31" };
    expect(activePlanHighlight(plan, "2026-12-31")).toBe("Promocional");
    expect(activePlanHighlight(plan, "2027-01-01")).toBeNull();
  });

  it("sem data própria, acompanha o fim da venda; a data própria vale mais", () => {
    const plan = { highlight_label: "Natal", sale_ends_on: "2026-12-25" };
    expect(activePlanHighlight(plan, "2026-12-25")).toBe("Natal");
    expect(activePlanHighlight(plan, "2026-12-26")).toBeNull();
    expect(activePlanHighlight({ ...plan, highlight_until: "2026-12-24" }, "2026-12-25")).toBeNull();
  });

  it("sem texto, nada", () => {
    expect(activePlanHighlight({ highlight_label: "  ", highlight_until: null }, "2026-12-07")).toBeNull();
    expect(activePlanHighlight({}, "2026-12-07")).toBeNull();
  });
});

describe("período de venda do plano", () => {
  const natal = { sale_starts_on: "2026-12-20", sale_ends_on: "2026-12-25" };

  it("só no período, com o primeiro e o último dia inteiros", () => {
    expect(isPlanOnSale(natal, "2026-12-19")).toBe(false);
    expect(isPlanOnSale(natal, "2026-12-20")).toBe(true);
    expect(isPlanOnSale(natal, "2026-12-25")).toBe(true);
    expect(isPlanOnSale(natal, "2026-12-26")).toBe(false);
    expect(planSaleStatus(natal, "2026-12-19")).toBe("upcoming");
    expect(planSaleStatus(natal, "2026-12-22")).toBe("on_sale");
    expect(planSaleStatus(natal, "2026-12-26")).toBe("ended");
  });

  it("sem datas, sempre à venda; só com uma das pontas, vale a que tem", () => {
    expect(isPlanOnSale({}, "2026-12-07")).toBe(true);
    expect(isPlanOnSale({ sale_ends_on: "2026-12-31" }, "2026-01-01")).toBe(true);
    expect(isPlanOnSale({ sale_starts_on: "2027-01-01" }, "2026-12-31")).toBe(false);
  });
});

describe("aviso de disponibilidade", () => {
  const natal = { sale_ends_on: "2026-12-26" };

  it("com fim de venda, diz até quando; nos últimos dias, mais forte", () => {
    expect(planAvailabilityNotice(natal, "2026-12-07")).toEqual({ text: "Disponível até 26/12", urgent: false });
    expect(planAvailabilityNotice(natal, "2026-12-23")).toEqual({ text: "Disponível até 26/12", urgent: false });
    expect(planAvailabilityNotice(natal, "2026-12-24")).toEqual({ text: "Últimos 3 dias: até 26/12", urgent: true });
    expect(planAvailabilityNotice(natal, "2026-12-25")).toEqual({ text: "Últimos 2 dias: até 26/12", urgent: true });
    expect(planAvailabilityNotice(natal, "2026-12-26")).toEqual({ text: "Último dia para assinar", urgent: true });
  });

  it("sem fim de venda, ou depois dele, nada", () => {
    expect(planAvailabilityNotice({}, "2026-12-07")).toBeNull();
    expect(planAvailabilityNotice(natal, "2026-12-27")).toBeNull();
  });
});
