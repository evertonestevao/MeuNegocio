import { serviceAreaNameSchema } from "@/features/service-areas/schemas";
import { AppError } from "@/lib/errors";
import type { ActorContext } from "@/server/actor";
import type { ServiceArea } from "@/types/database";
import { permissionService } from "./permissionService";

/**
 * Áreas do serviço (Civil, Elétrica...). Quem faz orçamento lê e classifica; quem administra (owner e
 * admin) cadastra. Excluir é lógico: o orçamento antigo continua com a área, só deixa de ser oferecida.
 */
export interface ServiceAreaRepository {
  list(companyId: string): Promise<ServiceArea[]>;
  insert(companyId: string, name: string): Promise<void>;
  rename(companyId: string, areaId: string, name: string): Promise<void>;
  setActive(companyId: string, areaId: string, active: boolean): Promise<void>;
  softDelete(companyId: string, areaId: string): Promise<void>;
  /** Classifica o orçamento; o banco confere empresa e que a área está ativa. Null tira a área. */
  setQuoteArea(companyId: string, quoteId: string, areaId: string | null): Promise<void>;
}

export function createServiceAreaService(repo: ServiceAreaRepository) {
  function requireView({ role }: ActorContext): void {
    if (!permissionService.canManageQuotes(role)) throw new AppError("forbidden", "Sem permissão para ver as áreas");
  }
  function requireManage({ role }: ActorContext): void {
    if (!permissionService.canManageCatalog(role)) {
      throw new AppError("forbidden", "Só o proprietário e o administrador cadastram as áreas");
    }
  }
  async function requireNameFree(actor: ActorContext, name: string, exceptId: string | null): Promise<void> {
    const key = name.toLocaleLowerCase("pt-BR");
    const taken = (await repo.list(actor.companyId)).some((area) => area.id !== exceptId && area.name.trim().toLocaleLowerCase("pt-BR") === key);
    if (taken) throw new AppError("conflict", `Já existe a área "${name}".`);
  }

  return {
    /** Ativas primeiro, depois por nome. */
    async list(actor: ActorContext): Promise<ServiceArea[]> {
      requireView(actor);
      return (await repo.list(actor.companyId)).toSorted(
        (a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, "pt-BR"),
      );
    },

    async create(actor: ActorContext, rawName: string): Promise<void> {
      requireManage(actor);
      const name = serviceAreaNameSchema.parse(rawName);
      await requireNameFree(actor, name, null);
      await repo.insert(actor.companyId, name);
    },

    async rename(actor: ActorContext, areaId: string, rawName: string): Promise<void> {
      requireManage(actor);
      const name = serviceAreaNameSchema.parse(rawName);
      await requireNameFree(actor, name, areaId);
      await repo.rename(actor.companyId, areaId, name);
    },

    async setActive(actor: ActorContext, areaId: string, active: boolean): Promise<void> {
      requireManage(actor);
      await repo.setActive(actor.companyId, areaId, active);
    },

    async remove(actor: ActorContext, areaId: string): Promise<void> {
      requireManage(actor);
      await repo.softDelete(actor.companyId, areaId);
    },

    async setQuoteArea(actor: ActorContext, quoteId: string, areaId: string | null): Promise<void> {
      requireView(actor);
      await repo.setQuoteArea(actor.companyId, quoteId, areaId);
    },
  };
}

export type ServiceAreaService = ReturnType<typeof createServiceAreaService>;

/** Linha do resultado por área no mês. */
export interface AreaResult {
  /** Null: serviços sem área. */
  areaId: string | null;
  name: string;
  services: number;
  revenueCents: number;
  costCents: number;
  resultCents: number;
  /** Lucro ÷ faturado, em % inteiro (como no resultado por serviço); null sem faturamento. */
  marginPercent: number | null;
}

/**
 * Soma o resultado de cada faturamento do mês pela área do serviço. O resultado vem da mesma conta da
 * tela de Serviços (gastos ligados, horas, taxa do cartão, antecipação); na obra por medição, cada
 * medição leva a parte dela. Assim os totais batem com o "Resultado por serviço". O que não tem área
 * vai para "Sem área", para o total não sumir. Do maior lucro para o menor.
 */
export function groupResultsByArea(
  revenues: { id: string; quote_id: string; amount_cents: number; area_id?: string | null; area_name?: string | null }[],
  resultCentsByRevenue: Map<string, number>,
): AreaResult[] {
  const rows = new Map<string, AreaResult>();
  const servicesByArea = new Map<string, Set<string>>();
  for (const revenue of revenues) {
    const key = revenue.area_id ?? "";
    const row = rows.get(key) ?? {
      areaId: revenue.area_id ?? null,
      name: revenue.area_id ? (revenue.area_name ?? "Área excluída") : "Sem área",
      services: 0,
      revenueCents: 0,
      costCents: 0,
      resultCents: 0,
      marginPercent: null,
    };
    const result = resultCentsByRevenue.get(revenue.id) ?? revenue.amount_cents;
    // Duas medições do mesmo serviço no mês contam como um serviço.
    const services = servicesByArea.get(key) ?? new Set<string>();
    services.add(revenue.quote_id);
    servicesByArea.set(key, services);
    row.services = services.size;
    row.revenueCents += revenue.amount_cents;
    row.resultCents += result;
    row.costCents += revenue.amount_cents - result;
    rows.set(key, row);
  }
  return [...rows.values()]
    .map((row) => ({
      ...row,
      // Arredondada como a margem do resultado por serviço, para as duas mostrarem o mesmo número.
      marginPercent: row.revenueCents > 0 ? Math.round((row.resultCents / row.revenueCents) * 100) : null,
    }))
    .toSorted((a, b) => Number(a.areaId === null) - Number(b.areaId === null) || b.resultCents - a.resultCents);
}
