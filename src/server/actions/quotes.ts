"use server";

import { DEMO_QUOTE_TOKEN, DEMO_READ_ONLY_MESSAGE } from "@/config/demo";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { closeQuoteSchema, invoiceNumberSchema, publicResponseSchema, quoteSchema, quoteTransitionSchema } from "@/features/quotes/schemas";
import { clientIp } from "@/lib/clientIp";
import { AppError } from "@/lib/errors";
import { parseMoneyToCents } from "@/lib/money";
import { taxRatePercentSchema } from "@/lib/tax";
import { createSupabaseAuditRepository } from "@/repositories/supabase/auditRepository";
import { getActor } from "@/server/actor";
import { recordAudit } from "@/server/audit";
import { getPublicQuoteService, getQuoteNotificationService, getQuoteService } from "@/server/quotes";
import { reportError } from "@/adapters/errorReporting";
import { getServiceCostService } from "@/server/serviceCosts";
import { getVisitService } from "@/server/schedule";
import { getServiceAreaService } from "@/server/serviceAreas";
import { createRateLimiter } from "@/server/rateLimit";
import { getSupabaseAdminClient } from "@/server/supabase-admin";
import { createAuditService } from "@/services/auditService";
import type { QuoteTransition } from "@/services/quoteService";
import { toActionError, type ActionState } from "./action-state";

function handleError(err: unknown): ActionState {
  if (err instanceof z.ZodError) return { error: err.issues[0]?.message ?? "Dados inválidos." };
  return toActionError(err);
}

function quoteIdFrom(formData: FormData): string {
  const parsed = z.uuid().safeParse(formData.get("quoteId"));
  if (!parsed.success) throw new AppError("validation_error", "Orçamento inválido");
  return parsed.data;
}

function refresh(quoteId?: string): void {
  revalidatePath("/dashboard/quotes");
  revalidatePath("/dashboard/services");
  if (quoteId) revalidatePath(`/dashboard/quotes/${quoteId}`);
}

export async function saveQuoteAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  let createdId: string | null = null;
  try {
    const actor = await getActor();
    const input = quoteSchema.parse(JSON.parse(String(formData.get("payload") ?? "{}")));
    const existingId = formData.get("quoteId") ? quoteIdFrom(formData) : null;
    const service = await getQuoteService();
    const quoteId = await service.save(actor, existingId, input);
    await recordAudit({
      companyId: actor.companyId,
      action: existingId ? "quote.updated" : "quote.created",
      entityType: "quote",
      entityId: quoteId,
    });
    refresh(quoteId);
    if (existingId) return { success: "Orçamento salvo" };
    createdId = quoteId;
    // Orçamento novo já classificado na área. Se falhar (área desativada no meio), ele fica salvo sem área.
    const areaId = z.uuid().safeParse(formData.get("areaId"));
    if (areaId.success) {
      try {
        await (await getServiceAreaService()).setQuoteArea(actor, quoteId, areaId.data);
      } catch (err) {
        console.error("[quotes] área não aplicada ao orçamento novo:", err instanceof Error ? err.message : err);
      }
    }
    // Feito a partir de uma visita técnica: a visita passa a apontar para ele. O orçamento já existe;
    // se a ligação falhar (visita já ligada, outro cliente), ele segue salvo, só sem a visita.
    const visitId = z.uuid().safeParse(formData.get("visitId"));
    if (visitId.success) {
      try {
        await (await getVisitService()).linkQuote(actor, visitId.data, quoteId);
        revalidatePath("/dashboard/schedule");
        revalidatePath("/dashboard");
      } catch (err) {
        console.error("[quotes] visita técnica não ligada ao orçamento novo:", err instanceof Error ? err.message : err);
      }
    }
  } catch (err) {
    return handleError(err);
  }
  redirect(`/dashboard/quotes/${createdId}`);
}

/** Número da obra do formulário: vazio é "deixa o sistema escolher"; fora de 1 a 999999 é recusado. */
function workNumberFrom(formData: FormData): number | null {
  const raw = String(formData.get("workNumber") ?? "").trim();
  if (!raw) return null;
  const parsed = z.coerce.number().int().min(1).max(999999).safeParse(raw);
  if (!parsed.success) throw new AppError("validation_error", "Informe um número de 1 a 999999.");
  return parsed.data;
}

/** Trocar o número da obra de um orçamento aprovado ou fechado. */
export async function setWorkNumberAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await getActor();
    const quoteId = quoteIdFrom(formData);
    const workNumber = workNumberFrom(formData);
    if (workNumber === null) throw new AppError("validation_error", "Informe o número.");
    await (await getQuoteService()).setWorkNumber(actor, quoteId, workNumber);
    await recordAudit({
      companyId: actor.companyId,
      action: "quote.work_number_changed",
      entityType: "quote",
      entityId: quoteId,
      metadata: { work_number: String(workNumber) },
    });
    refresh(quoteId);
    return { success: "Número alterado" };
  } catch (err) {
    return handleError(err);
  }
}

/** Informar ou corrigir a nota fiscal do orçamento aprovado ou fechado. Vazio tira. */
export async function setInvoiceNumberAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await getActor();
    const quoteId = quoteIdFrom(formData);
    const invoiceNumber = invoiceNumberSchema.parse(String(formData.get("invoiceNumber") ?? ""));
    await (await getQuoteService()).setInvoiceNumber(actor, quoteId, invoiceNumber);
    await recordAudit({
      companyId: actor.companyId,
      action: "quote.invoice_number_changed",
      entityType: "quote",
      entityId: quoteId,
      metadata: invoiceNumber ? { invoice_number: invoiceNumber } : {},
    });
    refresh(quoteId);
    revalidatePath("/dashboard/finance", "layout");
    return { success: invoiceNumber ? "Nota fiscal salva" : "Nota fiscal removida" };
  } catch (err) {
    return handleError(err);
  }
}

const TRANSITIONS: Record<QuoteTransition, string> = {
  send: "Orçamento marcado como enviado",
  approve: "Orçamento marcado como aprovado",
  refuse: "Orçamento marcado como recusado",
  expire: "Orçamento marcado como expirado",
  reopen: "Orçamento reaberto como rascunho",
  cancel: "Orçamento cancelado",
};

export async function transitionQuoteAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await getActor();
    const quoteId = quoteIdFrom(formData);
    const { action, validUntil, requestedBy, note } = quoteTransitionSchema.parse({
      action: formData.get("action"),
      validUntil: formData.get("validUntil") || null,
      requestedBy: formData.get("requestedBy") ?? "",
      note: formData.get("note") ?? "",
    });
    const service = await getQuoteService();
    // Na aprovação, o escritório pode informar o número da obra (já vem sugerido o próximo). Repetido é
    // recusado antes de aprovar; sem informar, o banco dá o próximo sozinho.
    const workNumber = action === "approve" ? workNumberFrom(formData) : null;
    if (workNumber !== null) await service.checkWorkNumberFree(actor, quoteId, workNumber);
    await service.transition(actor, quoteId, action, validUntil);
    if (workNumber !== null) await service.setWorkNumber(actor, quoteId, workNumber);
    // Quem pediu e a observação ficam no histórico do orçamento.
    const metadata: Record<string, string> = {};
    if (requestedBy) metadata.requested_by = requestedBy;
    if (note) metadata.note = note;
    if (workNumber !== null) metadata.work_number = String(workNumber);
    await recordAudit({ companyId: actor.companyId, action: `quote.${action}`, entityType: "quote", entityId: quoteId, metadata });
    refresh(quoteId);
    return { success: TRANSITIONS[action] };
  } catch (err) {
    return handleError(err);
  }
}

export async function closeQuoteAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await getActor();
    const quoteId = quoteIdFrom(formData);
    const input = closeQuoteSchema.parse({
      amountCents: parseMoneyToCents(String(formData.get("amount") ?? "")) ?? undefined,
      competenceDate: formData.get("competenceDate"),
      installments: JSON.parse(String(formData.get("installments") ?? "[]")),
    });
    const service = await getQuoteService();
    const invoiceNumber = invoiceNumberSchema.parse(String(formData.get("invoiceNumber") ?? ""));
    await service.close(actor, quoteId, input);
    // Nota fiscal informada no fechamento (opcional); fica no orçamento.
    if (invoiceNumber) await service.setInvoiceNumber(actor, quoteId, invoiceNumber);
    await recordAudit({
      companyId: actor.companyId,
      action: "quote.closed",
      entityType: "quote",
      entityId: quoteId,
      metadata: { amount_cents: input.amountCents, competence_date: input.competenceDate, installments: input.installments.length },
    });
    refresh(quoteId);
    return { success: "Orçamento fechado e lançado no faturamento" };
  } catch (err) {
    return handleError(err);
  }
}

export async function undoCloseQuoteAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await getActor();
    const quoteId = quoteIdFrom(formData);
    const service = await getQuoteService();
    await service.undoClose(actor, quoteId);
    await recordAudit({ companyId: actor.companyId, action: "quote.close_undone", entityType: "quote", entityId: quoteId });
    refresh(quoteId);
    return { success: "Fechamento desfeito" };
  } catch (err) {
    return handleError(err);
  }
}

export async function duplicateQuoteAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  let newId: string;
  try {
    const actor = await getActor();
    const quoteId = quoteIdFrom(formData);
    const service = await getQuoteService();
    newId = await service.duplicate(actor, quoteId);
    await recordAudit({
      companyId: actor.companyId,
      action: "quote.duplicated",
      entityType: "quote",
      entityId: newId,
      metadata: { source_quote_id: quoteId },
    });
    refresh();
  } catch (err) {
    return handleError(err);
  }
  redirect(`/dashboard/quotes/${newId}`);
}

export async function deleteQuoteAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await getActor();
    const quoteId = quoteIdFrom(formData);
    const service = await getQuoteService();
    await service.remove(actor, quoteId);
    await recordAudit({ companyId: actor.companyId, action: "quote.deleted", entityType: "quote", entityId: quoteId });
    refresh();
  } catch (err) {
    return handleError(err);
  }
  redirect("/dashboard/quotes");
}

// Uma instância por processo: recriar a cada chamada zerava o contador em memória.
const publicLimiter = createRateLimiter({ limit: 10, windowMs: 10 * 60_000 });

/** Resposta do cliente pelo link. Sem sessão: o token é a credencial, e a escrita é do servidor. */
export async function respondPublicQuoteAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    if (DEMO_QUOTE_TOKEN.test(String(formData.get("token")))) return { error: DEMO_READ_ONLY_MESSAGE };

    const token = z.string().regex(/^[0-9a-f]{64}$/).safeParse(formData.get("token"));
    if (!token.success) throw new AppError("not_found", "Orçamento não encontrado");

    const requestHeaders = await headers();
    const ip = clientIp(requestHeaders);
    await publicLimiter.consume(`public-quote:${ip}`);

    const { decision, name, comment } = publicResponseSchema.parse({
      decision: formData.get("decision"),
      name: formData.get("name"),
      comment: formData.get("comment") ?? "",
    });

    const signature = formData.get("signature");
    const { companyId, quoteId } = await getPublicQuoteService().respond(token.data, {
      decision,
      name,
      comment,
      signature: signature instanceof File && signature.size > 0 ? new Uint8Array(await signature.arrayBuffer()) : null,
    });
    await createAuditService(createSupabaseAuditRepository(getSupabaseAdminClient())).record({
      companyId,
      userId: null,
      action: decision === "approved" ? "quote.approved_by_client" : "quote.refused_by_client",
      entityType: "quote",
      entityId: quoteId,
      metadata: { requested_by: name, ...(comment ? { note: comment } : {}) },
    });
    // Melhor-esforço: o cliente já respondeu; falha de e-mail fica só no monitoramento.
    await getQuoteNotificationService()
      .notifyResponse({ companyId, quoteId, decision, name, comment })
      .catch((err) => reportError(err, { source: "quote-response-email" }));
    refresh(quoteId);
    revalidatePath(`/orcamento/${token.data}`);
    return { success: decision === "approved" ? "Orçamento aprovado" : "Resposta registrada" };
  } catch (err) {
    return handleError(err);
  }
}

/** Alíquota do imposto estimado deste serviço, no lugar do padrão da empresa. */
export async function setServiceTaxRateAction(
  _prev: ActionState | undefined,
  formData: FormData,
): Promise<ActionState> {
  try {
    const actor = await getActor();
    const quoteId = quoteIdFrom(formData);
    const rateBps = taxRatePercentSchema.parse(String(formData.get("taxRate") ?? ""));
    await (await getServiceCostService()).setTaxRate(actor, quoteId, rateBps);
    await recordAudit({
      companyId: actor.companyId,
      action: "quote.tax_rate_changed",
      entityType: "quote",
      entityId: quoteId,
      metadata: { tax_rate_bps: rateBps },
    });
    refresh(quoteId);
    revalidatePath("/dashboard/finance");
    return { success: "Imposto do serviço salvo" };
  } catch (err) {
    return handleError(err);
  }
}
