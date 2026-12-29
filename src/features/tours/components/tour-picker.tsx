"use client";

import { ChevronRight, Compass } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Tour } from "@/types/tour";

/** Escolha do tour: um por assunto, ou o completo. No primeiro acesso, abre sozinha. */
export function TourPicker({
  open,
  firstTime,
  tours,
  onStart,
  onClose,
}: {
  open: boolean;
  firstTime: boolean;
  tours: Tour[];
  onStart(id: string): void;
  onClose(): void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? null : onClose())}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg">
        <DialogHeader className="border-b px-5 py-4 pr-12">
          <DialogTitle className="flex items-center gap-2 text-lg">
            <Compass className="size-5 text-primary" aria-hidden /> {firstTime ? "Quer um tour guiado?" : "Tours guiados"}
          </DialogTitle>
          <DialogDescription>
            Escolha o que quer aprender. O tour mostra cada botão na sua própria conta: o que você cadastrar durante ele fica salvo de verdade.
          </DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col gap-2 overflow-y-auto p-4">
          {tours.map((tour) => (
            <li key={tour.id}>
              <button
                type="button"
                onClick={() => onStart(tour.id)}
                className="flex w-full items-center gap-3 rounded-xl border bg-card px-4 py-3 text-left hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="font-medium">{tour.title}</span>
                  <span className="text-sm text-muted-foreground">{tour.summary}</span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
        <DialogFooter className="m-0 border-t px-5 py-3">
          <p className="mr-auto self-center text-xs text-muted-foreground">Os tours ficam sempre em Ajuda.</p>
          <Button variant="outline" onClick={onClose}>
            {firstTime ? "Agora não" : "Fechar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
