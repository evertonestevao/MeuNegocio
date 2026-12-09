"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { getActor } from "@/server/actor";
import { recordAudit } from "@/server/audit";
import { getServiceAreaService } from "@/server/serviceAreas";
import { toActionError, type ActionState } from "./action-state";

function handleError(err: unknown): ActionState {
  if (err instanceof z.ZodError) return { error: err.issues[0]?.message ?? "Dados inválidos." };
  return toActionError(err);
}

function uuid(value: FormDataEntryValue | null, message: string): string {
  const parsed = z.uuid().safeParse(value);
  if (!parsed.success) throw new AppError("validation_error", message);
  return parsed.data;
}

/** A área aparece em Configurações, nos orçamentos e no Financeiro. */
function refresh(): void {
  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard/quotes", "layout");
  revalidatePath("/dashboard/finance");
}

export async function saveServiceAreaAction(_prev: ActionState | undefined, formData: FormData): Promise<ActionState> {
  try {
    const actor = await getActor();
    const service = await getServiceAreaService();
    const name = String(formData.get("name") ?? "");
    const areaId = formData.get("areaId") ? uuid(formData.get("areaId"), "Área inválida") : null;
    if (areaId) await service.rename(actor, areaId, name);
    else await service.create(actor, name);
    await recordAudit({ companyId: actor.companyId, action: areaId ? "service_area.updated" : "service_area.created", entityType: "service_area", entityId: areaId ?? undefined });
    refresh();
    return { success: "Área salva" };
  } catch (err) {
    return handleError(err);
  }
}

export async function toggleServiceAreaAction(_prev: ActionState | undefined, formData: FormData): Promise<ActionState> {
  try {
    const actor = await getActor();
    const areaId = uuid(formData.get("areaId"), "Área inválida");
    const active = formData.get("active") === "1";
    await (await getServiceAreaService()).setActive(actor, areaId, active);
    await recordAudit({ companyId: actor.companyId, action: active ? "service_area.activated" : "service_area.deactivated", entityType: "service_area", entityId: areaId });
    refresh();
    return { success: active ? "Área ativada" : "Área desativada" };
  } catch (err) {
    return handleError(err);
  }
}

export async function deleteServiceAreaAction(_prev: ActionState | undefined, formData: FormData): Promise<ActionState> {
  try {
    const actor = await getActor();
    const areaId = uuid(formData.get("areaId"), "Área inválida");
    await (await getServiceAreaService()).remove(actor, areaId);
    await recordAudit({ companyId: actor.companyId, action: "service_area.deleted", entityType: "service_area", entityId: areaId });
    refresh();
    return { success: "Área excluída" };
  } catch (err) {
    return handleError(err);
  }
}

/** Classifica o orçamento (em qualquer situação). Vazio tira a área. */
export async function setQuoteAreaAction(_prev: ActionState | undefined, formData: FormData): Promise<ActionState> {
  try {
    const actor = await getActor();
    const quoteId = uuid(formData.get("quoteId"), "Orçamento inválido");
    const raw = formData.get("areaId");
    const areaId = raw ? uuid(raw, "Área inválida") : null;
    await (await getServiceAreaService()).setQuoteArea(actor, quoteId, areaId);
    await recordAudit({ companyId: actor.companyId, action: "quote.area_changed", entityType: "quote", entityId: quoteId, metadata: areaId ? { area_id: areaId } : {} });
    revalidatePath(`/dashboard/quotes/${quoteId}`);
    revalidatePath("/dashboard/quotes");
    revalidatePath("/dashboard/services");
    revalidatePath("/dashboard/finance");
    return { success: areaId ? "Área do serviço salva" : "Área do serviço removida" };
  } catch (err) {
    return handleError(err);
  }
}
