import { Clock, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Selo do plano ("Promocional", "Oferta de lançamento"): etiqueta no âmbar da marca, encaixada na borda
 * de cima do cartão. O cartão precisa ser `relative`; quem chama usa PLAN_HIGHLIGHT_CARD no destaque.
 */
export function PlanHighlightBadge({ label, className }: { label: string; className?: string }) {
  return (
    <span
      className={cn(
        "absolute -top-3 left-4 z-10 inline-flex items-center gap-1 rounded-full bg-sidebar-primary px-3 py-1 text-[0.7rem] font-extrabold tracking-wider text-sidebar-primary-foreground uppercase shadow-md ring-2 ring-background",
        className,
      )}
    >
      <Sparkles className="size-3.5" aria-hidden />
      {label}
    </span>
  );
}

/** Fundo e borda do cartão com selo: chama atenção sem parecer o plano escolhido (que é azul). */
export const PLAN_HIGHLIGHT_CARD = "border-sidebar-primary/70 bg-gradient-to-b from-sidebar-primary/10 to-card";

/** O mesmo destaque para o Card (que tem contorno por ring, não borda), com espaço para a etiqueta. */
export const PLAN_HIGHLIGHT_UI_CARD = "relative overflow-visible pt-8 ring-2 ring-sidebar-primary/70 bg-gradient-to-b from-sidebar-primary/10 to-card";

/** "Disponível até 26/12", com o relógio; nos últimos dias, em destaque. */
export function PlanAvailability({ notice, className }: { notice: { text: string; urgent: boolean }; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1 text-xs font-semibold",
        notice.urgent ? "rounded-full bg-destructive/10 px-2 py-0.5 text-destructive" : "text-warning",
        className,
      )}
    >
      <Clock className="size-3.5" aria-hidden />
      {notice.text}
    </span>
  );
}
