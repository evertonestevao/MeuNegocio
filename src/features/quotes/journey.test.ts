import { describe, expect, it } from "vitest";
import type { VisitListItem } from "@/types/database";
import { buildServiceJourney, type JourneyInput } from "./journey";

const visit = (overrides: Partial<VisitListItem>): VisitListItem =>
  ({
    id: "v", company_id: "co", client_id: "c", location_id: "l", quote_id: "q", kind: "execution", visit_date: "2026-11-10",
    starts_at: "08:00:00", ends_at: "12:00:00", status: "completed", notes: null, client_name: "Hotel", location_name: "Sede",
    employees: [{ id: "e", name: "Carlos Souza" }],
    ...overrides,
  }) as VisitListItem;

const base: JourneyInput = {
  quote: {
    status: "draft", created_at: "2026-11-02T13:00:00Z", sent_at: null, approved_at: null, refused_at: null,
    closed_at: null, canceled_at: null, total_cents: 500000,
  },
  visits: [],
  approvedBy: null,
  revenue: null,
  receivedCents: 0,
  today: "2026-11-15",
  timezone: "America/Sao_Paulo",
};

const states = (input: JourneyInput) => Object.fromEntries(buildServiceJourney(input).map((step) => [step.key, step.state]));

describe("do começo ao fim", () => {
  it("rascunho sem visita técnica: a vez é do orçamento; o resto vem depois", () => {
    expect(states(base)).toEqual({
      assessment: "skipped", quote: "current", approval: "pending", execution: "pending", billing: "pending", payment: "pending",
    });
  });

  it("visita técnica feita leva à ordem de serviço dela", () => {
    const [assessment] = buildServiceJourney({ ...base, visits: [visit({ id: "vt", kind: "assessment", visit_date: "2026-11-01" })] });
    expect(assessment).toMatchObject({ state: "done", detail: "Em 01/11 · Carlos", href: "/dashboard/work-orders/vt" });
  });

  it("enviado: aguardando o cliente", () => {
    const steps = buildServiceJourney({ ...base, quote: { ...base.quote, status: "sent", sent_at: "2026-11-03T13:00:00Z" } });
    expect(steps.find((step) => step.key === "quote")?.detail).toBe("Enviado em 03/11/2026");
    expect(steps.find((step) => step.key === "approval")).toMatchObject({ state: "current", detail: "Aguardando a resposta do cliente" });
  });

  it("recusado: o caminho para ali", () => {
    const steps = buildServiceJourney({ ...base, quote: { ...base.quote, status: "refused", sent_at: "2026-11-03T13:00:00Z", refused_at: "2026-11-05T13:00:00Z" } });
    expect(steps.find((step) => step.key === "approval")).toMatchObject({ state: "stopped", detail: "Recusado em 05/11/2026" });
    expect(steps.find((step) => step.key === "execution")?.state).toBe("pending");
  });

  it("aprovado em execução: quem aprovou, visitas feitas e a próxima; falta faturar", () => {
    const input: JourneyInput = {
      ...base,
      quote: { ...base.quote, status: "approved", sent_at: "2026-11-03T13:00:00Z", approved_at: "2026-11-04T13:00:00Z" },
      approvedBy: "Maria (síndica)",
      visits: [visit({ id: "a", visit_date: "2026-11-10" }), visit({ id: "b", visit_date: "2026-11-20", status: "scheduled" })],
    };
    const steps = buildServiceJourney(input);
    expect(steps.find((step) => step.key === "approval")?.detail).toBe("Aprovado em 04/11/2026 por Maria (síndica)");
    expect(steps.find((step) => step.key === "execution")).toMatchObject({ state: "current", detail: "1 de 2 visitas feitas · próxima em 20/11" });
    // Uma etapa "agora" por vez: faturar vem depois da execução.
    expect(steps.find((step) => step.key === "billing")).toMatchObject({ state: "pending", detail: "Falta concluir e faturar" });
    const allDone = buildServiceJourney({ ...input, visits: [visit({ id: "a" })] });
    expect(allDone.find((step) => step.key === "billing")?.state).toBe("current");
  });

  it("fechado: faturado e o quanto já entrou", () => {
    const input: JourneyInput = {
      ...base,
      quote: { ...base.quote, status: "closed", sent_at: "2026-11-03T13:00:00Z", approved_at: "2026-11-04T13:00:00Z", closed_at: "2026-11-12T13:00:00Z" },
      visits: [visit({})],
      revenue: { amount_cents: 500000, competence_date: "2026-11-12" },
      receivedCents: 200000,
    };
    const steps = buildServiceJourney(input);
    expect(steps.find((step) => step.key === "execution")).toMatchObject({ state: "done", detail: "1 visita feita, a última em 10/11" });
    expect(steps.find((step) => step.key === "billing")?.state).toBe("done");
    const billing = buildServiceJourney({ ...input, quote: { ...input.quote, invoice_number: "1234" } }).find((step) => step.key === "billing");
    expect(billing?.detail.replace(/\s/g, " ")).toBe("R$ 5.000,00 em 12/11/2026 · NF 1234");
    expect(steps.find((step) => step.key === "payment")).toMatchObject({ state: "current" });
    expect(states({ ...input, receivedCents: 500000 }).payment).toBe("done");
  });

  it("por medição: em andamento mostra o faturado do contratado; concluído conta as medições", () => {
    const approved: JourneyInput = {
      ...base,
      quote: { ...base.quote, status: "approved", sent_at: "2026-11-03T13:00:00Z", approved_at: "2026-11-04T13:00:00Z" },
      visits: [visit({})],
      revenue: { amount_cents: 3_000_000, competence_date: "2026-11-12", contracted_cents: 11_000_000, count: 1, invoice_numbers: "101" },
      receivedCents: 0,
    };
    const billing = buildServiceJourney(approved).find((step) => step.key === "billing");
    expect(billing?.state).toBe("current");
    expect(billing?.detail.replace(/\s/g, " ")).toBe("R$ 30.000,00 de R$ 110.000,00 faturado · NF 101");
    expect(buildServiceJourney(approved).find((step) => step.key === "payment")).toMatchObject({ state: "current" });

    const closed = buildServiceJourney({
      ...approved,
      quote: { ...approved.quote, status: "closed", closed_at: "2026-12-12T13:00:00Z" },
      revenue: { amount_cents: 11_000_000, competence_date: "2026-12-12", count: 3, invoice_numbers: "101, 102 e 103" },
    }).find((step) => step.key === "billing");
    expect(closed?.detail.replace(/\s/g, " ")).toBe("R$ 110.000,00 em 3 medições, a última em 12/12/2026 · NF 101, 102 e 103");
  });

  it("quem não vê o financeiro não recebe a etapa do recebimento", () => {
    expect(buildServiceJourney({ ...base, receivedCents: null }).map((step) => step.key)).not.toContain("payment");
  });

  it("visita cancelada não conta", () => {
    expect(states({ ...base, visits: [visit({ kind: "assessment", status: "canceled" })] }).assessment).toBe("skipped");
  });
});
