"use client";

import { useState } from "react";
import { FileDown } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PAYMENT_METHOD_LABEL } from "@/features/expenses/schemas";
import { cn } from "@/lib/utils";
import type { PaymentCard } from "@/types/finance";
import { useReportForm } from "./use-report-form";

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1">
        {options.map(([key, text]) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={value === key}
            onClick={() => onChange(key)}
            className={cn("rounded-full px-3 py-2 text-sm focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none", value === key && "bg-primary font-medium text-primary-foreground")}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: () => void }) {
  return (
    <label className="flex min-h-9 items-center gap-2 text-sm">
      <input type="checkbox" className="size-4" checked={checked} onChange={onChange} />
      {label}
    </label>
  );
}

/** Abre as escolhas do relatório financeiro e baixa o arquivo. */
export function ReportButton({
  companyName,
  cards,
  today,
  compact = false,
}: {
  companyName: string;
  cards: PaymentCard[];
  today: string;
  /** No celular, só o ícone (com o nome para leitor de tela), para não ocupar o topo. */
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const form = useReportForm({ companyName, cards, today, onDone: () => setOpen(false) });
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)} title="Relatório" className={compact ? "max-sm:size-10 max-sm:px-0" : undefined}>
        <FileDown className="size-4" /> <span className={compact ? "max-sm:sr-only" : undefined}>Relatório</span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg">
          <DialogHeader className="shrink-0 px-4 pt-5 pr-12 pb-3 sm:px-6">
            <DialogTitle>Relatório financeiro</DialogTitle>
            <DialogDescription>Escolha o que entra e baixe em PDF ou Excel.</DialogDescription>
          </DialogHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4 sm:px-6">
            {form.error ? (
              <Alert variant="destructive">
                <AlertDescription>{form.error}</AlertDescription>
              </Alert>
            ) : null}
            <Choice label="Relatório" value={form.kind} onChange={form.setKind} options={[["statement", "Extrato"], ["cards", "Cartões"]]} />
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">{form.kind === "cards" ? "Vencimento da fatura" : "Período"}</span>
              <div className="flex flex-wrap gap-2">
                {form.periods.map((item) => (
                  <Button
                    key={item.key}
                    type="button"
                    size="sm"
                    variant={form.from === item.from && form.to === item.to ? "default" : "outline"}
                    onClick={() => {
                      form.setFrom(item.from);
                      form.setTo(item.to);
                    }}
                  >
                    {item.label}
                  </Button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex min-w-0 flex-col gap-1.5">
                  <Label htmlFor="report-from">De</Label>
                  <Input id="report-from" type="date" value={form.from} onChange={(event) => form.setFrom(event.target.value)} />
                </div>
                <div className="flex min-w-0 flex-col gap-1.5">
                  <Label htmlFor="report-to">Até</Label>
                  <Input id="report-to" type="date" value={form.to} onChange={(event) => form.setTo(event.target.value)} />
                </div>
              </div>
            </div>
            {form.kind === "statement" ? (
              <>
                <div className="flex gap-6">
                  <Check label="Entradas" checked={form.includeIn} onChange={() => form.setIncludeIn(!form.includeIn)} />
                  <Check label="Saídas" checked={form.includeOut} onChange={() => form.setIncludeOut(!form.includeOut)} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="report-method">Forma de pagamento</Label>
                  <select id="report-method" value={form.method} onChange={(event) => form.setMethod(event.target.value)} className="h-11 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm md:h-9 dark:bg-input/30">
                    <option value="">Todas</option>
                    {Object.entries(PAYMENT_METHOD_LABEL).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : (
              <fieldset className="flex flex-col">
                <legend className="text-sm font-medium">Cartões</legend>
                {form.options.map((card) => (
                  <Check key={card.id} label={card.name} checked={!form.unchecked.includes(card.id)} onChange={() => form.toggleCard(card.id)} />
                ))}
              </fieldset>
            )}
            <Choice label="Formato" value={form.format} onChange={form.setFormat} options={[["pdf", "PDF"], ["xlsx", "Excel"]]} />
          </div>
          <DialogFooter className="mx-0 mb-0 shrink-0 px-4 py-4 sm:px-6">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={form.pending} onClick={form.submit}>
              {form.pending ? "Gerando..." : "Baixar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
