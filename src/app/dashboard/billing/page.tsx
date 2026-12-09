import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Check, ChevronLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getServerEnv } from "@/config/env";
import { PLAN_FEATURES, describePlanFeature, isNoChargePlan, planMonthlyCents, planTermPayments, plansForSale, switchablePlans } from "@/config/planFeatures";
import {
  CancelSubscriptionButton,
  ResumeRenewalButton,
  SubscribeButton,
  SwitchPlanButton,
} from "@/features/billing/components/plan-actions";
import { AppError } from "@/lib/errors";
import { createSupabaseBillingRepository } from "@/repositories/supabase/billingRepository";
import { getSupabaseServerClient } from "@/server/supabase-server";
import { formatCents } from "@/lib/money";
import { PLAN_HIGHLIGHT_UI_CARD, PlanAvailability, PlanHighlightBadge } from "@/features/billing/components/plan-highlight-badge";
import { formatDate, todayInTimezone } from "@/lib/dates";
import { activePlanHighlight, isPlanOnSale, planAvailabilityNotice } from "@/lib/planHighlight";
import { PLAN_TIMEZONE } from "@/services/planService";
import { nextChargeNotice } from "@/features/billing/charge-notice";
import { getActiveTenant } from "@/server/tenant";
import {
  createBillingService,
  hasCommitment,
  hasPlanAccess,
  isCardlessTrial,
  isEndingAtTermEnd,
  isPilotSubscription,
  isCourtesyWithDeadline,
  courtesyLastDay,
  remainingInstallments,
} from "@/services/billingService";
import { permissionService } from "@/services/permissionService";
import type { Plan } from "@/types/database";

const SUBSCRIPTION_STATUS_LABEL = {
  trialing: "em teste",
  active: "ativa",
  past_due: "em atraso",
  canceled: "cancelada",
  incomplete: "incompleta",
} as const;

export const metadata: Metadata = { title: "Assinatura" };

function formatPrice(plan: Plan): string {
  if (plan.price_cents === 0) return "Grátis";
  return `${formatCents(planMonthlyCents(plan), plan.currency)}/mês`;
}

/** Data de cobrança: o gateway manda o dia (meia-noite UTC), então é lida em UTC para não voltar um dia. */
function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: "UTC" });
}

function featureList(plan: Plan): string[] {
  return PLAN_FEATURES.map((feature) => describePlanFeature(feature, plan.features[feature.key]));
}

export default async function BillingPage() {
  const { active } = await getActiveTenant();
  if (!active) return null;
  if (!permissionService.canManageBilling(active.role)) {
    redirect("/dashboard");
  }

  const client = await getSupabaseServerClient();
  const repo = createSupabaseBillingRepository(client);
  const billing = createBillingService(repo);

  const [currentPlan, subscription, plans, seats] = await Promise.all([
    billing.getEffectivePlan(active.id),
    repo.getActiveSubscription(active.id),
    listPlans(),
    billing.getSeatUsage(active.id),
  ]);

  async function listPlans(): Promise<Plan[]> {
    const { data, error } = await client
      .from("plans")
      .select("*")
      .is("deleted_at", null)
      .eq("is_active", true)
      .order("price_cents", { ascending: true });
    if (error) throw new AppError("internal_error", "Falha ao listar planos", error);
    return (data ?? []) as Plan[];
  }

  const isFakeGateway = getServerEnv().PAYMENT_GATEWAY === "fake";
  // Compra parcelada não tem o que cancelar aqui: desistência passa pelo suporte.
  // Plano piloto: sem cobrança, sem o que cancelar e sem plano para trocar. Quem o encerra é o suporte.
  const inPilot = isPilotSubscription(subscription ?? null);
  const hasActiveSubscription =
    !inPilot && subscription != null && subscription.renews && ["trialing", "active", "past_due"].includes(subscription.status);
  const inTrial = isCardlessTrial(subscription) && hasPlanAccess(subscription!);
  // Cortesia com prazo: grátis até o último dia; dá para escolher o plano pago antes.
  const courtesyEndsOn = subscription && isCourtesyWithDeadline(subscription) && hasPlanAccess(subscription) ? courtesyLastDay(subscription.current_period_end!) : null;
  // Plano em ciclo com a renovação desligada: as parcelas seguem até o fim do ciclo.
  const endingAtTermEnd = subscription != null && isEndingAtTermEnd(subscription);
  const prepaidWithAccess =
    subscription != null && !inTrial && !courtesyEndsOn && !endingAtTermEnd && !subscription.renews && subscription.status !== "canceled" && hasPlanAccess(subscription);
  const canceledWithAccess =
    subscription != null && subscription.status === "canceled" && hasPlanAccess(subscription);

  // Assinatura paga e renovando: em vez de assinar de novo, só se oferece a troca por plano melhor para o
  // dono (mensalidade maior ou período maior), que vale no fim do período já pago.
  const switchMode = subscription != null && hasActiveSubscription && subscription.status === "active" && Boolean(subscription.external_subscription_id);
  // Teste com cartão: assinar outro plano cancela a assinatura do teste no gateway e a nova cobra na hora.
  const cardTrial = subscription != null && hasActiveSubscription && subscription.status === "trialing" && Boolean(subscription.external_subscription_id);
  const subscribedPlan = (subscription && plans.find((plan) => plan.id === subscription.plan_id)) ?? currentPlan;
  const scheduledPlan = subscription?.scheduled_plan_id ? plans.find((plan) => plan.id === subscription.scheduled_plan_id) : undefined;
  // Valor de cada cobrança e parcelas do ciclo do plano assinado (o preço contratado, não o de tabela).
  const installmentCents = subscribedPlan && subscription ? planMonthlyCents(subscribedPlan, subscription.contracted_price_cents) : 0;
  const termPayments = subscribedPlan ? planTermPayments(subscribedPlan) : 1;
  const chargeNotice = nextChargeNotice(subscription, installmentCents, termPayments);
  const commitment =
    subscription && subscribedPlan && hasCommitment(subscription)
      ? {
          termEnd: formatDay(subscription.term_ends_at!),
          remaining: remainingInstallments(subscription),
          installment: formatCents(installmentCents, subscribedPlan.currency),
          planName: subscribedPlan.name,
        }
      : null;
  // Só o que está no período de venda (calendário de Brasília) é oferecido para assinar ou trocar.
  const onSale = plansForSale(plans).filter((plan) => isPlanOnSale(plan, todayInTimezone(PLAN_TIMEZONE)));
  const plansToShow =
    switchMode && subscribedPlan && subscription
      ? switchablePlans(subscribedPlan, planMonthlyCents(subscribedPlan, subscription.contracted_price_cents), onSale)
      : inPilot || endingAtTermEnd
        ? // Renovação desligada: as parcelas do ciclo ainda correm; outra assinatura cobraria em dobro.
          []
        : onSale.filter((plan) => !isNoChargePlan(plan));

  return (
    <div className="flex flex-col gap-6">
      <Link href="/dashboard/settings" className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" /> Configurações
      </Link>
      <div>
        <h1 className="font-heading text-2xl font-extrabold tracking-tight">Assinatura</h1>
        <p className="text-sm text-muted-foreground">
          Plano atual: <span className="font-medium text-foreground">{currentPlan?.name ?? "—"}</span>
          {subscription ? ` · assinatura ${SUBSCRIPTION_STATUS_LABEL[subscription.status]}` : " · sem assinatura"}
        </p>
        {chargeNotice ? <p className="mt-1 text-sm text-muted-foreground">{chargeNotice}</p> : null}
        {inPilot ? (
          <p className="mt-1 text-sm text-muted-foreground">
            Sua empresa tem acesso liberado, sem cobrança e sem data para acabar. Quando ele terminar, você escolhe o plano na tela de
            assinar, e todos os seus dados continuam guardados.
          </p>
        ) : null}
        {courtesyEndsOn ? (
          <p className="mt-1 text-sm text-muted-foreground">
            Cortesia até {formatDate(courtesyEndsOn)}, sem cobrança. Depois disso, o acesso pausa até você escolher um plano, e os seus
            dados continuam guardados.{" "}
            <Link href="/assinar" className="font-medium text-primary hover:underline">
              Escolher meu plano
            </Link>
          </p>
        ) : null}
        {inTrial ? (
          <p className="mt-1 text-sm text-muted-foreground">
            Teste grátis até {formatDay(subscription!.current_period_end!)}, sem cobrança.{" "}
            <Link href="/assinar" className="font-medium text-primary hover:underline">
              Assinar agora
            </Link>
          </p>
        ) : null}
        {prepaidWithAccess ? (
          <p className="mt-1 text-sm text-muted-foreground">
            Plano pago até {formatDay(subscription.current_period_end!)}, sem renovação automática.
            Depois disso, contrate de novo para continuar.
          </p>
        ) : null}
        {subscription?.scheduled_plan_id ? (
          <p className="mt-1 text-sm text-muted-foreground">
            Troca agendada para {scheduledPlan?.name ?? "outro plano"} em{" "}
            {formatDay(subscription.scheduled_change_at ?? subscription.current_period_end!)}, quando{" "}
            {subscription.term_ends_at && termPayments > 1 ? "o ciclo atual" : "o período atual"} termina. Até lá, nada muda.
          </p>
        ) : null}
        {canceledWithAccess ? (
          <p className="mt-1 text-sm text-muted-foreground">
            Assinatura cancelada. Acesso ao plano até{" "}
            {formatDay(subscription.current_period_end!)}. Depois disso, o acesso
            fica pausado até assinar de novo, e os dados continuam guardados.
          </p>
        ) : null}
      </div>

      {isFakeGateway ? (
        <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
          Modo de teste ativo: assinar um plano apenas simula o pagamento. Para cobrar de verdade, configure o
          provedor de pagamento.
        </p>
      ) : null}

      {/* Exceder o plano cobra a mais, se ele vender membro extra. */}
      <Card>
        <CardHeader>
          <CardTitle>Vagas de membros</CardTitle>
          <CardDescription>
            Membros ativos e convites pendentes ocupam vaga. Se o plano vende membro extra, o que
            passar do incluso é cobrado por pessoa. Se não vende, novos convites são recusados.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm">
          {seats.included === null ? (
            <p>
              <span className="font-medium text-foreground">{seats.used}</span> vagas em uso ·
              plano sem limite de membros
            </p>
          ) : (
            <p>
              <span className="font-medium text-foreground">{seats.included}</span> inclusos no
              plano + <span className="font-medium text-foreground">{seats.extraSeats}</span>{" "}
              extras ={" "}
              <span className="font-medium text-foreground">
                {formatCents(currentPlan ? planMonthlyCents(currentPlan, seats.extraCostCents) : seats.extraCostCents, currentPlan?.currency)}
                /mês
              </span>{" "}
              em vagas extras ({seats.used} em uso no total)
            </p>
          )}
        </CardContent>
      </Card>

      {switchMode ? (
        <div>
          <h2 className="font-heading text-lg font-bold">Trocar de plano</h2>
          <p className="text-sm text-muted-foreground">
            {subscription?.scheduled_plan_id
              ? "Você já tem uma troca agendada. Ela entra no fim do período."
              : plansToShow.length > 0
                ? termPayments > 1 && subscription?.term_ends_at
                  ? `A troca vale no fim do ciclo atual, em ${formatDay(subscription.term_ends_at)}: até lá as parcelas seguem no plano atual, e a nova cobrança começa na data.`
                  : "A troca vale no fim do período já pago: até lá você segue no plano atual, e a nova cobrança começa na data."
                : "Não há plano com mensalidade ou período maior para trocar."}
          </p>
        </div>
      ) : null}

      {cardTrial && plansToShow.length > 1 ? (
        <div>
          <h2 className="font-heading text-lg font-bold">Trocar de plano</h2>
          <p className="text-sm text-muted-foreground">
            Assinar outro plano encerra o teste grátis do {subscribedPlan?.name ?? "plano atual"}: o teste é cancelado, sem
            cobrança, e o plano novo começa a ser cobrado na hora.
          </p>
        </div>
      ) : null}

      {plansToShow.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {plansToShow.map((plan) => {
          // No teste grátis, o plano em teste ainda pode ser assinado.
          const isCurrent = currentPlan?.id === plan.id && !inTrial;
          // Selo em vigor, menos no plano que a empresa já tem.
          const highlight = isCurrent ? null : activePlanHighlight(plan, todayInTimezone(PLAN_TIMEZONE));
          const availability = isCurrent ? null : planAvailabilityNotice(plan, todayInTimezone(PLAN_TIMEZONE));
          return (
            <Card key={plan.id} className={isCurrent ? "border-primary" : highlight ? PLAN_HIGHLIGHT_UI_CARD : undefined}>
              {highlight ? <PlanHighlightBadge label={highlight} className="left-5" /> : null}
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  {plan.name}
                  {isCurrent ? <Badge>Atual</Badge> : plan.is_public ? null : <Badge variant="secondary">Exclusivo</Badge>}
                </CardTitle>
                <CardDescription className="text-lg font-semibold text-foreground">
                  {formatPrice(plan)}
                  {plan.billing_interval === "year" ? (
                    <span className="block text-sm font-normal text-muted-foreground">
                      {planTermPayments(plan)}x no cartão, total de {formatCents(plan.price_cents, plan.currency)} no ciclo. Compromisso de{" "}
                      {planTermPayments(plan)} meses; renova sozinho ao fim do ciclo.
                    </span>
                  ) : null}
                  {availability ? <PlanAvailability notice={availability} className="mt-1.5" /> : null}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col gap-4">
                <ul className="flex flex-col gap-1.5 text-sm text-muted-foreground">
                  {featureList(plan).map((feature) => (
                    <li key={feature} className="flex items-center gap-2">
                      <Check className="size-3.5 text-primary" aria-hidden />
                      {feature}
                    </li>
                  ))}
                </ul>
                {plan.custom_text ? <p className="whitespace-pre-line text-sm text-muted-foreground">{plan.custom_text}</p> : null}
                <div className="mt-auto">
                  {plan.code === "free" ? (
                    isCurrent ? (
                      <Badge variant="secondary">Plano padrão sem assinatura</Badge>
                    ) : null
                  ) : switchMode ? (
                    subscription?.scheduled_plan_id ? null : (
                      <SwitchPlanButton planId={plan.id} commitmentMonths={planTermPayments(plan) > 1 ? planTermPayments(plan) : null} />
                    )
                  ) : (
                    <SubscribeButton
                      planId={plan.id}
                      isFakeGateway={isFakeGateway}
                      // Cancelada: ainda é o plano em uso, mas pode assinar de novo.
                      isCurrent={isCurrent && !canceledWithAccess}
                      commitmentMonths={planTermPayments(plan) > 1 ? planTermPayments(plan) : null}
                    />
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
        </div>
      ) : null}

      {hasActiveSubscription ? (
        <Card>
          <CardHeader>
            <CardTitle>Gerenciar assinatura</CardTitle>
            <CardDescription>
              {commitment
                ? `O plano ${commitment.planName} tem compromisso até ${commitment.termEnd}: cancelar desliga a renovação, e as parcelas restantes seguem até lá.`
                : "O cancelamento mantém o acesso até o fim do período já pago."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <CancelSubscriptionButton
              accessUntil={subscription?.current_period_end ? formatDay(subscription.current_period_end) : "o fim do período"}
              commitment={commitment}
            />
          </CardContent>
        </Card>
      ) : null}

      {endingAtTermEnd ? (
        <Card>
          <CardHeader>
            <CardTitle>Renovação desligada</CardTitle>
            <CardDescription>
              O plano termina em {formatDay(subscription!.term_ends_at!)}, no fim do ciclo. Mudou de ideia? Religue a renovação e o plano continua
              depois dessa data, no mesmo cartão.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ResumeRenewalButton />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
