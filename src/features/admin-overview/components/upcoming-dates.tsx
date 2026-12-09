import Link from "next/link";
import { CalendarClock, CreditCard, Gift, Hourglass, LogOut } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { UpcomingDate } from "@/services/adminPulseService";

const KIND = {
  trial: { label: "Teste termina", icon: Hourglass, className: "bg-warning/15 text-warning" },
  charge: { label: "Próxima cobrança", icon: CreditCard, className: "bg-success/15 text-success" },
  end: { label: "Acesso termina", icon: LogOut, className: "bg-destructive/10 text-destructive" },
  courtesy: { label: "Cortesia termina", icon: Gift, className: "bg-warning/15 text-warning" },
} as const;

const when = (days: number) => (days === 0 ? "hoje" : days === 1 ? "amanhã" : `em ${days} dias`);

export function UpcomingDates({ items }: { items: UpcomingDate[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Próximas datas</CardTitle>
        <CardDescription>Testes e cobranças dos próximos 30 dias</CardDescription>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CalendarClock className="size-5" aria-hidden /> Nada previsto nos próximos 30 dias.
          </p>
        ) : (
          <ul className="flex flex-col gap-1">
            {items.map((item) => {
              const kind = KIND[item.kind];
              return (
                <li key={item.companyId}>
                  <Link href={`/admin/empresas/${item.companyId}`} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-muted/60">
                    <span className={`flex size-9 shrink-0 items-center justify-center rounded-full ${kind.className}`}>
                      <kind.icon className="size-4" aria-hidden />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-medium">{item.companyName}</span>
                      <span className="text-xs text-muted-foreground">{kind.label}</span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end">
                      <span className="text-sm font-semibold tabular-nums">{item.date.slice(8)}/{item.date.slice(5, 7)}</span>
                      <span className="text-xs text-muted-foreground">{when(item.daysLeft)}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
