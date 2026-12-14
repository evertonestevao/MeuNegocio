import { formatDate } from "@/lib/dates";
import { formatCents } from "@/lib/money";
import type { QuoteStatus, VisitListItem } from "@/types/database";

/**
 * Do começo ao fim: da visita técnica ao dinheiro recebido, numa linha só. Cada etapa diz se já
 * aconteceu, se é a vez dela, se ainda vai chegar, se ficou de fora ou se o caminho parou ali.
 */
export type JourneyStepState = "done" | "current" | "pending" | "skipped" | "stopped";

export interface JourneyStep {
  key: "assessment" | "quote" | "approval" | "execution" | "billing" | "payment";
  title: string;
  state: JourneyStepState;
  detail: string;
  href?: string;
}

export interface JourneyInput {
  quote: {
    status: QuoteStatus;
    created_at: string;
    sent_at: string | null;
    approved_at: string | null;
    refused_at: string | null;
    closed_at: string | null;
    canceled_at?: string | null;
    total_cents: number;
    invoice_number?: string | null;
  };
  /** Visitas ligadas ao orçamento (técnicas e de execução). */
  visits: VisitListItem[];
  /** Quem aprovou: o nome dado no link ou quem autorizou, registrado pelo escritório. */
  approvedBy: string | null;
  /**
   * O faturado até aqui (soma das medições) e a data do último; null sem faturamento ou para quem não
   * vê o financeiro. Na medição, o contratado e quantas foram.
   */
  revenue: { amount_cents: number; competence_date: string; contracted_cents?: number; count?: number; invoice_numbers?: string | null } | null;
  /** Já recebido das parcelas; null para quem não vê o financeiro. */
  receivedCents: number | null;
  today: string;
  timezone: string;
}

const day = (timestamp: string, timezone: string) => new Date(timestamp).toLocaleDateString("pt-BR", { timeZone: timezone });
const short = (date: string) => formatDate(date).slice(0, 5);
const team = (visit: VisitListItem) => visit.employees.map((person) => person.name.split(" ")[0]).join(", ");
const byDate = (a: VisitListItem, b: VisitListItem) => `${a.visit_date}${a.starts_at}`.localeCompare(`${b.visit_date}${b.starts_at}`);

export function buildServiceJourney(input: JourneyInput): JourneyStep[] {
  const { quote, timezone, today } = input;
  const active = input.visits.filter((visit) => visit.status !== "canceled").toSorted(byDate);
  const assessments = active.filter((visit) => visit.kind === "assessment");
  const executions = active.filter((visit) => visit.kind === "execution");
  const approved = quote.status === "approved" || quote.status === "closed";
  const closed = quote.status === "closed";

  const steps: JourneyStep[] = [];

  // 1. Visita técnica: a primeira que foi feita (ou a que está agendada).
  const doneAssessment = assessments.find((visit) => visit.status === "completed" || visit.status === "in_progress");
  const nextAssessment = assessments.find((visit) => visit.status === "scheduled");
  if (doneAssessment) {
    steps.push({
      key: "assessment",
      title: "Visita técnica",
      state: "done",
      detail: `Em ${short(doneAssessment.visit_date)}${team(doneAssessment) ? ` · ${team(doneAssessment)}` : ""}`,
      href: `/dashboard/work-orders/${doneAssessment.id}`,
    });
  } else if (nextAssessment) {
    steps.push({ key: "assessment", title: "Visita técnica", state: "current", detail: `Agendada para ${short(nextAssessment.visit_date)}` });
  } else {
    // Orçamento sem visita técnica é um caminho normal: aparece neutro, não como pendência.
    steps.push({ key: "assessment", title: "Visita técnica", state: "skipped", detail: "Sem visita técnica" });
  }

  // 2. Orçamento: criado e enviado.
  steps.push({
    key: "quote",
    title: "Orçamento",
    state: quote.status === "draft" ? "current" : "done",
    detail: quote.sent_at ? `Enviado em ${day(quote.sent_at, timezone)}` : `Criado em ${day(quote.created_at, timezone)}, ainda não enviado`,
  });

  // 3. Aprovação, ou onde o caminho parou.
  if (approved && quote.approved_at) {
    steps.push({
      key: "approval",
      title: "Aprovação",
      state: "done",
      detail: `Aprovado em ${day(quote.approved_at, timezone)}${input.approvedBy ? ` por ${input.approvedBy}` : ""}`,
    });
  } else if (quote.status === "refused") {
    steps.push({ key: "approval", title: "Aprovação", state: "stopped", detail: `Recusado${quote.refused_at ? ` em ${day(quote.refused_at, timezone)}` : ""}` });
  } else if (quote.status === "canceled") {
    steps.push({ key: "approval", title: "Aprovação", state: "stopped", detail: `Cancelado${quote.canceled_at ? ` em ${day(quote.canceled_at, timezone)}` : ""}` });
  } else if (quote.status === "expired") {
    steps.push({ key: "approval", title: "Aprovação", state: "stopped", detail: "Venceu sem resposta" });
  } else if (quote.status === "sent") {
    steps.push({ key: "approval", title: "Aprovação", state: "current", detail: "Aguardando a resposta do cliente" });
  } else {
    steps.push({ key: "approval", title: "Aprovação", state: "pending", detail: "Depois de enviar" });
  }

  const stoppedEarly = !approved;

  // 4. Execução: visitas de execução ligadas ao serviço.
  const doneExecutions = executions.filter((visit) => visit.status === "completed");
  const nextExecution = executions.find((visit) => visit.status !== "completed" && visit.visit_date >= today) ?? executions.find((visit) => visit.status !== "completed");
  if (stoppedEarly) {
    steps.push({ key: "execution", title: "Execução", state: "pending", detail: "Depois da aprovação" });
  } else if (executions.length === 0) {
    steps.push({ key: "execution", title: "Execução", state: closed ? "skipped" : "current", detail: "Nenhuma visita de execução agendada" });
  } else if (nextExecution && !closed) {
    steps.push({
      key: "execution",
      title: "Execução",
      state: "current",
      detail: `${doneExecutions.length} de ${executions.length} ${executions.length === 1 ? "visita feita" : "visitas feitas"} · próxima em ${short(nextExecution.visit_date)}`,
    });
  } else {
    steps.push({
      key: "execution",
      title: "Execução",
      state: "done",
      detail: `${doneExecutions.length} ${doneExecutions.length === 1 ? "visita feita" : "visitas feitas"}${doneExecutions.length ? `, a última em ${short(doneExecutions[doneExecutions.length - 1].visit_date)}` : ""}`,
    });
  }

  // 5. Faturamento: de uma vez ou por medição.
  const invoices = input.revenue ? (input.revenue.invoice_numbers ?? quote.invoice_number ?? null) : null;
  const nf = invoices ? ` · NF ${invoices}` : "";
  const measurements = input.revenue?.count ?? 1;
  if (closed && input.revenue) {
    steps.push({
      key: "billing",
      title: "Faturamento",
      state: "done",
      detail:
        measurements > 1
          ? `${formatCents(input.revenue.amount_cents)} em ${measurements} medições, a última em ${formatDate(input.revenue.competence_date)}${nf}`
          : `${formatCents(input.revenue.amount_cents)} em ${formatDate(input.revenue.competence_date)}${nf}`,
    });
  } else if (approved && input.revenue) {
    steps.push({
      key: "billing",
      title: "Faturamento",
      state: "current",
      detail: `${formatCents(input.revenue.amount_cents)} de ${formatCents(input.revenue.contracted_cents ?? quote.total_cents)} faturado${nf}`,
    });
  } else if (approved) {
    // Uma vez de cada: enquanto a execução corre, faturar vem depois.
    const executing = steps[steps.length - 1].state === "current";
    steps.push({ key: "billing", title: "Faturamento", state: executing ? "pending" : "current", detail: "Falta concluir e faturar" });
  } else {
    steps.push({ key: "billing", title: "Faturamento", state: "pending", detail: "Depois do serviço" });
  }

  // 6. Recebimento: só para quem vê o financeiro.
  if (input.receivedCents !== null) {
    const total = input.revenue?.amount_cents ?? quote.total_cents;
    if (!closed && !input.revenue) {
      steps.push({ key: "payment", title: "Recebimento", state: "pending", detail: "Depois de faturar" });
    } else if (input.receivedCents >= total) {
      steps.push({ key: "payment", title: "Recebimento", state: "done", detail: `${formatCents(total)} recebido` });
    } else {
      steps.push({ key: "payment", title: "Recebimento", state: "current", detail: `${formatCents(input.receivedCents)} de ${formatCents(total)} recebido` });
    }
  }

  return steps;
}
