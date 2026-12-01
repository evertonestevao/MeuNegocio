import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SERIES_TOKENS } from "@/components/charts/chart-base";
import type { AdminPulse, BaseSituation as BaseSituationKey } from "@/services/adminPulseService";

/** Cor por situação, fixa. "Sem plano" é neutro: não é uma categoria de cliente ativo. */
const colorOf = (key: BaseSituationKey, index: number) => (key === "none" ? "var(--muted-foreground)" : SERIES_TOKENS[index]);

/** Em que situação está cada empresa: barra única dividida, com número e percentual na legenda. */
export function BaseSituation({ base, total }: Pick<AdminPulse, "base" | "total">) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Situação das empresas</CardTitle>
        <CardDescription>{total === 1 ? "1 empresa na plataforma" : `${total} empresas na plataforma`}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div className="flex h-4 gap-0.5 overflow-hidden rounded-full bg-muted" aria-hidden>
          {base.map((item, index) =>
            item.count > 0 ? <span key={item.key} title={`${item.label}: ${item.count}`} style={{ flexGrow: item.count, backgroundColor: colorOf(item.key, index) }} /> : null,
          )}
        </div>
        <ul className="flex flex-col gap-3">
          {base.map((item, index) => (
            <li key={item.key} className={`flex items-center gap-2.5 text-sm ${item.count === 0 ? "opacity-60" : ""}`}>
              <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: colorOf(item.key, index) }} aria-hidden />
              <span className="text-muted-foreground">{item.label}</span>
              <span className="ml-auto font-semibold tabular-nums">{item.count}</span>
              <span className="w-11 text-right text-xs text-muted-foreground tabular-nums">{item.percent}%</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
