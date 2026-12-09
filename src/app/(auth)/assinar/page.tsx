import { activePlanHighlight, isPlanOnSale, planAvailabilityNotice } from "@/lib/planHighlight";
import { PLAN_TIMEZONE } from "@/services/planService";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getPaymentGateway } from "@/adapters/payment";
import { CompanySwitcher } from "@/components/app-shell/company-switcher";
import { Card, CardContent } from "@/components/ui/card";
import { brand } from "@/config/brand";
import { getServerEnv } from "@/config/env";
import { cycleSavingsCents, isNoChargePlan, planMonthlyCents, planOfferLines, planTermPayments, plansForSale } from "@/config/planFeatures";
import { SubscribePanel } from "@/features/billing/components/subscribe-panel";
import { SignupSteps } from "@/features/signup/components/signup-steps";
import { formatDate, todayInTimezone } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import { TenantProvider } from "@/providers/tenant-provider";
import { signOutAction } from "@/server/actions/auth";
import { getCompanyAccess } from "@/server/billing";
import { getDemoProfile } from "@/server/demo/mode";
import { isOnboardingPending } from "@/server/signupFlow";
import { getSupabaseServerClient } from "@/server/supabase-server";
import { getActiveTenant } from "@/server/tenant";
import { createSupabaseBillingRepository } from "@/repositories/supabase/billingRepository";
import { getSupabaseAdminClient } from "@/server/supabase-admin";
import { CARDLESS_TRIAL_OFFERED, createBillingService } from "@/services/billingService";
import { permissionService } from "@/services/permissionService";
import type { Plan } from "@/types/database";

export const metadata: Metadata = { title: "Assinar" };

const GATEWAY_LABEL: Record<string, string> = { asaas: "Asaas", stripe: "Stripe", fake: "ambiente de teste" };

/**
 * Tela de assinar: aparece quando a empresa não tem assinatura válida (antes do primeiro teste ou
 * depois que ele acaba). Os dados ficam guardados; ao assinar, tudo volta como estava.
 */
export default async function SubscribePage() {
  if ((await getDemoProfile()) !== null) redirect("/dashboard");
  const client = await getSupabaseServerClient();
  const { data: userData } = await client.auth.getUser();
  if (!userData.user) redirect("/login");
  const { companies, active } = await getActiveTenant();
  if (!active) redirect("/dashboard");
  if (active.suspended_at) redirect("/empresa-suspensa");

  const access = await getCompanyAccess(active.id);
  // Com acesso pago ou teste com cartão, não há o que assinar aqui. No teste sem cartão e na cortesia com
  // prazo, dá para escolher o plano antes do fim.
  const inCourtesy = access.courtesyEndsOn !== null;
  if (access.hasAccess && !access.inCardlessTrial && !inCourtesy) redirect("/dashboard");

  const { data, error } = await client.from("plans").select("*").is("deleted_at", null).eq("is_active", true);
  if (error) throw new AppError("internal_error", "Falha ao listar planos", error);
  // Fora do período de venda o plano não aparece (calendário de Brasília).
  const forSale = plansForSale((data ?? []) as Plan[]).filter((plan) => isPlanOnSale(plan, todayInTimezone(PLAN_TIMEZONE)));
  // O que o banco devolve já respeita a visibilidade: plano privado só chega para quem foi liberado.
  // A oferta de referência (destaque, lista do que inclui, economia do anual) usa só os públicos.
  const publicForSale = forSale.filter((plan) => plan.is_public);
  // Mensal e anual: o mensal primeiro, porque é ele que tem o teste com cartão. Dentro de cada um, o exclusivo vem antes.
  const offered = forSale
    .map((plan) => ({
      id: plan.id,
      name: plan.name,
      interval: plan.billing_interval,
      priceCents: plan.price_cents,
      monthlyCents: planMonthlyCents(plan),
      termPayments: planTermPayments(plan),
      // Economia de cada plano em ciclo, contra o mensal público mais barato.
      savingsCents: cycleSavingsCents(plan, publicForSale),
      trialDays: plan.trial_days,
      included: planOfferLines(plan.features),
      exclusive: !plan.is_public,
      noCharge: isNoChargePlan(plan),
      courtesyDays: plan.courtesy_days ?? null,
      highlight: activePlanHighlight(plan, todayInTimezone(PLAN_TIMEZONE)),
      availability: planAvailabilityNotice(plan, todayInTimezone(PLAN_TIMEZONE)),
    }))
    .toSorted((a, b) => Number(a.interval === "year") - Number(b.interval === "year") || Number(b.exclusive) - Number(a.exclusive));
  // Cortesia aberta a todos: só para quem nunca usou o sistema (o teste grátis ainda disponível), ou para quem
  // está na lista de e-mails do plano. O banco confere de novo ao ativar.
  const publicCourtesyIds = forSale.filter((plan) => plan.is_public && isNoChargePlan(plan)).map((plan) => plan.id);
  const listedPublicCourtesy = new Set<string>();
  if (!access.trialAvailable) {
    for (const planId of publicCourtesyIds) {
      const { data: listed } = await client.rpc("can_view_private_plan", { p_plan_id: planId });
      if (listed === true) listedPublicCourtesy.add(planId);
    }
  }
  const eligible = offered.filter(
    (plan) => !(publicCourtesyIds.includes(plan.id) && !access.trialAvailable && !listedPublicCourtesy.has(plan.id)),
  );
  // A cortesia com prazo vale uma vez por proprietário; durante ela, só os planos pagos.
  const plans = inCourtesy
    ? eligible.filter((plan) => !plan.noCharge)
    : await createBillingService(createSupabaseBillingRepository(getSupabaseAdminClient())).courtesyPlansAvailable(active.id, eligible);

  const canSubscribe = permissionService.canManageBilling(active.role);
  const gateway = getPaymentGateway();
  const isFakeGateway = getServerEnv().PAYMENT_GATEWAY === "fake";
  const ended = !access.hasAccess && !access.trialAvailable;
  // Veio do cadastro em etapas: mostra onde está e que os dados da empresa vêm depois.
  const inSignup = !access.hasAccess && (await isOnboardingPending(active.id));

  return (
    <TenantProvider value={{ companies, active }}>
      <div data-wide className="flex flex-col gap-6">
        {inSignup ? <SignupSteps current={3} /> : null}
        <div className="flex flex-col gap-1.5">
          <h1 className="font-heading text-3xl font-semibold tracking-tight">Assine o {brand.name}</h1>
          <p className="text-base text-muted-foreground">
            {access.inCardlessTrial && access.trialEndsAt
              ? `Seu teste grátis vai até ${formatDate(access.trialEndsAt.slice(0, 10))}. Assine agora e continue sem interrupção.`
              : access.courtesyEndsOn
              ? `Sua cortesia vai até ${formatDate(access.courtesyEndsOn)}. Escolha o seu plano para continuar sem interrupção: a cobrança começa no dia em que você assinar.`
              : ended
                ? `O acesso da ${active.name} está pausado. Seus dados continuam guardados: assine e tudo volta como estava.`
                : inSignup
                  ? "Orçamentos, agenda, ordem de serviço e financeiro em um só lugar. Depois de assinar, você informa os dados da empresa."
                  : `Orçamentos, agenda, ordem de serviço e financeiro da ${active.name} em um só lugar.`}
          </p>
        </div>

        {canSubscribe ? (
          <SubscribePanel
            companyId={active.id}
            plans={plans}
            trialAvailable={access.trialAvailable}
            cardTrial={gateway.supportsTrial}
            cardlessTrial={CARDLESS_TRIAL_OFFERED}
            gatewayName={GATEWAY_LABEL[gateway.name] ?? gateway.name}
            isFakeGateway={isFakeGateway}
        afterActivationHref={inSignup ? "/onboarding" : "/dashboard"}
          />
        ) : (
          <Card>
            <CardContent className="flex flex-col gap-2 text-sm">
              <p className="font-medium">Quem assina é o proprietário da empresa.</p>
              <p className="text-muted-foreground">
                Peça ao proprietário da {active.name} para assinar o {brand.name}
                {access.trialAvailable && gateway.supportsTrial ? " com período de teste grátis" : ""}. Os dados continuam guardados enquanto isso.
              </p>
            </CardContent>
          </Card>
        )}

        {access.inCardlessTrial || inCourtesy ? (
          <Link href="/dashboard" className="self-center text-sm font-medium text-primary hover:underline">
            Voltar ao sistema
          </Link>
        ) : null}

        {/* Direito aos próprios dados: quem ficou sem acesso baixa uma cópia, sem precisar assinar. */}
        {ended && canSubscribe ? (
          <p className="text-center text-sm text-muted-foreground">
            Seus dados continuam guardados.{" "}
            <a href="/api/export" className="font-medium text-primary hover:underline">
              Baixar uma cópia dos meus dados
            </a>
          </p>
        ) : null}

        {/* Fica no fim: no topo, disputaria espaço com as etapas do cadastro. */}
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t pt-5 text-sm text-muted-foreground">
          {companies.length > 1 ? <CompanySwitcher canCreate={false} /> : null}
          <form action={signOutAction}>
            Entrou com a conta errada?{" "}
            <button type="submit" className="font-medium text-foreground underline underline-offset-4">
              Sair
            </button>
          </form>
        </div>
      </div>
    </TenantProvider>
  );
}
