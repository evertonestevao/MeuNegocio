"use client";

import { useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp } from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import { brand } from "@/config/brand";
import { cn } from "@/lib/utils";
import { useSlideDeck } from "../hooks/use-slide-deck";

export type PresentationSlide = {
  id: string;
  label: string;
  tone: "dark" | "light" | "muted";
  content: ReactNode;
};

const TONE: Record<PresentationSlide["tone"], string> = {
  dark: "bg-sidebar text-sidebar-foreground",
  light: "bg-background text-foreground",
  muted: "bg-muted/60 text-foreground",
};

/** Apresentação em tela cheia: um slide por vez, pela roda do mouse, teclado, setas ou deslize. */
export function PresentationDeck({ slides }: { slides: PresentationSlide[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { current, goTo, move } = useSlideDeck(containerRef, slides.length);
  // Sem JavaScript, nada fica escondido: a animação de entrada só liga depois de montar.
  useEffect(() => {
    if (containerRef.current) containerRef.current.dataset.ready = "true";
  }, []);

  const isLast = current === slides.length - 1;
  const darkSlide = slides[current]?.tone === "dark";

  return (
    <div className="fixed inset-0 flex flex-col">
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-1 bg-foreground/10" aria-hidden>
        <div
          className="h-full bg-sidebar-primary motion-safe:transition-[width] motion-safe:duration-500"
          style={{ width: `${((current + 1) / slides.length) * 100}%` }}
        />
      </div>

      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 px-4 pt-4 sm:px-6">
        <Link
          href="/"
          className={cn(
            "pointer-events-auto flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold backdrop-blur transition-colors",
            darkSlide ? "bg-sidebar/70 text-sidebar-foreground" : "bg-background/80 text-foreground shadow-sm",
          )}
        >
          <BrandMark className="size-6" />
          {brand.name}
        </Link>
        <p
          className={cn(
            "rounded-full px-3 py-1.5 text-sm tabular-nums backdrop-blur",
            darkSlide ? "bg-sidebar/70 text-sidebar-foreground/85" : "bg-background/80 text-muted-foreground shadow-sm",
          )}
          aria-live="polite"
        >
          {current + 1} / {slides.length}
        </p>
      </header>

      <div
        ref={containerRef}
        className="deck relative flex-1 snap-y snap-mandatory overflow-y-auto overscroll-contain"
        tabIndex={-1}
      >
        {slides.map((slide, index) => (
          <section
            key={slide.id}
            id={slide.id}
            data-slide
            data-active={index === current}
            aria-label={`${index + 1} de ${slides.length}: ${slide.label}`}
            className={cn("relative flex min-h-dvh snap-start flex-col justify-center overflow-x-clip", TONE[slide.tone])}
          >
            <div className="mx-auto w-full max-w-7xl px-4 pt-20 pb-12 sm:px-8 sm:pb-24 lg:pb-20">{slide.content}</div>
          </section>
        ))}
      </div>

      <nav className="absolute top-1/2 right-3 z-20 hidden -translate-y-1/2 flex-col gap-2 lg:flex" aria-label="Slides">
        {slides.map((slide, index) => (
          <button
            key={slide.id}
            type="button"
            onClick={() => goTo(index)}
            aria-label={`Ir para ${index + 1}: ${slide.label}`}
            aria-current={index === current ? "step" : undefined}
            title={slide.label}
            className={cn(
              "size-2.5 rounded-full transition-all",
              index === current ? "scale-125 bg-sidebar-primary" : darkSlide ? "bg-sidebar-foreground/30 hover:bg-sidebar-foreground/60" : "bg-foreground/20 hover:bg-foreground/45",
            )}
          />
        ))}
      </nav>

      {/* No celular, o deslize troca o slide: as setas cobririam o texto. */}
      <div className="absolute right-6 bottom-4 z-20 hidden gap-2 sm:flex">
        <button
          type="button"
          onClick={() => move("previous")}
          disabled={current === 0}
          aria-label="Slide anterior"
          className={cn(
            "flex size-11 items-center justify-center rounded-full border backdrop-blur transition-opacity disabled:opacity-35",
            darkSlide ? "border-sidebar-border bg-sidebar/70 text-sidebar-foreground" : "bg-background/85 text-foreground shadow-sm",
          )}
        >
          <ChevronUp className="size-5" aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => move("next")}
          disabled={isLast}
          aria-label="Próximo slide"
          className="flex size-11 items-center justify-center rounded-full bg-sidebar-primary text-sidebar-primary-foreground shadow-md transition-opacity disabled:opacity-35"
        >
          <ChevronDown className="size-5" aria-hidden />
        </button>
      </div>
    </div>
  );
}
