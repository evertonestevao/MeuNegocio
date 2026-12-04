import { describe, expect, it, vi } from "vitest";
import type { EmployeeInput } from "@/features/team/schemas";
import { parseEmployeeForm } from "@/features/team/schemas";
import type { ActorContext } from "@/server/actor";
import type { Employee, EmployeePaymentDetails, EmployeeTemplate } from "@/types/database";
import { createEmployeeService, type EmployeeRepository, type UpcomingVisitRow } from "./employeeService";

const OWNER: ActorContext = { companyId: "co", role: "owner" };
const MEMBER: ActorContext = { companyId: "co", role: "member" };
const TECHNICIAN: ActorContext = { companyId: "co", role: "technician" };
const INPUT = { name: "Ana" } as EmployeeInput;

const employee = (overrides: Partial<Employee>): Employee => ({
  id: "e1",
  company_id: "co",
  name: "Ana",
  job_title: null,
  active: true,
  user_id: null,
  ...overrides,
});

function makeRepo() {
  return {
    list: vi.fn(async (): Promise<Employee[]> => []),
    get: vi.fn(async (): Promise<Employee | null> => employee({})),
    listDetails: vi.fn(async (): Promise<EmployeePaymentDetails[]> => []),
    listUpcomingVisits: vi.fn(async (): Promise<UpcomingVisitRow[]> => []),
    listEmployeeTemplates: vi.fn(async (): Promise<EmployeeTemplate[]> => []),
    save: vi.fn(async () => "e1"),
    softDelete: vi.fn(async () => undefined),
    hasHistory: vi.fn(async () => false),
  } satisfies EmployeeRepository;
}

describe("equipe", () => {
  it("técnico não acessa", async () => {
    await expect(createEmployeeService(makeRepo()).list(TECHNICIAN, "2026-10-31")).rejects.toMatchObject({ code: "forbidden" });
  });

  it("member vê a lista sem buscar pagamento e não edita", async () => {
    const repo = makeRepo();
    repo.list.mockResolvedValue([employee({})]);
    const service = createEmployeeService(repo);
    const [row] = await service.list(MEMBER, "2026-10-31");
    expect(row.details).toBeNull();
    expect(repo.listDetails).not.toHaveBeenCalled();
    await expect(service.create(MEMBER, INPUT)).rejects.toMatchObject({ code: "forbidden" });
    await expect(service.update(MEMBER, "e1", INPUT)).rejects.toMatchObject({ code: "forbidden" });
    await expect(service.remove(MEMBER, "e1")).rejects.toMatchObject({ code: "forbidden" });
  });

  it("ordena ativos primeiro e traz a próxima visita", async () => {
    const repo = makeRepo();
    repo.list.mockResolvedValue([
      employee({ id: "z", name: "Zeca" }),
      employee({ id: "i", name: "Ana", active: false }),
      employee({ id: "b", name: "Bia" }),
    ]);
    repo.listUpcomingVisits.mockResolvedValue([
      { employee_id: "b", visit_date: "2026-11-01", starts_at: "08:00:00", client_name: "Hotel" },
      { employee_id: "b", visit_date: "2026-11-02", starts_at: "08:00:00", client_name: "Fábrica" },
    ]);
    const rows = await createEmployeeService(repo).list(OWNER, "2026-10-31");
    expect(rows.map((row) => row.id)).toEqual(["b", "z", "i"]);
    expect(rows[0].next_visit?.client_name).toBe("Hotel");
    expect(rows[0].upcoming_count).toBe(2);
    expect(rows[1].next_visit).toBeNull();
  });

  it("quem aparece em visita não é excluído", async () => {
    const repo = makeRepo();
    repo.hasHistory.mockResolvedValue(true);
    await expect(createEmployeeService(repo).remove(OWNER, "e1")).rejects.toThrow("Desative");
    expect(repo.softDelete).not.toHaveBeenCalled();
  });

  it("só owner e admin recebem as recorrências de Gastos que podem virar a da Equipe, cada uma na sua pessoa", async () => {
    const repo = makeRepo();
    repo.list.mockResolvedValue([employee({ id: "a" }), employee({ id: "b", name: "Bia" })]);
    repo.listEmployeeTemplates.mockResolvedValue([
      { id: "t1", employee_id: "b", description: "Salário Bia", amount_cents: 200000, day_of_month: 5, team_managed: false, auto_pay: true },
      { id: "t2", employee_id: "a", description: "Salário — Ana", amount_cents: 300000, day_of_month: 5, team_managed: true, auto_pay: false },
    ]);
    const rows = await createEmployeeService(repo).list(OWNER, "2026-10-31");
    expect(rows.find((row) => row.id === "b")?.linkable_templates.map((template) => template.id)).toEqual(["t1"]);
    expect(rows.find((row) => row.id === "b")?.monthly_auto_pay).toBeNull();
    // A da Equipe não é oferecida para ligar; dela sai como é paga.
    expect(rows.find((row) => row.id === "a")?.linkable_templates).toEqual([]);
    expect(rows.find((row) => row.id === "a")?.monthly_auto_pay).toBe(false);

    const memberRepo = makeRepo();
    memberRepo.list.mockResolvedValue([employee({})]);
    const [row] = await createEmployeeService(memberRepo).list(MEMBER, "2026-10-31");
    expect(row.linkable_templates).toEqual([]);
    expect(memberRepo.listEmployeeTemplates).not.toHaveBeenCalled();
  });

  it("cria e atualiza pela gravação única (pessoa, pagamento e recorrência)", async () => {
    const repo = makeRepo();
    const service = createEmployeeService(repo);
    expect(await service.create(OWNER, INPUT)).toBe("e1");
    expect(repo.save).toHaveBeenCalledWith("co", null, INPUT);
    await service.update(OWNER, "e1", INPUT);
    expect(repo.save).toHaveBeenLastCalledWith("co", "e1", INPUT);
  });

  it("pessoa de outra empresa não é encontrada", async () => {
    const repo = makeRepo();
    repo.get.mockResolvedValue(null);
    await expect(createEmployeeService(repo).update(OWNER, "x", INPUT)).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("formulário da equipe", () => {
  function form(values: Record<string, string>): FormData {
    const data = new FormData();
    for (const [key, value] of Object.entries(values)) data.set(key, value);
    return data;
  }

  it("converte valores e aceita pessoa sem login", () => {
    const parsed = parseEmployeeForm(form({ name: "Ana Lima", contractType: "pj", hourlyPay: "60,00", active: "on" }));
    expect(parsed.hourlyPayCents).toBe(6000);
    expect(parsed.hourlyCostCents).toBe(0);
    expect(parsed.userId).toBeNull();
    expect(parsed.active).toBe(true);
  });

  it("PJ por hora não leva valor mensal", () => {
    const parsed = parseEmployeeForm(form({ name: "Ana", contractType: "pj", payMode: "hourly", hourlyPay: "60,00", monthlyPay: "3.000,00", payDay: "5" }));
    expect(parsed.monthlyPayCents).toBeNull();
    expect(parsed.payDay).toBeNull();
    expect(parsed.hourlyPayCents).toBe(6000);
  });

  it("PJ com valor fixo por mês: sem valor por hora a pagar e custo por hora calculado", () => {
    const parsed = parseEmployeeForm(
      form({ name: "Ana", contractType: "pj", payMode: "monthly", monthlyPay: "4.400,00", payDay: "10", monthlyHours: "176", hourlyPay: "60,00" }),
    );
    expect(parsed).toMatchObject({ monthlyPayCents: 440000, payDay: 10, monthlyHours: 176, hourlyPayCents: 0, hourlyCostCents: 2500, chargesPercent: null });
  });

  it("PJ com valor fixo por mês exige o valor e o dia", () => {
    expect(() => parseEmployeeForm(form({ name: "Ana", contractType: "pj", payMode: "monthly", payDay: "5" }))).toThrow("valor pago por mês");
    expect(() => parseEmployeeForm(form({ name: "Ana", contractType: "pj", payMode: "monthly", monthlyPay: "3.000,00" }))).toThrow("dia do pagamento");
  });

  it("CLT com salário: encargos entram no custo por hora; 220 horas quando vazio", () => {
    const parsed = parseEmployeeForm(form({ name: "Ana", contractType: "clt", monthlyPay: "2.200,00", chargesPercent: "36,5", payDay: "5" }));
    // 2.200 × 1,365 ÷ 220 = 13,65
    expect(parsed).toMatchObject({ monthlyPayCents: 220000, chargesPercent: 36.5, monthlyHours: 220, hourlyCostCents: 1365, hourlyPayCents: 0 });
  });

  it("CLT sem salário mantém o custo por hora informado à mão", () => {
    const parsed = parseEmployeeForm(form({ name: "Ana", contractType: "clt", hourlyCost: "18,00", payDay: "5" }));
    expect(parsed).toMatchObject({ monthlyPayCents: null, hourlyCostCents: 1800, payDay: null, linkTemplateId: null });
  });

  it("recusa encargos, horas e dia fora da faixa", () => {
    const base = { name: "Ana", contractType: "clt", monthlyPay: "2.000,00", payDay: "5" };
    expect(() => parseEmployeeForm(form({ ...base, chargesPercent: "250" }))).toThrow("encargos");
    expect(() => parseEmployeeForm(form({ ...base, monthlyHours: "0" }))).toThrow("horas por mês");
    expect(() => parseEmployeeForm(form({ ...base, payDay: "31" }))).toThrow("dia do pagamento");
  });

  it("recusa documento incompleto e contrato inválido", () => {
    expect(() => parseEmployeeForm(form({ name: "Ana", contractType: "pj", taxId: "123" }))).toThrow();
    expect(() => parseEmployeeForm(form({ name: "Ana", contractType: "x" }))).toThrow();
  });
});
