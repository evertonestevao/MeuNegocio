import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import type { AdminPulseRepository } from "@/services/adminPulseService";
import type { PulseCompany, PulseSubscription } from "@/types/adminPulse";

const PAGE = 1000;

/** Empresas e assinaturas de toda a plataforma: só com service_role, depois de conferir o super admin. */
export function createSupabaseAdminPulseRepository(admin: SupabaseClient): AdminPulseRepository {
  async function readAll<T>(table: string, columns: string): Promise<T[]> {
    const rows: T[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await admin.from(table).select(columns).is("deleted_at", null).order("id").range(from, from + PAGE - 1);
      if (error) throw new AppError("internal_error", "Falha ao carregar a visão geral", error);
      rows.push(...((data ?? []) as T[]));
      if ((data ?? []).length < PAGE) return rows;
    }
  }
  return {
    listCompanies: () => readAll<PulseCompany>("companies", "id, name, created_at, suspended_at"),
    listSubscriptions: () => readAll<PulseSubscription>("subscriptions", "company_id, status, current_period_end, cancel_at_period_end, renews, term_ends_at, gateway_provider, is_courtesy, plan:plans!plan_id(name)"),
  };
}
