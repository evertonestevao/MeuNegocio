import "server-only";
import { createSupabaseAdminOverviewRepository } from "@/repositories/supabase/adminOverviewRepository";
import { createAdminOverviewService } from "@/services/adminOverviewService";
import { createSupabaseAdminPulseRepository } from "@/repositories/supabase/adminPulseRepository";
import { type CompanyFilter, createAdminPulseService } from "@/services/adminPulseService";
import { AppError } from "@/lib/errors";
import { getPlatformAdminId } from "./plans";
import { getSupabaseAdminClient } from "./supabase-admin";
import { getSupabaseServerClient } from "./supabase-server";

/**
 * Visão geral do super admin. Usa o client da SESSÃO (não o service_role): a função do banco confere
 * is_super_admin() pelo usuário logado e recusa qualquer outro.
 */
export async function getAdminOverview() {
  return createAdminOverviewService(createSupabaseAdminOverviewRepository(await getSupabaseServerClient())).get();
}

/** Lê toda a plataforma com service_role: confere o super admin antes. */
async function getPulseService() {
  if (!(await getPlatformAdminId())) throw new AppError("forbidden", "Só o super admin");
  return createAdminPulseService(createSupabaseAdminPulseRepository(getSupabaseAdminClient()));
}

/** Crescimento, situação da base e próximas datas. */
export async function getAdminPulse() {
  return (await getPulseService()).get();
}

/** Empresas da plataforma com plano e situação, para a lista do super admin. */
export async function getAdminCompanies(filter: CompanyFilter | null) {
  return (await getPulseService()).listCompanies(filter);
}
