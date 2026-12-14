import { describe, expect, it, vi } from "vitest";
import type { ActorContext } from "@/server/actor";
import type { QuoteListItem, VisitListItem } from "@/types/database";
import type { Expense, ExpenseTemplate, PayableItem, Receivable, RevenueListItem } from "@/types/finance";
import { buildCashFlow, buildProjection, buildFinanceOverview, buildForecast, buildWeekLoad, createFinanceService, percentChange, projectRecurringDated, projectUngeneratedRecurring, type FinanceReaders } from "./financeService";

const OWNER: ActorContext = { companyId: "co", role: "owner" };
const MEMBER: ActorContext = { companyId: "co", role: "member" };
const TECHNICIAN: ActorContext = { companyId: "co", role: "technician" };

const revenue = (competence_date: string, amount_cents: number) => ({ competence_date, amount_cents }) as RevenueListItem;
const expense = (expense_date: string, amount_cents: number, category = "a") =>
  ({ expense_date, amount_cents, category_id: category, category_name: category.toUpperCase() }) as Expense;
const payable = (due_date: string, paid_on: string | null, amount_cents: number, id = `${due_date}-${amount_cents}`) =>
  ({ id, due_date, paid_on, amount_cents, description: "Conta" }) as PayableItem;

function makeReaders() {
  return {
    listRevenues: vi.fn(async (): Promise<RevenueListItem[]> => []),
    listExpenses: vi.fn<FinanceReaders["listExpenses"]>(async () => []),
    listExpenseTemplates: vi.fn<FinanceReaders["listExpenseTemplates"]>(async () => []),
    listGeneratedTemplateIds: vi.fn<FinanceReaders["listGeneratedTemplateIds"]>(async () => []),
    listClientQuoteDates: vi.fn<FinanceReaders["listClientQuoteDates"]>(async () => []),
    listOpenQuotes: vi.fn(async (): Promise<QuoteListItem[]> => []),
    listVisits: vi.fn(async (): Promise<VisitListItem[]> => []),
    listOpenReceivables: vi.fn(async (): Promise<Receivable[]> => []),
    listReceivedReceivables: vi.fn(async (): Promise<Receivable[]> => []),
    listOpenPayables: vi.fn<FinanceReaders["listOpenPayables"]>(async () => []),
    listPaidPayables: vi.fn<FinanceReaders["listPaidPayables"]>(async () => []),
  } satisfies FinanceReaders;
}

describe("financeiro", () => {
  it("saldo é faturamento menos gastos do mês", () => {
    const overview = buildFinanceOverview({
      month: "2026-10-01", today: "2026-10-31",
      revenues: [revenue("2026-10-05", 1000), revenue("2026-09-05", 500)],
      expenses: [expense("2026-10-02", 300), expense("2026-09-02", 100)],
      openQuotes: [],
    });
    expect(overview.revenueCents).toBe(1000);
    expect(overview.expenseCents).toBe(300);
    expect(overview.balanceCents).toBe(700);
    expect(overview.revenueChange).toBe(100);
    expect(overview.expenseChange).toBe(200);
  });

  it("faturado é o vendido; recebido e caixa são o dinheiro que entrou", () => {
    const parcel = (received_on: string | null, due_date: string, amount_cents: number) =>
      ({ received_on, received_cents: received_on ? amount_cents : null, due_date, amount_cents }) as Receivable;
    const overview = buildFinanceOverview({
      month: "2026-10-01",
      today: "2026-10-20",
      revenues: [revenue("2026-10-05", 3000)],
      expenses: [expense("2026-10-02", 500)],
      openQuotes: [],
      received: [parcel("2026-10-05", "2026-10-05", 1000), parcel("2026-09-10", "2026-09-10", 400)],
      open: [parcel(null, "2026-10-15", 1000), parcel(null, "2026-11-05", 1000), parcel(null, "2027-01-05", 1000)],
    });
    expect(overview).toMatchObject({ revenueCents: 3000, receivedCents: 1000, balanceCents: 2500, cashCents: 500, receivedChange: 150 });
    expect(overview.series.at(-1)).toMatchObject({ revenueCents: 3000, receivedCents: 1000, expenseCents: 500 });
    expect(overview.receivables).toMatchObject({ openCents: 3000, overdueCents: 1000, overdueCount: 1 });
    // Atrasadas e as dos próximos 30 dias; a de janeiro fica de fora.
    expect(overview.receivables.upcoming.map((item) => item.due_date)).toEqual(["2026-10-15", "2026-11-05"]);
  });

  it("saldo pode ficar negativo", () => {
    const overview = buildFinanceOverview({ month: "2026-10-01", today: "2026-10-31", revenues: [], expenses: [expense("2026-10-02", 300)], openQuotes: [] });
    expect(overview.balanceCents).toBe(-300);
  });

  it("a previsão não entra no saldo", () => {
    const overview = buildFinanceOverview({
      month: "2026-10-01", today: "2026-10-31",
      revenues: [],
      expenses: [],
      openQuotes: [
        { status: "sent", total_cents: 500 },
        { status: "approved", total_cents: 700 },
      ],
    });
    expect(overview.balanceCents).toBe(0);
    expect(overview.forecast).toEqual({ approvedCents: 700, sentCents: 500, possibleCents: 1200 });
  });

  it("série cobre 6 meses, terminando no mês escolhido", () => {
    const { series } = buildFinanceOverview({ month: "2026-02-01", today: "2026-10-31", revenues: [revenue("2025-09-15", 10)], expenses: [], openQuotes: [] });
    expect(series.map((item) => item.month)).toEqual(["2025-09-01", "2025-10-01", "2025-11-01", "2025-12-01", "2026-01-01", "2026-02-01"]);
    expect(series[0].revenueCents).toBe(10);
  });

  it("categorias só do mês, da maior para a menor", () => {
    const { categories } = buildFinanceOverview({
      month: "2026-10-01", today: "2026-10-31",
      revenues: [],
      expenses: [expense("2026-10-01", 100, "a"), expense("2026-10-02", 900, "b"), expense("2026-09-02", 5000, "c")],
      openQuotes: [],
    });
    expect(categories.map((item) => item.name)).toEqual(["B", "A"]);
  });

  it("variação sem base não é calculada", () => {
    expect(percentChange(100, 0)).toBeNull();
    expect(percentChange(50, 100)).toBe(-50);
  });

  it("previsão ignora outros status", () => {
    expect(buildForecast([{ status: "closed", total_cents: 999 }]).possibleCents).toBe(0);
  });

  it("previsão do aprovado por medição: contratado (com aditivo) menos o já faturado", () => {
    const forecast = buildForecast([
      { status: "approved", total_cents: 10_000, addenda_cents: 1_000, billed_cents: 4_000 },
      { status: "approved", total_cents: 500 },
      { status: "sent", total_cents: 300 },
    ]);
    expect(forecast).toEqual({ approvedCents: 7_500, sentCents: 300, possibleCents: 7_800 });
  });

  it("member e técnico não recebem o financeiro", async () => {
    const readers = makeReaders();
    const service = createFinanceService(readers);
    await expect(service.getOverview(MEMBER, "2026-10-01", "2026-10-31")).rejects.toMatchObject({ code: "forbidden" });
    await expect(service.getOverview(TECHNICIAN, "2026-10-01", "2026-10-31")).rejects.toMatchObject({ code: "forbidden" });
    expect(readers.listRevenues).not.toHaveBeenCalled();
  });
});

describe("início", () => {
  it("member não busca saldo nem gastos", async () => {
    const readers = makeReaders();
    const home = await createFinanceService(readers).getHome(MEMBER, "2026-10-31");
    expect(home.finance).toBeNull();
    expect(readers.listRevenues).not.toHaveBeenCalled();
    expect(readers.listExpenses).not.toHaveBeenCalled();
  });

  it("técnico não usa o início do escritório", async () => {
    await expect(createFinanceService(makeReaders()).getHome(TECHNICIAN, "2026-10-31")).rejects.toMatchObject({ code: "forbidden" });
  });

  it("separa hoje e amanhã e ignora canceladas", async () => {
    const readers = makeReaders();
    readers.listVisits.mockResolvedValue([
      { id: "a", visit_date: "2026-10-31", status: "scheduled" },
      { id: "b", visit_date: "2026-11-01", status: "scheduled" },
      { id: "c", visit_date: "2026-10-31", status: "canceled" },
    ] as VisitListItem[]);
    const home = await createFinanceService(readers).getHome(OWNER, "2026-10-31");
    expect(home.today.map((visit) => visit.id)).toEqual(["a"]);
    expect(home.tomorrow.map((visit) => visit.id)).toEqual(["b"]);
  });

  it("owner vê saldo do mês e contas dos próximos 7 dias", async () => {
    const readers = makeReaders();
    readers.listRevenues.mockResolvedValue([revenue("2026-10-05", 1000)]);
    readers.listExpenses.mockImplementation(async (_company, from) =>
      from === "2026-05-01" ? [expense("2026-10-02", 300), expense("2026-07-02", 900)] : [],
    );
    // A pagar nos próximos 7 dias: o que vence (aberto) e o que tem pagamento marcado para depois de hoje
    // (recorrência gerada). O atrasado, o de depois do prazo e o que já foi pago ficam de fora.
    readers.listOpenPayables.mockResolvedValue([payable("2026-10-31", null, 40), payable("2026-10-20", null, 5), payable("2026-11-20", null, 7)]);
    readers.listPaidPayables.mockResolvedValue([payable("2026-11-03", "2026-11-03", 60), payable("2026-10-31", "2026-10-31", 9), payable("2026-10-02", "2026-10-02", 300)]);
    const { finance } = await createFinanceService(readers).getHome(OWNER, "2026-10-31");
    expect(finance?.balanceCents).toBe(700);
    expect(finance?.dueSoonCents).toBe(100);
    expect(finance?.dueSoonCount).toBe(2);
    expect(finance?.dueToday).toEqual([{ id: "2026-10-31-40", description: "Conta", amount_cents: 40 }]);
    expect(readers.listPaidPayables).toHaveBeenCalledWith("co", "2026-05-01", "2026-11-07");
    // Caixa = recebido − pago no mês (as parcelas pagas em outubro).
    expect(finance?.monthPaidCents).toBe(309);
    expect(finance?.cashCents).toBe(-309);
  });

  it("mostra seis meses de faturamento e gastos, terminando no mês atual", async () => {
    const readers = makeReaders();
    readers.listRevenues.mockResolvedValue([revenue("2026-10-05", 1000), revenue("2026-05-20", 400)]);
    readers.listExpenses.mockImplementation(async (_company, from) => (from === "2026-05-01" ? [expense("2026-08-02", 300)] : []));
    const { finance } = await createFinanceService(readers).getHome(OWNER, "2026-10-31");
    expect(readers.listRevenues).toHaveBeenCalledWith("co", "2026-05-01", "2026-10-31");
    expect(finance?.trend.map((month) => month.month)).toEqual(["2026-05-01", "2026-06-01", "2026-07-01", "2026-08-01", "2026-09-01", "2026-10-01"]);
    expect(finance?.trend[0].revenueCents).toBe(400);
    expect(finance?.trend[3].expenseCents).toBe(300);
    expect(finance?.monthRevenueCents).toBe(1000);
    expect(finance?.monthExpenseCents).toBe(0);
  });

  it("conta as visitas dos próximos 7 dias por tipo, sem as canceladas", () => {
    const week = buildWeekLoad(
      [
        { visit_date: "2026-10-31", kind: "execution", status: "scheduled" },
        { visit_date: "2026-10-31", kind: "assessment", status: "completed" },
        { visit_date: "2026-11-02", kind: "execution", status: "canceled" },
        { visit_date: "2026-11-06", kind: "assessment", status: "scheduled" },
        { visit_date: "2026-11-07", kind: "execution", status: "scheduled" },
      ],
      "2026-10-31",
    );
    expect(week).toHaveLength(7);
    expect(week[0]).toEqual({ date: "2026-10-31", assessment: 1, execution: 1 });
    expect(week[2]).toEqual({ date: "2026-11-02", assessment: 0, execution: 0 });
    expect(week[6]).toEqual({ date: "2026-11-06", assessment: 1, execution: 0 });
  });

  describe("recorrências ainda não geradas", () => {
    const template = (overrides: Partial<ExpenseTemplate>) =>
      ({ amount_cents: 1000, day_of_month: 5, starts_on: "2026-01-01", ends_on: null, active: true, ...overrides }) as ExpenseTemplate;

    it("no fim do mês, soma as contas do início do próximo", async () => {
      const readers = makeReaders();
      readers.listExpenseTemplates.mockResolvedValue([template({ amount_cents: 180000 }), template({ amount_cents: 320000 })]);
      const { finance } = await createFinanceService(readers).getHome(OWNER, "2026-10-31");
      expect(finance?.dueSoonCents).toBe(500000);
      expect(finance?.dueSoonCount).toBe(2);
      expect(finance?.dueToday).toEqual([]);
    });

    it("no meio do mês não projeta: o mês atual já foi gerado e excluir não pode voltar", () => {
      expect(projectUngeneratedRecurring([template({})], "2026-10-10", "2026-10-17")).toEqual([]);
    });

    it("no mês atual, entra a recorrência que ainda não gerou o lançamento, de hoje em diante", () => {
      const created = [template({ id: "nova", day_of_month: 15 }), template({ id: "passou", day_of_month: 5 }), template({ id: "gerada", day_of_month: 20 })];
      const projected = projectRecurringDated(created, "2026-10-10", "2026-10-31", new Set(["gerada"]));
      // A do dia 5 já passou (o job gera, mas já não sai mais à frente); a gerada já é lançamento.
      expect(projected).toEqual([{ amount_cents: 1000, date: "2026-10-15" }]);
    });

    it("lançamento gerado e excluído no mês não volta a contar", () => {
      expect(projectUngeneratedRecurring([template({ id: "t" })], "2026-10-01", "2026-10-31", new Set(["t"]))).toEqual([]);
    });

    it("ignora vencimento depois do prazo", () => {
      expect(projectUngeneratedRecurring([template({ day_of_month: 8 })], "2026-10-31", "2026-11-07")).toEqual([]);
      expect(projectUngeneratedRecurring([template({ day_of_month: 7 })], "2026-10-31", "2026-11-07")).toHaveLength(1);
    });

    it("segue a vigência da geração", () => {
      const project = (overrides: Partial<ExpenseTemplate>) =>
        projectUngeneratedRecurring([template(overrides)], "2026-10-31", "2026-11-07");
      expect(project({ active: false })).toEqual([]);
      expect(project({ starts_on: "2026-12-01" })).toEqual([]);
      expect(project({ ends_on: "2026-10-31" })).toEqual([]);
      // Vigência é por mês, como no banco: vale o mês inteiro de início e de fim.
      expect(project({ starts_on: "2026-11-20" })).toHaveLength(1);
      expect(project({ ends_on: "2026-11-02" })).toHaveLength(1);
    });
  });

  it("separa orçamentos aguardando resposta dos aprovados por fechar", async () => {
    const readers = makeReaders();
    readers.listOpenQuotes.mockResolvedValue([
      { id: "s", status: "sent", total_cents: 1 },
      { id: "a", status: "approved", total_cents: 2 },
    ] as QuoteListItem[]);
    const home = await createFinanceService(readers).getHome(MEMBER, "2026-10-31");
    expect(home.awaitingReply.map((quote) => quote.id)).toEqual(["s"]);
    expect(home.awaitingClose.map((quote) => quote.id)).toEqual(["a"]);
  });
});

describe("fluxo de caixa das próximas semanas", () => {
  const template = (day: number, amount: number) =>
    ({ id: `t${day}`, description: "Aluguel", amount_cents: amount, day_of_month: day, starts_on: "2026-01-01", ends_on: null, active: true }) as ExpenseTemplate;
  const parcel = (due_date: string, amount_cents: number, fee_cents = 0) => ({ due_date, amount_cents, fee_cents, received_on: null }) as Receivable;

  it("semana a semana: entra o que vence (sem a taxa), sai o lançado e a recorrência futura", () => {
    const flow = buildCashFlow({
      today: "2026-11-24",
      open: [parcel("2026-11-20", 999), parcel("2026-11-25", 10_000, 349), parcel("2026-12-03", 5_000), { ...parcel("2026-11-26", 7_000), received_on: "2026-11-24" }],
      // Atrasada (23/11) fica fora; a de 28/11 sai na semana dela.
      payables: [{ due_date: "2026-11-23", paid_on: null, amount_cents: 1 }, { due_date: "2026-11-28", paid_on: null, amount_cents: 3_000 }],
      templates: [template(5, 12_000)],
    });
    expect(flow.weeks.map((week) => [week.start, week.end, week.inCents, week.outCents, week.netCents, week.cumulativeCents])).toEqual([
      ["2026-11-24", "2026-11-30", 9_651, 3_000, 6_651, 6_651],
      ["2026-12-01", "2026-12-07", 5_000, 12_000, -7_000, -349],
      ["2026-12-08", "2026-12-14", 0, 0, 0, -349],
      ["2026-12-15", "2026-12-21", 0, 0, 0, -349],
    ]);
    // O atrasado fica fora das semanas; a conta vencida ontem não entra.
    expect(flow).toMatchObject({ overdueCents: 999, inCents: 14_651, outCents: 15_000 });
  });

  it("o que já foi pago não entra; recorrência gerada com pagamento marcado no futuro conta na data dela", () => {
    const flow = buildCashFlow({
      today: "2026-11-24",
      open: [],
      payables: [
        { due_date: "2026-11-10", paid_on: "2026-11-20", amount_cents: 500 },
        // Paga hoje: o dinheiro já saiu, não entra na previsão.
        { due_date: "2026-11-24", paid_on: "2026-11-24", amount_cents: 700 },
        { due_date: "2026-11-30", paid_on: "2026-11-30", amount_cents: 2_000 },
        { due_date: "2026-12-10", paid_on: null, amount_cents: 1_000 },
      ],
      templates: [],
    });
    expect(flow.weeks.map((week) => week.outCents)).toEqual([2_000, 0, 1_000, 0]);
  });
});

describe("caixa do mês: recebido − pago", () => {
  it("compra de outubro paga em novembro conta no gasto de outubro e no caixa de novembro", () => {
    const base = { today: "2026-11-23", revenues: [], openQuotes: [], received: [] };
    const expenses = [expense("2026-10-01", 3_000)];
    const paid = [payable("2026-11-10", "2026-11-10", 3_000)];
    const october = buildFinanceOverview({ ...base, month: "2026-10-01", expenses, paid });
    const november = buildFinanceOverview({ ...base, month: "2026-11-01", expenses, paid });
    expect([october.expenseCents, october.paidCents, october.cashCents]).toEqual([3_000, 0, 0]);
    expect([november.expenseCents, november.paidCents, november.cashCents]).toEqual([0, 3_000, -3_000]);
  });

  it("sem as parcelas (dados antigos), o caixa usa os gastos como antes", () => {
    const overview = buildFinanceOverview({ month: "2026-10-01", today: "2026-10-31", revenues: [], expenses: [expense("2026-10-05", 800)], openQuotes: [] });
    expect(overview.cashCents).toBe(-800);
  });
});

describe("projeção dos próximos 6 meses", () => {
  const parcel = (due_date: string, amount_cents: number, fee_cents = 0) => ({ due_date, amount_cents, fee_cents, received_on: null });
  const rent = { id: "t", description: "Aluguel", category_id: "c", category_name: "C", amount_cents: 1_000, employee_id: null, day_of_month: 10, starts_on: "2026-01-01", ends_on: "2027-02-28", active: true } as unknown as ExpenseTemplate;

  it("mês atual de hoje até o fim, os outros inteiros; recebimentos sem a taxa, gastos com recorrências futuras", () => {
    const projection = buildProjection({
      today: "2026-12-03",
      open: [parcel("2026-11-30", 500), parcel("2026-12-20", 3_000, 100), parcel("2027-01-15", 2_000), parcel("2027-05-31", 700), parcel("2027-06-01", 9_999), { ...parcel("2026-12-10", 50), received_on: "2026-12-01" }],
      payables: [{ due_date: "2026-12-05", paid_on: null, amount_cents: 800 }, { due_date: "2026-12-01", paid_on: "2026-12-01", amount_cents: 77 }, { due_date: "2027-03-10", paid_on: null, amount_cents: 4_000 }],
      templates: [rent],
    });
    expect(projection.months.map((month) => [month.start, month.end, month.inCents, month.outCents, month.cumulativeCents])).toEqual([
      ["2026-12-03", "2026-12-31", 2_900, 800, 2_100],
      ["2027-01-01", "2027-01-31", 2_000, 1_000, 3_100],
      ["2027-02-01", "2027-02-28", 0, 1_000, 2_100],
      ["2027-03-01", "2027-03-31", 0, 4_000, -1_900],
      ["2027-04-01", "2027-04-30", 0, 0, -1_900],
      ["2027-05-01", "2027-05-31", 700, 0, -1_200],
    ]);
    // Atrasado à parte; o que vence depois do 6º mês, o já recebido e o já pago ficam fora.
    expect(projection).toMatchObject({ overdueCents: 500, inCents: 5_600, outCents: 6_800, netCents: -1_200 });
    // O caixa aperta em março (primeiro mês com o saldo mais baixo).
    expect(projection.lowest).toEqual({ month: "2027-03-01", cumulativeCents: -1_900 });
  });

  it("as 4 semanas continuam iguais", () => {
    const flow = buildCashFlow({ today: "2026-12-03", open: [parcel("2026-12-09", 100)], payables: [], templates: [] });
    expect(flow.weeks.map((week) => [week.start, week.end, week.inCents])).toEqual([["2026-12-03", "2026-12-09", 100], ["2026-12-10", "2026-12-16", 0], ["2026-12-17", "2026-12-23", 0], ["2026-12-24", "2026-12-30", 0]]);
  });
});

