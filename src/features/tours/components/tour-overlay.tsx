"use client";

import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { navItems, titleForPath } from "@/components/app-shell/nav-items";
import { cn } from "@/lib/utils";
import type { Tour, TourStep } from "@/types/tour";
import { clampBox, layoutFor, navHref, type Box } from "../engine";
import { tourHandFont } from "../font";
import { useTourTarget } from "../hooks/use-tour-target";

const SHADE = "rgba(8, 12, 20, 0.86)";
const ACCENT = "#f5b82e";

function subscribeResize(callback: () => void) {
  window.addEventListener("resize", callback);
  return () => window.removeEventListener("resize", callback);
}

function useViewport() {
  const width = useSyncExternalStore(subscribeResize, () => window.innerWidth, () => 1280);
  const height = useSyncExternalStore(subscribeResize, () => window.innerHeight, () => 800);
  return { width, height };
}

function roundedRect({ left: x, top: y, width: w, height: h }: Box, radius: number): string {
  const r = Math.min(radius, w / 2, h / 2);
  return `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
}

/** A tela escurece, o ponto do passo fica aceso, e o texto em letra de mão aponta para ele com uma seta. */
export function TourOverlay({
  tour,
  step,
  index,
  total,
  onNext,
  onSkip,
}: {
  tour: Tour;
  step: TourStep;
  index: number;
  total: number;
  onNext(): void;
  onSkip(): void;
}) {
  const target = useTourTarget(`${tour.id}-${index}`, step.target, step.advance, onNext);
  const viewport = useViewport();
  const pathname = usePathname();
  const router = useRouter();
  const card = useRef<HTMLDivElement>(null);
  const [cardHeight, setCardHeight] = useState(180);
  const [minimized, setMinimized] = useState(false);

  useLayoutEffect(() => {
    const node = card.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setCardHeight(node.offsetHeight));
    observer.observe(node);
    return () => observer.disconnect();
  }, [target.status]);

  const last = index + 1 >= total;
  const found = target.status === "found" && target.box;
  const hole = found ? clampBox(target.box as Box, viewport) : null;
  const layout = hole ? layoutFor(hole, cardHeight, viewport) : null;

  const navTitle = navItems.find((item) => item.href === navHref(step.target))?.title;
  const title = target.viaMore ? "Toque em Mais" : step.title;
  const text = target.viaMore && navTitle ? `Lá dentro fica ${navTitle}.` : step.text;
  const elsewhere = step.route && !(pathname === step.route || pathname.startsWith(`${step.route}/`)) ? step.route : null;
  const missingText = step.missing ?? (elsewhere ? `Este passo fica em ${titleForPath(elsewhere)}.` : "Não encontrei esse ponto nesta tela.");
  const waiting = step.advance === "click" ? "Toque no ponto aceso para seguir." : step.advance === "next" ? null : "Quando salvar, o tour segue sozinho.";

  const block = (box: React.CSSProperties) => <div className="pointer-events-auto absolute" style={box} onClick={(event) => event.stopPropagation()} />;

  const content = (
    <div data-tour-overlay className={cn("pointer-events-none fixed inset-0 z-[1000]", tourHandFont.variable)} role="dialog" aria-modal="false" aria-label={`Tour: ${tour.title}`}>
      {hole ? (
        <>
          {/* Fora do recorte não dá para tocar; dentro, o toque chega no botão de verdade. */}
          {block({ left: 0, top: 0, width: "100%", height: hole.top })}
          {block({ left: 0, top: hole.top + hole.height, width: "100%", bottom: 0 })}
          {block({ left: 0, top: hole.top, width: hole.left, height: hole.height })}
          {block({ left: hole.left + hole.width, top: hole.top, right: 0, height: hole.height })}
          {/* Escuro com o recorte arredondado (uma sombra gigante sai clara demais em alguns navegadores). */}
          <svg className="absolute inset-0 size-full" aria-hidden>
            <path fillRule="evenodd" fill={SHADE} d={`M0 0H${viewport.width}V${viewport.height}H0Z ${roundedRect(hole, 12)}`} />
          </svg>
          <div
            data-tour-hole
            className="absolute rounded-xl"
            style={{ left: hole.left, top: hole.top, width: hole.width, height: hole.height, boxShadow: `0 0 0 3px ${ACCENT}, 0 0 24px 6px rgba(245,184,46,.45)` }}
          />
        </>
      ) : (
        <div className="pointer-events-auto absolute inset-0" style={{ background: SHADE }} />
      )}

      {layout?.arrow ? (
        <svg className="absolute inset-0 size-full overflow-visible" aria-hidden>
          <path
            d={`M ${layout.arrow.from.x} ${layout.arrow.from.y} Q ${layout.arrow.control.x} ${layout.arrow.control.y} ${layout.arrow.to.x} ${layout.arrow.to.y}`}
            fill="none"
            stroke={ACCENT}
            strokeWidth={4}
            strokeLinecap="round"
          />
          <path
            d={`M ${layout.arrow.head[0].x} ${layout.arrow.head[0].y} L ${layout.arrow.to.x} ${layout.arrow.to.y} L ${layout.arrow.head[1].x} ${layout.arrow.head[1].y}`}
            fill="none"
            stroke={ACCENT}
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : null}

      {target.status === "searching" ? null : layout?.overlaps && minimized ? (
        // Recolhido: só uma faixa no topo, para preencher o formulário sem nada por cima.
        <button
          type="button"
          onClick={() => setMinimized(false)}
          className="pointer-events-auto absolute top-3 left-1/2 flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-2 rounded-full bg-[#0b111c]/90 px-4 py-2 text-sm text-white shadow-xl ring-1 ring-white/15"
        >
          <span className="truncate font-[family-name:var(--font-tour-hand)] text-base">{title}</span>
          <span className="shrink-0 font-semibold" style={{ color: ACCENT }}>
            Mostrar
          </span>
        </button>
      ) : (
        <div
          ref={card}
          className="pointer-events-auto absolute flex flex-col gap-2 rounded-2xl bg-[#0b111c]/85 p-4 text-white shadow-2xl ring-1 ring-white/10 sm:p-5"
          style={
            layout
              ? { left: layout.card.left, top: layout.card.top, width: layout.card.width }
              : { left: "50%", top: "50%", width: Math.min(460, viewport.width - 32), transform: "translate(-50%, -50%)" }
          }
        >
          <p className="text-xs font-semibold tracking-[0.14em] uppercase" style={{ color: ACCENT }}>
            Tour · {tour.title}
          </p>
          <h2 className="font-[family-name:var(--font-tour-hand)] text-[1.7rem] leading-tight font-bold sm:text-[2rem]">{title}</h2>
          <p className="font-[family-name:var(--font-tour-hand)] text-[1.15rem] leading-snug text-white/90 sm:text-[1.3rem]">
            {target.status === "missing" ? missingText : text}
          </p>
          {target.status === "found" && waiting && !target.viaMore ? (
            <p className="font-[family-name:var(--font-tour-hand)] text-base" style={{ color: ACCENT }}>
              {waiting}
            </p>
          ) : null}
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {target.status === "missing" && elsewhere ? (
              <button type="button" onClick={() => router.push(elsewhere)} className="min-h-10 rounded-lg px-4 text-sm font-semibold text-[#1b1405]" style={{ background: ACCENT }}>
                Ir para lá
              </button>
            ) : null}
            {target.status === "missing" && step.stopIfMissing ? (
              <button type="button" onClick={onSkip} className="min-h-10 rounded-lg px-4 text-sm font-semibold text-[#1b1405]" style={{ background: ACCENT }}>
                Encerrar tour
              </button>
            ) : target.status === "missing" || step.advance === "next" ? (
              <button
                type="button"
                onClick={onNext}
                className={cn(
                  "min-h-10 rounded-lg px-4 text-sm font-semibold",
                  target.status === "missing" && elsewhere ? "border border-white/40 text-white hover:bg-white/10" : "text-[#1b1405]",
                )}
                style={target.status === "missing" && elsewhere ? undefined : { background: ACCENT }}
              >
                {last ? "Concluir" : target.status === "missing" ? "Pular este passo" : "Próximo"}
              </button>
            ) : null}
            {target.status === "missing" && step.stopIfMissing ? null : (
              <button type="button" onClick={onSkip} className="min-h-10 rounded-lg border border-white/40 px-4 text-sm text-white hover:bg-white/10">
                Pular tour
              </button>
            )}
            {layout?.overlaps ? (
              <button type="button" onClick={() => setMinimized(true)} className="min-h-10 px-2 text-sm text-white/80 underline-offset-4 hover:underline">
                Recolher
              </button>
            ) : null}
            <span className="ml-auto text-xs text-white/70 tabular-nums">
              {index + 1} de {total}
            </span>
          </div>
        </div>
      )}
    </div>
  );

  return createPortal(content, document.body);
}
