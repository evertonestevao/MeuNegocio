import "server-only";
import { createSupabaseAdminOverviewRepository } from "@/repositories/supabase/adminOverviewRepository";
import { createAdminOverviewService } from "@/services/adminOverviewService";
import { createSupabaseAdminPulseRepository } from "@/repositories/supabase/adminPulseRepository";
import { createAdminPulseService } from "@/services/adminPulseService";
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

/** Crescimento, situação da base e próximas datas. Lê toda a plataforma: confere o super admin antes. */
export async function getAdminPulse() {
  if (!(await getPlatformAdminId())) throw new AppError("forbidden", "Só o super admin");
  return createAdminPulseService(createSupabaseAdminPulseRepository(getSupabaseAdminClient())).get();
}
