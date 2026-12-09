import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import type { ServiceAreaRepository } from "@/services/serviceAreaService";
import type { ServiceArea } from "@/types/database";

function fail(error: { code?: string; message?: string } | null): never {
  if (error?.code === "P0001") throw new AppError("conflict", error.message ?? "Operação recusada", error);
  if (error?.code === "42501") throw new AppError("forbidden", "Sem permissão para esta ação", error);
  // Índice único: o mesmo nome já existe na empresa.
  if (error?.code === "23505") throw new AppError("conflict", "Já existe uma área com esse nome.", error);
  throw new AppError("internal_error", "Falha ao acessar as áreas", error);
}

/** Leitura e cadastro com RLS (owner e admin escrevem); classificar o orçamento passa pela função do banco. */
export function createSupabaseServiceAreaRepository(client: SupabaseClient): ServiceAreaRepository {
  async function update(companyId: string, areaId: string, values: Record<string, unknown>): Promise<void> {
    const { error } = await client.from("service_areas").update(values).eq("company_id", companyId).eq("id", areaId).is("deleted_at", null);
    if (error) fail(error);
  }

  return {
    async list(companyId) {
      const { data, error } = await client.from("service_areas").select("id, name, active").eq("company_id", companyId).is("deleted_at", null);
      if (error) fail(error);
      return (data ?? []) as ServiceArea[];
    },
    async insert(companyId, name) {
      const { error } = await client.from("service_areas").insert({ company_id: companyId, name });
      if (error) fail(error);
    },
    rename: (companyId, areaId, name) => update(companyId, areaId, { name }),
    setActive: (companyId, areaId, active) => update(companyId, areaId, { active }),
    softDelete: (companyId, areaId) => update(companyId, areaId, { deleted_at: new Date().toISOString(), active: false }),
    async setQuoteArea(companyId, quoteId, areaId) {
      const { error } = await client.rpc("set_quote_area", { p_company_id: companyId, p_quote_id: quoteId, p_area_id: areaId });
      if (error) fail(error);
    },
  };
}
