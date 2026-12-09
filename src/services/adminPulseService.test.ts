import { describe, expect, it } from "vitest";
import type { PulseCompany, PulseSubscription } from "@/types/adminPulse";
import { buildCompanyList, buildPulse, parseCompanyFilter, companyPlanLabel, situationOf } from "./adminPulseService";

const NOW = new Date("2026-12-01T18:00:00Z");
const company = (id: string, created_at = "2026-11-20T12:00:00Z"): PulseCompany => ({ id, name: `Empresa ${id}`, created_at, suspended_at: null });
const sub = (company_id: string, changes: Partial<PulseSubscription> = {}): PulseSubscription => ({ company_id, status: "active", current_period_end: "2026-12-28T00:00:00Z", cancel_at_period_end: false, renews: true, gateway_provider: "asaas", ...changes });

describe("situação da empresa", () => {
  it("separa quem paga, testa, atrasa, usa sem cobrança e está sem plano", () => {
    expect(situationOf(sub("a"), NOW)).toBe("paying");
    expect(situationOf(sub("a", { status: "trialing" }), NOW)).toBe("trialing");
    expect(situationOf(sub("a", { status: "past_due" }), NOW)).toBe("pastDue");
    expect(situationOf(sub("a", { gateway_provider: null, current_period_end: null }), NOW)).toBe("courtesy");
    expect(situationOf(undefined, NOW)).toBe("none");
    expect(situationOf(sub("a", { renews: false, current_period_end: "2026-11-01T00:00:00Z" }), NOW)).toBe("none");
  });
});

describe("pulso da plataforma", () => {
  it("6 meses de empresas novas, com o mês de Brasília", () => {
    // 01/12 01:00 UTC ainda é 30/11 em Brasília.
    const { growth } = buildPulse([company("a", "2026-12-01T01:00:00Z"), company("b", "2026-12-01T12:00:00Z")], [], NOW);
    expect(growth).toHaveLength(6);
    expect(growth.slice(-2).map((item) => item.companies)).toEqual([1, 1]);
  });

  it("a base soma o total de empresas", () => {
    const pulse = buildPulse([company("a"), company("b"), company("c")], [sub("a"), sub("b", { status: "trialing" })], NOW);
    expect(pulse.base.reduce((sum, item) => sum + item.count, 0)).toBe(pulse.total);
    expect(buildPulse([], [], NOW).base.every((item) => item.percent === 0)).toBe(true);
  });

  it("próximas datas: só de hoje a 30 dias, da mais próxima, com o tipo certo", () => {
    const { upcoming } = buildPulse(
      ["a", "b", "c", "d", "e"].map((id) => company(id)),
      [sub("a"), sub("b", { status: "trialing", current_period_end: "2026-12-03T03:00:00Z" }), sub("c", { cancel_at_period_end: true, current_period_end: "2026-12-10T00:00:00Z" }), sub("d", { current_period_end: "2027-03-01T00:00:00Z" }), sub("e", { current_period_end: "2026-11-30T00:00:00Z" })],
      NOW,
    );
    expect(upcoming.map((item) => [item.companyId, item.kind, item.daysLeft])).toEqual([["b", "trial", 2], ["c", "end", 9], ["a", "charge", 27]]);
  });
});

describe("etiqueta do plano", () => {
  it("nome do plano, com a situação só quando foge do normal", () => {
    expect(companyPlanLabel(sub("a"), "Mensal", NOW)).toBe("Mensal");
    expect(companyPlanLabel(sub("a", { status: "trialing" }), "EverApps", NOW)).toBe("EverApps · em teste");
    expect(companyPlanLabel(sub("a", { status: "past_due" }), "Mensal", NOW)).toBe("Mensal · em atraso");
    expect(companyPlanLabel(sub("a", { status: "canceled" }), "Mensal", NOW)).toBe("Mensal · cancelado");
    expect(companyPlanLabel(sub("a", { gateway_provider: null, current_period_end: null }), "Cortesia", NOW)).toBe("Cortesia");
    expect(companyPlanLabel(undefined, undefined, NOW)).toBe("Sem plano");
    expect(companyPlanLabel(sub("a", { status: "canceled", current_period_end: "2026-11-01T00:00:00Z" }), "Mensal", NOW)).toBe("Sem plano");
  });
});

describe("lista e filtros de empresas", () => {
  const companies = ["a", "b", "c", "d", "e", "f"].map((id, index) => ({ ...company(id, `2026-11-0${index + 1}T12:00:00Z`), suspended_at: id === "f" ? "2026-11-20T00:00:00Z" : null }));
  const subs = [sub("a", { plan: { name: "Mensal" } }), sub("b", { status: "trialing", current_period_end: "2026-12-03T03:00:00Z", plan: { name: "EverApps" } }), sub("c", { gateway_provider: null, current_period_end: null, plan: { name: "Cortesia" } }), sub("d", { status: "past_due" })];
  const list = (filter: Parameters<typeof buildCompanyList>[2]) => buildCompanyList(companies, subs, filter, NOW);
  const ids = (filter: Parameters<typeof buildCompanyList>[2]) => list(filter).items.map((item) => item.id);

  it("cada filtro traz só as suas, e a contagem bate com a lista", () => {
    expect(ids(null)).toEqual(["f", "e", "d", "c", "b", "a"]);
    expect(ids("pagantes")).toEqual(["a"]);
    expect(ids("em-teste")).toEqual(["b"]);
    expect(ids("cortesia")).toEqual(["c"]);
    expect(ids("em-atraso")).toEqual(["d"]);
    expect(ids("sem-plano")).toEqual(["f", "e"]);
    expect(ids("testes-terminando")).toEqual(["b"]);
    expect(ids("suspensas")).toEqual(["f"]);
    const { counts } = list(null);
    for (const key of Object.keys(counts) as (keyof typeof counts)[]) expect(counts[key], key).toBe(ids(key).length);
  });

  it("filtro desconhecido na URL é ignorado", () => {
    expect(parseCompanyFilter("pagantes")).toBe("pagantes");
    for (const value of ["xyz", "toString", undefined]) expect(parseCompanyFilter(value)).toBeNull();
  });
});

describe("cortesias que terminam", () => {
  // NOW = 01/12 15h em Brasília. Cortesia até 05/12 (fim 06/12 03:00 UTC) e outra até 20/12.
  const courtesy = (company_id: string, end: string) =>
    sub(company_id, { is_courtesy: true, renews: false, gateway_provider: null, current_period_end: end, plan: { name: "Cortesia" } });
  const companies = ["a", "b", "c"].map((id) => company(id));
  const subs = [courtesy("a", "2026-12-06T03:00:00Z"), courtesy("b", "2026-12-21T03:00:00Z"), sub("c", { gateway_provider: null, current_period_end: null, is_courtesy: true })];

  it("lista só a cortesia com prazo cujo último dia cai nos próximos 7 dias, com a data", () => {
    const { items } = buildCompanyList(companies, subs, "cortesias-terminando", NOW);
    expect(items.map((item) => [item.id, item.courtesyEndsOn])).toEqual([["a", "2026-12-05"]]);
    expect(buildPulse(companies, subs, NOW).courtesiesEnding).toBe(1);
  });

  it("próximas datas: a cortesia aparece no último dia, e some quando acaba", () => {
    expect(buildPulse(companies, subs, NOW).upcoming.filter((item) => item.kind === "courtesy").map((item) => [item.companyId, item.date, item.daysLeft])).toEqual([
      ["a", "2026-12-05", 4],
      ["b", "2026-12-20", 19],
    ]);
    // 06/12 00:00 em Brasília: a cortesia de "a" acabou ontem (05/12).
    expect(buildPulse(companies, subs, new Date("2026-12-06T03:00:00Z")).upcoming.some((item) => item.companyId === "a")).toBe(false);
  });

  it("a cortesia com prazo conta como sem cobrança, e vencida vira sem plano", () => {
    expect(situationOf(subs[0], NOW)).toBe("courtesy");
    expect(situationOf(subs[0], new Date("2026-12-06T03:00:00Z"))).toBe("none");
  });
});
