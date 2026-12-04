import type { SupabaseClient } from "@supabase/supabase-js";
import type { EmployeeInput } from "@/features/team/schemas";
import { AppError } from "@/lib/errors";
import type { EmployeeRepository, UpcomingVisitRow } from "@/services/employeeService";
import type { Employee, EmployeePaymentDetails, EmployeeTemplate } from "@/types/database";

function fail(error: { code?: string; message?: string } | null): never {
  // Vínculo com usuário de fora da empresa, recusado pelo gatilho.
  if (error?.code === "P0001") throw new AppError("conflict", error.message ?? "Operação recusada", error);
  // Índice único: o usuário já está vinculado a outra pessoa da equipe.
  if (error?.code === "23505") throw new AppError("conflict", "Este usuário já está vinculado a outra pessoa da equipe.", error);
  throw new AppError("internal_error", "Falha ao acessar a equipe", error);
}

const EMPLOYEE_COLUMNS = "id, company_id, name, job_title, active, user_id";

export function createSupabaseEmployeeRepository(client: SupabaseClient): EmployeeRepository {
  /** Os nomes de campo que a função save_employee lê. */
  function saveData(input: EmployeeInput) {
    return {
      name: input.name,
      job_title: input.jobTitle,
      active: input.active,
      user_id: input.userId,
      phone: input.phone,
      contract_type: input.contractType,
      hourly_cost_cents: input.hourlyCostCents,
      hourly_pay_cents: input.hourlyPayCents,
      legal_name: input.legalName,
      tax_id: input.taxId,
      pix_key: input.pixKey,
      monthly_pay_cents: input.monthlyPayCents,
      charges_percent: input.chargesPercent,
      monthly_hours: input.monthlyHours,
      pay_day: input.payDay,
      auto_pay: input.autoPay,
    };
  }

  return {
    async list(companyId) {
      const { data, error } = await client
        .from("employees")
        .select(EMPLOYEE_COLUMNS)
        .eq("company_id", companyId)
        .is("deleted_at", null)
        .order("name");
      if (error) fail(error);
      return (data ?? []) as Employee[];
    },

    async get(companyId, employeeId) {
      const { data, error } = await client
        .from("employees")
        .select(EMPLOYEE_COLUMNS)
        .eq("company_id", companyId)
        .eq("id", employeeId)
        .is("deleted_at", null)
        .maybeSingle<Employee>();
      if (error) fail(error);
      return data;
    },

    async listDetails(companyId) {
      const { data, error } = await client
        .from("employee_payment_details")
        .select("employee_id, phone, contract_type, hourly_cost_cents, hourly_pay_cents, legal_name, tax_id, pix_key, monthly_pay_cents, charges_percent, monthly_hours, pay_day")
        .eq("company_id", companyId)
        .is("deleted_at", null);
      if (error) fail(error);
      return (data ?? []) as EmployeePaymentDetails[];
    },

    async listUpcomingVisits(companyId, fromDate) {
      const { data, error } = await client
        .from("visit_employees")
        .select("employee_id, visit:visits!inner(visit_date, starts_at, status, deleted_at, client:clients(name))")
        .eq("company_id", companyId)
        .eq("blocks_schedule", true)
        .gte("visit.visit_date", fromDate);
      if (error) fail(error);
      type Row = {
        employee_id: string;
        visit: { visit_date: string; starts_at: string; client: { name: string } | null };
      };
      return ((data ?? []) as unknown as Row[])
        .map(
          (row): UpcomingVisitRow => ({
            employee_id: row.employee_id,
            visit_date: row.visit.visit_date,
            starts_at: row.visit.starts_at,
            client_name: row.visit.client?.name ?? "",
          }),
        )
        .sort((a, b) => `${a.visit_date}${a.starts_at}`.localeCompare(`${b.visit_date}${b.starts_at}`));
    },

    async listEmployeeTemplates(companyId) {
      const { data, error } = await client
        .from("expense_templates")
        .select("id, employee_id, description, amount_cents, day_of_month, team_managed, auto_pay")
        .eq("company_id", companyId)
        .not("employee_id", "is", null)
        .is("deleted_at", null)
        .order("description");
      if (error) fail(error);
      return (data ?? []) as EmployeeTemplate[];
    },

    async save(companyId, employeeId, input) {
      const { data, error } = await client.rpc("save_employee", {
        p_company_id: companyId,
        p_employee_id: employeeId,
        p_data: saveData(input),
        p_link_template_id: input.linkTemplateId,
      });
      if (error) fail(error);
      return data as string;
    },

    async softDelete(companyId, employeeId) {
      const { error } = await client
        .from("employees")
        .update({ deleted_at: new Date().toISOString(), user_id: null })
        .eq("company_id", companyId)
        .eq("id", employeeId)
        .is("deleted_at", null);
      if (error) fail(error);
    },

    async hasHistory(companyId, employeeId) {
      const counts = await Promise.all([
        client.from("visit_employees").select("visit_id", { count: "exact", head: true }).eq("company_id", companyId).eq("employee_id", employeeId),
        client.from("time_entries").select("id", { count: "exact", head: true }).eq("company_id", companyId).eq("employee_id", employeeId).is("deleted_at", null),
        client.from("expenses").select("id", { count: "exact", head: true }).eq("company_id", companyId).eq("employee_id", employeeId).is("deleted_at", null),
        client.from("expense_templates").select("id", { count: "exact", head: true }).eq("company_id", companyId).eq("employee_id", employeeId).is("deleted_at", null),
      ]);
      for (const { error } of counts) if (error) fail(error);
      return counts.some(({ count }) => (count ?? 0) > 0);
    },
  };
}
