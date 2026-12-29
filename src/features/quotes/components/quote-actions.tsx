"use client";

import { startTransition, useActionState, useState } from "react";
import { CalendarDays, Copy, Download, Hash, Link2, MessageCircle, Printer } from "lucide-react";
import { toast } from "sonner";
import { DialogForm } from "@/components/dialog-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDate } from "@/lib/dates";
import { isLandline } from "@/lib/masks";
import { formatCents } from "@/lib/money";
import {
  deleteQuoteAction,
  duplicateQuoteAction,
  setWorkNumberAction,
  transitionQuoteAction,
} from "@/server/actions/quotes";
import type { ActionState } from "@/server/actions/action-state";
import type { BillingSummary } from "@/lib/billing";
import type { Quote } from "@/types/database";
import type { CardFees } from "@/types/finance";
import type { QuoteDocument } from "@/types/quotes";
import { CloseQuoteButton } from "./close-quote-button";
import { downloadQuotePdf, printQuotePdf, quoteShareText, whatsappUrl } from "../pdf";

type Action = (prev: ActionState | undefined, formData: FormData) => Promise<ActionState>;

function ActionButton({
  action,
  quoteId,
  fields,
  label,
  variant = "outline",
}: {
  action: Action;
  quoteId: string;
  fields?: Record<string, string>;
  label: string;
  variant?: "default" | "outline";
}) {
  const [state, dispatch, pending] = useActionState(async (prev: ActionState | undefined, data: FormData) => {
    const result = await action(prev, data);
    if (result?.success) toast.success(result.success);
    return result;
  }, undefined);

  return (
    <>
      {state?.error ? (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      <Button
        variant={variant}
        disabled={pending}
        onClick={() => {
          const data = new FormData();
          data.set("quoteId", quoteId);
          for (const [key, value] of Object.entries(fields ?? {})) data.set(key, value);
          startTransition(() => dispatch(data));
        }}
      >
        {pending ? "Aguarde..." : label}
      </Button>
    </>
  );
}

function ConfirmButton({
  quoteId,
  action,
  fields,
  title,
  description,
  label,
  variant,
}: {
  quoteId: string;
  action: Action;
  fields?: Record<string, string>;
  title: string;
  description: string;
  label: string;
  variant?: "destructive";
}) {
  return (
    <DialogForm
      title={title}
      description={description}
      action={action}
      submitLabel={label}
      variant={variant}
      trigger={(open) => (
        <Button variant="outline" className={variant ? "text-destructive" : undefined} onClick={open}>
          {label}
        </Button>
      )}
    >
      <input type="hidden" name="quoteId" value={quoteId} />
      {Object.entries(fields ?? {}).map(([key, value]) => (
        <input key={key} type="hidden" name={key} value={value} />
      ))}
    </DialogForm>
  );
}

const DECISION = {
  approve: {
    title: "Cliente aprovou",
    description: "Registre quem autorizou, por exemplo quando o cliente aprova por telefone ou WhatsApp, sem usar o link.",
    requester: "Quem autorizou",
    note: "Observação (opcional)",
    notePlaceholder: "Ex.: aprovou por telefone, pode começar na segunda",
    submit: "Registrar aprovação",
  },
  refuse: {
    title: "Cliente recusou",
    description: "Recusado é final. Para mandar outra proposta, use Duplicar depois.",
    requester: "Quem recusou",
    note: "Motivo (opcional)",
    notePlaceholder: "Ex.: achou o preço alto",
    submit: "Registrar recusa",
  },
  cancel: {
    title: "Cancelar orçamento",
    description: "Use quando o serviço não vai mais acontecer, mesmo depois de enviado ou aprovado. Cancelado é final; o orçamento sai do que está em andamento.",
    requester: "Quem pediu o cancelamento",
    note: "Motivo",
    notePlaceholder: "Ex.: o cliente vai fazer o serviço no ano que vem",
    submit: "Cancelar orçamento",
  },
} as const;

/** Mudança que o escritório registra em nome do cliente: guarda quem pediu e entra no histórico. */
function DecisionButton({
  quoteId,
  decision,
  label,
  variant,
  work,
}: {
  quoteId: string;
  decision: keyof typeof DECISION;
  label: string;
  variant?: "destructive";
  /** Empresa que numera as obras: na aprovação, o número já vem sugerido e pode ser trocado. */
  work?: { word: string; suggestion: number };
}) {
  const copy = DECISION[decision];
  return (
    <DialogForm
      title={copy.title}
      description={copy.description}
      action={transitionQuoteAction}
      submitLabel={copy.submit}
      variant={variant}
      trigger={(open) => (
        <Button variant="outline" className={variant ? "text-destructive" : undefined} onClick={open}>
          {label}
        </Button>
      )}
    >
      <input type="hidden" name="quoteId" value={quoteId} />
      <input type="hidden" name="action" value={decision} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${decision}-requested-by`}>{copy.requester}</Label>
        <Input id={`${decision}-requested-by`} name="requestedBy" required minLength={2} maxLength={160} placeholder="Nome de quem pediu" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${decision}-note`}>{copy.note}</Label>
        <textarea
          id={`${decision}-note`}
          name="note"
          required={decision === "cancel"}
          maxLength={1000}
          rows={3}
          placeholder={copy.notePlaceholder}
          className="border-input w-full rounded-lg border bg-transparent px-2.5 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
        />
      </div>
      {decision === "approve" && work ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="approve-work-number">Nº da {work.word.toLowerCase()}</Label>
          <Input id="approve-work-number" name="workNumber" inputMode="numeric" defaultValue={work.suggestion} className="max-w-32" />
          <p className="text-xs text-muted-foreground">O próximo da sequência. Troque se quiser outro número.</p>
        </div>
      ) : null}
    </DialogForm>
  );
}

export function QuoteActions({
  quote,
  document,
  contact,
  publicUrl,
  billing,
  canClose,
  canDelete,
  today,
  cardFees,
  work,
}: {
  quote: Quote;
  document: QuoteDocument;
  contact: { name: string; phone: string | null } | null;
  /** Null quando o plano não libera o link de aprovação. */
  publicUrl: string | null;
  /** Contratado, faturado e saldo; null para quem não vê o financeiro. */
  billing: BillingSummary | null;
  canClose: boolean;
  canDelete: boolean;
  today: string;
  cardFees?: CardFees;
  /** Empresa que numera as obras: a palavra e o próximo número, para a aprovação. */
  work?: { word: string; suggestion: number };
}) {
  const [copied, setCopied] = useState<string | null>(null);
  const shareUrl = quote.status === "draft" || quote.status === "sent" ? publicUrl : null;
  const text = quoteShareText(document, contact?.name ?? null, shareUrl);
  // O link só abre depois de enviado. O WhatsApp marca como enviado, mas copiar não: no rascunho,
  // o texto copiado vai sem o link, para o cliente não receber um endereço que dá erro.
  const copyText = quote.status === "draft" ? quoteShareText(document, contact?.name ?? null, null) : text;
  const copyMessage = quote.status === "draft" && publicUrl ? "Texto copiado, sem o link: ele só abre depois de marcar como enviado" : "Texto copiado";
  const canSend = quote.status === "draft" && quote.client_id !== null;

  async function copy(value: string, message: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(message);
      toast.success(message);
    } catch {
      toast.error("Não foi possível copiar. Selecione o texto manualmente.");
    }
  }

  function markSentInBackground() {
    if (quote.status !== "draft") return;
    const data = new FormData();
    data.set("quoteId", quote.id);
    data.set("action", "send");
    startTransition(async () => {
      const result = await transitionQuoteAction(undefined, data);
      if (result.error) toast.error(result.error);
    });
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-2">
        {quote.status === "draft" ? (
          <>
            <p className="text-xs text-muted-foreground">Salve o rascunho antes de enviar: o que vale é o último salvo.</p>
            <ActionButton action={transitionQuoteAction} quoteId={quote.id} fields={{ action: "send" }} label="Marcar como enviado" variant="default" />
            <DecisionButton quoteId={quote.id} decision="refuse" label="Marcar como recusado" />
          </>
        ) : null}

        {quote.status === "sent" ? (
          <>
            <p className="text-sm font-medium">Aguardando o cliente</p>
            {publicUrl ? (
              <>
                <p className="text-xs text-muted-foreground">Ele pode aprovar pelo link. A resposta aparece aqui.</p>
                <Button variant="outline" onClick={() => copy(publicUrl, "Link de aprovação copiado")}>
                  <Link2 className="size-4" /> Copiar link de aprovação
                </Button>
                <a href={publicUrl} target="_blank" rel="noreferrer" className="text-center text-sm underline">
                  Ver como o cliente
                </a>
              </>
            ) : (
              <p className="text-xs text-muted-foreground">O link de aprovação não está incluído no seu plano.</p>
            )}
            <DecisionButton quoteId={quote.id} decision="approve" label="Cliente aprovou" work={work} />
            <DecisionButton quoteId={quote.id} decision="refuse" label="Cliente recusou" />
            <ConfirmButton quoteId={quote.id} action={transitionQuoteAction} fields={{ action: "expire" }} title="Marcar como expirado" description="Marcar como expirado? Depois você pode reabrir com nova validade." label="Marcar como expirado" />
          </>
        ) : null}

        {(quote.status === "approved" || quote.status === "closed") && quote.client_id ? (
          <Button variant="outline" render={<a href={`/dashboard/schedule?new=1&quote=${quote.id}`} />} nativeButton={false}>
            <CalendarDays className="size-4" /> Agendar execução
          </Button>
        ) : null}

        {quote.status === "approved" && canClose && billing ? (
          <>
            {billing.partial ? (
              <p className="text-sm text-muted-foreground">
                Faturado {formatCents(billing.billedCents)} de {formatCents(billing.contractedCents)} · saldo {formatCents(billing.remainingCents)}
              </p>
            ) : null}
            {billing.remainingCents > 0 ? (
              <>
                <CloseQuoteButton
                  quoteId={quote.id}
                  totalCents={billing.remainingCents}
                  billedCents={billing.billedCents}
                  today={today}
                  paymentPlan={billing.billedCents > 0 ? null : (quote.payment_plan ?? null)}
                  cardFees={cardFees}
                  defaultInvoice={billing.billedCents > 0 ? null : (quote.invoice_number ?? null)}
                />
                <CloseQuoteButton
                  quoteId={quote.id}
                  mode="partial"
                  variant="outline"
                  totalCents={billing.remainingCents}
                  contractedCents={billing.contractedCents}
                  billedCents={billing.billedCents}
                  today={today}
                  cardFees={cardFees}
                  defaultInvoice={billing.billedCents > 0 ? null : (quote.invoice_number ?? null)}
                />
              </>
            ) : null}
          </>
        ) : null}
        {quote.status === "approved" && !canClose ? (
          <p className="text-sm text-muted-foreground">Aprovado. O faturamento é feito por owner ou admin.</p>
        ) : null}

        {quote.status === "closed" ? (
          <>
            <p className="text-sm font-medium">Concluído</p>
            {billing ? (
              <p className="text-sm text-muted-foreground">
                Faturado {formatCents(billing.billedCents)}
                {quote.closed_at ? ` · concluído em ${formatDate(quote.closed_at.slice(0, 10))}` : ""}
              </p>
            ) : null}
            {canClose ? <p className="text-xs text-muted-foreground">Para desfazer um faturamento ou incluir um aditivo, use o quadro Faturamento.</p> : null}
          </>
        ) : null}

        {quote.status === "expired" ? (
          <DialogForm
            title="Reabrir como rascunho"
            description="Informe a nova validade do orçamento."
            action={transitionQuoteAction}
            submitLabel="Reabrir"
            trigger={(open) => <Button onClick={open}>Reabrir como rascunho</Button>}
          >
            <input type="hidden" name="quoteId" value={quote.id} />
            <input type="hidden" name="action" value="reopen" />
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="reopen-valid">Nova validade</Label>
              <Input id="reopen-valid" name="validUntil" type="date" min={today} />
            </div>
          </DialogForm>
        ) : null}

        {/* Com faturamento, não cancela: desfaz os faturamentos antes (o banco confere). */}
        {quote.status === "sent" || (quote.status === "approved" && !(billing && billing.billedCents > 0)) || quote.status === "expired" ? (
          <DecisionButton quoteId={quote.id} decision="cancel" label="Cancelar orçamento" variant="destructive" />
        ) : null}
        {quote.status === "canceled" ? (
          <p className="text-sm text-muted-foreground">Cancelado. Para retomar, use Duplicar: ele cria um rascunho novo com os mesmos itens.</p>
        ) : null}

        <hr className="my-1" />
        <Button variant="outline" onClick={() => void downloadQuotePdf(document)}>
          <Download className="size-4" /> Baixar PDF
        </Button>
        <Button variant="outline" onClick={() => void printQuotePdf(document)}>
          <Printer className="size-4" /> Imprimir
        </Button>
        {canSend || quote.status === "sent" ? (
          <Button
            data-tour="quote-send"
            variant="outline"
            render={<a href={whatsappUrl(contact?.phone ?? null, text)} target="_blank" rel="noreferrer" onClick={markSentInBackground} />}
            nativeButton={false}
          >
            <MessageCircle className="size-4" /> Enviar pelo WhatsApp
          </Button>
        ) : null}
        {(canSend || quote.status === "sent") && contact?.phone && isLandline(contact.phone) ? (
          <p className="text-xs text-muted-foreground">
            O telefone do contato principal é fixo e pode não ter WhatsApp. Se não abrir a conversa, use Copiar texto ou cadastre um celular no cliente.
          </p>
        ) : null}
        <Button variant="outline" onClick={() => copy(copyText, copyMessage)}>
          <Copy className="size-4" /> {copied === copyMessage ? "Texto copiado" : "Copiar texto"}
        </Button>
        <ActionButton action={duplicateQuoteAction} quoteId={quote.id} label="Duplicar" />
        {canDelete && ["draft", "refused", "expired", "canceled"].includes(quote.status) ? (
          <ConfirmButton quoteId={quote.id} action={deleteQuoteAction} title="Excluir orçamento" description="Excluir este orçamento? Essa ação não pode ser desfeita pelo sistema." label="Excluir orçamento" variant="destructive" />
        ) : null}
      </CardContent>
    </Card>
  );
}

/** Trocar o número da obra (aprovado ou fechado): para lançar a obra com o número da planilha, por exemplo. */
export function WorkNumberButton({ quoteId, word, current }: { quoteId: string; word: string; current: number | null }) {
  return (
    <DialogForm
      title={`Nº da ${word.toLowerCase()}`}
      description="Cada número é de um serviço só. Os próximos seguem a partir do maior número usado."
      action={setWorkNumberAction}
      submitLabel="Salvar número"
      trigger={(open) => (
        <Button variant="outline" size="sm" onClick={open}>
          <Hash className="size-4" /> {current ? "Alterar nº" : `Informar nº da ${word.toLowerCase()}`}
        </Button>
      )}
    >
      <input type="hidden" name="quoteId" value={quoteId} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="work-number">Número</Label>
        <Input id="work-number" name="workNumber" inputMode="numeric" defaultValue={current ?? ""} required className="max-w-32" autoFocus />
      </div>
    </DialogForm>
  );
}

/** Nota fiscal do serviço (aprovado ou fechado): informar, corrigir ou tirar (vazio). */
