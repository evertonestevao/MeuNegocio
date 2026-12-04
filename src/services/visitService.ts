import type { VisitInput } from "@/features/visits/schemas";
import { timesOverlap } from "@/lib/calendar";
import { AppError } from "@/lib/errors";
import type { ActorContext } from "@/server/actor";
import type { QuotePickerOption, VisitBusySlot, VisitKind, VisitListItem } from "@/types/database";
import { permissionService } from "./permissionService";

/**
 * Agenda. O escritório vê e altera tudo; só owner e admin excluem. A sobreposição é barrada no
 * banco; findConflicts serve ao aviso ao vivo no formulário.
 */

export interface VisitRepository {
  list(companyId: string, params: { id?: string; from?: string; to?: string; clientId?: string; quoteId?: string; kind?: VisitKind }): Promise<VisitListItem[]>;
  listBusySlots(companyId: string, date: string): Promise<VisitBusySlot[]>;
  listQuotePicker(companyId: string): Promise<QuotePickerOption[]>;
  save(companyId: string, visitId: string | null, input: VisitInput): Promise<string>;
  softDelete(companyId: string, visitId: string): Promise<void>;
  /** Liga a visita (ainda sem orçamento) a um orçamento do mesmo cliente. */
  linkQuote(companyId: string, visitId: string, quoteId: string): Promise<void>;
}

/**
 * Visitas técnicas já feitas que ainda não viraram orçamento: o cliente que esfria. Só as concluídas,
 * sem orçamento ligado, da mais antiga para a mais nova. O orçamento pode ter sido feito por "Novo
 * orçamento", sem o atalho da visita: se o cliente tem um orçamento criado no dia da visita ou depois,
 * ela não é cobrada.
 */
export function assessmentsWithoutQuote(
  visits: VisitListItem[],
  clientQuotes: { client_id: string; created_at: string }[] = [],
): VisitListItem[] {
  const quotedAfter = (visit: VisitListItem) =>
    clientQuotes.some((quote) => quote.client_id === visit.client_id && quote.created_at.slice(0, 10) >= visit.visit_date);
  return visits
    .filter((visit) => visit.kind === "assessment" && visit.status === "completed" && !visit.quote_id && !quotedAfter(visit))
    .toSorted((a, b) => `${a.visit_date}${a.starts_at}`.localeCompare(`${b.visit_date}${b.starts_at}`));
}

export interface VisitConflict {
  employeeId: string;
  clientName: string;
  startsAt: string;
  endsAt: string;
}

/** Quem da empresa já está ocupado no horário, desconsiderando a própria visita. */
export function findConflicts(
  slots: VisitBusySlot[],
  candidate: { visitId: string | null; startsAt: string; endsAt: string },
): VisitConflict[] {
  if (candidate.endsAt <= candidate.startsAt) return [];
  return slots
    .filter(
      (slot) =>
        slot.visit_id !== candidate.visitId &&
        timesOverlap(candidate.startsAt, candidate.endsAt, slot.starts_at.slice(0, 5), slot.ends_at.slice(0, 5)),
    )
    .map((slot) => ({
      employeeId: slot.employee_id,
      clientName: slot.client_name,
      startsAt: slot.starts_at.slice(0, 5),
      endsAt: slot.ends_at.slice(0, 5),
    }));
}

export function createVisitService(repo: VisitRepository) {
  function requireManage({ role }: ActorContext): void {
    if (!permissionService.canManageSchedule(role)) {
      throw new AppError("forbidden", "Sem permissão para acessar a agenda");
    }
  }

  return {
    async list(actor: ActorContext, params: { from?: string; to?: string; clientId?: string; quoteId?: string; kind?: VisitKind; employeeId?: string }) {
      requireManage(actor);
      const { employeeId, ...filters } = params;
      const visits = await repo.list(actor.companyId, filters);
      return employeeId ? visits.filter((visit) => visit.employees.some((person) => person.id === employeeId)) : visits;
    },

    /** Uma visita da empresa; null se não existe ou é de outra empresa. */
    async get(actor: ActorContext, visitId: string): Promise<VisitListItem | null> {
      requireManage(actor);
      const [visit] = await repo.list(actor.companyId, { id: visitId });
      return visit ?? null;
    },

    /** Visita técnica que virou orçamento: o banco confere empresa, cliente e que ela ainda não tinha um. */
    async linkQuote(actor: ActorContext, visitId: string, quoteId: string): Promise<void> {
      requireManage(actor);
      await repo.linkQuote(actor.companyId, visitId, quoteId);
    },

    async listConflicts(actor: ActorContext, candidate: { visitId: string | null; visitDate: string; startsAt: string; endsAt: string }) {
      requireManage(actor);
      return findConflicts(await repo.listBusySlots(actor.companyId, candidate.visitDate), candidate);
    },

    async listQuotePicker(actor: ActorContext) {
      requireManage(actor);
      return repo.listQuotePicker(actor.companyId);
    },

    async save(actor: ActorContext, visitId: string | null, input: VisitInput): Promise<string> {
      requireManage(actor);
      return repo.save(actor.companyId, visitId, input);
    },

    async remove(actor: ActorContext, visitId: string): Promise<void> {
      if (!permissionService.canDeleteRecords(actor.role)) {
        throw new AppError("forbidden", "Só o proprietário e o administrador podem excluir");
      }
      await repo.softDelete(actor.companyId, visitId);
    },
  };
}

export type VisitService = ReturnType<typeof createVisitService>;
