import Link from "next/link";
import { Check, Minus, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { JourneyStep, JourneyStepState } from "../journey";

const MARK: Record<JourneyStepState, { className: string; icon: React.ReactNode; label: string }> = {
  done: { className: "border-success bg-success text-white", icon: <Check className="size-3.5" />, label: "feito" },
  current: { className: "border-primary bg-primary/10 text-primary", icon: <span className="size-2 rounded-full bg-primary" />, label: "agora" },
  pending: { className: "border-border bg-background text-muted-foreground", icon: null, label: "depois" },
  skipped: { className: "border-border bg-muted text-muted-foreground", icon: <Minus className="size-3.5" />, label: "sem registro" },
  stopped: { className: "border-destructive bg-destructive/10 text-destructive", icon: <X className="size-3.5" />, label: "parou aqui" },
};

/** Do começo ao fim: visita técnica → orçamento → aprovação → execução → faturamento → recebimento. */
export function ServiceJourney({ steps }: { steps: JourneyStep[] }) {
  return (
    <Card role="region" aria-label="Do começo ao fim">
      <CardHeader>
        <CardTitle>Do começo ao fim</CardTitle>
      </CardHeader>
      <CardContent>
        <ol className={cn("grid gap-x-3 gap-y-4", steps.length > 5 ? "lg:grid-cols-6" : "lg:grid-cols-5")}>
          {steps.map((step, index) => {
            const mark = MARK[step.state];
            const title = <span className={cn("font-medium", step.state === "pending" && "text-muted-foreground")}>{step.title}</span>;
            return (
              <li key={step.key} className="relative flex gap-3 lg:flex-col lg:gap-2">
                {/* Ligação entre as etapas: vertical no celular, horizontal no computador. */}
                {index < steps.length - 1 ? (
                  <span aria-hidden className="absolute top-7 bottom-[-1rem] left-3 w-px bg-border lg:top-3 lg:right-[-0.75rem] lg:bottom-auto lg:left-7 lg:h-px lg:w-auto" />
                ) : null}
                <span className={cn("relative z-10 flex size-6 shrink-0 items-center justify-center rounded-full border-2", mark.className)}>
                  {mark.icon}
                  <span className="sr-only">{mark.label}</span>
                </span>
                <span className="flex min-w-0 flex-col gap-0.5 text-sm">
                  {step.href ? (
                    <Link href={step.href} className="w-fit hover:underline">
                      {title}
                    </Link>
                  ) : (
                    title
                  )}
                  <span className={cn("text-xs", step.state === "stopped" ? "text-destructive" : "text-muted-foreground")}>{step.detail}</span>
                </span>
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}
