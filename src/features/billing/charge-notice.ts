import { formatCents } from "@/lib/money";
import { isEndingAtTermEnd, remainingInstallments } from "@/services/billingService";
import type { Subscription } from "@/types/database";

/**
 * Datas de cobrança vêm do gateway como dia (vencimento à meia-noite UTC). Mostradas em UTC para não
 * virar o dia anterior no fuso de Brasília (10/12 00:00 UTC = 09/12 21:00 em Brasília).
 */
const day = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "UTC" });

type NoticeSubscription = Pick<
  Subscription,
  "status" | "renews" | "cancel_at_period_end" | "current_period_end" | "term_ends_at" | "external_subscription_id"
>;

/**
 * Quando vem a próxima cobrança. `installmentCents` é o valor de cada cobrança (no plano em ciclo, a
 * parcela) e `termPayments` o número de parcelas do ciclo (1 no mensal). No teste com cartão, a data da
 * primeira cobrança e o valor, como prometido na hora de assinar. No plano em ciclo com a renovação
 * desligada, as parcelas que faltam e até quando vai o acesso. Null quando não há cobrança à frente
 * (teste sem cartão, compra parcelada antiga, cancelada).
 */
export function nextChargeNotice(
  subscription: NoticeSubscription | null,
  installmentCents: number,
  termPayments: number = 1,
  now: Date = new Date(),
): string | null {
  if (!subscription?.current_period_end) return null;
  const date = day(subscription.current_period_end);

  if (isEndingAtTermEnd(subscription, now)) {
    const left = remainingInstallments(subscription);
    const until = day(subscription.term_ends_at!);
    if (left === 0) return `Renovação desligada. O plano já está pago até ${until} e não há novas cobranças.`;
    return `Renovação desligada. ${left === 1 ? "Falta 1 parcela" : `Faltam ${left} parcelas`} de ${formatCents(installmentCents)}, a próxima em ${date}. O plano vai até ${until}.`;
  }

  if (!subscription.renews || subscription.cancel_at_period_end) return null;
  if (subscription.status === "trialing") {
    return `Teste grátis até ${date}. A primeira cobrança, de ${formatCents(installmentCents)}, será nessa data. Cancele antes e não pague nada.`;
  }
  if (subscription.status !== "active") return null;
  if (termPayments > 1 && subscription.term_ends_at) {
    const left = remainingInstallments(subscription);
    if (left === 0) return `Próxima cobrança em ${date}, que abre um novo ciclo de ${termPayments} meses.`;
    return `Próxima cobrança em ${date}: parcela ${termPayments - left + 1} de ${termPayments}. O ciclo vai até ${day(subscription.term_ends_at)} e renova sozinho.`;
  }
  return `Próxima cobrança em ${date}, de ${formatCents(installmentCents)}.`;
}
