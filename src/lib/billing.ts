/**
 * Faturamento por medição: contas puras, sem I/O.
 *
 * Contratado = total do orçamento + aditivos. O serviço é faturado em partes (medições) até o
 * contratado; o saldo é o que falta faturar. Serviço concluído com menos (desconto no fim) não tem saldo.
 */

export interface BillingInput {
  totalCents: number;
  addendaCents: number;
  status: string;
  revenues: { amount_cents: number }[];
}

export interface BillingSummary {
  contractedCents: number;
  billedCents: number;
  /** O que falta faturar; 0 no serviço concluído. */
  remainingCents: number;
  /** Quanto do contratado já foi faturado, de 0 a 100. */
  billedPercent: number;
  /** Já tem faturamento, mas ainda não terminou: é uma obra faturada por medição. */
  partial: boolean;
}

export function contractedCents(quote: { total_cents: number; addenda_cents?: number | null }): number {
  return quote.total_cents + (quote.addenda_cents ?? 0);
}

export function billingSummary({ totalCents, addendaCents, status, revenues }: BillingInput): BillingSummary {
  const contracted = totalCents + addendaCents;
  const billed = revenues.reduce((sum, revenue) => sum + revenue.amount_cents, 0);
  const remaining = status === "closed" ? 0 : Math.max(contracted - billed, 0);
  return {
    contractedCents: contracted,
    billedCents: billed,
    remainingCents: remaining,
    billedPercent: contracted > 0 ? Math.min(100, Math.round((billed / contracted) * 100)) : 0,
    partial: billed > 0 && status !== "closed",
  };
}

/** Valor de uma medição em % do contratado, arredondado ao centavo. */
export function percentOfContract(contracted: number, percent: number): number {
  if (!Number.isFinite(percent) || percent <= 0) return 0;
  return Math.round((contracted * percent) / 100);
}

/**
 * Base do resultado do serviço: o contratado enquanto ele anda; depois de concluído, o que foi de fato
 * faturado (concluir com menos tira o desconto da conta).
 */
export function resultBaseCents(quote: { contractedCents: number; billedCents: number; closed: boolean }): number {
  return quote.closed ? quote.billedCents : quote.contractedCents;
}

/**
 * Parte do resultado do serviço que cabe a uma medição: proporcional ao valor dela sobre a base. A
 * medição de 30% leva 30% do resultado. Quem fatura tudo de uma vez leva o resultado inteiro.
 */
export function measurementResultCents(serviceResultCents: number, amountCents: number, baseCents: number): number {
  if (baseCents <= 0 || amountCents >= baseCents) return serviceResultCents;
  return Math.round((serviceResultCents * amountCents) / baseCents);
}

/** "101, 102 e 103": as notas das medições, na ordem, sem repetir. */
export function invoiceNumbersText(revenues: { invoice_number?: string | null }[]): string | null {
  const numbers = [...new Set(revenues.map((revenue) => revenue.invoice_number).filter((value): value is string => Boolean(value)))];
  if (numbers.length === 0) return null;
  if (numbers.length === 1) return numbers[0];
  return `${numbers.slice(0, -1).join(", ")} e ${numbers.at(-1)}`;
}

/**
 * Base do resultado de cada serviço faturado no período: o contratado enquanto anda, o faturado (de todas
 * as medições, não só as do período) depois de concluído.
 */
export function serviceResultBases(
  revenues: { quote_id: string; amount_cents: number; quote_status?: string | null; contracted_cents?: number | null }[],
  billedByQuote: Map<string, number>,
): Map<string, number> {
  const bases = new Map<string, number>();
  for (const revenue of revenues) {
    if (bases.has(revenue.quote_id)) continue;
    const billed = billedByQuote.get(revenue.quote_id) ?? revenue.amount_cents;
    const contracted = revenue.contracted_cents ?? billed;
    bases.set(revenue.quote_id, resultBaseCents({ contractedCents: contracted, billedCents: billed, closed: revenue.quote_status !== "approved" }));
  }
  return bases;
}

/** Parte do resultado de cada faturamento (pelo id), a partir do resultado do serviço e da base dele. */
export function revenueResults(
  revenues: { id: string; quote_id: string; amount_cents: number }[],
  serviceResults: Map<string, number>,
  bases: Map<string, number>,
): Map<string, number> {
  return new Map(
    revenues.map((revenue) => {
      const result = serviceResults.get(revenue.quote_id);
      return [revenue.id, result === undefined ? revenue.amount_cents : measurementResultCents(result, revenue.amount_cents, bases.get(revenue.quote_id) ?? revenue.amount_cents)];
    }),
  );
}
