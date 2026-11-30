"use server";

import { z } from "zod";
import { reportFilterSchema } from "@/features/reports/schemas";
import { createSupabaseReportRepository } from "@/repositories/supabase/reportRepository";
import { getActor } from "@/server/actor";
import { getSupabaseServerClient } from "@/server/supabase-server";
import { createReportService } from "@/services/reportService";
import type { FinancialReport } from "@/types/report";
import { toActionError } from "./action-state";

/** Só leitura. O arquivo (PDF ou Excel) é montado no navegador. */
export async function buildReportAction(input: unknown): Promise<{ report?: FinancialReport; error?: string }> {
  try {
    const filters = reportFilterSchema.parse(input);
    const actor = await getActor();
    return { report: await createReportService(createSupabaseReportRepository(await getSupabaseServerClient())).build(actor, filters) };
  } catch (err) {
    if (err instanceof z.ZodError) return { error: err.issues[0]?.message ?? "Dados inválidos." };
    return { error: toActionError(err).error };
  }
}
