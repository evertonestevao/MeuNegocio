import { z } from "zod";
import { AppError } from "@/lib/errors";
import type { PaymentGateway } from "@/adapters/payment/PaymentGateway";
import type { NormalizedPaymentEvent } from "@/types/billing";
import type { Plan, Subscription } from "@/types/database";
import { isBetterPlanForOwner, isNoChargePlan, planMonthlyCents, planTermPayments } from "@/config/planFeatures";
import { todayInTimezone } from "@/lib/dates";
import { DEFAULT_TRIAL_DAYS } from "@/config/paymentMethods";

/**
 * Regras de negócio de billing. Sem I/O direto: o repositório é injetado,
 * o que mantém as regras testáveis (Vitest) e o Supabase trocável.
 */

export interface BillingRepository {
  getPlanById(planId: string): Promise<Plan | null>;
  getPlanByCode(code: string): Promise<Plan | null>;
  /** Assinatura não soft-deletada da empresa (única, por índice parcial). */
  getActiveSubscription(companyId: string): Promise<Subscription | null>;
  findSubscriptionByExternalId(externalId: string): Promise<Subscription | null>;
  /** Assinatura cujo termo (renovado) tinha este id: evento dele é de um termo que já acabou. */
  findSubscriptionByEndedExternalId(externalId: string): Promise<Subscription | null>;
  insertSubscription(data: Partial<Subscription>): Promise<Subscription>;
  updateSubscription(id: string, data: Partial<Subscription>): Promise<Subscription>;
  /** Membros ativos (deleted_at null) — cada um ocupa um seat. */
  countActiveMembers(companyId: string): Promise<number>;
  /** Convites pendentes também reservam seat (o convidado vai entrar). */
  countPendingInvites(companyId: string): Promise<number>;
  /** A empresa já teve alguma assinatura, inclusive teste ou histórico apagado? Teste grátis é um só. */
  /** Por dono: o dono da empresa já testou ou assinou em alguma empresa dele? */
  ownerHasSubscriptionHistory(companyId: string): Promise<boolean>;
  /** Ativa o plano piloto da empresa (função do banco, que reconfere plano, proprietário e e-mail liberado). */
  activatePilot(params: { companyId: string; planId: string; userId: string }): Promise<Subscription>;
  /** Encerra o piloto: a assinatura vai para o histórico e o e-mail dos proprietários sai da lista do plano. */
  endPilot(params: { companyId: string; actorId: string }): Promise<EndedPilot>;
  /** Prorroga a cortesia com prazo em N dias (contados de hoje, se já venceu). */
  extendCourtesy(params: { companyId: string; days: number }): Promise<Subscription>;
  /** Planos de cortesia com prazo que o proprietário da empresa já usou: não voltam para ele. */
  usedCourtesyPlanIds(companyId: string): Promise<string[]>;
}

/** O que o encerramento do piloto fez, para a auditoria. */
export interface EndedPilot {
  subscriptionId: string;
  planId: string;
  removedEmails: string[];
}

/** Fotografia do uso de seats de uma empresa. */
export interface SeatUsage {
  /** Seats inclusos no plano (features.max_members); null = ilimitado. */
  included: number | null;
  /** Seats em uso: membros ativos + convites pendentes. */
  used: number;
  /** Seats além do incluso (0 quando ilimitado ou dentro do limite). */
  extraSeats: number;
  /** Custo mensal dos extras em centavos (extraSeats * preço contratado). */
  extraCostCents: number;
  /** false quando as vagas acabaram e o plano não vende membro extra. */
  canAddSeat: boolean;
}

export interface PaymentEventResult {
  /** Assinatura encerrada por estorno, para o chamador registrar e encerrar vínculos. */
  endedSubscription?: Subscription;
  /** Nada foi aplicado (evento de termo já encerrado, ou sem assinatura correspondente): não vai para a auditoria. */
  ignored?: boolean;
}

/** Plano usado quando a empresa não tem assinatura ativa. */
export const DEFAULT_PLAN_CODE = "free";

/** Teste grátis: dias e plano, com tudo liberado. */
export const TRIAL_DAYS = DEFAULT_TRIAL_DAYS;
export const TRIAL_PLAN_CODE = "pro";
/**
 * Teste sem cartão oferecido na tela de assinar. Desligado por decisão comercial: por enquanto só o
 * teste com cartão. Quem já está num teste sem cartão segue até o fim dele.
 */
export const CARDLESS_TRIAL_OFFERED = false;

/** Teste sem cartão: assinatura em teste, sem gateway, que não renova e acaba no fim do período. */
export function isCardlessTrial(subscription: Subscription | null): boolean {
  return subscription !== null && subscription.status === "trialing" && !subscription.renews && !subscription.external_subscription_id;
}

/** Como a empresa está: com acesso, em teste (e até quando) ou sem assinatura, e se ainda pode testar. */
export interface AccessState {
  hasAccess: boolean;
  /** Teste sem cartão em andamento: termina em trialEndsAt. */
  inCardlessTrial: boolean;
  trialEndsAt: string | null;
  /** Ainda não usou o teste grátis. */
  trialAvailable: boolean;
  /** Cortesia com prazo em andamento: último dia de uso (AAAA-MM-DD, Brasília). */
  courtesyEndsOn: string | null;
}

export function trialEndsAt(now: Date = new Date()): string {
  return new Date(now.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

/**
 * Assinatura do plano piloto: ativa, sem gateway e sem data de fim. Dá acesso enquanto existir, e só o
 * super admin a encerra. Não é paga: fica fora da receita, da troca de plano e do cancelamento.
 */
export function isPilotSubscription(subscription: Subscription | null): boolean {
  return (
    subscription !== null &&
    subscription.status === "active" &&
    subscription.renews &&
    !subscription.external_subscription_id &&
    subscription.current_period_end === null
  );
}

/**
 * Cortesia com prazo: sem cobrança, sem gateway e com data de fim. Não renova: no dia seguinte ao último
 * dia o acesso pausa sozinho e a empresa escolhe um plano pago. O super admin prorroga ou encerra antes.
 */
export function isCourtesyWithDeadline(subscription: Subscription | null): boolean {
  return (
    subscription !== null &&
    subscription.is_courtesy === true &&
    subscription.status === "active" &&
    !subscription.external_subscription_id &&
    subscription.current_period_end !== null
  );
}

export const COURTESY_TIMEZONE = "America/Sao_Paulo";

/** Último dia de uso da cortesia: o fim é a meia-noite (Brasília) seguinte a ele. */
export function courtesyLastDay(periodEnd: string): string {
  return todayInTimezone(COURTESY_TIMEZONE, new Date(Date.parse(periodEnd) - 1000));
}

/** Dias de prorrogação que o super admin pode dar de uma vez. */
export const COURTESY_EXTENSION_DAYS = 7;
/** A faixa "sua cortesia acaba em..." aparece nos últimos dias. */
export const COURTESY_BANNER_DAYS = 3;

/** Dias que faltam até o último dia da cortesia: 0 = hoje é o último dia. */
export function courtesyDaysLeft(lastDay: string, now: Date = new Date()): number {
  return Math.round((Date.parse(lastDay) - Date.parse(todayInTimezone(COURTESY_TIMEZONE, now))) / 86_400_000);
}

/** Status de assinatura que dão acesso às features do plano. */
const ACCESS_STATUSES: ReadonlySet<Subscription["status"]> = new Set([
  "trialing",
  "active",
  "past_due", // carência: acesso mantido enquanto o gateway tenta cobrar
]);

/**
 * A assinatura dá acesso ao plano agora? Cancelada ou parcelada, que não renova,
 * mantém o plano até o fim do período. Mesma regra de public.company_plan_terms, no banco.
 */
export function hasPlanAccess(subscription: Subscription, now: Date = new Date()): boolean {
  const withinPeriod = subscription.current_period_end !== null && new Date(subscription.current_period_end) > now;
  if (subscription.status === "canceled") return withinPeriod;
  if (!ACCESS_STATUSES.has(subscription.status)) return false;
  return subscription.renews || withinPeriod;
}

/* -------------------------------------------------------------------------------------------------
 * Plano em ciclo (anual em 12x, semestral, trimestral) com fidelidade.
 *
 * No gateway, a assinatura é mensal e sem fim; o ciclo contratado é do sistema (term_ends_at). Cada
 * parcela paga estende o acesso por um mês (como no mensal). A parcela que começa depois do fim do
 * ciclo abre o ciclo seguinte (renovação). Cancelar no meio do ciclo só desliga a renovação: o gateway
 * ganha uma data final e as parcelas restantes seguem até o fim do ciclo, com acesso até lá.
 * ------------------------------------------------------------------------------------------------- */

const DAY_MS = 24 * 60 * 60 * 1000;
/** O Stripe cobra o ciclo de forma nativa (preço anual): o ciclo do sistema não se aplica a ele. */
const NATIVE_CYCLE_GATEWAYS: ReadonlySet<string> = new Set(["stripe"]);
/** Folga nas datas do ciclo: o vencimento no gateway pode cair alguns dias antes ou depois (dia 31, ajuste de mês). */
const TERM_SLACK_MS = 7 * DAY_MS;
/** Duração média de um mês, para contar parcelas entre duas datas. */
const MONTH_MS = 30.44 * DAY_MS;

/** A mesma data `months` meses depois (ou antes), limitada ao último dia do mês: 31/01 + 1 = 28/02. */
export function addMonths(iso: string, months: number): string {
  const date = new Date(iso);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  return date.toISOString();
}

/** `iso` já chegou em `limit` (com a folga de dias do gateway)? */
function reached(iso: string | null, limit: string): boolean {
  return iso !== null && Date.parse(iso) >= Date.parse(limit) - TERM_SLACK_MS;
}

/** A assinatura cobra todo mês no gateway: mensal, em ciclo, ou em ciclo com a renovação desligada (até o fim dele). */
export function chargesMonthly(subscription: Pick<Subscription, "renews" | "term_ends_at">): boolean {
  return subscription.renews || Boolean(subscription.term_ends_at);
}

/** Parcelas do ciclo ainda a cobrar depois do período já pago (0 = a última já foi paga, ou não é plano em ciclo). */
export function remainingInstallments(subscription: Pick<Subscription, "term_ends_at" | "current_period_end">): number {
  if (!subscription.term_ends_at || !subscription.current_period_end) return 0;
  const left = Date.parse(subscription.term_ends_at) - Date.parse(subscription.current_period_end);
  return Math.max(0, Math.round(left / MONTH_MS));
}

/**
 * Cancelar agora tem fidelidade? Só no plano em ciclo já cobrado (fora do teste) e com parcelas a vencer.
 * No teste nada foi cobrado; depois da última parcela, o ciclo já está pago: nos dois casos, cancela na hora.
 */
export function hasCommitment(subscription: Pick<Subscription, "status" | "renews" | "term_ends_at" | "current_period_end">): boolean {
  return (
    subscription.renews &&
    Boolean(subscription.term_ends_at) &&
    (subscription.status === "active" || subscription.status === "past_due") &&
    remainingInstallments(subscription) > 0
  );
}

/** Plano em ciclo com a renovação desligada que ainda não acabou (as parcelas restantes seguem). */
export function isEndingAtTermEnd(subscription: Pick<Subscription, "status" | "renews" | "term_ends_at" | "external_subscription_id">, now: Date = new Date()): boolean {
  return (
    !subscription.renews &&
    Boolean(subscription.external_subscription_id) &&
    (subscription.status === "active" || subscription.status === "past_due") &&
    Boolean(subscription.term_ends_at) &&
    Date.parse(subscription.term_ends_at!) > now.getTime()
  );
}

/** Data final das cobranças no gateway para parar no fim do ciclo: entre a última parcela e a primeira do ciclo seguinte. */
export function chargesEndDate(termEndsAt: string): string {
  return new Date(Date.parse(termEndsAt) - 15 * DAY_MS).toISOString().slice(0, 10);
}

/** Valor mensal cobrado no gateway: a parcela do plano (total ÷ parcelas) e os membros extras. */
export function gatewayMonthlyCents(
  plan: Pick<Plan, "billing_interval" | "term_payments" | "price_cents">,
  priceCents: number,
  extraSeatPriceCents: number,
  extraSeats: number,
): number {
  return planMonthlyCents(plan, priceCents) + extraSeats * planMonthlyCents(plan, extraSeatPriceCents);
}

/**
 * Empresa e plano do evento só valem com ids no formato do banco (uuid). Referência mal formada
 * (digitada à mão no gateway, de teste ou de outro sistema) vira "sem empresa": o evento é
 * ignorado com 200 em vez de estourar na consulta, o que pausaria a fila do gateway.
 */
export function withValidReference(event: NormalizedPaymentEvent): NormalizedPaymentEvent {
  const valid = (id: string | null) => id !== null && z.uuid().safeParse(id).success;
  if ((event.companyId === null || valid(event.companyId)) && (event.planId === null || valid(event.planId))) return event;
  console.warn(`[billing] referência de empresa/plano inválida ignorada (gateway=${event.gateway}, sub=${event.externalSubscriptionId ?? "-"})`);
  return { ...event, companyId: null, planId: null };
}

export function createBillingService(repo: BillingRepository) {
  /** Plano efetivo da empresa: o da assinatura válida, senão o plano free. */
  async function getEffectivePlan(companyId: string): Promise<Plan | null> {
    const subscription = await repo.getActiveSubscription(companyId);
    if (subscription && hasPlanAccess(subscription)) {
      const plan = await repo.getPlanById(subscription.plan_id);
      if (plan) return plan;
    }
    return repo.getPlanByCode(DEFAULT_PLAN_CODE);
  }

  /** Preços que valem para a empresa: os contratados, ou os do plano free sem assinatura. */
  async function getEffectivePrices(
    companyId: string,
    plan: Plan | null,
  ): Promise<{ baseCents: number; extraSeatCents: number }> {
    const subscription = await repo.getActiveSubscription(companyId);
    if (subscription && hasPlanAccess(subscription)) {
      return {
        baseCents: subscription.contracted_price_cents,
        extraSeatCents: subscription.contracted_extra_seat_price_cents,
      };
    }
    return { baseCents: plan?.price_cents ?? 0, extraSeatCents: plan?.extra_seat_price_cents ?? 0 };
  }

  /**
   * Ponto ÚNICO de checagem de feature/limite por plano (plano §9).
   * - valor booleano em plan.features: retorna ele
   * - valor numérico: true se > 0 (o limite em si vem de getFeatureLimit)
   * - ausente: false (feature não incluída no plano)
   */
  async function canAccessFeature(companyId: string, featureKey: string): Promise<boolean> {
    const plan = await getEffectivePlan(companyId);
    const value = plan?.features[featureKey];
    if (typeof value === "boolean") return value;
    if (typeof value === "number") return value > 0;
    return false;
  }

  /** Limite numérico da feature no plano efetivo (null = sem limite definido). */
  async function getFeatureLimit(companyId: string, featureKey: string): Promise<number | null> {
    const plan = await getEffectivePlan(companyId);
    const value = plan?.features[featureKey];
    return typeof value === "number" ? value : null;
  }

  /**
   * Fim do ciclo depois de um período que começa em `periodStart`. Plano mensal: sem ciclo. Plano em
   * ciclo: o primeiro começa aqui (assinatura nova no sistema ou troca de plano que entra agora); a
   * parcela que começa no fim do ciclo abre o seguinte, se a renovação está ligada. Repetir o evento não
   * avança de novo: a parcela já não começa no fim do ciclo novo.
   */
  async function nextTermEnd(existing: Subscription, planId: string, periodStart: string, switchNow: boolean): Promise<string | null> {
    const plan = await repo.getPlanById(planId);
    const termPayments = plan ? planTermPayments(plan) : 1;
    if (termPayments <= 1) return null;
    if (switchNow || !existing.term_ends_at) return addMonths(periodStart, termPayments);
    if (existing.renews && reached(periodStart, existing.term_ends_at)) return addMonths(existing.term_ends_at, termPayments);
    return existing.term_ends_at;
  }

  /**
   * Aplica um evento normalizado de webhook à tabela subscriptions.
   * Idempotente por externalSubscriptionId: evento repetido só re-grava o
   * mesmo estado. Chamado apenas no servidor (service_role), pois webhook
   * não tem sessão de usuário.
   */
  async function applyPaymentEvent(
    event: NormalizedPaymentEvent,
    gateway?: Pick<PaymentGateway, "cancelSubscription">,
  ): Promise<PaymentEventResult> {
    if (event.type === "ignored") return {};
    if (event.type === "payment.refunded") return endSubscriptionAfterRefund(event, gateway);
    if (!event.externalSubscriptionId) {
      throw new AppError("payment_error", "Evento de pagamento sem id de assinatura");
    }

    const existing = await repo.findSubscriptionByExternalId(event.externalSubscriptionId);

    if (!existing) {
      // Evento de um termo que já foi renovado (o id agora é o do termo novo): repetido, atrasado ou o
      // aviso de que o termo antigo foi encerrado. Não é assinatura nova (tratá-lo assim duplicaria a
      // linha e a renovação) nem cancelamento do cliente: não muda nada e não entra na auditoria.
      if (await repo.findSubscriptionByEndedExternalId(event.externalSubscriptionId)) return { ignored: true };
      if (event.type !== "subscription.activated") return { ignored: true }; // evento órfão: nada a atualizar
      if (!event.companyId || !event.planId) {
        // Ativação que não dá para atribuir a uma empresa/plano: ignora em vez de falhar.
        // Falhar aqui travaria a fila sequencial do gateway e seguraria os próximos eventos.
        console.warn(`[billing] ativação ignorada sem company_id/plan_id (gateway=${event.gateway}, sub=${event.externalSubscriptionId ?? "-"})`);
        return { ignored: true };
      }
      // Reassinatura: a assinatura anterior (ex.: cancelada) ainda ocupa o índice
      // único por empresa. Vai para o histórico para a nova poder entrar.
      const previous = await repo.getActiveSubscription(event.companyId);
      // Assinou outro plano durante o teste com cartão: a assinatura do teste segue viva no gateway e
      // cobraria na data prometida, além da nova. Cancela antes de gravar; se o gateway falhar, o
      // webhook é reenviado e tenta de novo (cancelar duas vezes não dá erro no Asaas).
      if (
        previous?.status === "trialing" &&
        previous.external_subscription_id &&
        previous.external_subscription_id !== event.externalSubscriptionId
      ) {
        if (!gateway) throw new AppError("payment_error", "Troca durante o teste sem gateway para encerrar a assinatura anterior");
        await gateway.cancelSubscription(previous.external_subscription_id);
      }
      if (previous) {
        await repo.updateSubscription(previous.id, { deleted_at: new Date().toISOString() });
      }
      // Plano em ciclo: o primeiro ciclo começa na primeira cobrança (no fim do teste, se houver).
      const plan = NATIVE_CYCLE_GATEWAYS.has(event.gateway) ? null : await repo.getPlanById(event.planId);
      const termPayments = plan ? planTermPayments(plan) : 1;
      const firstCharge = event.trialEndsAt ?? event.currentPeriodStart ?? new Date().toISOString();
      await repo.insertSubscription({
        company_id: event.companyId,
        plan_id: event.planId,
        // Teste com cartão: o gateway só cobra no fim do teste.
        status: event.trialEndsAt ? "trialing" : "active",
        external_subscription_id: event.externalSubscriptionId,
        external_customer_id: event.externalCustomerId,
        current_period_start: event.currentPeriodStart,
        current_period_end: event.currentPeriodEnd,
        cancel_at_period_end: event.cancelAtPeriodEnd,
        renews: !event.nonRenewing,
        term_ends_at: termPayments > 1 && !event.nonRenewing ? addMonths(firstCharge, termPayments) : null,
        gateway_provider: event.gatewayProvider ?? event.gateway,
        // O termo anterior acabou: evento dele, daqui em diante, é ignorado (inclui o que foi trocado de plano).
        ended_external_ids: previous
          ? [...(previous.ended_external_ids ?? []), ...(previous.external_subscription_id ? [previous.external_subscription_id] : [])]
          : [],
      });
      return {};
    }

    // Compra parcelada antiga (sem ciclo no sistema): cada parcela confirmada chega como um evento, o
    // período é o da compra e não muda, e parcela atrasada que chega depois de um estorno não reabre o
    // acesso. O plano em ciclo com a renovação desligada segue a regra normal: cada parcela paga estende.
    if (!existing.renews && !existing.term_ends_at && (event.type === "subscription.activated" || event.type === "subscription.updated")) {
      if (existing.status === "past_due") await repo.updateSubscription(existing.id, { status: "active" });
      return {};
    }

    switch (event.type) {
      case "subscription.activated":
      case "subscription.updated": {
        // O período nunca anda para trás: no cartão, o PAYMENT_RECEIVED de uma cobrança chega ~30 dias
        // depois do CONFIRMED, quando a cobrança seguinte já pode ter estendido o acesso.
        const olderPeriod =
          event.currentPeriodEnd !== null &&
          existing.current_period_end !== null &&
          new Date(event.currentPeriodEnd) < new Date(existing.current_period_end);
        // Período novo que começa: pode trazer a troca de plano agendada e abrir o ciclo seguinte.
        const periodStart = olderPeriod ? null : event.currentPeriodStart;
        const switchNow =
          existing.scheduled_plan_id !== null && existing.scheduled_change_at !== null && reached(periodStart, existing.scheduled_change_at);
        // Com troca agendada ainda por vir, o plano é o atual (a referência do gateway pode já apontar o novo).
        const planId = switchNow ? existing.scheduled_plan_id! : existing.scheduled_plan_id ? existing.plan_id : (event.planId ?? existing.plan_id);
        const term =
          periodStart && !NATIVE_CYCLE_GATEWAYS.has(event.gateway) ? await nextTermEnd(existing, planId, periodStart, switchNow) : existing.term_ends_at;
        await repo.updateSubscription(existing.id, {
          // Teste em andamento (trialEndsAt) segue "em teste"; evento duplicado de
          // cobrança criada não antecipa a ativação. Sem teste, fica ativa.
          status: event.trialEndsAt ? "trialing" : "active",
          plan_id: planId,
          term_ends_at: term,
          ...(switchNow ? { scheduled_plan_id: null, scheduled_change_at: null, scheduled_external_subscription_id: null } : {}),
          ...(olderPeriod
            ? {}
            : {
                current_period_start: event.currentPeriodStart ?? existing.current_period_start,
                current_period_end: event.currentPeriodEnd ?? existing.current_period_end,
              }),
          cancel_at_period_end: event.cancelAtPeriodEnd,
        });
        break;
      }
      case "subscription.canceled":
        // Troca agendada: o cancelamento é o da assinatura antiga, que foi encerrada de propósito.
        // A assinatura nova já existe no gateway e assume na data; o cliente segue com acesso.
        if (existing.scheduled_external_subscription_id) return { ignored: true };
        await repo.updateSubscription(existing.id, { status: "canceled" });
        break;
      case "payment.failed":
        await repo.updateSubscription(existing.id, { status: "past_due" });
        break;
    }
    return {};
  }

  /**
   * Estorno integral da cobrança do período atual encerra a assinatura na hora: o
   * período deixou de estar pago. Parcial ou de cobrança antiga não muda nada, para
   * uma correção de valor não derrubar quem está em dia. Sem saber a qual período o
   * estorno se refere, também não muda. Na compra parcelada, todas as parcelas são do
   * mesmo período, então qualquer estorno integral encerra.
   */
  async function endSubscriptionAfterRefund(
    event: NormalizedPaymentEvent,
    gateway?: Pick<PaymentGateway, "cancelSubscription">,
  ): Promise<PaymentEventResult> {
    if (!event.refund || event.refund.refundedCents !== null) return {};
    if (!event.externalSubscriptionId) return {};

    const subscription = await repo.findSubscriptionByExternalId(event.externalSubscriptionId);
    if (!subscription) return {};
    const monthly = chargesMonthly(subscription);
    if (monthly) {
      if (!event.currentPeriodStart || !subscription.current_period_start) return {};
      if (new Date(event.currentPeriodStart) < new Date(subscription.current_period_start)) return {};
    }

    // Antes de gravar: se o gateway falhar, o webhook é reenviado e tenta de novo.
    // Assinatura já cancelada não tem mais o que parar no gateway.
    if (monthly && subscription.status !== "canceled") {
      if (!gateway) throw new AppError("payment_error", "Estorno sem gateway para encerrar a assinatura");
      await gateway.cancelSubscription(event.externalSubscriptionId);
    }
    const ended = await repo.updateSubscription(subscription.id, {
      status: "canceled",
      cancel_at_period_end: false,
      current_period_end: new Date().toISOString(),
    });
    return { endedSubscription: ended };
  }

  /**
   * Uso de seats da empresa (billing por assento). Exceder o incluso vira
   * cobrança extra; sem preço de extra, não há como exceder e o convite é
   * recusado. Limite ausente/não numérico = ilimitado.
   */
  async function getSeatUsage(companyId: string): Promise<SeatUsage> {
    const [plan, members, invites] = await Promise.all([
      getEffectivePlan(companyId),
      repo.countActiveMembers(companyId),
      repo.countPendingInvites(companyId),
    ]);
    const { extraSeatCents } = await getEffectivePrices(companyId, plan);
    const used = members + invites;
    const rawIncluded = plan?.features["max_members"];
    const included = typeof rawIncluded === "number" ? rawIncluded : null;
    const extraSeats = included === null ? 0 : Math.max(0, used - included);
    return {
      included,
      used,
      extraSeats,
      extraCostCents: extraSeats * extraSeatCents,
      canAddSeat: included === null || used < included || extraSeatCents > 0,
    };
  }

  /**
   * Recalcula os seats extras e sincroniza a quantidade no gateway.
   * Sem assinatura ativa (plano free) ou já cancelada não há o que cobrar — no-op.
   * Chamar após convite criado/revogado e membro removido.
   */
  async function syncSeatsWithGateway(
    companyId: string,
    gateway: PaymentGateway,
    extraSeatExternalPriceId: string | null,
  ): Promise<SeatUsage> {
    const usage = await getSeatUsage(companyId);
    const subscription = await repo.getActiveSubscription(companyId);
    if (
      subscription &&
      chargesMonthly(subscription) &&
      ACCESS_STATUSES.has(subscription.status) &&
      subscription.external_subscription_id
    ) {
      // O gateway cobra por mês: no plano em ciclo, a parcela (total ÷ parcelas). Com troca de plano já
      // aplicada no gateway, o valor que vale é o do plano novo.
      const billed = await billedPlan(subscription);
      if (billed) {
        await gateway.syncExtraSeats({
          externalSubscriptionId: subscription.external_subscription_id,
          quantity: usage.extraSeats,
          unitPriceCents: planMonthlyCents(billed.plan, billed.extraSeatCents),
          basePriceCents: planMonthlyCents(billed.plan, billed.priceCents),
          externalPriceId: extraSeatExternalPriceId,
        });
      }
    }
    return usage;
  }

  /** Sem assinatura válida, a empresa vê a tela de assinar; o teste grátis só aparece uma vez. */
  async function getAccessState(companyId: string, now: Date = new Date()): Promise<AccessState> {
    const subscription = await repo.getActiveSubscription(companyId);
    const hasAccess = subscription !== null && hasPlanAccess(subscription, now);
    const cardless = hasAccess && isCardlessTrial(subscription);
    return {
      hasAccess,
      inCardlessTrial: cardless,
      trialEndsAt: cardless ? subscription!.current_period_end : null,
      trialAvailable: !(await repo.ownerHasSubscriptionHistory(companyId)),
      courtesyEndsOn: hasAccess && isCourtesyWithDeadline(subscription) ? courtesyLastDay(subscription!.current_period_end!) : null,
    };
  }

  /**
   * Ativa o plano piloto: sem gateway, sem cobrança e sem prazo. O banco reconfere tudo (plano privado de
   * preço 0, ator proprietário, e-mail na lista do plano); aqui só se barra o que não é piloto antes.
   */
  async function activatePilot(companyId: string, plan: Plan | null, userId: string): Promise<Subscription> {
    if (!plan || !plan.is_active || plan.billing_interval !== "month" || !isNoChargePlan(plan)) {
      throw new AppError("not_found", "Plano não encontrado");
    }
    return repo.activatePilot({ companyId, planId: plan.id, userId });
  }

  /** Encerra o piloto da empresa. Os dados dela ficam como estão; sem assinatura válida, ela cai em /assinar. */
  async function endPilot(companyId: string, actorId: string): Promise<EndedPilot> {
    return repo.endPilot({ companyId, actorId });
  }

  /** Prorroga a cortesia com prazo. 1 a 90 dias; o banco confere de novo. */
  async function extendCourtesy(companyId: string, days: number): Promise<Subscription> {
    if (!Number.isInteger(days) || days < 1 || days > 90) throw new AppError("validation_error", "Prorrogue de 1 a 90 dias.");
    return repo.extendCourtesy({ companyId, days });
  }

  /** Planos sem cobrança que a empresa pode ativar: some a cortesia com prazo que o proprietário já usou. */
  async function courtesyPlansAvailable<T extends { id: string; noCharge: boolean }>(companyId: string, plans: T[]): Promise<T[]> {
    if (!plans.some((plan) => plan.noCharge)) return plans;
    const used = new Set(await repo.usedCourtesyPlanIds(companyId));
    return plans.filter((plan) => !plan.noCharge || !used.has(plan.id));
  }

  /**
   * Teste sem cartão (TRIAL_DAYS), com o plano completo. Um por DONO (não por empresa:
   * criar empresa não tem limite). Grava com service_role: quem chama já conferiu
   * que o ator é o proprietário.
   */
  async function startCardlessTrial(companyId: string, now: Date = new Date()): Promise<Subscription> {
    if (await repo.ownerHasSubscriptionHistory(companyId)) {
      throw new AppError("conflict", "Você já usou o teste grátis. Assine para continuar.");
    }
    const plan = await repo.getPlanByCode(TRIAL_PLAN_CODE);
    if (!plan) throw new AppError("internal_error", "Plano do teste não encontrado", TRIAL_PLAN_CODE);
    return repo.insertSubscription({
      company_id: companyId,
      plan_id: plan.id,
      status: "trialing",
      current_period_start: now.toISOString(),
      current_period_end: trialEndsAt(now),
      cancel_at_period_end: false,
      renews: false,
      external_subscription_id: null,
      external_customer_id: null,
    });
  }

  /** A troca agendada já foi aplicada no gateway (o valor cobrado já é o do plano novo)? */
  function switchAppliedInGateway(subscription: Subscription, current: Plan): boolean {
    if (!subscription.scheduled_plan_id) return false;
    // Mensal: o valor muda quando a troca é agendada. Em ciclo: quando a última parcela é paga.
    if (planTermPayments(current) === 1 || !subscription.term_ends_at) return true;
    return reached(subscription.current_period_end, subscription.term_ends_at);
  }

  /** Plano e preços que o gateway cobra hoje desta assinatura. */
  async function billedPlan(subscription: Subscription): Promise<{ plan: Plan; priceCents: number; extraSeatCents: number } | null> {
    const current = await repo.getPlanById(subscription.plan_id);
    if (!current) return null;
    if (switchAppliedInGateway(subscription, current)) {
      const target = await repo.getPlanById(subscription.scheduled_plan_id!);
      if (target) return { plan: target, priceCents: target.price_cents, extraSeatCents: target.extra_seat_price_cents };
    }
    return { plan: current, priceCents: subscription.contracted_price_cents, extraSeatCents: subscription.contracted_extra_seat_price_cents };
  }

  /** Muda o valor no gateway para o do plano novo (com os membros extras de hoje). */
  async function chargeTargetPlan(
    subscription: Subscription,
    target: Plan,
    gateway: Pick<PaymentGateway, "changeSubscriptionValue">,
  ): Promise<void> {
    const usage = await getSeatUsage(subscription.company_id);
    await gateway.changeSubscriptionValue(
      subscription.external_subscription_id!,
      gatewayMonthlyCents(target, target.price_cents, target.extra_seat_price_cents, usage.extraSeats),
      `${subscription.company_id}:${target.id}`,
    );
  }

  /**
   * Agenda a troca para um plano melhor. Nada muda hoje: o plano novo entra no fim do período já pago
   * (mensal) ou no fim do ciclo (plano em ciclo, que tem fidelidade). A mesma assinatura do gateway
   * continua, no mesmo cartão: só o valor muda, a partir da cobrança que abre o plano novo.
   * - Mensal: o valor muda já, e a cobrança seguinte (fim do período) vem no valor novo.
   * - Em ciclo: o valor muda quando a última parcela do ciclo é paga (ver afterPayment).
   */
  async function scheduleSwitch(
    companyId: string,
    target: Plan,
    gateway: Pick<PaymentGateway, "changeSubscriptionValue">,
  ): Promise<Subscription> {
    const sub = await repo.getActiveSubscription(companyId);
    if (!sub || !sub.renews || sub.status !== "active" || !sub.external_subscription_id || !sub.current_period_end) {
      throw new AppError("conflict", "A troca de plano só vale para assinatura ativa com renovação automática.");
    }
    if (sub.scheduled_plan_id) {
      throw new AppError("conflict", "Já existe uma troca agendada. Ela entra no fim do período.");
    }
    const current = await repo.getPlanById(sub.plan_id);
    if (!current) throw new AppError("not_found", "Plano atual não encontrado");
    if (!target.is_active || target.deleted_at) throw new AppError("not_found", "Plano indisponível");
    if (!isBetterPlanForOwner(current, planMonthlyCents(current, sub.contracted_price_cents), target)) {
      throw new AppError("validation_error", "Este plano não está disponível para troca.");
    }
    const inCycle = planTermPayments(current) > 1 && Boolean(sub.term_ends_at);
    const changeAt = inCycle ? sub.term_ends_at! : sub.current_period_end;
    if (new Date(changeAt).getTime() <= Date.now()) {
      throw new AppError("conflict", "O período atual terminou. Aguarde a próxima cobrança para trocar.");
    }
    const scheduled = { ...sub, scheduled_plan_id: target.id };
    // Primeiro o gateway: se falhar, nada fica agendado pela metade.
    if (switchAppliedInGateway(scheduled, current)) await chargeTargetPlan(sub, target, gateway);
    return repo.updateSubscription(sub.id, { scheduled_plan_id: target.id, scheduled_change_at: changeAt });
  }

  /**
   * Depois de uma parcela paga: se ela foi a última do ciclo e há troca agendada, a cobrança seguinte (já
   * gerada pelo gateway) passa para o valor do plano novo. Repetir não muda nada. Devolve se mudou o valor.
   */
  async function afterPayment(
    event: NormalizedPaymentEvent,
    gateway: Pick<PaymentGateway, "changeSubscriptionValue">,
  ): Promise<boolean> {
    if (event.type !== "subscription.activated" || !event.payment || !event.externalSubscriptionId) return false;
    const sub = await repo.findSubscriptionByExternalId(event.externalSubscriptionId);
    if (!sub?.scheduled_plan_id || !sub.renews || !sub.term_ends_at) return false;
    const current = await repo.getPlanById(sub.plan_id);
    if (!current || planTermPayments(current) === 1 || !reached(sub.current_period_end, sub.term_ends_at)) return false;
    const target = await repo.getPlanById(sub.scheduled_plan_id);
    if (!target || target.deleted_at || !target.is_active) return false;
    await chargeTargetPlan(sub, target, gateway);
    return true;
  }

  /** O que o cancelamento fez: parou já, ou desligou a renovação e as parcelas seguem até o fim do ciclo. */
  type CancelResult = { subscription: Subscription; keepsChargingUntil: string | null };

  /**
   * Cancela a assinatura da empresa. Mensal, em teste, ou em ciclo já todo pago: o gateway para já e o
   * acesso segue até o fim do período pago. Plano em ciclo no meio (fidelidade): só a renovação é
   * desligada; o gateway ganha uma data final e as parcelas restantes seguem até o fim do ciclo, com
   * acesso até lá. Troca de plano agendada é desfeita.
   */
  async function cancelSubscription(
    companyId: string,
    gateway: Pick<PaymentGateway, "cancelSubscription" | "setSubscriptionEndDate">,
  ): Promise<CancelResult> {
    const subscription = await repo.getActiveSubscription(companyId);
    if (!subscription) throw new AppError("not_found", "Nenhuma assinatura ativa");
    if (isPilotSubscription(subscription)) {
      throw new AppError("conflict", "O seu acesso é liberado, sem cobrança, e não há o que cancelar. Quem o encerra é o suporte.");
    }
    if (isCourtesyWithDeadline(subscription)) {
      throw new AppError("conflict", "A cortesia termina sozinha, sem cobrança. Não há nada a cancelar.");
    }
    if (isCardlessTrial(subscription)) {
      throw new AppError("conflict", "O teste grátis termina sozinho, sem cobrança. Não há nada a cancelar.");
    }
    if (isEndingAtTermEnd(subscription)) {
      throw new AppError("conflict", "A renovação já está desligada. O plano termina no fim do ciclo.");
    }
    if (!subscription.renews) {
      throw new AppError("conflict", "Esta compra é parcelada e não renova sozinha. Para desistir, fale com o suporte.");
    }
    const unschedule = { scheduled_plan_id: null, scheduled_change_at: null, scheduled_external_subscription_id: null };

    if (hasCommitment(subscription) && subscription.external_subscription_id && !subscription.scheduled_external_subscription_id) {
      await gateway.setSubscriptionEndDate(subscription.external_subscription_id, chargesEndDate(subscription.term_ends_at!));
      const updated = await repo.updateSubscription(subscription.id, { renews: false, ...unschedule });
      return { subscription: updated, keepsChargingUntil: subscription.term_ends_at };
    }

    if (subscription.scheduled_external_subscription_id) {
      // Troca agendada do modelo antigo: a assinatura antiga já foi encerrada; a do plano novo também precisa parar.
      await gateway.cancelSubscription(subscription.scheduled_external_subscription_id);
    } else if (subscription.external_subscription_id) {
      await gateway.cancelSubscription(subscription.external_subscription_id);
    }
    const updated = await repo.updateSubscription(subscription.id, { status: "canceled", cancel_at_period_end: true, ...unschedule });
    return { subscription: updated, keepsChargingUntil: null };
  }

  /** Desfaz o "não renovar" do plano em ciclo: tira a data final no gateway e a renovação volta. */
  async function resumeRenewal(
    companyId: string,
    gateway: Pick<PaymentGateway, "setSubscriptionEndDate">,
  ): Promise<Subscription> {
    const subscription = await repo.getActiveSubscription(companyId);
    if (!subscription || !isEndingAtTermEnd(subscription)) {
      throw new AppError("conflict", "Não há renovação desligada para religar.");
    }
    await gateway.setSubscriptionEndDate(subscription.external_subscription_id!, null);
    return repo.updateSubscription(subscription.id, { renews: true });
  }

  return {
    scheduleSwitch,
    getAccessState,
    startCardlessTrial,
    activatePilot,
    endPilot,
    extendCourtesy,
    courtesyPlansAvailable,
    getEffectivePlan,
    canAccessFeature,
    getFeatureLimit,
    applyPaymentEvent,
    afterPayment,
    cancelSubscription,
    resumeRenewal,
    getSeatUsage,
    syncSeatsWithGateway,
  };
}

export type BillingService = ReturnType<typeof createBillingService>;
