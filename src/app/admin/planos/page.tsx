import { formatDate, todayInTimezone } from "@/lib/dates";
import { activePlanHighlight, highlightLastDay, planSaleStatus } from "@/lib/planHighlight";
import { PLAN_TIMEZONE } from "@/services/planService";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Pencil } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getServerEnv } from "@/config/env";
import { PLAN_FEATURES, describePlanFeature, planCycleLabel, planMonthlyCents, planOfferLines, planTermPayments } from "@/config/planFeatures";
import { paymentMethodLabel } from "@/config/paymentMethods";
import { PlanAccessEditor } from "@/features/plans/components/plan-access-editor";
import { PlanActiveButton } from "@/features/plans/components/plan-active-button";
import { PlanDeleteButton } from "@/features/plans/components/plan-delete-button";
import { PlanForm } from "@/features/plans/components/plan-form";
import { PlansHeader } from "@/features/plans/components/plans-header";
import { formatCents } from "@/lib/money";
import { createPlanAction, updatePlanAction } from "@/server/actions/plans";
import { getPlanAdminService, getPlatformAdminId } from "@/server/plans";
import { describeDeletionBlock, isSystemPlan } from "@/services/planService";
import type { PlanAuditEntry } from "@/types/database";

export const metadata: Metadata = { title: "Planos" };

const ACTION_LABEL: Record<PlanAuditEntry["action"], string> = {
  created: "Criou",
  deleted: "Excluiu",
  updated: "Alterou",
  activated: "Ativou",
  deactivated: "Desativou",
  access_granted: "Liberou e-mails em",
  access_revoked: "Removeu e-mails de",
};

const WATCHED_FIELDS: { key: string; label: string; money?: boolean }[] = [
  { key: "name", label: "Nome" },
  { key: "price_cents", label: "Preço", money: true },
  { key: "extra_seat_price_cents", label: "Membro extra", money: true },
  { key: "custom_text", label: "Texto livre" },
  { key: "highlight_label", label: "Selo" },
  { key: "highlight_until", label: "Selo válido até" },
  { key: "sale_starts_on", label: "À venda a partir de" },
  { key: "sale_ends_on", label: "À venda até" },
  { key: "is_public", label: "Visibilidade (público)" },
];

/** Situação do período de venda, em uma linha. */
function saleStatusText(plan: { sale_starts_on?: string | null; sale_ends_on?: string | null }, today: string): string {
  const status = planSaleStatus(plan, today);
  const until = plan.sale_ends_on ? ` até ${formatDate(plan.sale_ends_on)}` : "";
  if (status === "upcoming") return `Começa a ser vendido em ${formatDate(plan.sale_starts_on)}${until}`;
  if (status === "ended") return `Fora de venda desde ${formatDate(plan.sale_ends_on)}: não aparece mais para novas assinaturas`;
  return `À venda${until || " sem data para acabar"}`;
}

function display(value: unknown, money?: boolean): string {
  if (value === null || value === undefined) return "vazio";
  return money && typeof value === "number" ? formatCents(value) : String(value);
}

/** O que mudou de um valor para outro, em texto: "Preço: R$ 1,00 → R$ 2,00". */
function describeChanges(entry: PlanAuditEntry): string[] {
  const before = entry.old_values;
  if (entry.action === "access_granted" || entry.action === "access_revoked") {
    const emails = entry.new_values.emails;
    return Array.isArray(emails) ? [emails.join(", ")] : [];
  }
  if (!before) return [];
  const after = entry.new_values;
  const fields = WATCHED_FIELDS.filter((field) => before[field.key] !== after[field.key]).map(
    (field) => `${field.label}: ${display(before[field.key], field.money)} → ${display(after[field.key], field.money)}`,
  );
  const oldFeatures = (before.features ?? {}) as Record<string, unknown>;
  const newFeatures = (after.features ?? {}) as Record<string, unknown>;
  const features = PLAN_FEATURES.filter((feature) => oldFeatures[feature.key] !== newFeatures[feature.key]).map(
    (feature) => `${describePlanFeature(feature, oldFeatures[feature.key])} → ${describePlanFeature(feature, newFeatures[feature.key]).split(": ")[1]}`,
  );
  return [...fields, ...features];
}

export default async function PlansPage() {
  if (!(await getPlatformAdminId())) redirect("/dashboard");

  const service = getPlanAdminService();
  const [plans, audit, access, usage] = await Promise.all([service.list(), service.listAudit(), service.listAccess(), service.listUsage()]);
  const usageByPlan = new Map(usage.map((entry) => [entry.plan_id, entry]));
  const planNames = new Map(plans.map((plan) => [plan.id, plan.name]));
  const usesPriceCatalog = getServerEnv().PAYMENT_GATEWAY === "stripe";

  return (
    <div className="flex flex-col gap-6">
      <PlansHeader createAction={createPlanAction} />

      {usesPriceCatalog ? (
        <Alert>
          <AlertDescription>
            O Stripe cobra pelo catálogo de preços dele, não por este painel. Ao alterar um preço aqui, altere também
            no Stripe e em PAYMENT_PRICE_*.
          </AlertDescription>
        </Alert>
      ) : null}

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold text-muted-foreground">Planos existentes</h2>
        <div className="grid gap-4 xl:grid-cols-2">
          {plans.map((plan) => (
            <Card key={plan.id}>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2">
                    {plan.name}
                    {plan.is_active ? null : <Badge variant="secondary">Inativo</Badge>}
                    {plan.is_public ? null : <Badge variant="outline">Privado</Badge>}
                    {isSystemPlan(plan.code) ? <Badge variant="outline">Do sistema</Badge> : null}
                    {(usageByPlan.get(plan.id)?.subscribers ?? 0) > 0 ? (
                      <Badge variant="secondary">Em uso por {usageByPlan.get(plan.id)?.subscribers}</Badge>
                    ) : null}
                  </CardTitle>
                  <div className="flex items-center gap-2">
                    <PlanActiveButton planId={plan.id} isActive={plan.is_active} />
                    <PlanDeleteButton
                      planId={plan.id}
                      planName={plan.name}
                      planCode={plan.code}
                      blockedReason={describeDeletionBlock(plan.code, usageByPlan.get(plan.id))}
                    />
                  </div>
                </div>
                <CardDescription>
                  Código {plan.code} · {formatCents(plan.price_cents, plan.currency)} por {planCycleLabel(plan)}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <ul className="flex flex-wrap gap-1.5">
                  {planOfferLines(plan.features).map((line) => (
                    <li key={line}>
                      <Badge variant="outline">{line}</Badge>
                    </li>
                  ))}
                  {plan.extra_seat_price_cents > 0 ? (
                    <li>
                      <Badge variant="outline">Membro extra: {formatCents(plan.extra_seat_price_cents, plan.currency)}</Badge>
                    </li>
                  ) : null}
                  {plan.billing_interval === "year" ? (
                    <li>
                      <Badge variant="outline">
                        {planTermPayments(plan)}x de {formatCents(planMonthlyCents(plan), plan.currency)}, renova sozinho
                      </Badge>
                    </li>
                  ) : null}
                  {plan.price_cents === 0 && plan.code !== "free" ? (
                    <li>
                      <Badge variant="outline">{plan.courtesy_days ? `Cortesia: ${plan.courtesy_days} dias` : "Cortesia sem prazo"}</Badge>
                    </li>
                  ) : (
                    <li>
                      <Badge variant="outline">{plan.trial_days > 0 ? `Teste grátis: ${plan.trial_days} dias` : "Sem teste grátis"}</Badge>
                    </li>
                  )}
                  <li>
                    <Badge variant="outline">Pagamento: {plan.payment_methods.map(paymentMethodLabel).join(", ")}</Badge>
                  </li>
                </ul>
                {plan.sale_starts_on || plan.sale_ends_on ? (
                  <p className={`text-sm ${planSaleStatus(plan, todayInTimezone(PLAN_TIMEZONE)) === "on_sale" ? "text-success" : "text-muted-foreground"}`}>
                    {saleStatusText(plan, todayInTimezone(PLAN_TIMEZONE))}
                  </p>
                ) : null}
                {plan.highlight_label ? (
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="rounded-full bg-sidebar-primary px-2 py-0.5 text-xs font-bold tracking-wide text-sidebar-primary-foreground uppercase">
                      {plan.highlight_label}
                    </span>
                    <span className="text-muted-foreground">
                      {highlightLastDay(plan)
                        ? activePlanHighlight(plan, todayInTimezone(PLAN_TIMEZONE))
                          ? `Selo até ${formatDate(highlightLastDay(plan))}`
                          : `Selo vencido em ${formatDate(highlightLastDay(plan))}: não aparece mais`
                        : "Selo sem prazo"}
                    </span>
                  </p>
                ) : null}
                {plan.custom_text ? <p className="text-sm text-muted-foreground">{plan.custom_text}</p> : null}
                {plan.is_public ? null : (
                  <PlanAccessEditor planId={plan.id} emails={access.filter((entry) => entry.plan_id === plan.id).map((entry) => entry.email)} />
                )}
                <details className="group">
                  <summary className="flex w-fit cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium hover:bg-muted [&::-webkit-details-marker]:hidden">
                    <Pencil className="size-4" />
                    <span className="group-open:hidden">Editar plano</span>
                    <span className="hidden group-open:inline">Fechar edição</span>
                  </summary>
                  <div className="pt-4">
                    <PlanForm plan={plan} action={updatePlanAction} submitLabel="Salvar plano" />
                  </div>
                </details>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Histórico de alterações</CardTitle>
        </CardHeader>
        <CardContent>
          {audit.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhuma alteração ainda.</p>
          ) : (
            <ul className="flex flex-col divide-y">
              {audit.map((entry) => (
                <li key={entry.id} className="flex flex-col gap-1 py-3 text-sm first:pt-0 last:pb-0">
                  <p>
                    <span className="font-medium">{entry.changed_by_name ?? "Usuário removido"}</span>{" "}
                    {ACTION_LABEL[entry.action].toLowerCase()} {planNames.get(entry.plan_id) ?? (typeof entry.new_values.name === "string" ? entry.new_values.name : "o plano")}
                    <span className="text-muted-foreground">
                      {" "}
                      · {new Date(entry.changed_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}
                    </span>
                  </p>
                  {describeChanges(entry).map((change) => (
                    <p key={change} className="text-muted-foreground">
                      {change}
                    </p>
                  ))}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
