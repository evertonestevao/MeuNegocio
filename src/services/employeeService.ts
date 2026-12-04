import type { EmployeeInput } from "@/features/team/schemas";
import { AppError } from "@/lib/errors";
import type { ActorContext } from "@/server/actor";
import type { Employee, EmployeeListItem, EmployeePaymentDetails, EmployeeTemplate } from "@/types/database";
import { permissionService } from "./permissionService";

/**
 * Equipe. O escritório vê nome, função e situação; contrato e pagamento só chegam a owner e
 * admin. Nem toda pessoa tem login: o vínculo com usuário é opcional.
 */

export interface UpcomingVisitRow {
  employee_id: string;
  visit_date: string;
  starts_at: string;
  client_name: string;
}

export interface EmployeeRepository {
  list(companyId: string): Promise<Employee[]>;
  get(companyId: string, employeeId: string): Promise<Employee | null>;
  listDetails(companyId: string): Promise<EmployeePaymentDetails[]>;
  listUpcomingVisits(companyId: string, fromDate: string): Promise<UpcomingVisitRow[]>;
  /** Recorrências de Gastos ligadas a alguém da equipe: a da Equipe e as feitas à mão. */
  listEmployeeTemplates(companyId: string): Promise<EmployeeTemplate[]>;
  /**
   * Cria (employeeId null) ou atualiza a pessoa, os dados de pagamento e a recorrência mensal dela numa
   * transação só, no banco. Devolve o id da pessoa.
   */
  save(companyId: string, employeeId: string | null, input: EmployeeInput): Promise<string>;
  softDelete(companyId: string, employeeId: string): Promise<void>;
  /** Quem aparece em visita, gasto ou hora não é excluído, só desativado. */
  hasHistory(companyId: string, employeeId: string): Promise<boolean>;
}

export function createEmployeeService(repo: EmployeeRepository) {
  function requireView({ role }: ActorContext): void {
    if (!permissionService.canViewTeam(role)) {
      throw new AppError("forbidden", "Sem permissão para acessar a equipe");
    }
  }

  function requireManage({ role }: ActorContext): void {
    if (!permissionService.canManageTeam(role)) {
      throw new AppError("forbidden", "Só o proprietário e o administrador editam a equipe");
    }
  }

  async function requireEmployee(actor: ActorContext, employeeId: string): Promise<void> {
    if (!(await repo.get(actor.companyId, employeeId))) {
      throw new AppError("not_found", "Pessoa não encontrada");
    }
  }

  return {
    /** Ativos primeiro, cada um com a próxima visita a partir de hoje. */
    async list(actor: ActorContext, today: string): Promise<EmployeeListItem[]> {
      requireView(actor);
      const canSeeDetails = permissionService.canManageTeam(actor.role);
      const [employees, details, upcoming, templates] = await Promise.all([
        repo.list(actor.companyId),
        canSeeDetails ? repo.listDetails(actor.companyId) : Promise.resolve([]),
        repo.listUpcomingVisits(actor.companyId, today),
        canSeeDetails ? repo.listEmployeeTemplates(actor.companyId) : Promise.resolve([]),
      ]);
      const detailsById = new Map(details.map((row) => [row.employee_id, row]));
      return employees
        .map((employee) => {
          const visits = upcoming.filter((visit) => visit.employee_id === employee.id);
          return {
            ...employee,
            details: detailsById.get(employee.id) ?? null,
            next_visit: visits[0]
              ? { visit_date: visits[0].visit_date, starts_at: visits[0].starts_at, client_name: visits[0].client_name }
              : null,
            upcoming_count: visits.length,
            linkable_templates: templates
              .filter((template) => template.employee_id === employee.id && !template.team_managed)
              .map(({ id, employee_id, description, amount_cents, day_of_month }) => ({ id, employee_id, description, amount_cents, day_of_month })),
            monthly_auto_pay: templates.find((template) => template.employee_id === employee.id && template.team_managed)?.auto_pay ?? null,
          };
        })
        .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, "pt-BR"));
    },

    /** Pessoa nova; com valor mensal, já ganha a recorrência em Gastos. */
    async create(actor: ActorContext, input: EmployeeInput): Promise<string> {
      requireManage(actor);
      return repo.save(actor.companyId, null, input);
    },

    /** Mudou o valor mensal ou desativou: a recorrência acompanha, dos próximos meses em diante. */
    async update(actor: ActorContext, employeeId: string, input: EmployeeInput): Promise<void> {
      requireManage(actor);
      await requireEmployee(actor, employeeId);
      await repo.save(actor.companyId, employeeId, input);
    },

    async remove(actor: ActorContext, employeeId: string): Promise<void> {
      requireManage(actor);
      await requireEmployee(actor, employeeId);
      if (await repo.hasHistory(actor.companyId, employeeId)) {
        throw new AppError("conflict", "Esta pessoa aparece em visitas, gastos ou horas. Desative em vez de excluir.");
      }
      await repo.softDelete(actor.companyId, employeeId);
    },
  };
}

export type EmployeeService = ReturnType<typeof createEmployeeService>;
