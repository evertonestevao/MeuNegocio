import { describe, expect, it, vi } from "vitest";
import type { QuoteInput } from "@/features/quotes/schemas";
import { closeQuoteSchema, invoiceNumberSchema, publicResponseSchema, quoteSchema } from "@/features/quotes/schemas";
import type { ActorContext } from "@/server/actor";
import type { Quote, QuoteItem, Revenue } from "@/types/database";
import { createQuoteService, estimateQuoteProfit, type QuoteRepository } from "./quoteService";

const OWNER: ActorContext = { companyId: "co-1", role: "owner" };
const MEMBER: ActorContext = { companyId: "co-1", role: "member" };
const TECHNICIAN: ActorContext = { companyId: "co-1", role: "technician" };

const INPUT: QuoteInput = {
  clientId: "3f1c2a8e-5b6d-4c7e-9f00-1a2b3c4d5e6f",
  locationId: null,
  title: "",
  validUntil: null,
  discountCents: 0,
  notes: "",
  items: [],
  paymentPlan: null,
};

function makeRepo() {
  return {
    list: vi.fn(async () => ({ items: [], total: 0, page: 1, pageSize: 20 })),
    listOpen: vi.fn(async () => []),
    countByStatus: vi.fn(async () => ({})),
    countCreatedSince: vi.fn(async () => 0),
    listClientQuoteDates: vi.fn(async () => []),
    maxWorkNumber: vi.fn(async () => 0),
    workNumberInUse: vi.fn(async () => false),
    setWorkNumber: vi.fn(async () => undefined),
    setRevenueInvoiceNumber: vi.fn(async () => "q1"),
    get: vi.fn(async (): Promise<Quote | null> => null),
    listItems: vi.fn(async () => []),
    listResponses: vi.fn(async () => []),
    listRevenues: vi.fn(async (): Promise<Revenue[]> => []),
    listAddenda: vi.fn(async () => []),
    getView: vi.fn(async () => null),
    history: vi.fn(async () => []),
    save: vi.fn(async () => "q-1"),
    transition: vi.fn(async () => undefined),
    bill: vi.fn(async () => "r-1"),
    undoBill: vi.fn(async () => "q"),
    finish: vi.fn(async () => undefined),
    addAddendum: vi.fn(async () => "a-1"),
    deleteAddendum: vi.fn(async () => "q"),
    duplicate: vi.fn(async () => "q-2"),
    softDelete: vi.fn(async () => undefined),
  } satisfies QuoteRepository;
}

function makeService(repo = makeRepo(), limit: number | null = null) {
  return createQuoteService({
    repo,
    getMonthlyLimit: async () => limit,
    getMonthStart: async () => "2026-10-01T03:00:00.000Z",
  });
}

const CLOSE = {
  amountCents: 100,
  competenceDate: "2026-10-01",
  installments: [{ amount_cents: 100, due_date: "2026-10-01", method: "pix" as const, received: true }],
};

const BILL = { ...CLOSE, invoiceNumber: null, note: null, finish: false };

/** Obra aprovada de R$ 1.000 com aditivo de R$ 200. */
const APPROVED = { id: "q", status: "approved", total_cents: 100_000, addenda_cents: 20_000 } as Quote;

function billInput(amountCents: number, finish = false) {
  return { ...BILL, amountCents, finish, installments: [{ ...CLOSE.installments[0], amount_cents: amountCents }] };
}

describe("permissões de orçamento", () => {
  it("técnico não acessa nada", async () => {
    const service = makeService();
    await expect(service.list(TECHNICIAN, {})).rejects.toMatchObject({ code: "forbidden" });
    await expect(service.getDetail(TECHNICIAN, "q")).rejects.toMatchObject({ code: "forbidden" });
    await expect(service.save(TECHNICIAN, null, INPUT)).rejects.toMatchObject({ code: "forbidden" });
    await expect(service.transition(TECHNICIAN, "q", "send")).rejects.toMatchObject({ code: "forbidden" });
  });

  it("member cria e envia, mas não fecha, desfaz nem exclui", async () => {
    const repo = makeRepo();
    const service = makeService(repo);
    await service.save(MEMBER, null, INPUT);
    await service.transition(MEMBER, "q", "send");
    await expect(service.bill(MEMBER, "q", BILL)).rejects.toMatchObject({ code: "forbidden" });
    await expect(service.undoBill(MEMBER, "r")).rejects.toMatchObject({ code: "forbidden" });
    await expect(service.finish(MEMBER, "q")).rejects.toMatchObject({ code: "forbidden" });
    await expect(service.addAddendum(MEMBER, "q", { description: "x", amountCents: 1, plannedCostCents: null, approvedOn: "2026-12-01", approvedBy: null })).rejects.toMatchObject({ code: "forbidden" });
    await expect(service.deleteAddendum(MEMBER, "a")).rejects.toMatchObject({ code: "forbidden" });
    await expect(service.remove(MEMBER, "q")).rejects.toMatchObject({ code: "forbidden" });
    expect(repo.bill).not.toHaveBeenCalled();
    expect(repo.addAddendum).not.toHaveBeenCalled();
    expect(repo.softDelete).not.toHaveBeenCalled();
  });

  it("member não recebe o faturamento nem os aditivos", async () => {
    const repo = makeRepo();
    repo.get.mockResolvedValue(APPROVED);
    const detail = await makeService(repo).getDetail(MEMBER, "q");
    expect(repo.listRevenues).not.toHaveBeenCalled();
    expect(repo.listAddenda).not.toHaveBeenCalled();
    expect(detail?.billing).toBeNull();
  });

  it("owner vê contratado, faturado e saldo", async () => {
    const repo = makeRepo();
    repo.get.mockResolvedValue(APPROVED);
    repo.listRevenues.mockResolvedValue([{ id: "r1", quote_id: "q", amount_cents: 30_000, competence_date: "2026-12-01" }]);
    const detail = await makeService(repo).getDetail(OWNER, "q");
    expect(detail?.billing).toMatchObject({ contractedCents: 120_000, billedCents: 30_000, remainingCents: 90_000, partial: true });
  });
});

describe("faturamento por medição", () => {
  it("fatura uma parte e continua em andamento", async () => {
    const repo = makeRepo();
    repo.get.mockResolvedValue(APPROVED);
    const result = await makeService(repo).bill(OWNER, "q", billInput(30_000));
    expect(repo.bill).toHaveBeenCalledWith("co-1", "q", billInput(30_000));
    expect(result).toEqual({ closed: false, remainingCents: 90_000 });
  });

  it("faturar o saldo inteiro conclui", async () => {
    const repo = makeRepo();
    repo.get.mockResolvedValue(APPROVED);
    repo.listRevenues.mockResolvedValue([{ id: "r1", quote_id: "q", amount_cents: 30_000, competence_date: "2026-12-01" }]);
    expect(await makeService(repo).bill(OWNER, "q", billInput(90_000))).toEqual({ closed: true, remainingCents: 0 });
  });

  it("concluir com menos que o saldo também conclui", async () => {
    const repo = makeRepo();
    repo.get.mockResolvedValue(APPROVED);
    expect(await makeService(repo).bill(OWNER, "q", billInput(50_000, true))).toEqual({ closed: true, remainingCents: 0 });
  });

  it("recusa passar do saldo, com o valor na mensagem", async () => {
    const repo = makeRepo();
    repo.get.mockResolvedValue(APPROVED);
    repo.listRevenues.mockResolvedValue([{ id: "r1", quote_id: "q", amount_cents: 100_000, competence_date: "2026-12-01" }]);
    await expect(makeService(repo).bill(OWNER, "q", billInput(20_001))).rejects.toMatchObject({ code: "conflict", message: expect.stringMatching(/R\$\s200,00/) });
    expect(repo.bill).not.toHaveBeenCalled();
  });

  it("recusa faturar o que não está aprovado", async () => {
    const repo = makeRepo();
    repo.get.mockResolvedValue({ ...APPROVED, status: "closed" as const });
    await expect(makeService(repo).bill(OWNER, "q", billInput(100))).rejects.toMatchObject({ code: "conflict" });
    repo.get.mockResolvedValue(null);
    await expect(makeService(repo).bill(OWNER, "q", billInput(100))).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("limite do plano", () => {
  it("bloqueia criar e duplicar acima do limite do mês", async () => {
    const repo = makeRepo();
    repo.countCreatedSince.mockResolvedValue(20);
    const service = makeService(repo, 20);
    await expect(service.save(OWNER, null, INPUT)).rejects.toMatchObject({ code: "conflict" });
    await expect(service.duplicate(OWNER, "q")).rejects.toMatchObject({ code: "conflict" });
    expect(repo.save).not.toHaveBeenCalled();
    expect(repo.duplicate).not.toHaveBeenCalled();
  });

  it("acima do limite, ainda edita rascunhos existentes", async () => {
    const repo = makeRepo();
    repo.countCreatedSince.mockResolvedValue(99);
    await makeService(repo, 20).save(OWNER, "q-1", INPUT);
    expect(repo.save).toHaveBeenCalledOnce();
  });

  it("ilimitado não consulta a contagem", async () => {
    const repo = makeRepo();
    await makeService(repo, null).save(OWNER, null, INPUT);
    expect(repo.countCreatedSince).not.toHaveBeenCalled();
  });
});

describe("custo estimado", () => {
  it("usa o custo atual do catálogo e ignora item avulso", () => {
    const items = [
      { catalog_item_id: "a", pricing_mode: "fixed", quantity: 2, people: 1 },
      { catalog_item_id: null, pricing_mode: "fixed", quantity: 5, people: 1 },
    ] as QuoteItem[];
    expect(estimateQuoteProfit(1000, items, [{ id: "a", cost_cents: 100 }])).toEqual({
      costCents: 200,
      profitCents: 800,
      marginPercent: 80,
    });
  });
});

describe("validação", () => {
  it("recusa item sem descrição ou com quantidade zero", () => {
    const item = { catalogItemId: null, description: "x", unit: "un", pricingMode: "fixed", quantity: 1, people: 1, unitPriceCents: 1 };
    expect(quoteSchema.safeParse({ ...INPUT, items: [item] }).success).toBe(true);
    expect(quoteSchema.safeParse({ ...INPUT, items: [{ ...item, description: " " }] }).success).toBe(false);
    expect(quoteSchema.safeParse({ ...INPUT, items: [{ ...item, quantity: 0 }] }).success).toBe(false);
  });

  it("exige cliente, até no primeiro rascunho", () => {
    expect(quoteSchema.safeParse({ ...INPUT, clientId: null }).error?.issues[0]?.message).toBe("Escolha o cliente.");
  });

  it("desconto até o subtotal", () => {
    const item = { catalogItemId: null, description: "x", unit: "un", pricingMode: "fixed", quantity: 2, people: 1, unitPriceCents: 5_000 };
    expect(quoteSchema.safeParse({ ...INPUT, items: [item], discountCents: 10_000 }).success).toBe(true);
    const tooMuch = quoteSchema.safeParse({ ...INPUT, items: [item], discountCents: 15_000 });
    expect(tooMuch.error?.issues[0]?.message.replace(/\u00a0/g, " ")).toBe("O desconto não pode passar do subtotal (R$ 100,00).");
    expect(quoteSchema.safeParse({ ...INPUT, items: [], discountCents: 1 }).success).toBe(false);
  });

  it("fechar exige valor positivo e data", () => {
    expect(closeQuoteSchema.safeParse({ ...CLOSE, amountCents: 0 }).success).toBe(false);
    expect(closeQuoteSchema.safeParse({ ...CLOSE, competenceDate: "" }).success).toBe(false);
    expect(closeQuoteSchema.safeParse({ ...CLOSE, amountCents: 1, installments: [{ ...CLOSE.installments[0], amount_cents: 1 }] }).success).toBe(true);
  });

  it("resposta pública exige nome, e motivo na recusa", () => {
    expect(publicResponseSchema.safeParse({ decision: "approved", name: "A", comment: "" }).success).toBe(false);
    expect(publicResponseSchema.safeParse({ decision: "approved", name: "Ana", comment: "" }).success).toBe(true);
    expect(publicResponseSchema.safeParse({ decision: "refused", name: "Ana", comment: "" }).success).toBe(false);
    expect(publicResponseSchema.safeParse({ decision: "refused", name: "Ana", comment: "Caro" }).success).toBe(true);
  });
});

describe("número da obra", () => {
  it("sugere o maior já usado + 1", async () => {
    const repo = makeRepo();
    repo.maxWorkNumber.mockResolvedValue(128);
    expect(await makeService(repo).nextWorkNumber(MEMBER)).toBe(129);
  });

  it("número repetido é recusado antes de gravar", async () => {
    const repo = makeRepo();
    repo.workNumberInUse.mockResolvedValue(true);
    const service = makeService(repo);
    await expect(service.setWorkNumber(OWNER, "q1", 129)).rejects.toThrow("já é de outro serviço");
    await expect(service.checkWorkNumberFree(OWNER, "q1", 129)).rejects.toThrow("já é de outro serviço");
    expect(repo.setWorkNumber).not.toHaveBeenCalled();
  });

  it("técnico não mexe no número", async () => {
    const repo = makeRepo();
    await expect(makeService(repo).setWorkNumber(TECHNICIAN, "q1", 129)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("grava quando está livre", async () => {
    const repo = makeRepo();
    await makeService(repo).setWorkNumber(MEMBER, "q1", 129);
    expect(repo.workNumberInUse).toHaveBeenCalledWith("co-1", 129, "q1");
    expect(repo.setWorkNumber).toHaveBeenCalledWith("co-1", "q1", 129);
  });
});

describe("nota fiscal", () => {
  it("só quem fecha orçamento informa; o member não", async () => {
    const repo = makeRepo();
    const service = makeService(repo);
    await expect(service.setRevenueInvoiceNumber(MEMBER, "r1", "1234")).rejects.toMatchObject({ code: "forbidden" });
    expect(await service.setRevenueInvoiceNumber(OWNER, "r1", "1234")).toBe("q1");
    expect(repo.setRevenueInvoiceNumber).toHaveBeenCalledWith("co-1", "r1", "1234");
  });

  it("valida o formato: letras, números, ponto, barra e traço; vazio tira", () => {
    expect(invoiceNumberSchema.parse(" 001.234-5 ")).toBe("001.234-5");
    expect(invoiceNumberSchema.parse("NF 12/2026")).toBe("NF 12/2026");
    expect(invoiceNumberSchema.parse("")).toBeNull();
    expect(() => invoiceNumberSchema.parse("12#34")).toThrow();
    expect(() => invoiceNumberSchema.parse("1".repeat(31))).toThrow();
  });
});
