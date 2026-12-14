import { describe, expect, it, vi } from "vitest";
import type { ActorContext } from "@/server/actor";
import type { ServiceArea } from "@/types/database";
import { createServiceAreaService, groupResultsByArea, type ServiceAreaRepository } from "./serviceAreaService";

const OWNER: ActorContext = { companyId: "co", role: "owner" };
const MEMBER: ActorContext = { companyId: "co", role: "member" };
const TECHNICIAN: ActorContext = { companyId: "co", role: "technician" };

function makeRepo(areas: ServiceArea[] = []) {
  return {
    list: vi.fn(async () => areas),
    insert: vi.fn(async () => undefined),
    rename: vi.fn(async () => undefined),
    setActive: vi.fn(async () => undefined),
    softDelete: vi.fn(async () => undefined),
    setQuoteArea: vi.fn(async () => undefined),
  } satisfies ServiceAreaRepository;
}

describe("áreas do serviço", () => {
  it("member lê e classifica, mas não cadastra; técnico não acessa", async () => {
    const repo = makeRepo([{ id: "a1", name: "Elétrica", active: true }]);
    const service = createServiceAreaService(repo);
    expect(await service.list(MEMBER)).toHaveLength(1);
    await service.setQuoteArea(MEMBER, "q1", "a1");
    expect(repo.setQuoteArea).toHaveBeenCalledWith("co", "q1", "a1");
    await expect(service.create(MEMBER, "Civil")).rejects.toMatchObject({ code: "forbidden" });
    await expect(service.list(TECHNICIAN)).rejects.toMatchObject({ code: "forbidden" });
    await expect(service.setQuoteArea(TECHNICIAN, "q1", null)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("nome repetido (sem diferença de maiúscula) é recusado; renomear a própria não conta", async () => {
    const repo = makeRepo([{ id: "a1", name: "Elétrica", active: true }]);
    const service = createServiceAreaService(repo);
    await expect(service.create(OWNER, " elétrica ")).rejects.toThrow("Já existe");
    await service.rename(OWNER, "a1", "ELÉTRICA");
    expect(repo.rename).toHaveBeenCalledWith("co", "a1", "ELÉTRICA");
    await service.create(OWNER, "Civil");
    expect(repo.insert).toHaveBeenCalledWith("co", "Civil");
  });

  it("nome curto é recusado", async () => {
    await expect(createServiceAreaService(makeRepo()).create(OWNER, "x")).rejects.toThrow();
  });

  it("lista ativas primeiro, por nome", async () => {
    const service = createServiceAreaService(
      makeRepo([
        { id: "m", name: "Mecânica", active: false },
        { id: "e", name: "Elétrica", active: true },
        { id: "c", name: "Civil", active: true },
      ]),
    );
    expect((await service.list(OWNER)).map((area) => area.id)).toEqual(["c", "e", "m"]);
  });
});

describe("resultado por área", () => {
  const revenues = [
    { id: "r1", quote_id: "q1", amount_cents: 100000, area_id: "e", area_name: "Elétrica" },
    { id: "r2", quote_id: "q2", amount_cents: 50000, area_id: "e", area_name: "Elétrica" },
    { id: "r3", quote_id: "q3", amount_cents: 80000, area_id: "c", area_name: "Civil" },
    { id: "r4", quote_id: "q4", amount_cents: 20000, area_id: null, area_name: null },
  ];
  const results = new Map([
    ["r1", 40000],
    ["r2", -10000],
    ["r3", 60000],
    ["r4", 5000],
  ]);

  it("soma faturado, custo e lucro pela área; margem = lucro ÷ faturado", () => {
    const rows = groupResultsByArea(revenues, results);
    const eletrica = rows.find((row) => row.areaId === "e")!;
    expect(eletrica).toMatchObject({ services: 2, revenueCents: 150000, resultCents: 30000, costCents: 120000, marginPercent: 20 });
    expect(rows.find((row) => row.areaId === "c")).toMatchObject({ revenueCents: 80000, resultCents: 60000, costCents: 20000, marginPercent: 75 });
  });

  it("duas medições do mesmo serviço no mês contam como um serviço, com o resultado de cada uma", () => {
    const rows = groupResultsByArea(
      [
        { id: "m1", quote_id: "obra", amount_cents: 30000, area_id: "c", area_name: "Civil" },
        { id: "m2", quote_id: "obra", amount_cents: 20000, area_id: "c", area_name: "Civil" },
      ],
      new Map([["m1", 6000], ["m2", 4000]]),
    );
    expect(rows[0]).toMatchObject({ services: 1, revenueCents: 50000, resultCents: 10000, marginPercent: 20 });
  });

  it("maior lucro primeiro e Sem área por último, para o total não sumir", () => {
    const rows = groupResultsByArea(revenues, results);
    expect(rows.map((row) => row.name)).toEqual(["Civil", "Elétrica", "Sem área"]);
    const total = rows.reduce((sum, row) => sum + row.resultCents, 0);
    expect(total).toBe(95000);
  });

  it("área excluída continua com o nome; sem resultado calculado, conta o faturado inteiro", () => {
    const rows = groupResultsByArea([{ id: "r", quote_id: "x", amount_cents: 1000, area_id: "gone", area_name: null }], new Map());
    expect(rows[0]).toMatchObject({ name: "Área excluída", resultCents: 1000, costCents: 0, marginPercent: 100 });
  });
});
