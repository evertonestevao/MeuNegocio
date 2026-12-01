import Link from "next/link";
import { AlertTriangle, CheckCircle2, ChevronRight, Info } from "lucide-react";
import type { AttentionItem, AttentionTone } from "@/services/adminOverviewService";

const TONE: Record<AttentionTone, { label: string; className: string; chip: string; icon: typeof Info }> = {
  critical: { label: "Urgente", className: "text-destructive", chip: "bg-destructive/10", icon: AlertTriangle },
  warning: { label: "Atenção", className: "text-warning", chip: "bg-warning/15", icon: AlertTriangle },
  info: { label: "Acompanhar", className: "text-info", chip: "bg-info/15", icon: Info },
};

/** O que pede ação do super admin. Cada linha leva direto à tela onde se resolve. */
export function AttentionList({ items }: { items: AttentionItem[] }) {
  if (items.length === 0) {
    return (
      <p className="flex items-center gap-2 rounded-xl border bg-card p-4 text-sm text-muted-foreground">
        <CheckCircle2 className="size-5 text-success" aria-hidden />
        Nada pedindo atenção agora.
      </p>
    );
  }
  return (
    <ul className="flex flex-col divide-y overflow-hidden rounded-2xl border bg-card shadow-xs">
      {items.map((item) => {
        const tone = TONE[item.tone];
        const Icon = tone.icon;
        return (
          <li key={item.key}>
            <Link href={item.href} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/60">
              <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${tone.chip} ${tone.className}`}>
                <Icon className="size-5" aria-hidden />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm font-medium">{item.label}</span>
                <span className={`text-xs font-medium ${tone.className}`}>{tone.label}</span>
              </span>
              <span className="font-heading text-xl font-extrabold tabular-nums">{item.count}</span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
