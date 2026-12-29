"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { slideFromHash, slideKeyAction, targetSlide, type SlideKey } from "../slideNavigation";

/** Tempo mínimo entre duas trocas pela roda do mouse: um giro = um slide. */
const WHEEL_LOCK_MS = 700;
/** O trackpad continua mandando eventos depois do gesto; só libera quando eles param. */
const WHEEL_QUIET_MS = 180;

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Elementos que já usam Espaço e setas: o teclado não troca de slide em cima deles. */
function isInteractive(target: EventTarget | null) {
  return target instanceof HTMLElement && Boolean(target.closest("a, button, summary, input, textarea, select, [contenteditable]"));
}

/**
 * Estado da apresentação: slide atual, troca por roda do mouse, teclado e botões, e o número
 * do slide no endereço (#3). No celular, o deslize nativo com encaixe faz a troca.
 */
export function useSlideDeck(containerRef: RefObject<HTMLElement | null>, total: number) {
  const [current, setCurrent] = useState(0);
  const currentRef = useRef(0);
  const wheelRef = useRef({ lockedAt: 0, lastEvent: 0 });

  const slides = useCallback(() => Array.from(containerRef.current?.querySelectorAll<HTMLElement>("[data-slide]") ?? []), [containerRef]);

  const goTo = useCallback(
    (index: number) => {
      const container = containerRef.current;
      const slide = slides()[index];
      if (!container || !slide) return;
      currentRef.current = index;
      setCurrent(index);
      container.scrollTo({ top: slide.offsetTop, behavior: prefersReducedMotion() ? "auto" : "smooth" });
    },
    [containerRef, slides],
  );

  const move = useCallback((action: SlideKey) => goTo(targetSlide(action, currentRef.current, total)), [goTo, total]);

  // Slide atual: o que cruza a linha do meio da tela. Funciona também com slide mais alto que a tela.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const items = slides();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const index = items.indexOf(entry.target as HTMLElement);
          if (index < 0 || index === currentRef.current) continue;
          currentRef.current = index;
          setCurrent(index);
        }
      },
      { root: container, rootMargin: "-50% 0px -50% 0px", threshold: 0 },
    );
    items.forEach((item) => observer.observe(item));

    const initial = slideFromHash(window.location.hash, items.length);
    if (initial > 0) container.scrollTo({ top: items[initial].offsetTop, behavior: "auto" });

    return () => observer.disconnect();
  }, [containerRef, slides]);

  // Número do slide no endereço, para mandar o link já no slide certo. Vem depois do efeito
  // acima, que precisa ler o número da chegada antes de ele ser trocado.
  useEffect(() => {
    window.history.replaceState(null, "", current === 0 ? window.location.pathname : `#${current + 1}`);
  }, [current]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    function onWheel(event: WheelEvent) {
      if (event.ctrlKey || !container) return;
      const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : 0;
      if (Math.abs(delta) < 2) return;

      // Slide mais alto que a tela (celular, tela baixa): rola por dentro até a borda dele.
      const slide = slides()[currentRef.current];
      if (slide) {
        const box = slide.getBoundingClientRect();
        const view = container.getBoundingClientRect();
        if (delta > 0 && box.bottom > view.bottom + 2) return;
        if (delta < 0 && box.top < view.top - 2) return;
      }

      event.preventDefault();
      const now = performance.now();
      const wheel = wheelRef.current;
      const quiet = now - wheel.lastEvent > WHEEL_QUIET_MS;
      wheel.lastEvent = now;
      if (now - wheel.lockedAt < WHEEL_LOCK_MS || !quiet) return;
      wheel.lockedAt = now;
      move(delta > 0 ? "next" : "previous");
    }

    function onKey(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || isInteractive(event.target)) return;
      const action = slideKeyAction(event.key, event.shiftKey);
      if (!action) return;
      event.preventDefault();
      move(action);
    }

    container.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    return () => {
      container.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
    };
  }, [containerRef, move, slides]);

  return { current, goTo, move };
}
