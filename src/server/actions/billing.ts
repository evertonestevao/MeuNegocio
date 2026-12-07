"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { todayInTimezone } from "@/lib/dates";
import { isPlanOnSale } from "@/lib/planHighlight";
import { PLAN_TIMEZONE } from "@/services/planService";
import { revalidatePath } from "next/cache";
import { getPaymentGateway } from "@/adapters/payment";
import { getServerEnv } from "@/config/env";
import { AppError } from "@/lib/errors";
import { endCompanyResellerLink, getCommissionService, linkCompanyAtCheckout } from "@/modules/resellers/server";
import { createSupabaseBillingRepository } from "@/repositories/supabase/billingRepository";
import { createSupabaseUserRepository } from "@/repositories/supabase/userRepository";
import { recordAudit } from "@/server/audit";
import { rejectInDemo } from "@/server/demo/mode";
import { getCompanyAccess, getExternalPriceId } from "@/server/billing";
import { getSupabaseAdminClient } from "@/server/supabase-admin";
import { getSupabaseServerClient } from "@/server/supabase-server";
import { getActiveTenant, getTenantService } from "@/server/tenant";
import { isOnboardingPending } from "@/server/signupFlow";
import { isNoChargePlan, planMonthlyCents, planTermPayments } from "@/config/planFeatures";
import { CARDLESS_TRIAL_OFFERED, createBillingService, hasPlanAccess, isEndingAtTermEnd, isPilotSubscription, trialEndsAt } from "@/services/billingService";
import { permissionService } from "@/services/permissionService";
import { createUserService } from "@/services/userService";
import type { NormalizedPaymentEvent } from "@/types/billing";
import { toActionError, type ActionState } from "./action-state";

/** Server actions de billing — toda ação revalida que o ator é owner. */

async function requireOwner(companyId: string) {
  // O gateway de pagamento fica fora do banco: a demonstração para antes de chegar nele.
  await rejectInDemo();
  const tenant = await getTenantService();
  const role = await tenant.requireMembership(companyId);
  if (!permissionService.canManageBilling(role)) {
    throw new AppError("forbidden", "Só o proprietário gerencia a assinatura");
  }
}

/**
 * Plano fora do período de venda não é assinado nem escolhido na troca, mesmo que a tela esteja aberta
 * desde antes ou alguém mande o id na mão. Quem já assina não passa por aqui.
 */
function requireOnSale(plan: { sale_starts_on?: string | null; sale_ends_on?: string | null }): void {
  if (!isPlanOnSale(plan, todayInTimezone(PLAN_TIMEZONE))) {
    throw new AppError("conflict", "Este plano não está à venda agora. Escolha outro plano.");
  }
}

export async function checkoutAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  let checkoutUrl: string;
  try {
    const companyId = String(formData.get("companyId") ?? "");
    const planId = String(formData.get("planId") ?? "");
    await requireOwner(companyId);
    const gateway = getPaymentGateway();
    // Teste com cartão: só se a empresa nunca testou e o gateway adia a primeira cobrança.
    // Quantos dias é o próprio plano que decide (plan.trial_days), aplicado abaixo.
    const trialEligible = formData.get("trial") === "1" && gateway.supportsTrial && (await getCompanyAccess(companyId)).trialAvailable;

    const client = await getSupabaseServerClient();
    const repo = createSupabaseBillingRepository(client);
    const [{ data: userData }, plan, profile] = await Promise.all([
      client.auth.getUser(),
      repo.getPlanById(planId),
      createUserService(createSupabaseUserRepository(client)).getMyProfile(),
    ]);
    if (!userData.user?.email) {
      throw new AppError("unauthorized", "Sessão expirada");
    }
    if (!plan) {
      throw new AppError("not_found", "Plano não encontrado");
    }
    requireOnSale(plan);

    // Plano piloto não passa pelo gateway: ativa pela tela de assinar, e só para quem foi liberado.
    if (isNoChargePlan(plan)) {
      throw new AppError("conflict", "Este plano não tem cobrança: ative-o na tela de assinar.");
    }
    // Plano em ciclo tem fidelidade: o aceite é conferido aqui também, não só no navegador.
    const commitmentMonths = planTermPayments(plan) > 1 ? planTermPayments(plan) : null;
    if (commitmentMonths && formData.get("commitment") !== "1") {
      throw new AppError("validation_error", `Confirme que entendeu o compromisso de ${commitmentMonths} meses do plano.`);
    }

    // Quem já tem assinatura paga com renovação automática troca de plano pela tela de troca (vale no fim
    // do período). Uma segunda assinatura no gateway cobraria o cliente em dobro.
    const current = await repo.getActiveSubscription(companyId);
    if (isPilotSubscription(current)) {
      throw new AppError("conflict", "Sua empresa tem acesso liberado. Quando ele terminar, você escolhe o plano aqui.");
    }
    if (current && isEndingAtTermEnd(current)) {
      // As parcelas do ciclo ainda correm no gateway: uma assinatura nova cobraria em dobro.
      throw new AppError("conflict", "Seu plano segue até o fim do ciclo, com a renovação desligada. Para continuar depois, use \"Manter a renovação\" na página Assinatura.");
    }
    if (current?.renews && current.external_subscription_id && ["active", "past_due"].includes(current.status) && hasPlanAccess(current)) {
      throw new AppError("conflict", "Você já tem uma assinatura ativa. Para mudar de plano, use a troca de plano.");
    }

    // Antes de cobrar: o primeiro pagamento já precisa encontrar o vínculo.
    await linkCompanyAtCheckout(companyId, plan.id);

    const appUrl = getServerEnv().APP_URL;
    const session = await gateway.createCheckout({
      companyId,
      plan: {
        id: plan.id,
        code: plan.code,
        name: plan.name,
        priceCents: plan.price_cents,
        currency: plan.currency,
        billingInterval: plan.billing_interval,
        termPayments: plan.term_payments,
        // Só gateways com catálogo usam (PAYMENT_PRICE_<CODE>) — ver src/server/billing.ts.
        externalPriceId: getExternalPriceId(plan.code),
        paymentMethods: plan.payment_methods,
      },
      customer: { email: userData.user.email, name: profile?.full_name ?? null },
      // Tela de confirmação: espera o webhook ativar e então leva ao passo certo (não pode cair
      // direto no painel, que redireciona para /assinar enquanto a assinatura não está ativa).
      successUrl: `${appUrl}/assinar/confirmando`,
      cancelUrl: `${appUrl}/assinar`,
      // Teste só se o plano oferece dias de teste (> 0), em qualquer cobrança.
      trialDays:
        trialEligible && plan.trial_days > 0 ? plan.trial_days : undefined,
    });
    checkoutUrl = session.url;
    await recordAudit({
      companyId,
      action: "subscription.checkout_started",
      entityType: "subscription",
      // Aceite do compromisso do plano em ciclo, com a data, como prova do que foi mostrado.
      metadata: { plan_id: planId, gateway: gateway.name, ...(commitmentMonths ? { commitment_months: commitmentMonths } : {}) },
    });
  } catch (err) {
    return toActionError(err);
  }
  redirect(checkoutUrl);
}

/**
 * Ativa o plano piloto (preço 0, privado, sem prazo). Só o proprietário, e só quem o super admin liberou por
 * e-mail: o plano é lido com a sessão do usuário (RLS) e o banco confere de novo o e-mail e o proprietário.
 */
export async function activatePilotPlanAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const companyId = String(formData.get("companyId") ?? "");
    const planId = String(formData.get("planId") ?? "");
    await requireOwner(companyId);

    const client = await getSupabaseServerClient();
    const [{ data: userData }, plan] = await Promise.all([client.auth.getUser(), createSupabaseBillingRepository(client).getPlanById(planId)]);
    if (!userData.user) throw new AppError("unauthorized", "Sessão expirada");
    if (plan) requireOnSale(plan);

    const service = createBillingService(createSupabaseBillingRepository(getSupabaseAdminClient()));
    const subscription = await service.activatePilot(companyId, plan, userData.user.id);
    await recordAudit({
      companyId,
      action: "subscription.pilot_started",
      entityType: "subscription",
      entityId: subscription.id,
      metadata: { plan_id: planId },
    });
    revalidatePath("/dashboard", "layout");
    return { success: "Plano ativado" };
  } catch (err) {
    return toActionError(err);
  }
}

/** Troca de plano que vale no fim do período já pago. Só o proprietário; o plano precisa ser melhor que o atual. */
export async function scheduleSwitchAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const companyId = String(formData.get("companyId") ?? "");
    const planId = String(formData.get("planId") ?? "");
    await requireOwner(companyId);

    // O plano é lido com a sessão do usuário (RLS): plano privado só aparece para quem tem acesso.
    const userRepo = createSupabaseBillingRepository(await getSupabaseServerClient());
    const target = await userRepo.getPlanById(planId);
    if (!target) throw new AppError("not_found", "Plano não encontrado");
    requireOnSale(target);
    const commitmentMonths = planTermPayments(target) > 1 ? planTermPayments(target) : null;
    if (commitmentMonths && formData.get("commitment") !== "1") {
      throw new AppError("validation_error", `Confirme que entendeu o compromisso de ${commitmentMonths} meses do plano.`);
    }

    const service = createBillingService(createSupabaseBillingRepository(getSupabaseAdminClient()));
    const updated = await service.scheduleSwitch(companyId, target, getPaymentGateway());
    await recordAudit({
      companyId,
      action: "subscription.switch_scheduled",
      entityType: "subscription",
      entityId: updated.id,
      metadata: {
        from_plan_id: updated.plan_id,
        to_plan_id: target.id,
        at: updated.scheduled_change_at,
        ...(commitmentMonths ? { commitment_months: commitmentMonths } : {}),
      },
    });
    revalidatePath("/dashboard/billing");
    return { success: "Troca agendada para o fim do período" };
  } catch (err) {
    return toActionError(err);
  }
}

/**
 * Pós-pagamento: a tela de confirmação chama isto em intervalos até a assinatura ativar (o webhook
 * é assíncrono). Diz se já há acesso e para onde ir: o passo da empresa, se o cadastro falta, ou o painel.
 */
export async function subscriptionConfirmationStatus(): Promise<{ active: boolean; next: string }> {
  const { active } = await getActiveTenant();
  if (!active) return { active: false, next: "/dashboard" };
  const [access, pending] = await Promise.all([getCompanyAccess(active.id), isOnboardingPending(active.id)]);
  return { active: access.hasAccess, next: pending ? "/onboarding" : "/dashboard" };
}

/**
 * Dev-only: com o gateway fake ativo, simula o webhook de ativação para o
 * template funcionar de ponta a ponta sem provedor real. Com gateway real
 * configurado, esta action recusa — a ativação vem do webhook assinado.
 */
export async function activateFakePlanAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const companyId = String(formData.get("companyId") ?? "");
    const planId = String(formData.get("planId") ?? "");
    await requireOwner(companyId);

    if (getServerEnv().PAYMENT_GATEWAY !== "fake") {
      throw new AppError("forbidden", "Disponível apenas com o gateway fake (dev)");
    }

    // service_role: mesma via que o webhook real usaria (sem sessão de usuário).
    const repo = createSupabaseBillingRepository(getSupabaseAdminClient());
    const billing = createBillingService(repo);
    const plan = await repo.getPlanById(planId);
    if (!plan) {
      throw new AppError("not_found", "Plano não encontrado");
    }
    requireOnSale(plan);
    await linkCompanyAtCheckout(companyId, planId);
    // Teste com cartão simulado: em teste até o sétimo dia, quando o gateway cobraria.
    const trial = formData.get("trial") === "1" && (await getCompanyAccess(companyId)).trialAvailable ? trialEndsAt() : null;
    const event: NormalizedPaymentEvent = {
      type: "subscription.activated",
      gateway: "fake",
      // Como no Asaas: mensal ou em ciclo, uma assinatura mensal (o ciclo é do sistema).
      externalSubscriptionId: `fake_${companyId}`,
      externalCustomerId: `fake_cus_${companyId}`,
      companyId,
      planId,
      currentPeriodStart: new Date().toISOString(),
      currentPeriodEnd: trial ?? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      cancelAtPeriodEnd: false,
      trialEndsAt: trial,
      // No teste nada é cobrado: sem pagamento, sem comissão.
      payment: trial ? undefined : { externalId: `fake_pay_${randomUUID()}`, grossAmountCents: planMonthlyCents(plan) },
    };
    await billing.applyPaymentEvent(event, getPaymentGateway());
    await getCommissionService().processEvent(event);
    await recordAudit({
      companyId,
      action: "subscription.activated",
      entityType: "subscription",
      metadata: { plan_id: planId, gateway: "fake" },
    });
    revalidatePath("/dashboard", "layout");
    return { success: trial ? "Teste com cartão iniciado (simulação do gateway fake)" : "Plano ativado (simulação de webhook do gateway fake)" };
  } catch (err) {
    return toActionError(err);
  }
}

const CANCEL_REASON_VALUES = ["expensive", "not_using", "missing_feature", "difficult", "other_tool", "closing", "other", "no_answer"] as const;
const cancelFormSchema = z.object({
  confirm: z.literal("1"),
  reason: z.enum(CANCEL_REASON_VALUES),
  comment: z.string().trim().max(500).default(""),
});

export async function cancelSubscriptionAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const companyId = String(formData.get("companyId") ?? "");
    await requireOwner(companyId);

    // Confirmação e motivo conferidos no servidor: o diálogo do navegador não é a única barreira.
    const parsed = cancelFormSchema.safeParse({
      confirm: formData.get("confirm"),
      reason: formData.get("reason"),
      comment: formData.get("comment") ?? "",
    });
    if (!parsed.success) {
      throw new AppError("validation_error", "Confirme o cancelamento e escolha um motivo.");
    }

    // service_role: usuário não escreve em subscriptions; requireOwner já validou o ator.
    const service = createBillingService(createSupabaseBillingRepository(getSupabaseAdminClient()));
    const { subscription, keepsChargingUntil } = await service.cancelSubscription(companyId, getPaymentGateway());
    if (keepsChargingUntil) {
      // Fidelidade: só a renovação foi desligada. O vínculo com o revendedor segue enquanto houver parcela.
      await recordAudit({
        companyId,
        action: "subscription.renewal_disabled",
        entityType: "subscription",
        entityId: subscription.id,
        metadata: {
          plan_id: subscription.plan_id,
          term_ends_at: keepsChargingUntil,
          reason: parsed.data.reason,
          ...(parsed.data.comment ? { comment: parsed.data.comment } : {}),
        },
      });
      revalidatePath("/dashboard/billing");
      return { success: "Renovação desligada. O plano segue até o fim do ciclo." };
    }
    // O webhook também encerra; aqui cobre gateway sem webhook de cancelamento. Idempotente.
    await endCompanyResellerLink(companyId);
    await recordAudit({
      companyId,
      action: "subscription.canceled",
      entityType: "subscription",
      entityId: subscription.id,
      metadata: {
        plan_id: subscription.plan_id,
        reason: parsed.data.reason,
        ...(parsed.data.comment ? { comment: parsed.data.comment } : {}),
      },
    });
    revalidatePath("/dashboard/billing");
    return { success: "Assinatura cancelada" };
  } catch (err) {
    return toActionError(err);
  }
}

/** Religa a renovação do plano em ciclo que tinha sido cancelado (antes do fim do ciclo). */
export async function resumeRenewalAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const companyId = String(formData.get("companyId") ?? "");
    await requireOwner(companyId);
    const service = createBillingService(createSupabaseBillingRepository(getSupabaseAdminClient()));
    const subscription = await service.resumeRenewal(companyId, getPaymentGateway());
    await recordAudit({
      companyId,
      action: "subscription.renewal_resumed",
      entityType: "subscription",
      entityId: subscription.id,
      metadata: { plan_id: subscription.plan_id },
    });
    revalidatePath("/dashboard/billing");
    return { success: "Renovação religada" };
  } catch (err) {
    return toActionError(err);
  }
}

/** Teste de 7 dias sem cartão, com tudo liberado. Um por empresa; só o proprietário inicia. */
export async function startTrialAction(_prev: ActionState | undefined, formData: FormData): Promise<ActionState> {
  try {
    if (!CARDLESS_TRIAL_OFFERED) throw new AppError("forbidden", "O teste sem cartão não está disponível.");
    const companyId = String(formData.get("companyId") ?? "");
    await requireOwner(companyId);
    // service_role: usuário não escreve em subscriptions; requireOwner já validou o ator.
    const subscription = await createBillingService(createSupabaseBillingRepository(getSupabaseAdminClient())).startCardlessTrial(companyId);
    await recordAudit({
      companyId,
      action: "subscription.trial_started",
      entityType: "subscription",
      entityId: subscription.id,
      metadata: { plan_id: subscription.plan_id, ends_at: subscription.current_period_end },
    });
  } catch (err) {
    return toActionError(err);
  }
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard");
}
