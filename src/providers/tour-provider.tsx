"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { findTour, stepsFor, toursFor } from "@/features/tours/engine";
import { TourOverlay } from "@/features/tours/components/tour-overlay";
import { TourPicker } from "@/features/tours/components/tour-picker";
import { useTenant } from "@/providers/tenant-provider";
import { markToursOfferedAction } from "@/server/actions/user";
import type { Tour } from "@/types/tour";

/**
 * Tours guiados: qual está rodando e em que passo (guardado na aba, para sobreviver a um
 * recarregar), e a janela de escolha, que abre sozinha só no primeiro acesso.
 */

interface TourContextValue {
  tours: Tour[];
  startTour(id: string): void;
  openPicker(): void;
}

const TourContext = createContext<TourContextValue | null>(null);
const STORAGE_KEY = "tour:active";

interface ActiveTour {
  id: string;
  index: number;
}

function readStored(): ActiveTour | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "null") as ActiveTour | null;
    return value && typeof value.id === "string" && Number.isInteger(value.index) ? value : null;
  } catch {
    return null;
  }
}

export function TourProvider({ offer, children }: { offer: boolean; children: React.ReactNode }) {
  const { active: company } = useTenant();
  const role = company.role;
  const router = useRouter();
  const pathname = usePathname();
  const tours = useMemo(() => toursFor(role), [role]);
  const [active, setActive] = useState<ActiveTour | null>(null);
  const [picker, setPicker] = useState<"closed" | "first" | "open">("closed");
  const offered = useRef(false);
  const restored = useRef(false);
  const [, startTransition] = useTransition();

  // Volta ao passo em que estava depois de recarregar a página (depois da hidratação, que não tem o tour).
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const stored = readStored();
      restored.current = true;
      if (stored && findTour(stored.id)) setActive(stored);
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!restored.current) return;
    if (active) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(active));
    else sessionStorage.removeItem(STORAGE_KEY);
  }, [active]);

  // Primeiro acesso: a escolha de tours abre sozinha, uma vez, com um respiro para a tela carregar.
  useEffect(() => {
    if (!offer || offered.current || tours.length === 0 || readStored()) return;
    const timer = window.setTimeout(() => setPicker("first"), 900);
    return () => window.clearTimeout(timer);
  }, [offer, tours.length]);

  const markOffered = useCallback(() => {
    if (offered.current) return;
    offered.current = true;
    startTransition(async () => {
      await markToursOfferedAction();
    });
  }, []);

  const startTour = useCallback(
    (id: string) => {
      const tour = findTour(id);
      if (!tour) return;
      markOffered();
      setPicker("closed");
      setActive({ id, index: 0 });
      if (tour.startAt && pathname !== tour.startAt) router.push(tour.startAt);
    },
    [markOffered, pathname, router],
  );

  const closePicker = useCallback(() => {
    if (picker === "first") {
      markOffered();
      toast("Quando quiser, os tours ficam em Ajuda e no botão ? do topo.");
    }
    setPicker("closed");
  }, [markOffered, picker]);

  const value = useMemo<TourContextValue>(() => ({ tours, startTour, openPicker: () => setPicker("open") }), [tours, startTour]);

  const tour = active ? findTour(active.id) : undefined;
  const steps = tour ? stepsFor(tour, role) : [];

  function end(completed: boolean) {
    setActive(null);
    if (completed) toast.success("Tour concluído! Os tours ficam sempre em Ajuda, para ver de novo.");
    else toast("Tour encerrado. Quando quiser, os tours ficam em Ajuda e no botão ? do topo.");
  }

  return (
    <TourContext.Provider value={value}>
      {children}
      <TourPicker open={picker !== "closed"} firstTime={picker === "first"} tours={tours} onStart={startTour} onClose={closePicker} />
      {tour && active && steps[active.index] ? (
        <TourOverlay
          key={`${tour.id}-${active.index}`}
          tour={tour}
          step={steps[active.index]}
          index={active.index}
          total={steps.length}
          onNext={() => (active.index + 1 < steps.length ? setActive({ id: tour.id, index: active.index + 1 }) : end(true))}
          onSkip={() => end(false)}
        />
      ) : null}
    </TourContext.Provider>
  );
}

export function useTours(): TourContextValue {
  const ctx = useContext(TourContext);
  if (!ctx) throw new Error("useTours deve ser usado dentro de TourProvider");
  return ctx;
}
