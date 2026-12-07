import { Sparkles } from "lucide-react";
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
