/**
 * Oferta do plano: o período de venda ("À venda a partir de" / "À venda até") e o selo de destaque.
 * Datas no calendário de Brasília (AAAA-MM-DD), valendo o dia inteiro. Fora do período, o plano some
 * da oferta; quem já assina não é afetado. O selo sem data própria vale até o fim da venda.
 */
export const HIGHLIGHT_MAX_LENGTH = 24;

type OfferFields = {
  highlight_label?: string | null;
  highlight_until?: string | null;
  sale_starts_on?: string | null;
  sale_ends_on?: string | null;
};

/** O plano pode ser assinado hoje? Sem datas, sempre (como antes). */
export function isPlanOnSale(plan: OfferFields, today: string): boolean {
  if (plan.sale_starts_on && today < plan.sale_starts_on) return false;
  if (plan.sale_ends_on && today > plan.sale_ends_on) return false;
  return true;
}

/** Situação da venda, para o painel de planos. */
export function planSaleStatus(plan: OfferFields, today: string): "upcoming" | "on_sale" | "ended" {
  if (plan.sale_starts_on && today < plan.sale_starts_on) return "upcoming";
  if (plan.sale_ends_on && today > plan.sale_ends_on) return "ended";
  return "on_sale";
}

/** Último dia do selo: o dele, ou o fim da venda; null = sem prazo. */
export function highlightLastDay(plan: OfferFields): string | null {
  return plan.highlight_until ?? plan.sale_ends_on ?? null;
}

export function activePlanHighlight(plan: OfferFields, today: string): string | null {
  const label = plan.highlight_label?.trim();
  if (!label) return null;
  const until = highlightLastDay(plan);
  if (until && until < today) return null;
  return label;
}
