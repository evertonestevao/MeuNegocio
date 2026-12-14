"use client";

import { FileText, Plus, Trash2, Undo2 } from "lucide-react";
import { DialogForm } from "@/components/dialog-form";
import { MaskedInput } from "@/components/masked-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { BillingSummary } from "@/lib/billing";
import { formatDate } from "@/lib/dates";
import { formatCents, parseMoneyToCents } from "@/lib/money";
import {
  addAddendumAction,
  deleteAddendumAction,
  finishQuoteAction,
  setRevenueInvoiceNumberAction,
  undoBillAction,
} from "@/server/actions/quotes";
import type { QuoteAddendum, Revenue } from "@/types/database";
import { addendumSchema } from "../schemas";

/** Nota fiscal de um faturamento: informar, corrigir ou tirar. */
function RevenueInvoiceButton({ revenue }: { revenue: Revenue }) {
  return (
    <DialogForm
      title="Nota fiscal"
      description={`Faturamento de ${formatCents(revenue.amount_cents)} em ${formatDate(revenue.competence_date)}.`}
      action={setRevenueInvoiceNumberAction}
      submitLabel="Salvar"
      trigger={(open) => (
        <Button variant="outline" size="sm" onClick={open}>
          <FileText className="size-4" /> {revenue.invoice_number ? `NF ${revenue.invoice_number}` : "Informar NF"}
        </Button>
      )}
    >
      <input type="hidden" name="revenueId" value={revenue.id} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`invoice-${revenue.id}`}>Nº da nota fiscal</Label>
        <Input id={`invoice-${revenue.id}`} name="invoiceNumber" defaultValue={revenue.invoice_number ?? ""} maxLength={30} autoComplete="off" autoFocus className="max-w-60" />
        <p className="text-xs text-muted-foreground">Deixe vazio para tirar.</p>
      </div>
    </DialogForm>
  );
}

function UndoBillButton({ revenue, onlyOne }: { revenue: Revenue; onlyOne: boolean }) {
  return (
    <DialogForm
      title="Desfazer faturamento"
      description={`Desfazer o faturamento de ${formatCents(revenue.amount_cents)}? Ele sai do Financeiro, as parcelas dele são apagadas (inclusive as já recebidas) e o serviço volta para Em andamento.${onlyOne ? "" : " Os outros faturamentos continuam."}`}
      action={undoBillAction}
      submitLabel="Desfazer faturamento"
      variant="destructive"
      trigger={(open) => (
        <Button variant="outline" size="sm" className="text-destructive" onClick={open}>
          <Undo2 className="size-4" /> Desfazer faturamento
        </Button>
      )}
    >
      <input type="hidden" name="revenueId" value={revenue.id} />
    </DialogForm>
  );
}

/** Valor a mais combinado com o cliente depois da aprovação. */
export function AddendumButton({ quoteId, today, closed }: { quoteId: string; today: string; closed: boolean }) {
  return (
    <DialogForm
      title="Adicionar aditivo"
      description={`Serviço a mais combinado com o cliente depois da aprovação. O valor soma ao contratado e vira saldo a faturar.${closed ? " O serviço volta para Em andamento, sem mexer no que já foi faturado ou recebido." : ""}`}
      action={addAddendumAction}
      validate={(data) =>
        addendumSchema.parse({
          description: data.get("description") ?? "",
          amountCents: parseMoneyToCents(String(data.get("amount") ?? "")) ?? undefined,
          plannedCostCents: String(data.get("plannedCost") ?? "").trim() ? (parseMoneyToCents(String(data.get("plannedCost"))) ?? -1) : null,
          approvedOn: data.get("approvedOn"),
          approvedBy: data.get("approvedBy") ?? "",
        })
      }
      submitLabel="Incluir aditivo"
      trigger={(open) => (
        <Button variant="outline" onClick={open}>
          <Plus className="size-4" /> Adicionar aditivo
        </Button>
      )}
    >
      <input type="hidden" name="quoteId" value={quoteId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <Label htmlFor={`addendum-description-${quoteId}`}>O que foi acrescentado</Label>
          <Input id={`addendum-description-${quoteId}`} name="description" maxLength={200} autoComplete="off" placeholder="Ex.: Parede a mais no 2º andar" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`addendum-amount-${quoteId}`}>Valor (R$)</Label>
          <MaskedInput mask="money" id={`addendum-amount-${quoteId}`} name="amount" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`addendum-cost-${quoteId}`}>Custo previsto (opcional)</Label>
          <MaskedInput mask="money" id={`addendum-cost-${quoteId}`} name="plannedCost" />
          <p className="text-xs text-muted-foreground">Entra na margem prevista do serviço.</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`addendum-date-${quoteId}`}>Aprovado em</Label>
          <Input id={`addendum-date-${quoteId}`} name="approvedOn" type="date" max={today} defaultValue={today} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`addendum-by-${quoteId}`}>Quem aprovou (opcional)</Label>
          <Input id={`addendum-by-${quoteId}`} name="approvedBy" maxLength={120} autoComplete="off" placeholder="Ex.: Engenheiro do cliente" />
        </div>
      </div>
    </DialogForm>
  );
}

function DeleteAddendumButton({ addendum }: { addendum: QuoteAddendum }) {
  return (
    <DialogForm
      title="Remover aditivo"
      description={`Remover o aditivo "${addendum.description}" (${formatCents(addendum.amount_cents)})? O contratado diminui. Só dá para remover se o que já foi faturado couber no contratado sem ele.`}
      action={deleteAddendumAction}
      submitLabel="Remover aditivo"
      variant="destructive"
      trigger={(open) => (
        <Button variant="ghost" size="icon-sm" aria-label={`Remover o aditivo ${addendum.description}`} title="Remover aditivo" onClick={open}>
          <Trash2 className="size-4" />
        </Button>
      )}
    >
      <input type="hidden" name="addendumId" value={addendum.id} />
    </DialogForm>
  );
}

/** Concluir com o que já foi faturado: o saldo não será cobrado. */
function FinishButton({ quoteId, remainingCents }: { quoteId: string; remainingCents: number }) {
  return (
    <DialogForm
      title="Concluir sem faturar o saldo"
      description={`O serviço vai para Concluídos com o que já foi faturado. O saldo de ${formatCents(remainingCents)} não será faturado. Use quando o cliente não vai pagar o resto (desconto, serviço reduzido).`}
      action={finishQuoteAction}
      submitLabel="Concluir"
      trigger={(open) => (
        <Button variant="ghost" size="sm" onClick={open}>
          Concluir sem faturar o saldo
        </Button>
      )}
    >
      <input type="hidden" name="quoteId" value={quoteId} />
    </DialogForm>
  );
}

/**
 * Quadro Faturamento do serviço aprovado ou concluído (só owner e admin): contratado (orçamento +
 * aditivos), faturado e saldo; as medições, com a nota de cada uma; e os aditivos.
 */
export function BillingSection({
  quoteId,
  status,
  totalCents,
  billing,
  revenues,
  addenda,
  today,
}: {
  quoteId: string;
  status: string;
  totalCents: number;
  billing: BillingSummary;
  revenues: Revenue[];
  addenda: QuoteAddendum[];
  today: string;
}) {
  const closed = status === "closed";
  const latestId = revenues.at(-1)?.id ?? null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Faturamento</CardTitle>
        <CardDescription>
          {closed
            ? "Serviço concluído."
            : revenues.length > 0
              ? "Faturado por medição: o serviço continua em andamento até faturar o saldo."
              : "Fature tudo de uma vez ou por medição, conforme as etapas entregues."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        <div className="grid grid-cols-3 gap-2">
          <div className="flex flex-col">
            <span className="text-xs text-muted-foreground">Contratado</span>
            <span className="font-semibold tabular-nums">{formatCents(billing.contractedCents)}</span>
          </div>
          <div className="flex flex-col">
            <span className="text-xs text-muted-foreground">Faturado</span>
            <span className="font-semibold tabular-nums">{formatCents(billing.billedCents)}</span>
          </div>
          <div className="flex flex-col">
            <span className="text-xs text-muted-foreground">{closed ? "Não faturado" : "Saldo"}</span>
            <span className="font-semibold tabular-nums">{formatCents(closed ? Math.max(billing.contractedCents - billing.billedCents, 0) : billing.remainingCents)}</span>
          </div>
        </div>
        <div className="h-2 rounded-full bg-muted" role="progressbar" aria-valuenow={billing.billedPercent} aria-valuemin={0} aria-valuemax={100} aria-label="Quanto do contratado já foi faturado">
          <div className="h-full rounded-full bg-primary" style={{ width: `${billing.billedPercent}%` }} />
        </div>

        {addenda.length > 0 ? (
          <div className="flex flex-col gap-1">
            <p className="font-medium">Contratado</p>
            <ul className="flex flex-col divide-y">
              <li className="flex items-center justify-between gap-3 py-2">
                <span className="text-muted-foreground">Orçamento aprovado</span>
                <span className="tabular-nums">{formatCents(totalCents)}</span>
              </li>
              {addenda.map((addendum) => (
                <li key={addendum.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="flex min-w-0 flex-col">
                    <span className="break-words">
                      <Badge variant="info" className="mr-1.5">Aditivo</Badge>
                      {addendum.description}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Aprovado em {formatDate(addendum.approved_on)}
                      {addendum.approved_by ? ` por ${addendum.approved_by}` : ""}
                      {addendum.planned_cost_cents !== null ? ` · custo previsto ${formatCents(addendum.planned_cost_cents)}` : ""}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    <span className="tabular-nums">{formatCents(addendum.amount_cents)}</span>
                    <DeleteAddendumButton addendum={addendum} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {revenues.length > 0 ? (
          <div className="flex flex-col gap-1">
            <p className="font-medium">{revenues.length === 1 ? "Faturamento" : "Medições"}</p>
            <ul className="flex flex-col divide-y">
              {revenues.map((revenue, index) => (
                <li key={revenue.id} className="flex flex-col gap-2 py-2 sm:flex-row sm:items-center sm:justify-between">
                  <span className="flex min-w-0 flex-col">
                    <span className="break-words">
                      {revenues.length > 1 ? `${index + 1}ª medição` : "Faturado"}
                      {revenue.note ? ` · ${revenue.note}` : ""}
                    </span>
                    <span className="text-xs text-muted-foreground">Competência {formatDate(revenue.competence_date)}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                    <span className="font-semibold tabular-nums">{formatCents(revenue.amount_cents)}</span>
                    <RevenueInvoiceButton revenue={revenue} />
                    {revenue.id === latestId ? <UndoBillButton revenue={revenue} onlyOne={revenues.length === 1} /> : null}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <AddendumButton quoteId={quoteId} today={today} closed={closed} />
          {!closed && billing.billedCents > 0 && billing.remainingCents > 0 ? <FinishButton quoteId={quoteId} remainingCents={billing.remainingCents} /> : null}
        </div>
      </CardContent>
    </Card>
  );
}
