import "server-only";
import { createSupabaseServiceAreaRepository } from "@/repositories/supabase/serviceAreaRepository";
import { createServiceAreaService, type ServiceAreaService } from "@/services/serviceAreaService";
import { getSupabaseServerClient } from "./supabase-server";

export async function getServiceAreaService(): Promise<ServiceAreaService> {
  return createServiceAreaService(createSupabaseServiceAreaRepository(await getSupabaseServerClient()));
}
