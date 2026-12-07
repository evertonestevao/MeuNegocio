/**
 * Selo do plano ("Promocional", "Oferta de lançamento"): aparece enquanto houver texto e a data de
 * validade (se houver) não tiver passado. Vale até o fim do dia informado, no calendário de Brasília.
 */
export const HIGHLIGHT_MAX_LENGTH = 24;

export function activePlanHighlight(
  plan: { highlight_label?: string | null; highlight_until?: string | null },
  today: string,
): string | null {
  const label = plan.highlight_label?.trim();
  if (!label) return null;
  if (plan.highlight_until && plan.highlight_until < today) return null;
  return label;
}
