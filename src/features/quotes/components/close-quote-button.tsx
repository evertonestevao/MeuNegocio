"use client";

import { useMemo, useState } from "react";
import { z } from "zod";
import { Plus, Trash2 } from "lucide-react";
import { DialogForm } from "@/components/dialog-form";
import { MaskedInput } from "@/components/masked-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PAYMENT_METHOD_LABEL } from "@/features/expenses/schemas";
import { formatDate } from "@/lib/dates";
import { buildInstallments, cardFeeCents, defaultPaymentPlan, MAX_INSTALLMENTS, type PaymentPlan, type PaymentPlanKind } from "@/lib/installments";
import { percentOfContract } from "@/lib/billing";
import { centsToMoneyInput, formatCents, parseMoneyToCents } from "@/lib/money";
import { closeQuoteAction } from "@/server/actions/quotes";
import type { CardFees, InstallmentInput, PaymentMethod, QuotePaymentPlan } from "@/types/finance";
import { closeQuoteSchema } from "../schemas";

const SELECT_CLASS =
  "border-input h-11 w-full rounded-lg border bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 dark:bg-input/30";

const KINDS: { kind: PaymentPlanKind; label: string }[] = [
  { kind: "cash", label: "À vista" },
  { kind: "entry", label: "Entrada + parcelas" },
  { kind: "card", label: "Cartão parcelado" },
  { kind: "custom", label: "Personalizado" },
];

const METHODS = Object.entries(PAYMENT_METHOD_LABEL) as [PaymentMethod, string][];

function MethodSelect({ id, value, onChange }: { id: string; value: PaymentMethod | null; onChange: (value: PaymentMethod | null) => void }) {
  return (
    <select id={id} value={value ?? ""} onChange={(event) => onChange((event.target.value || null) as PaymentMethod | null)} className={SELECT_CLASS}>
      <option value="">Não informada</option>
      {METHODS.map(([method, label]) => (
        <option key={method} value={method}>
          {label}
        </option>
      ))}
    </select>
  );
}

interface CustomRow {
  key: number;
  amount: string;
  dueDate: string;
  method: PaymentMethod | null;
  received: boolean;
}

let nextKey = 0;

/**
 * Valor, nota e como o cliente vai pagar. O faturamento entra inteiro na data de competência; o caixa,
 * parcela a parcela. Na medição, o valor pode vir em % do contratado.
 */
function PaymentPlanFields({ quoteId, totalCents, today, agreed, cardFees, measurement, defaultInvoice }: {
  quoteId: string;
  totalCents: number;
  today: string;
  agreed: QuotePaymentPlan | null;
  cardFees: CardFees;
  /** Medição: o contratado, para calcular o valor pela %. */
  measurement?: { contractedCents: number } | null;
  defaultInvoice?: string | null;
}) {
  const [amount, setAmount] = useState(measurement ? "" : centsToMoneyInput(totalCents));
  const [percent, setPercent] = useState("");
  // O combinado no orçamento já vem escolhido; a pessoa só confere.
  const [plan, setPlan] = useState<PaymentPlan>(() => defaultPaymentPlan(today, agreed));
  const [entry, setEntry] = useState(agreed?.kind === "entry" && agreed.entry_cents > 0 ? centsToMoneyInput(agreed.entry_cents) : "");
  const [rows, setRows] = useState<CustomRow[]>([]);
  const amountCents = parseMoneyToCents(amount) ?? 0;
  const update = (changes: Partial<PaymentPlan>) => setPlan((current) => ({ ...current, ...changes }));

  const installments: InstallmentInput[] = useMemo(() => {
    if (plan.kind !== "custom") return buildInstallments(amountCents, { ...plan, entryCents: parseMoneyToCents(entry) ?? 0 }, today);
    return rows.map((row) => ({ amount_cents: parseMoneyToCents(row.amount) ?? 0, due_date: row.dueDate, method: row.method, received: row.received }));
  }, [plan, amountCents, entry, rows, today]);
  const missing = amountCents - installments.reduce((sum, item) => sum + item.amount_cents, 0);
  const totalFee = installments.reduce((sum, item) => sum + cardFeeCents(item.amount_cents, item.method, cardFees), 0);

  function choose(kind: PaymentPlanKind) {
    if (kind === "custom" && rows.length === 0) {
      // Começa do que estava montado, para só ajustar.
      const base = installments.length > 0 ? installments : buildInstallments(amountCents, defaultPaymentPlan(today), today);
      setRows(base.map((item) => ({ key: nextKey++, amount: centsToMoneyInput(item.amount_cents), dueDate: item.due_date, method: item.method, received: item.received })));
    }
    update({ kind });
  }

  const setRow = (key: number, changes: Partial<CustomRow>) => setRows((current) => current.map((row) => (row.key === key ? { ...row, ...changes } : row)));

  function choosePercent(value: string) {
    setPercent(value);
    if (!measurement) return;
    const cents = percentOfContract(measurement.contractedCents, Number(value.replace(",", ".")));
    setAmount(cents > 0 ? centsToMoneyInput(cents) : "");
  }

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        {measurement ? (
          <>
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <Label htmlFor={`close-note-${quoteId}`}>Descrição da medição (opcional)</Label>
              <Input id={`close-note-${quoteId}`} name="note" maxLength={120} autoComplete="off" placeholder="Ex.: Etapa 1 – estrutura" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`close-percent-${quoteId}`}>% do contratado</Label>
              <Input
                id={`close-percent-${quoteId}`}
                inputMode="decimal"
                value={percent}
                onChange={(event) => choosePercent(event.target.value.replace(/[^\d,.]/g, ""))}
                placeholder="Ex.: 30"
                autoComplete="off"
              />
              <p className="text-xs text-muted-foreground">Calcula o valor. Ou digite o valor direto.</p>
            </div>
          </>
        ) : null}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`close-amount-${quoteId}`}>Valor (R$)</Label>
          <MaskedInput
            mask="money"
            id={`close-amount-${quoteId}`}
            name="amount"
            value={amount}
            onChange={(event) => {
              setAmount(event.target.value);
              setPercent("");
            }}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`close-date-${quoteId}`}>Data de competência</Label>
          <Input id={`close-date-${quoteId}`} name="competenceDate" type="date" defaultValue={today} />
          <p className="text-xs text-muted-foreground">Use a data em que a nota fiscal foi emitida.</p>
        </div>
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <Label htmlFor={`close-invoice-${quoteId}`}>Nº da nota fiscal (opcional)</Label>
          <Input id={`close-invoice-${quoteId}`} name="invoiceNumber" maxLength={30} autoComplete="off" className="sm:max-w-60" placeholder="Ex.: 1234" defaultValue={defaultInvoice ?? ""} />
          <p className="text-xs text-muted-foreground">Dá para informar ou corrigir depois, no quadro Faturamento do orçamento.</p>
        </div>
      </div>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1.5 text-sm font-medium">Como o cliente vai pagar</legend>
        <div className="grid grid-cols-2 gap-2">
          {KINDS.map((option) => (
            <label key={option.kind} className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
              <input type="radio" name={`plan-${quoteId}`} checked={plan.kind === option.kind} onChange={() => choose(option.kind)} />
              {option.label}
            </label>
          ))}
        </div>

        {plan.kind === "cash" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`close-method-${quoteId}`}>Forma</Label>
              <MethodSelect id={`close-method-${quoteId}`} value={plan.method} onChange={(method) => update({ method })} />
            </div>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input type="checkbox" checked={plan.receivedNow} onChange={(event) => update({ receivedNow: event.target.checked })} />
              Já recebido
            </label>
          </div>
        ) : null}

        {plan.kind === "entry" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`close-entry-${quoteId}`}>Entrada (R$)</Label>
              <MaskedInput mask="money" id={`close-entry-${quoteId}`} value={entry} onChange={(event) => setEntry(event.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`close-entry-method-${quoteId}`}>Forma da entrada</Label>
              <MethodSelect id={`close-entry-method-${quoteId}`} value={plan.entryMethod} onChange={(entryMethod) => update({ entryMethod })} />
            </div>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" checked={plan.receivedNow} onChange={(event) => update({ receivedNow: event.target.checked })} />
              A entrada já foi recebida
            </label>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`close-count-${quoteId}`}>Restante em quantas vezes</Label>
              <Input id={`close-count-${quoteId}`} type="number" min={1} max={MAX_INSTALLMENTS} value={plan.count} onChange={(event) => update({ count: Number(event.target.value) || 1 })} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`close-rest-method-${quoteId}`}>Forma do restante</Label>
              <MethodSelect id={`close-rest-method-${quoteId}`} value={plan.method} onChange={(method) => update({ method })} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`close-first-${quoteId}`}>Primeira parcela em</Label>
              <Input id={`close-first-${quoteId}`} type="date" value={plan.firstDueDate} onChange={(event) => update({ firstDueDate: event.target.value })} />
            </div>
          </div>
        ) : null}

        {plan.kind === "card" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`close-card-count-${quoteId}`}>Em quantas vezes</Label>
              <Input id={`close-card-count-${quoteId}`} type="number" min={1} max={MAX_INSTALLMENTS} value={plan.count} onChange={(event) => update({ count: Number(event.target.value) || 1 })} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`close-card-first-${quoteId}`}>Primeiro repasse em</Label>
              <Input id={`close-card-first-${quoteId}`} type="date" value={plan.firstDueDate} onChange={(event) => update({ firstDueDate: event.target.value })} />
            </div>
            <p className="text-xs text-muted-foreground sm:col-span-2">Cada parcela entra no caixa quando a maquininha repassa, um mês depois da outra.</p>
          </div>
        ) : null}

        {plan.kind === "custom" ? (
          <div className="flex flex-col gap-3">
            {rows.map((row, index) => (
              <div key={row.key} className="grid grid-cols-2 gap-2 rounded-lg border p-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
                <MaskedInput mask="money" aria-label={`Valor da parcela ${index + 1}`} value={row.amount} onChange={(event) => setRow(row.key, { amount: event.target.value })} />
                <Input type="date" aria-label={`Vencimento da parcela ${index + 1}`} value={row.dueDate} onChange={(event) => setRow(row.key, { dueDate: event.target.value })} />
                <MethodSelect id={`close-row-method-${row.key}`} value={row.method} onChange={(method) => setRow(row.key, { method })} />
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs">
                    <input type="checkbox" checked={row.received} onChange={(event) => setRow(row.key, { received: event.target.checked })} />
                    Recebida
                  </label>
                  <Button type="button" size="icon-sm" variant="ghost" aria-label={`Tirar a parcela ${index + 1}`} onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              disabled={rows.length >= MAX_INSTALLMENTS}
              onClick={() => setRows((current) => [...current, { key: nextKey++, amount: missing > 0 ? centsToMoneyInput(missing) : "", dueDate: today, method: null, received: false }])}
            >
              <Plus className="size-4" /> Parcela
            </Button>
          </div>
        ) : null}
      </fieldset>

      {plan.kind !== "custom" && installments.length > 0 ? (
        <ul className="flex flex-col divide-y rounded-lg bg-muted/60 px-3 py-1 text-xs">
          {installments.map((item, index) => (
            <li key={index} className="flex justify-between gap-2 py-1.5">
              <span>
                {formatDate(item.due_date)} · {item.method ? PAYMENT_METHOD_LABEL[item.method] : "forma não informada"}
                {item.received ? " · recebido" : " · a receber"}
                {cardFeeCents(item.amount_cents, item.method, cardFees) > 0 ? ` · taxa ${formatCents(cardFeeCents(item.amount_cents, item.method, cardFees))}` : ""}
              </span>
              <span className="font-medium tabular-nums">{formatCents(item.amount_cents)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {totalFee > 0 ? (
        <p className="text-xs text-muted-foreground">
          Taxa da maquininha: {formatCents(totalFee)}, como custo do serviço. Entra no caixa {formatCents(amountCents - totalFee)}.
        </p>
      ) : null}
      {missing !== 0 && amountCents > 0 ? (
        <p className="text-sm text-destructive">
          {missing > 0 ? `Faltam ${formatCents(missing)} nas parcelas.` : `As parcelas passam ${formatCents(-missing)} do valor.`}
        </p>
      ) : null}
      <input type="hidden" name="installments" value={JSON.stringify(installments)} />
    </>
  );
}

/**
 * Faturar o serviço aprovado.
 * - "finish" (Concluir e faturar): fatura o saldo e conclui. Valor menor que o saldo conclui com desconto.
 * - "partial" (Faturar parte): uma medição; o serviço segue em andamento até o saldo zerar.
 */
export function CloseQuoteButton({
  quoteId,
  totalCents,
  today,
  label,
  className,
  variant,
  paymentPlan = null,
  cardFees = { creditBps: 0, debitBps: 0 },
  mode = "finish",
  contractedCents,
  billedCents = 0,
  defaultInvoice = null,
}: {
  quoteId: string;
  /** O saldo a faturar (no orçamento sem medição, o total). */
  totalCents: number;
  today: string;
  label?: string;
  className?: string;
  variant?: "default" | "outline";
  /** Combinado no orçamento: preenche o plano. */
  paymentPlan?: QuotePaymentPlan | null;
  cardFees?: CardFees;
  mode?: "finish" | "partial";
  /** Contratado (total + aditivos), para a % da medição. Sem ele, vale o saldo. */
  contractedCents?: number;
  billedCents?: number;
  defaultInvoice?: string | null;
}) {
  const partial = mode === "partial";
  const title = label ?? (partial ? "Faturar parte" : billedCents > 0 ? "Concluir e faturar o saldo" : "Fechar e faturar");
  const description = partial
    ? `Fature a etapa entregue. Saldo a faturar: ${formatCents(totalCents)}. O serviço continua em andamento até faturar tudo.`
    : billedCents > 0
      ? `Já faturado: ${formatCents(billedCents)}. Fature o saldo de ${formatCents(totalCents)} para concluir. Se o cliente vai pagar menos, informe o valor menor: o resto não será faturado.`
      : "O valor entra no faturamento na data de competência e o serviço é concluído. O que ainda não foi pago fica em contas a receber.";
  return (
    <DialogForm
      title={title}
      description={description}
      action={closeQuoteAction}
      validate={(data) => {
        const parsed = closeQuoteSchema.parse({
          amountCents: parseMoneyToCents(String(data.get("amount") ?? "")) ?? undefined,
          competenceDate: data.get("competenceDate"),
          installments: JSON.parse(String(data.get("installments") ?? "[]")),
        });
        if (parsed.amountCents > totalCents) {
          throw new z.ZodError([{ code: "custom", path: ["amount"], message: `O valor passa do saldo a faturar (${formatCents(totalCents)}). Para faturar mais, adicione um aditivo.` }]);
        }
        return parsed;
      }}
      submitLabel={partial ? "Faturar medição" : title}
      trigger={(open) => (
        <Button onClick={open} className={className} variant={variant}>
          {title}
        </Button>
      )}
    >
      <input type="hidden" name="quoteId" value={quoteId} />
      <input type="hidden" name="mode" value={mode} />
      <PaymentPlanFields
        quoteId={quoteId}
        totalCents={totalCents}
        today={today}
        agreed={paymentPlan}
        cardFees={cardFees}
        measurement={partial ? { contractedCents: contractedCents ?? totalCents } : null}
        defaultInvoice={defaultInvoice}
      />
    </DialogForm>
  );
}
