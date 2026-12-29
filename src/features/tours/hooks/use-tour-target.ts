"use client";

import { useEffect, useRef, useState } from "react";
import type { TourAdvance } from "@/types/tour";
import { MORE_TARGET, navHref, type Box } from "../engine";

/** Depois disso sem achar o ponto, o tour explica e oferece "Ir para lá" ou pular o passo. */
const MISSING_AFTER_MS = 2500;
/** O ponto some por um instante ao trocar de tela; só conta como "sumiu" depois disso. */
const GONE_AFTER_MS = 350;

export type TargetStatus = "searching" | "found" | "missing";

export interface TourTarget {
  status: TargetStatus;
  box: Box | null;
  /** No celular, o item do menu está dentro de "Mais": o destaque está no botão Mais. */
  viaMore: boolean;
}

function isShown(element: HTMLElement): boolean {
  const rect = element.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return false;
  if (typeof element.checkVisibility === "function" && !element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
  return true;
}

export function findShown(key: string): HTMLElement | null {
  const nodes = document.querySelectorAll<HTMLElement>(`[data-tour="${CSS.escape(key)}"]`);
  for (const node of nodes) if (isShown(node)) return node;
  return null;
}

function resolve(key: string): { element: HTMLElement; viaMore: boolean } | null {
  const element = findShown(key);
  if (element) return { element, viaMore: false };
  if (navHref(key)) {
    const more = findShown(MORE_TARGET);
    if (more) return { element: more, viaMore: true };
  }
  return null;
}

const sameBox = (a: Box | null, b: Box) =>
  a !== null && Math.abs(a.left - b.left) < 0.5 && Math.abs(a.top - b.top) < 0.5 && Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5;

/**
 * Acompanha o ponto do passo a cada quadro (rolar, abrir folha, trocar de tela) e avisa
 * quando o passo terminou: toque no ponto, ponto sumiu ou apareceu o ponto seguinte.
 */
export function useTourTarget(stepKey: string, target: string, advance: TourAdvance, onAdvance: () => void): TourTarget {
  const [state, setState] = useState<TourTarget>({ status: "searching", box: null, viaMore: false });
  const advanceRef = useRef(onAdvance);
  useEffect(() => {
    advanceRef.current = onAdvance;
  });

  useEffect(() => {
    const startedAt = performance.now();
    let frame = 0;
    let seen = false;
    let scrolled = false;
    let lostAt: number | null = null;
    let done = false;
    // O tour monta um componente novo a cada passo: o estado já começa em "searching".
    let current: { element: HTMLElement; viaMore: boolean } | null = null;

    const finish = () => {
      if (done) return;
      done = true;
      advanceRef.current();
    };

    const tick = () => {
      if (done) return;
      const now = performance.now();
      current = resolve(target);

      if (typeof advance === "object" && findShown(advance.until)) return finish();

      if (current) {
        seen = true;
        lostAt = null;
        const rect = current.element.getBoundingClientRect();
        if (!scrolled) {
          scrolled = true;
          if (rect.top < 0 || rect.bottom > window.innerHeight) current.element.scrollIntoView({ block: "center", behavior: "smooth" });
        }
        const box = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
        const viaMore = current.viaMore;
        setState((previous) => (previous.status === "found" && previous.viaMore === viaMore && sameBox(previous.box, box) ? previous : { status: "found", box, viaMore }));
      } else {
        if (seen) lostAt ??= now;
        if (advance === "gone" && lostAt !== null && now - lostAt > GONE_AFTER_MS) return finish();
        // Sem o ponto desde o começo do passo (ou desde que ele sumiu): explica em vez de esperar calado.
        const status: TargetStatus = now - (lostAt ?? startedAt) < MISSING_AFTER_MS ? "searching" : "missing";
        setState((previous) => (previous.status === status && previous.box === null ? previous : { status, box: null, viaMore: false }));
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    // Toque no ponto: deixa o clique seguir para o botão de verdade e só depois avança.
    const onClick = (event: MouseEvent) => {
      if (advance !== "click" || !current || current.viaMore) return;
      if (event.target instanceof Node && current.element.contains(event.target)) window.setTimeout(finish, 0);
    };
    document.addEventListener("click", onClick, true);

    return () => {
      done = true;
      cancelAnimationFrame(frame);
      document.removeEventListener("click", onClick, true);
    };
    // stepKey muda a cada passo, mesmo quando dois passos seguidos usam o mesmo ponto.
  }, [stepKey, target, advance]);

  return state;
}
