import { addMonths } from "@/lib/calendar";
import { addDays } from "@/lib/dates";
import { expectedCents, summarizeOpen } from "@/lib/installments";
import { outflowDate } from "@/lib/payables";
import { AppError } from "@/lib/errors";
import type { ActorContext } from "@/server/actor";
import type { QuoteListItem, VisitListItem } from "@/types/database";
import type { Expense, ExpenseTemplate, PayableItem, Receivable, RevenueListItem } from "@/types/finance";
import { totalsByCategory } from "./expenseService";
import { permissionService } from "./permissionService";
import { assessmentsWithoutQuote } from "./visitService";

/**
 * Financeiro e tela de início. Faturado é o que foi vendido (faturamentos dos orçamentos, inteiros ou por medição, na competência);
 * gastos, o que foi comprado (na data do gasto); recebido e pago, o dinheiro que entrou e saiu,
 * parcela a parcela. Caixa é o recebido menos o pago. A previsão fica à parte. Member e técnico
 * nunca recebem saldo nem gastos.
 */

export interface FinanceReaders {
  listRevenues(companyId: string, from: string, to: string): Promise<RevenueListItem[]>;
  listExpenses(companyId: string, from: string, to: string): Promise<Expense[]>;
  listExpenseTemplates(companyId: string): Promise<ExpenseTemplate[]>;
  /** Recorrências que já geraram o lançamento do mês (mesmo que ele tenha sido excluído depois). */
  listGeneratedTemplateIds(companyId: string, month: string): Promise<string[]>;
  listOpenQuotes(companyId: string): Promise<QuoteListItem[]>;
  /** Cliente e data dos orçamentos criados desde a data: diz se a visita técnica já virou orçamento. */
  listClientQuoteDates(companyId: string, since: string): Promise<{ client_id: string; created_at: string }[]>;
  listVisits(companyId: string, from: string, to: string): Promise<VisitListItem[]>;
  listOpenReceivables(companyId: string): Promise<Receivable[]>;
  listReceivedReceivables(companyId: string, from: string, to: string): Promise<Receivable[]>;
  /** Contas a pagar ainda em aberto (parcelas dos gastos). */
  listOpenPayables(companyId: string): Promise<PayableItem[]>;
  /** Parcelas pagas no período, pela data do pagamento. */
  listPaidPayables(companyId: string, from: string, to: string): Promise<PayableItem[]>;
}

type Outflow = Pick<PayableItem, "paid_on" | "due_date" | "amount_cents">;

type Sized = { amount_cents: number };

function sum(items: Sized[]): number {
  return items.reduce((total, item) => total + item.amount_cents, 0);
}

/** Variação em % sobre o mês anterior; null sem base para comparar. */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

/** O que pode entrar: nada disso está no saldo. Do aprovado faturado por medição, só o saldo. */
export function buildForecast(quotes: Pick<QuoteListItem, "status" | "total_cents" | "addenda_cents" | "billed_cents">[]) {
  const totalOf = (status: string) =>
    quotes
      .filter((quote) => quote.status === status)
      .reduce((total, quote) => total + Math.max(quote.total_cents + (quote.addenda_cents ?? 0) - (quote.billed_cents ?? 0), 0), 0);
  const approvedCents = totalOf("approved");
  const sentCents = totalOf("sent");
  return { approvedCents, sentCents, possibleCents: approvedCents + sentCents };
}

/** Totais do mês, comparação com o anterior e a série dos últimos 6 meses. */
export function buildFinanceOverview(input: {
  month: string;
  today: string;
  revenues: RevenueListItem[];
  expenses: Expense[];
  openQuotes: Pick<QuoteListItem, "status" | "total_cents">[];
  /** Parcelas recebidas na janela dos 6 meses. */
  received?: Receivable[];
  /** Todas as parcelas ainda a receber. */
  open?: Receivable[];
  /**
   * Parcelas de gastos pagas na janela dos 6 meses. Sem elas (dados antigos, testes), o caixa usa os
   * gastos pela data deles, como antes das contas a pagar.
   */
  paid?: Outflow[];
}) {
  const { month, today, revenues, expenses, openQuotes, received = [], open = [], paid } = input;
  const inMonth = <T,>(items: T[], date: (item: T) => string, target: string) =>
    items.filter((item) => date(item).slice(0, 7) === target.slice(0, 7));
  const revenueOf = (target: string) => sum(inMonth(revenues, (item) => item.competence_date, target));
  const expenseOf = (target: string) => sum(inMonth(expenses, (item) => item.expense_date, target));
  const receivedOf = (target: string) =>
    inMonth(received, (item) => item.received_on ?? "", target).reduce((total, item) => total + (item.received_cents ?? 0), 0);
  const paidOf = (target: string) => (paid ? sum(inMonth(paid, (item) => item.paid_on ?? "", target)) : expenseOf(target));

  const monthRevenues = inMonth(revenues, (item) => item.competence_date, month);
  const monthExpenses = inMonth(expenses, (item) => item.expense_date, month);
  const previous = addMonths(month, -1);
  const revenueCents = sum(monthRevenues);
  const expenseCents = sum(monthExpenses);
  const receivedCents = receivedOf(month);
  const paidCents = paidOf(month);

  return {
    revenueCents,
    expenseCents,
    /** Faturado menos gastos: o resultado do mês pelo que foi vendido. */
    balanceCents: revenueCents - expenseCents,
    receivedCents,
    /** O que saiu do caixa no mês: as parcelas de gastos pagas nele. */
    paidCents,
    /** Recebido menos pago: o dinheiro que sobrou de fato. */
    cashCents: receivedCents - paidCents,
    revenueChange: percentChange(revenueCents, revenueOf(previous)),
    expenseChange: percentChange(expenseCents, expenseOf(previous)),
    receivedChange: percentChange(receivedCents, receivedOf(previous)),
    series: Array.from({ length: 6 }, (_, index) => {
      const target = addMonths(month, index - 5);
      return { month: target, revenueCents: revenueOf(target), receivedCents: receivedOf(target), expenseCents: expenseOf(target), paidCents: paidOf(target) };
    }),
    receivables: {
      ...summarizeOpen(open, today),
      /** Atrasadas e as que vencem nos próximos 30 dias, das mais antigas para as mais novas. */
      upcoming: open.filter((item) => item.due_date <= addDays(today, 30)).slice(0, 8),
    },
    monthReceived: inMonth(received, (item) => item.received_on ?? "", month),
    categories: totalsByCategory(monthExpenses),
    revenues: monthRevenues,
    expenses: monthExpenses,
    forecast: buildForecast(openQuotes),
  };
}

export type FinanceOverview = ReturnType<typeof buildFinanceOverview> & { cashFlow?: CashFlow; projection?: Projection };

export interface HomeFinance {
  /** Faturamento e gastos dos últimos 6 meses, do mais antigo ao atual. */
  trend: { month: string; revenueCents: number; receivedCents?: number; expenseCents: number }[];
  monthRevenueCents: number;
  monthExpenseCents: number;
  balanceCents: number;
  /** Recebido e pago no mês, e o caixa (recebido − pago). */
  monthReceivedCents: number;
  monthPaidCents: number;
  cashCents: number;
  overdueCents: number;
  overdueCount: number;
  receivableSoonCents: number;
  receivableSoonCount: number;
  dueSoonCents: number;
  dueSoonCount: number;
  /** Contas que vencem (ou saem) hoje. */
  dueToday: { id: string; description: string; amount_cents: number }[];
}

/**
 * Recorrências que vencem até `until` em meses ainda não gerados. O mês só é gerado quando começa,
 * então, no fim do mês, as contas do início do próximo ainda não são lançamentos. No mês atual entra
 * só a recorrência que ainda não gerou o lançamento dele (`generatedThisMonth`), com vencimento de hoje
 * em diante: a criada hoje só é gerada pelo job da madrugada. A que já gerou fica de fora, e um
 * lançamento excluído não volta a contar. Regras de vigência iguais às de public.generate_month_expenses.
 */
export function projectUngeneratedRecurring(
  templates: ExpenseTemplate[],
  today: string,
  until: string,
  generatedThisMonth?: ReadonlySet<string>,
): Sized[] {
  return projectRecurringDated(templates, today, until, generatedThisMonth).map(({ amount_cents }) => ({ amount_cents }));
}

/** As mesmas recorrências ainda não geradas, com a data em que vão vencer. */
export function projectRecurringDated(
  templates: ExpenseTemplate[],
  today: string,
  until: string,
  generatedThisMonth?: ReadonlySet<string>,
): (Sized & { date: string })[] {
  const currentMonth = `${today.slice(0, 7)}-01`;
  const lastMonth = `${until.slice(0, 7)}-01`;
  const projected: (Sized & { date: string })[] = [];
  // Sem a lista do que já foi gerado, o mês atual conta como gerado (o job roda todo dia).
  const firstMonth = generatedThisMonth ? currentMonth : addMonths(currentMonth, 1);
  for (let month = firstMonth; month <= lastMonth; month = addMonths(month, 1)) {
    for (const template of templates) {
      const inForce =
        template.active &&
        template.starts_on.slice(0, 7) <= month.slice(0, 7) &&
        (template.ends_on === null || template.ends_on.slice(0, 7) >= month.slice(0, 7));
      const date = addDays(month, template.day_of_month - 1);
      if (month === currentMonth && (generatedThisMonth!.has(template.id) || date < today)) continue;
      if (inForce && date <= until) projected.push({ amount_cents: template.amount_cents, date });
    }
  }
  return projected;
}

export interface CashFlowWeek {
  start: string;
  end: string;
  inCents: number;
  outCents: number;
  /** Entra − sai na semana. */
  netCents: number;
  /** Somado desde hoje, sem o saldo que já está no banco. */
  cumulativeCents: number;
}

export const CASH_FLOW_WEEKS = 4;

/**
 * Fluxo de caixa das próximas semanas, a partir de hoje: entra o que vence das parcelas a receber
 * (já sem a taxa do cartão); sai o que vence das contas a pagar (ou o que tem pagamento marcado
 * para depois de hoje, como as recorrências geradas) e as recorrências que ainda vão ser geradas. O
 * atrasado fica à parte: não se sabe quando entra ou sai.
 */
type CashFlowInput = {
  today: string;
  open: Pick<Receivable, "due_date" | "amount_cents" | "fee_cents" | "received_on">[];
  payables: Outflow[];
  templates: ExpenseTemplate[];
  /** Recorrências que já geraram o lançamento do mês atual. */
  generatedThisMonth?: ReadonlySet<string>;
};

/** A conta do fluxo de caixa para quaisquer períodos (semanas ou meses): entra, sai e o acumulado desde hoje. */
function cashFlowPeriods(input: CashFlowInput, periods: { start: string; end: string }[]) {
  const { today, open, payables, templates, generatedThisMonth } = input;
  const until = periods[periods.length - 1].end;
  const pending = open.filter((item) => !item.received_on);
  const outgoing = [
    ...upcomingOutflows(payables, today, until).map((item) => ({ date: outflowDate(item), amount_cents: item.amount_cents })),
    ...projectRecurringDated(templates, today, until, generatedThisMonth),
  ];
  let cumulative = 0;
  const rows: CashFlowWeek[] = periods.map(({ start, end }) => {
    const inCents = pending.filter((item) => item.due_date >= start && item.due_date <= end).reduce((sum, item) => sum + expectedCents(item), 0);
    const outCents = outgoing.filter((item) => item.date >= start && item.date <= end).reduce((sum, item) => sum + item.amount_cents, 0);
    cumulative += inCents - outCents;
    return { start, end, inCents, outCents, netCents: inCents - outCents, cumulativeCents: cumulative };
  });
  return {
    rows,
    overdueCents: pending.filter((item) => item.due_date < today).reduce((sum, item) => sum + expectedCents(item), 0),
    inCents: rows.reduce((sum, row) => sum + row.inCents, 0),
    outCents: rows.reduce((sum, row) => sum + row.outCents, 0),
  };
}

export function buildCashFlow(input: CashFlowInput & { weeks?: number }) {
  const weeks = input.weeks ?? CASH_FLOW_WEEKS;
  const { rows, ...totals } = cashFlowPeriods(
    input,
    Array.from({ length: weeks }, (_, index) => ({ start: addDays(input.today, index * 7), end: addDays(input.today, index * 7 + 6) })),
  );
  return { weeks: rows, ...totals };
}

export const PROJECTION_MONTHS = 6;

/**
 * Projeção dos próximos meses, com as regras das semanas: recebimentos (parcelas a receber, sem a taxa do
 * cartão) e gastos (contas a pagar e recorrentes, inclusive dos meses ainda não gerados), pelo vencimento.
 * O mês atual conta de hoje até o fim dele; os seguintes, inteiros. O atrasado fica à parte.
 */
export function buildProjection(input: CashFlowInput & { months?: number }) {
  const months = input.months ?? PROJECTION_MONTHS;
  const first = `${input.today.slice(0, 7)}-01`;
  const { rows, ...totals } = cashFlowPeriods(
    input,
    Array.from({ length: months }, (_, index) => {
      const month = addMonths(first, index);
      return { start: index === 0 ? input.today : month, end: addDays(addMonths(month, 1), -1) };
    }),
  );
  // O mês em que o saldo acumulado fica mais baixo: é onde o caixa aperta.
  const lowest = rows.reduce((worst, row) => (row.cumulativeCents < worst.cumulativeCents ? row : worst), rows[0]);
  return { months: rows, ...totals, netCents: totals.inCents - totals.outCents, lowest: { month: lowest.start, cumulativeCents: lowest.cumulativeCents } };
}

export type Projection = ReturnType<typeof buildProjection>;
export type CashFlow = ReturnType<typeof buildCashFlow>;

/**
 * O que ainda vai sair do caixa de hoje até `until`: as parcelas a pagar que vencem no período e as que
 * já têm o pagamento marcado para depois de hoje (recorrências e folha geradas, que contam como pagas na
 * data delas). O que já foi pago até hoje não entra: esse dinheiro já saiu. O atrasado fica à parte.
 */
export function upcomingOutflows<T extends Outflow>(payables: T[], today: string, until: string): T[] {
  return payables.filter((item) => {
    const date = outflowDate(item);
    if (date > until) return false;
    return item.paid_on ? item.paid_on > today : date >= today;
  });
}

export interface WeekLoadDay {
  date: string;
  assessment: number;
  execution: number;
}

/** Visitas por dia nos próximos 7 dias, a partir de hoje, separadas por tipo. Canceladas não contam. */
export function buildWeekLoad(visits: Pick<VisitListItem, "visit_date" | "kind" | "status">[], today: string): WeekLoadDay[] {
  return Array.from({ length: 7 }, (_, index) => {
    const date = addDays(today, index);
    const onDay = visits.filter((visit) => visit.visit_date === date && visit.status !== "canceled");
    return {
      date,
      assessment: onDay.filter((visit) => visit.kind === "assessment").length,
      execution: onDay.filter((visit) => visit.kind === "execution").length,
    };
  });
}

export function buildHomeFinance(input: {
  today: string;
  revenues: Sized[];
  monthExpenses: Expense[];
  /** Contas que saem de hoje até o fim da janela (7 dias). */
  upcoming: (Outflow & { id: string; description: string })[];
  projected?: Sized[];
  trend?: HomeFinance["trend"];
  monthReceivedCents?: number;
  /** Pago no mês (parcelas de gastos). Sem ele, o caixa usa os gastos do mês. */
  monthPaidCents?: number;
  open?: Receivable[];
}): HomeFinance {
  const { today, revenues, monthExpenses, upcoming, projected = [], trend = [], monthReceivedCents = 0, open = [] } = input;
  const monthRevenueCents = sum(revenues);
  const monthExpenseCents = sum(monthExpenses);
  const monthPaidCents = input.monthPaidCents ?? monthExpenseCents;
  const receivables = summarizeOpen(open, today);
  return {
    trend,
    monthRevenueCents,
    monthExpenseCents,
    balanceCents: monthRevenueCents - monthExpenseCents,
    monthReceivedCents,
    monthPaidCents,
    cashCents: monthReceivedCents - monthPaidCents,
    overdueCents: receivables.overdueCents,
    overdueCount: receivables.overdueCount,
    receivableSoonCents: receivables.dueSoonCents,
    receivableSoonCount: receivables.dueSoonCount,
    dueSoonCents: sum(upcoming) + sum(projected),
    dueSoonCount: upcoming.length + projected.length,
    dueToday: upcoming.filter((item) => outflowDate(item) === today).map(({ id, description, amount_cents }) => ({ id, description, amount_cents })),
  };
}

/** Por quantos dias o Início lembra da visita técnica que não virou orçamento. */
export const ASSESSMENT_FOLLOW_UP_DAYS = 60;

export function createFinanceService(readers: FinanceReaders) {
  return {
    async getOverview(actor: ActorContext, month: string, today: string): Promise<FinanceOverview> {
      if (!permissionService.canManageFinance(actor.role)) {
        throw new AppError("forbidden", "Só o proprietário e o administrador acessam o financeiro");
      }
      const from = addMonths(month, -5);
      const to = addDays(addMonths(month, 1), -1);
      // Até o fim do último mês da projeção, que cobre também as semanas do fluxo.
      const flowUntil = addDays(addMonths(`${today.slice(0, 7)}-01`, PROJECTION_MONTHS), -1);
      // O pago vai até o fim da janela do fluxo: recorrências geradas já têm o pagamento marcado na data delas.
      const paidUntil = flowUntil > to ? flowUntil : to;
      const [revenues, expenses, openQuotes, received, open, templates, openPayables, paid, generated] = await Promise.all([
        readers.listRevenues(actor.companyId, from, to),
        readers.listExpenses(actor.companyId, from, to),
        readers.listOpenQuotes(actor.companyId),
        readers.listReceivedReceivables(actor.companyId, from, to),
        readers.listOpenReceivables(actor.companyId),
        readers.listExpenseTemplates(actor.companyId),
        readers.listOpenPayables(actor.companyId),
        readers.listPaidPayables(actor.companyId, from, paidUntil),
        readers.listGeneratedTemplateIds(actor.companyId, `${today.slice(0, 7)}-01`),
      ]);
      const generatedThisMonth = new Set(generated);
      return {
        ...buildFinanceOverview({ month, today, revenues, expenses, openQuotes, received, open, paid }),
        cashFlow: buildCashFlow({ today, open, payables: [...openPayables, ...paid], templates, generatedThisMonth }),
        projection: buildProjection({ today, open, payables: [...openPayables, ...paid], templates, generatedThisMonth }),
      };
    },

    /** Cada papel só recebe o que tem permissão de ver: finance fica null para o member. */
    async getHome(actor: ActorContext, today: string) {
      if (!permissionService.canManageSchedule(actor.role)) {
        throw new AppError("forbidden", "Sem permissão para acessar o início");
      }
      const tomorrow = addDays(today, 1);
      const followUpFrom = addDays(today, -ASSESSMENT_FOLLOW_UP_DAYS);
      const [visits, openQuotes, recentVisits, clientQuotes] = await Promise.all([
        readers.listVisits(actor.companyId, today, addDays(today, 6)),
        readers.listOpenQuotes(actor.companyId),
        // Visitas técnicas dos últimos dias que ainda não viraram orçamento: o cliente que esfria.
        readers.listVisits(actor.companyId, followUpFrom, today),
        readers.listClientQuoteDates(actor.companyId, followUpFrom),
      ]);
      const active = visits.filter((visit) => visit.status !== "canceled");

      let finance: HomeFinance | null = null;
      if (permissionService.canManageFinance(actor.role)) {
        const monthStart = `${today.slice(0, 7)}-01`;
        const monthEnd = addDays(addMonths(monthStart, 1), -1);
        const until = addDays(today, 7);
        // Seis meses de uma vez: o mês atual sai do mesmo resultado, para o gráfico.
        const trendStart = addMonths(monthStart, -5);
        const paidUntil = until > monthEnd ? until : monthEnd;
        const [sixMonthRevenues, sixMonthExpenses, templates, received, open, openPayables, paid, generated] = await Promise.all([
          readers.listRevenues(actor.companyId, trendStart, monthEnd),
          readers.listExpenses(actor.companyId, trendStart, monthEnd),
          readers.listExpenseTemplates(actor.companyId),
          readers.listReceivedReceivables(actor.companyId, trendStart, monthEnd),
          readers.listOpenReceivables(actor.companyId),
          readers.listOpenPayables(actor.companyId),
          readers.listPaidPayables(actor.companyId, trendStart, paidUntil),
          readers.listGeneratedTemplateIds(actor.companyId, monthStart),
        ]);
        const projected = projectUngeneratedRecurring(templates, today, until, new Set(generated));
        const overview = buildFinanceOverview({ month: monthStart, today, revenues: sixMonthRevenues, expenses: sixMonthExpenses, openQuotes: [], received, open, paid });
        finance = buildHomeFinance({
          today,
          revenues: overview.revenues,
          monthExpenses: overview.expenses,
          upcoming: upcomingOutflows([...openPayables, ...paid], today, until),
          projected,
          trend: overview.series,
          monthReceivedCents: overview.receivedCents,
          monthPaidCents: overview.paidCents,
          open,
        });
      }

      return {
        week: buildWeekLoad(active, today),
        today: active.filter((visit) => visit.visit_date === today),
        tomorrow: active.filter((visit) => visit.visit_date === tomorrow),
        awaitingReply: openQuotes.filter((quote) => quote.status === "sent"),
        awaitingClose: openQuotes.filter((quote) => quote.status === "approved"),
        forecast: buildForecast(openQuotes),
        assessmentsWithoutQuote: assessmentsWithoutQuote(recentVisits, clientQuotes),
        finance,
      };
    },
  };
}

export type FinanceService = ReturnType<typeof createFinanceService>;
