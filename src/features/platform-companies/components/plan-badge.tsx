import { Badge } from "@/components/ui/badge";
import type { BaseSituation, CompanyListItem } from "@/services/adminPulseService";

/** Verde paga, azul testa, amarelo é cortesia, vermelho está em atraso. O texto diz o mesmo que a cor. */
const LOOK: Record<BaseSituation, { variant: "success" | "info" | "destructive" | "outline"; className?: string }> = {
  paying: { variant: "success" },
  trialing: { variant: "info" },
  courtesy: { variant: "outline", className: "border-transparent bg-amber-200 text-amber-950 dark:bg-amber-400/25 dark:text-amber-200" },
  pastDue: { variant: "destructive" },
  none: { variant: "outline" },
};

export function PlanBadge({ company }: { company: Pick<CompanyListItem, "situation" | "planLabel" | "canceled"> }) {
  if (company.canceled && company.situation !== "none") return <Badge variant="secondary">{company.planLabel}</Badge>;
  const look = LOOK[company.situation];
  return (
    <Badge variant={look.variant} className={look.className}>
      {company.planLabel}
    </Badge>
  );
}
