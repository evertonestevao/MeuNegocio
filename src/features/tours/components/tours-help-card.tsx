"use client";

import { Compass } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { useTours } from "@/providers/tour-provider";

/** Na Central de Ajuda: os tours guiados ficam sempre aqui, mesmo para quem pulou no primeiro acesso. */
export function ToursHelpCard() {
  const { tours, startTour } = useTours();
  if (tours.length === 0) return null;
  return (
    <Card className="ring-2 ring-primary/30">
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 className="flex items-center gap-2 font-heading text-lg font-bold">
            <Compass className="size-5 text-primary" aria-hidden /> Tours guiados
          </h2>
          <p className="text-sm text-muted-foreground">
            A tela escurece e uma seta mostra onde tocar, na sua própria conta. O que você cadastrar durante o tour fica salvo.
          </p>
        </div>
        <ul className="grid gap-2 sm:grid-cols-2">
          {tours.map((tour) => (
            <li key={tour.id} className="flex">
              <button
                type="button"
                onClick={() => startTour(tour.id)}
                className="flex w-full flex-col gap-0.5 rounded-xl border bg-card px-4 py-3 text-left hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <span className="font-medium">{tour.title}</span>
                <span className="text-sm text-muted-foreground">{tour.summary}</span>
              </button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
