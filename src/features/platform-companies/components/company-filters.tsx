import Link from "next/link";
import { cn } from "@/lib/utils";
import type { CompanyFilter } from "@/services/adminPulseService";

const CHIPS: { key: CompanyFilter | null; label: string; dot?: string }[] = [
  { key: null, label: "Todas" },
  { key: "pagantes", label: "Pagantes", dot: "bg-success" },
  { key: "em-teste", label: "Em teste", dot: "bg-info" },
  { key: "cortesia", label: "Cortesia", dot: "bg-amber-400" },
  { key: "em-atraso", label: "Em atraso", dot: "bg-destructive" },
  { key: "sem-plano", label: "Sem plano", dot: "bg-muted-foreground" },
];

export function CompanyFilters({ active, counts, total }: { active: CompanyFilter | null; counts: Record<CompanyFilter, number>; total: number }) {
  return (
    <nav className="flex flex-wrap gap-2" aria-label="Filtrar empresas">
      {CHIPS.map((chip) => {
        const on = chip.key === active;
        return (
          <Link
            key={chip.label}
            scroll={false}
            href={chip.key ? `/admin/empresas?filtro=${chip.key}` : "/admin/empresas"}
            aria-current={on ? "true" : undefined}
            className={cn("flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm whitespace-nowrap lg:py-1.5", on ? "bg-primary font-medium text-primary-foreground" : "border bg-card hover:bg-muted")}
          >
            {chip.dot ? <span className={cn("size-2 rounded-full", on ? "bg-primary-foreground" : chip.dot)} aria-hidden /> : null}
            {chip.label}
            <span className="text-xs tabular-nums opacity-70">{chip.key ? counts[chip.key] : total}</span>
          </Link>
        );
      })}
    </nav>
  );
}
