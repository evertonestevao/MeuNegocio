import { describe, expect, it } from "vitest";
import type { ExtraSeatsUpdate, NormalizedPaymentEvent } from "@/types/billing";
import type { Plan, Subscription } from "@/types/database";
import {
  courtesyDaysLeft,
  courtesyLastDay,
  isCourtesyWithDeadline,
  addMonths,
  chargesEndDate,
  createBillingService,
  DEFAULT_PLAN_CODE,
  hasCommitment,
  hasPlanAccess,
  isEndingAtTermEnd,
  remainingInstallments,
  type BillingRepository,
  isCardlessTrial,
  isPilotSubscription,
  withValidReference,
} from "./billingService";

function makePlan(overrides: Partial<Plan>): Plan {
  return {
    id: "plan-1",
    code: "pro",
    name: "Pro",
    price_cents: 9900,
    currency: "BRL",
    billing_interval: "month",
    features: {},
    extra_seat_price_cents: 0,
    custom_text: null,
    payment_methods: ["credit_card"],
    trial_days: 7,
    is_public: true,
    term_payments: 12,
    is_active: true,
    deleted_at: null,
    created_at: "",
    updated_at: "",
    ...overrides,
  };
}

function makeSubscription(overrides: Partial<Subscription>): Subscription {
  return {
    id: "sub-1",
    company_id: "company-1",
    plan_id: "plan-1",
    status: "active",
    current_period_start: null,
    current_period_end: null,
    cancel_at_period_end: false,
    external_subscription_id: "ext-1",
    external_customer_id: "cus-1",
    contracted_price_cents: 9900,
    contracted_extra_seat_price_cents: 1990,
    renews: true,
    gateway_provider: "asaas",
    payment_method_token: null,
    ended_external_ids: [],
    scheduled_plan_id: null,
    scheduled_change_at: null,
    scheduled_external_subscription_id: null,
    term_ends_at: null,
    deleted_at: null,
    created_at: "",
    updated_at: "",
    ...overrides,
  };
}

/** Repositório em memória para testar as regras sem Supabase. */
function makeRepo(state: {
  plans: Plan[];
  subscriptions: Subscription[];
  members?: number;
  pendingInvites?: number;
  usedCourtesyPlanIds?: string[];
}): BillingRepository {
  return {
    async countActiveMembers() {
      return state.members ?? 0;
    },
    async countPendingInvites() {
      return state.pendingInvites ?? 0;
    },
    async getPlanById(id) {
      return state.plans.find((p) => p.id === id) ?? null;
    },
    async getPlanByCode(code) {
      return state.plans.find((p) => p.code === code) ?? null;
    },
    async getActiveSubscription(companyId) {
      return (
        state.subscriptions.find((s) => s.company_id === companyId && !s.deleted_at) ?? null
      );
    },
    async findSubscriptionByExternalId(externalId) {
      return (
        state.subscriptions.find(
          (s) => s.external_subscription_id === externalId && !s.deleted_at,
        ) ?? null
      );
    },
    async findSubscriptionByEndedExternalId(externalId) {
      return state.subscriptions.find((s) => s.ended_external_ids.includes(externalId) && !s.deleted_at) ?? null;
    },
    async insertSubscription(data) {
      const row = makeSubscription({ ...data, id: `sub-${state.subscriptions.length + 1}` });
      state.subscriptions.push(row);
      return row;
    },
    async updateSubscription(id, data) {
      const row = state.subscriptions.find((s) => s.id === id);
      if (!row) throw new Error("not found");
      Object.assign(row, data);
      return row;
    },
    async activatePilot({ companyId, planId }) {
      const row = makeSubscription({
        id: `sub-${state.subscriptions.length + 1}`,
        company_id: companyId,
        plan_id: planId,
        external_subscription_id: null,
        external_customer_id: null,
        gateway_provider: null,
        contracted_price_cents: 0,
        current_period_end: null,
      });
      state.subscriptions.push(row);
      return row;
    },
    async endPilot({ companyId }) {
      const row = state.subscriptions.find((s) => s.company_id === companyId && !s.deleted_at);
      if (!row) throw new Error("pilot_not_found");
      Object.assign(row, { status: "canceled", current_period_end: new Date().toISOString(), renews: false, deleted_at: new Date().toISOString() });
      return { subscriptionId: row.id, planId: row.plan_id, removedEmails: [] };
    },
    async extendCourtesy({ companyId, days }) {
      const row = state.subscriptions.find((s) => s.company_id === companyId && !s.deleted_at && s.is_courtesy);
      if (!row) throw new Error("courtesy_not_found");
      row.current_period_end = new Date(Date.parse(row.current_period_end!) + days * 86_400_000).toISOString();
      return row;
    },
    async usedCourtesyPlanIds() {
      return state.usedCourtesyPlanIds ?? [];
    },
    async ownerHasSubscriptionHistory(companyId) {
      // No teste há uma empresa só, então por-dono e por-empresa coincidem; a
      // lógica real por-dono vive na função do banco (coberta no teste de RLS).
      return state.subscriptions.some((s) => s.company_id === companyId);
    },
  };
}

describe("applyPaymentEvent: reassinatura", () => {
  it("arquiva a assinatura cancelada e cria a nova com outro id externo", async () => {
    const canceled = makeSubscription({ status: "canceled", external_subscription_id: "ext-old" });
    const state = { plans: [makePlan({})], subscriptions: [canceled] };
    const service = createBillingService(makeRepo(state));

    await service.applyPaymentEvent({
      type: "subscription.activated",
      gateway: "asaas",
      externalSubscriptionId: "ext-new",
      externalCustomerId: "cus-1",
      companyId: "company-1",
      planId: "plan-1",
      currentPeriodStart: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
    });

    expect(canceled.deleted_at).not.toBeNull();
    const active = state.subscriptions.filter((s) => !s.deleted_at);
    expect(active).toHaveLength(1);
    expect(active[0]).toMatchObject({ external_subscription_id: "ext-new", status: "active" });
  });

  const activation = (externalSubscriptionId: string): NormalizedPaymentEvent => ({
    type: "subscription.activated",
    gateway: "asaas",
    externalSubscriptionId,
    externalCustomerId: "cus-1",
    companyId: "company-1",
    planId: "plan-1",
    currentPeriodStart: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
  });

  it("assinar outro plano durante o teste com cartão cancela a assinatura do teste no gateway", async () => {
    const trial = makeSubscription({ status: "trialing", external_subscription_id: "ext-trial" });
    const state = { plans: [makePlan({ term_payments: 1 })], subscriptions: [trial] };
    const canceled: string[] = [];
    const service = createBillingService(makeRepo(state));

    await service.applyPaymentEvent(activation("ext-new"), { cancelSubscription: async (id) => void canceled.push(id) });

    expect(canceled).toEqual(["ext-trial"]);
    expect(trial.deleted_at).not.toBeNull();
    const current = state.subscriptions.find((s) => !s.deleted_at);
    expect(current).toMatchObject({ external_subscription_id: "ext-new", ended_external_ids: ["ext-trial"] });
  });

  it("se o gateway falha ao cancelar o teste, nada é gravado (o webhook tenta de novo)", async () => {
    const trial = makeSubscription({ status: "trialing", external_subscription_id: "ext-trial" });
    const state = { plans: [makePlan({ term_payments: 1 })], subscriptions: [trial] };
    const service = createBillingService(makeRepo(state));

    await expect(
      service.applyPaymentEvent(activation("ext-new"), {
        cancelSubscription: async () => {
          throw new Error("gateway fora do ar");
        },
      }),
    ).rejects.toThrow();
    expect(trial.deleted_at).toBeNull();
    expect(state.subscriptions).toHaveLength(1);
  });

  it("assinatura anterior já cancelada não é cancelada de novo no gateway", async () => {
    const old = makeSubscription({ status: "canceled", external_subscription_id: "ext-old" });
    const state = { plans: [makePlan({ term_payments: 1 })], subscriptions: [old] };
    const canceled: string[] = [];
    const service = createBillingService(makeRepo(state));

    await service.applyPaymentEvent(activation("ext-new"), { cancelSubscription: async (id) => void canceled.push(id) });

    expect(canceled).toEqual([]);
  });
});

describe("canAccessFeature", () => {
  const proPlan = makePlan({
    id: "plan-pro",
    code: "pro",
    features: { api_access: true, max_members: 10, reports: false },
  });
  const freePlan = makePlan({
    id: "plan-free",
    code: DEFAULT_PLAN_CODE,
    features: { max_members: 2 },
  });

  it("libera feature booleana true do plano da assinatura ativa", async () => {
    const service = createBillingService(
      makeRepo({
        plans: [proPlan, freePlan],
        subscriptions: [makeSubscription({ plan_id: "plan-pro" })],
      }),
    );
    expect(await service.canAccessFeature("company-1", "api_access")).toBe(true);
  });

  it("nega feature booleana false e feature ausente", async () => {
    const service = createBillingService(
      makeRepo({
        plans: [proPlan, freePlan],
        subscriptions: [makeSubscription({ plan_id: "plan-pro" })],
      }),
    );
    expect(await service.canAccessFeature("company-1", "reports")).toBe(false);
    expect(await service.canAccessFeature("company-1", "sso")).toBe(false);
  });

  it("trata limite numérico como acessível quando > 0", async () => {
    const service = createBillingService(
      makeRepo({
        plans: [proPlan, freePlan],
        subscriptions: [makeSubscription({ plan_id: "plan-pro" })],
      }),
    );
    expect(await service.canAccessFeature("company-1", "max_members")).toBe(true);
    expect(await service.getFeatureLimit("company-1", "max_members")).toBe(10);
  });

  it("cai para o plano free quando não há assinatura", async () => {
    const service = createBillingService(
      makeRepo({ plans: [proPlan, freePlan], subscriptions: [] }),
    );
    expect(await service.canAccessFeature("company-1", "api_access")).toBe(false);
    expect(await service.getFeatureLimit("company-1", "max_members")).toBe(2);
  });

  it("cai para o plano free quando a assinatura está cancelada", async () => {
    const service = createBillingService(
      makeRepo({
        plans: [proPlan, freePlan],
        subscriptions: [makeSubscription({ plan_id: "plan-pro", status: "canceled" })],
      }),
    );
    expect(await service.canAccessFeature("company-1", "api_access")).toBe(false);
  });

  it("assinatura cancelada mantém o plano até o fim do período pago", async () => {
    const canceledUntil = (end: string | null) =>
      createBillingService(
        makeRepo({
          plans: [proPlan, freePlan],
          subscriptions: [
            makeSubscription({ plan_id: "plan-pro", status: "canceled", current_period_end: end }),
          ],
        }),
      ).canAccessFeature("company-1", "api_access");

    expect(await canceledUntil(new Date(Date.now() + 86_400_000).toISOString())).toBe(true);
    expect(await canceledUntil(new Date(Date.now() - 86_400_000).toISOString())).toBe(false);
    expect(await canceledUntil(null)).toBe(false);
  });

  it("mantém acesso em past_due (carência de cobrança)", async () => {
    const service = createBillingService(
      makeRepo({
        plans: [proPlan, freePlan],
        subscriptions: [makeSubscription({ plan_id: "plan-pro", status: "past_due" })],
      }),
    );
    expect(await service.canAccessFeature("company-1", "api_access")).toBe(true);
  });
});

describe("getSeatUsage / syncSeatsWithGateway (billing por seat)", () => {
  const threeSeatPlan = makePlan({
    id: "plan-3seats",
    code: "pro",
    features: { max_members: 3 },
    extra_seat_price_cents: 1990,
  });

  function makeGatewaySpy() {
    const calls: ExtraSeatsUpdate[] = [];
    return {
      calls,
      gateway: {
        name: "spy",
        supportsTrial: false,
        async createCheckout() {
          throw new Error("não usado");
        },
        async cancelSubscription() {},
        async getPortalUrl() {
          return null;
        },
        async handleWebhook() {
          throw new Error("não usado");
        },
        async syncExtraSeats(params: (typeof calls)[number]) {
          calls.push(params);
        },
        async changeSubscriptionValue() {
          throw new Error("não usado");
        },
        async setSubscriptionEndDate() {
          throw new Error("não usado");
        },
      },
    };
  }

  it("cenário do spec: plano de 3 seats, 4º membro chegando = 1 seat extra, sem bloqueio", async () => {
    // 3 membros ativos + 1 convite pendente (o 4º a caminho) = 4 seats usados
    const service = createBillingService(
      makeRepo({
        plans: [threeSeatPlan],
        subscriptions: [makeSubscription({ plan_id: "plan-3seats" })],
        members: 3,
        pendingInvites: 1,
      }),
    );
    const usage = await service.getSeatUsage("company-1");
    expect(usage).toEqual({
      included: 3,
      used: 4,
      extraSeats: 1,
      extraCostCents: 1990,
      canAddSeat: true,
    });
  });

  it("plano sem preço de extra bloqueia na última vaga, contando convites pendentes", async () => {
    const free = makePlan({
      id: "free",
      code: DEFAULT_PLAN_CODE,
      features: { max_members: 2 },
      extra_seat_price_cents: 0,
    });
    const usageWith = (members: number, pendingInvites: number) =>
      createBillingService(makeRepo({ plans: [free], subscriptions: [], members, pendingInvites })).getSeatUsage("company-1");

    expect((await usageWith(1, 0)).canAddSeat).toBe(true);
    expect((await usageWith(1, 1)).canAddSeat).toBe(false);
    expect((await usageWith(2, 0)).canAddSeat).toBe(false);
    expect((await usageWith(5, 0)).canAddSeat).toBe(false);
  });

  it("plano sem limite numérico nunca bloqueia", async () => {
    const service = createBillingService(
      makeRepo({
        plans: [makePlan({ id: "free", code: DEFAULT_PLAN_CODE, features: { max_members: null } })],
        subscriptions: [],
        members: 50,
      }),
    );
    expect((await service.getSeatUsage("company-1")).canAddSeat).toBe(true);
  });

  it("assinante mantém o preço contratado quando o plano é editado", async () => {
    const { gateway, calls } = makeGatewaySpy();
    const edited = { ...threeSeatPlan, price_cents: 99900, extra_seat_price_cents: 9990 };
    const service = createBillingService(
      makeRepo({
        plans: [edited],
        subscriptions: [
          makeSubscription({
            plan_id: "plan-3seats",
            contracted_price_cents: 14900,
            contracted_extra_seat_price_cents: 1990,
    renews: true,
          }),
        ],
        members: 5,
      }),
    );
    const usage = await service.syncSeatsWithGateway("company-1", gateway, null);
    expect(usage.extraCostCents).toBe(2 * 1990);
    expect(calls[0]).toMatchObject({ unitPriceCents: 1990, basePriceCents: 14900 });
  });

  it("preço de extra contratado zero bloqueia mesmo que o plano passe a vender extra", async () => {
    const service = createBillingService(
      makeRepo({
        plans: [threeSeatPlan],
        subscriptions: [
          makeSubscription({ plan_id: "plan-3seats", contracted_extra_seat_price_cents: 0 }),
        ],
        members: 3,
      }),
    );
    expect((await service.getSeatUsage("company-1")).canAddSeat).toBe(false);
  });

  it("dentro do limite: zero extras e custo zero", async () => {
    const service = createBillingService(
      makeRepo({
        plans: [threeSeatPlan],
        subscriptions: [makeSubscription({ plan_id: "plan-3seats" })],
        members: 2,
        pendingInvites: 1,
      }),
    );
    const usage = await service.getSeatUsage("company-1");
    expect(usage.extraSeats).toBe(0);
    expect(usage.extraCostCents).toBe(0);
  });

  it("plano sem max_members numérico = ilimitado, nunca gera extra", async () => {
    const unlimited = makePlan({ id: "plan-unl", code: "enterprise", features: {} });
    const service = createBillingService(
      makeRepo({
        plans: [unlimited],
        subscriptions: [makeSubscription({ plan_id: "plan-unl" })],
        members: 50,
      }),
    );
    const usage = await service.getSeatUsage("company-1");
    expect(usage.included).toBeNull();
    expect(usage.extraSeats).toBe(0);
  });

  it("sincroniza a quantidade de extras no gateway quando há assinatura ativa", async () => {
    const { gateway, calls } = makeGatewaySpy();
    const service = createBillingService(
      makeRepo({
        plans: [threeSeatPlan],
        subscriptions: [
          makeSubscription({ plan_id: "plan-3seats", external_subscription_id: "ext-sub" }),
        ],
        members: 5,
      }),
    );
    const usage = await service.syncSeatsWithGateway("company-1", gateway, "price_seat");
    expect(usage.extraSeats).toBe(2);
    expect(calls).toEqual([
      {
        externalSubscriptionId: "ext-sub",
        quantity: 2,
        unitPriceCents: 1990,
        basePriceCents: 9900,
        externalPriceId: "price_seat",
      },
    ]);
  });

  it("plano em ciclo: o gateway cobra por mês, então base e extra vão divididos pelas parcelas", async () => {
    const { gateway, calls } = makeGatewaySpy();
    const quarterly = makePlan({ id: "plan-q", billing_interval: "year", term_payments: 3, price_cents: 1500, extra_seat_price_cents: 300, features: { max_members: 3 } });
    await createBillingService(
      makeRepo({
        plans: [quarterly],
        subscriptions: [makeSubscription({ plan_id: "plan-q", contracted_price_cents: 1500, contracted_extra_seat_price_cents: 300, term_ends_at: "2027-04-10T00:00:00.000Z" })],
        members: 4,
      }),
    ).syncSeatsWithGateway("company-1", gateway, null);
    expect(calls[0]).toMatchObject({ quantity: 1, basePriceCents: 500, unitPriceCents: 100 });
  });

  it("com troca de plano já aplicada no gateway, o valor base é o do plano novo", async () => {
    const { gateway, calls } = makeGatewaySpy();
    const better = makePlan({ id: "plan-max", price_cents: 20000, extra_seat_price_cents: 2500, features: { max_members: 3 } });
    await createBillingService(
      makeRepo({
        plans: [threeSeatPlan, better],
        subscriptions: [makeSubscription({ plan_id: "plan-3seats", scheduled_plan_id: "plan-max", scheduled_change_at: "2027-01-01T00:00:00.000Z" })],
        members: 4,
      }),
    ).syncSeatsWithGateway("company-1", gateway, null);
    expect(calls[0]).toMatchObject({ basePriceCents: 20000, unitPriceCents: 2500 });
  });

  it("não altera cobrança no gateway durante o período pago de uma assinatura cancelada", async () => {
    const { gateway, calls } = makeGatewaySpy();
    await createBillingService(
      makeRepo({
        plans: [threeSeatPlan],
        subscriptions: [
          makeSubscription({
            plan_id: "plan-3seats",
            status: "canceled",
            current_period_end: new Date(Date.now() + 86_400_000).toISOString(),
          }),
        ],
        members: 5,
      }),
    ).syncSeatsWithGateway("company-1", gateway, "price_seat");
    expect(calls).toEqual([]);
  });

  it("não chama o gateway sem assinatura ativa (plano free) nem com assinatura cancelada", async () => {
    const { gateway, calls } = makeGatewaySpy();
    const freeState = { plans: [threeSeatPlan], subscriptions: [] as Subscription[], members: 5 };
    await createBillingService(makeRepo(freeState)).syncSeatsWithGateway(
      "company-1",
      gateway,
      "price_seat",
    );

    const canceledState = {
      plans: [threeSeatPlan],
      subscriptions: [makeSubscription({ plan_id: "plan-3seats", status: "canceled" as const })],
      members: 5,
    };
    await createBillingService(makeRepo(canceledState)).syncSeatsWithGateway(
      "company-1",
      gateway,
      "price_seat",
    );

    expect(calls).toHaveLength(0);
  });
});

describe("applyPaymentEvent", () => {
  function makeEvent(overrides: Partial<NormalizedPaymentEvent>): NormalizedPaymentEvent {
    return {
      type: "subscription.activated",
      gateway: "fake",
      externalSubscriptionId: "ext-new",
      externalCustomerId: "cus-new",
      companyId: "company-1",
      planId: "plan-pro",
      currentPeriodStart: "2026-07-01T00:00:00.000Z",
      currentPeriodEnd: "2026-08-01T00:00:00.000Z",
      cancelAtPeriodEnd: false,
      ...overrides,
    };
  }

  it("cria assinatura em subscription.activated quando não existe", async () => {
    const state = { plans: [] as Plan[], subscriptions: [] as Subscription[] };
    const service = createBillingService(makeRepo(state));
    await service.applyPaymentEvent(makeEvent({}));
    expect(state.subscriptions).toHaveLength(1);
    expect(state.subscriptions[0]).toMatchObject({
      company_id: "company-1",
      plan_id: "plan-pro",
      status: "active",
      external_subscription_id: "ext-new",
    });
  });

  it("é idempotente: evento repetido não duplica assinatura", async () => {
    const state = { plans: [] as Plan[], subscriptions: [] as Subscription[] };
    const service = createBillingService(makeRepo(state));
    await service.applyPaymentEvent(makeEvent({}));
    await service.applyPaymentEvent(makeEvent({}));
    expect(state.subscriptions).toHaveLength(1);
  });

  describe("compra parcelada, sem renovação", () => {
    const end = "2027-10-31T00:00:00.000Z";
    const activation = {
      type: "subscription.activated" as const,
      externalSubscriptionId: "ins_1",
      companyId: "company-1",
      planId: "plan-1",
      currentPeriodStart: "2026-10-31T00:00:00.000Z",
      currentPeriodEnd: end,
      nonRenewing: true,
      installmentPayment: true,
    };

    it("vale até o fim do período, mesmo com a situação ativa", () => {
      const subscription = makeSubscription({ renews: false, current_period_end: end });
      expect(hasPlanAccess(subscription, new Date("2027-10-30T00:00:00Z"))).toBe(true);
      expect(hasPlanAccess(subscription, new Date("2027-11-01T00:00:00Z"))).toBe(false);
      expect(hasPlanAccess(makeSubscription({ renews: false, current_period_end: null }))).toBe(false);
    });

    it("a primeira parcela cria a assinatura; as outras não mudam o período", async () => {
      const state = { plans: [makePlan({})], subscriptions: [] as Subscription[] };
      const service = createBillingService(makeRepo(state));
      await service.applyPaymentEvent(makeEvent(activation));
      expect(state.subscriptions[0]).toMatchObject({ renews: false, current_period_end: end, external_subscription_id: "ins_1" });
      await service.applyPaymentEvent(makeEvent({ ...activation, currentPeriodEnd: "2028-01-01T00:00:00.000Z" }));
      expect(state.subscriptions).toHaveLength(1);
      expect(state.subscriptions[0].current_period_end).toBe(end);
    });

    it("parcela paga depois do atraso reativa, mas não reabre o que foi estornado", async () => {
      const late = { plans: [makePlan({})], subscriptions: [makeSubscription({ renews: false, status: "past_due", external_subscription_id: "ins_1" })] };
      await createBillingService(makeRepo(late)).applyPaymentEvent(makeEvent(activation));
      expect(late.subscriptions[0].status).toBe("active");
      const refunded = { plans: [makePlan({})], subscriptions: [makeSubscription({ renews: false, status: "canceled", external_subscription_id: "ins_1" })] };
      await createBillingService(makeRepo(refunded)).applyPaymentEvent(makeEvent(activation));
      expect(refunded.subscriptions[0].status).toBe("canceled");
    });

    it("estorno integral encerra sem chamar o gateway; parcial não muda", async () => {
      const state = { plans: [makePlan({})], subscriptions: [makeSubscription({ renews: false, current_period_end: end, external_subscription_id: "ins_1" })] };
      const canceled: string[] = [];
      const gateway = { cancelSubscription: async (id: string) => void canceled.push(id) };
      const service = createBillingService(makeRepo(state));
      const refund = (refundedCents: number | null) =>
        makeEvent({ type: "payment.refunded", externalSubscriptionId: "ins_1", currentPeriodStart: null, refund: { externalPaymentId: "pay", refundedCents } });
      await service.applyPaymentEvent(refund(100), gateway);
      expect(state.subscriptions[0].status).toBe("active");
      await service.applyPaymentEvent(refund(null), gateway);
      expect(state.subscriptions[0].status).toBe("canceled");
      expect(canceled).toEqual([]);
      expect(hasPlanAccess(state.subscriptions[0], new Date(Date.now() + 1000))).toBe(false);
    });

    it("não tenta alterar valor no gateway", async () => {
      const calls: unknown[] = [];
      const gateway = { syncExtraSeats: async (update: unknown) => void calls.push(update) } as unknown as Parameters<ReturnType<typeof createBillingService>["syncSeatsWithGateway"]>[1];
      await createBillingService(
        makeRepo({ plans: [makePlan({})], subscriptions: [makeSubscription({ renews: false, current_period_end: end })], members: 5 }),
      ).syncSeatsWithGateway("company-1", gateway, null);
      expect(calls).toEqual([]);
    });
  });

  describe("estorno", () => {
    const periodStart = "2026-10-01T00:00:00.000Z";
    function setup(overrides: Partial<Subscription> = {}) {
      const state = {
        plans: [makePlan({})],
        subscriptions: [
          makeSubscription({
            current_period_start: periodStart,
            current_period_end: "2026-11-01T00:00:00.000Z",
            ...overrides,
          }),
        ],
      };
      const canceled: string[] = [];
      const gateway = {
        async cancelSubscription(id: string) {
          canceled.push(id);
        },
      };
      return { state, canceled, gateway, service: createBillingService(makeRepo(state)) };
    }
    const refund = (refundedCents: number | null, start: string | null = periodStart) =>
      makeEvent({
        type: "payment.refunded",
        externalSubscriptionId: "ext-1",
        currentPeriodStart: start,
        refund: { externalPaymentId: "pay-1", refundedCents },
      });

    it("integral do período atual encerra na hora e para as cobranças no gateway", async () => {
      const { state, canceled, gateway, service } = setup();
      const result = await service.applyPaymentEvent(refund(null), gateway);
      expect(canceled).toEqual(["ext-1"]);
      expect(state.subscriptions[0].status).toBe("canceled");
      expect(hasPlanAccess(state.subscriptions[0], new Date(Date.now() + 1000))).toBe(false);
      expect(result.endedSubscription?.id).toBe("sub-1");
    });

    it("parcial não muda a assinatura", async () => {
      const { state, canceled, gateway, service } = setup();
      expect(await service.applyPaymentEvent(refund(1000), gateway)).toEqual({});
      expect(canceled).toEqual([]);
      expect(state.subscriptions[0].status).toBe("active");
    });

    it("de cobrança antiga não derruba quem está em dia", async () => {
      const { state, canceled, gateway, service } = setup();
      await service.applyPaymentEvent(refund(null, "2026-08-01T00:00:00.000Z"), gateway);
      expect(canceled).toEqual([]);
      expect(state.subscriptions[0].status).toBe("active");
    });

    it("sem período conhecido não muda a assinatura", async () => {
      const { state, gateway, service } = setup();
      await service.applyPaymentEvent(refund(null, null), gateway);
      expect(state.subscriptions[0].status).toBe("active");
    });

    it("assinatura já cancelada perde o período restante, sem chamar o gateway de novo", async () => {
      const { state, canceled, gateway, service } = setup({ status: "canceled" });
      await service.applyPaymentEvent(refund(null), gateway);
      expect(canceled).toEqual([]);
      expect(hasPlanAccess(state.subscriptions[0], new Date(Date.now() + 1000))).toBe(false);
    });

    it("falha no gateway não grava o encerramento, para o webhook tentar de novo", async () => {
      const { state, service } = setup();
      await expect(
        service.applyPaymentEvent(refund(null), {
          async cancelSubscription() {
            throw new Error("gateway fora do ar");
          },
        }),
      ).rejects.toThrow("gateway fora do ar");
      expect(state.subscriptions[0].status).toBe("active");
    });
  });

  it("marca canceled em subscription.canceled", async () => {
    const state = {
      plans: [] as Plan[],
      subscriptions: [makeSubscription({ external_subscription_id: "ext-1" })],
    };
    const service = createBillingService(makeRepo(state));
    await service.applyPaymentEvent(
      makeEvent({ type: "subscription.canceled", externalSubscriptionId: "ext-1" }),
    );
    expect(state.subscriptions[0].status).toBe("canceled");
  });

  it("marca past_due em payment.failed", async () => {
    const state = {
      plans: [] as Plan[],
      subscriptions: [makeSubscription({ external_subscription_id: "ext-1" })],
    };
    const service = createBillingService(makeRepo(state));
    await service.applyPaymentEvent(
      makeEvent({ type: "payment.failed", externalSubscriptionId: "ext-1" }),
    );
    expect(state.subscriptions[0].status).toBe("past_due");
  });

  it("ignora ativação sem company_id/plan_id e eventos 'ignored' (não trava a fila do gateway)", async () => {
    const state = { plans: [] as Plan[], subscriptions: [] as Subscription[] };
    const service = createBillingService(makeRepo(state));
    // Não pode lançar: um erro aqui travaria a fila sequencial do Asaas.
    await service.applyPaymentEvent(makeEvent({ companyId: null }));
    await service.applyPaymentEvent(makeEvent({ type: "ignored" }));
    expect(state.subscriptions).toHaveLength(0);
  });
});

describe("teste grátis", () => {
  const NOW = new Date("2026-11-05T12:00:00Z");
  const plans = () => [makePlan({ id: "plan-pro", code: "pro" })];

  it("sem assinatura, a empresa não tem acesso e ainda pode testar", async () => {
    const billing = createBillingService(makeRepo({ plans: plans(), subscriptions: [] }));
    expect(await billing.getAccessState("company-1", NOW)).toEqual({ hasAccess: false, inCardlessTrial: false, trialEndsAt: null, trialAvailable: true, courtesyEndsOn: null });
  });

  it("teste sem cartão: 7 dias do plano completo, sem gateway e sem renovar", async () => {
    const state = { plans: plans(), subscriptions: [] as Subscription[] };
    const billing = createBillingService(makeRepo(state));
    const trial = await billing.startCardlessTrial("company-1", NOW);
    expect(trial).toMatchObject({
      plan_id: "plan-pro",
      status: "trialing",
      renews: false,
      external_subscription_id: null,
      current_period_end: "2026-11-12T12:00:00.000Z",
    });
    expect(isCardlessTrial(trial)).toBe(true);
    expect(await billing.getAccessState("company-1", NOW)).toMatchObject({ hasAccess: true, inCardlessTrial: true, trialEndsAt: "2026-11-12T12:00:00.000Z", trialAvailable: false, courtesyEndsOn: null });
    // Depois do sétimo dia, perde o acesso e não ganha outro teste.
    expect(await billing.getAccessState("company-1", new Date("2026-11-12T12:00:01Z"))).toMatchObject({ hasAccess: false, trialAvailable: false, courtesyEndsOn: null });
    await expect(billing.startCardlessTrial("company-1", NOW)).rejects.toMatchObject({ code: "conflict" });
  });

  it("quem já assinou, mesmo apagado no histórico, não ganha teste", async () => {
    const old = makeSubscription({ status: "canceled", deleted_at: "2026-01-01T00:00:00Z" });
    const billing = createBillingService(makeRepo({ plans: plans(), subscriptions: [old] }));
    await expect(billing.startCardlessTrial("company-1", NOW)).rejects.toMatchObject({ code: "conflict" });
  });

  it("teste com cartão entra como em teste e renova sozinho", async () => {
    const state = { plans: [makePlan({ id: "plan-1" })], subscriptions: [] as Subscription[] };
    const billing = createBillingService(makeRepo(state));
    await billing.applyPaymentEvent({
      type: "subscription.activated",
      gateway: "fake",
      externalSubscriptionId: "ext-trial",
      externalCustomerId: "cus",
      companyId: "company-1",
      planId: "plan-1",
      currentPeriodStart: NOW.toISOString(),
      currentPeriodEnd: "2026-11-12T12:00:00.000Z",
      cancelAtPeriodEnd: false,
      trialEndsAt: "2026-11-12T12:00:00.000Z",
    });
    expect(state.subscriptions[0]).toMatchObject({ status: "trialing", renews: true });
    expect(isCardlessTrial(state.subscriptions[0])).toBe(false);
  });
});

describe("plano em ciclo com fidelidade (simulação)", () => {
  const COMPANY = "company-1";
  // 3 parcelas de R$ 5,00 (total R$ 15,00) para o ciclo caber no teste.
  const cyclePlan = makePlan({ id: "plan-q", code: "tri", billing_interval: "year", term_payments: 3, price_cents: 1500 });
  const FIRST = "2027-01-10T00:00:00.000Z";
  const due = (n: number) => addMonths(FIRST, n - 1);

  function gatewaySpy() {
    const calls: string[] = [];
    return {
      calls,
      gateway: {
        async cancelSubscription(id: string) {
          calls.push(`cancel:${id}`);
        },
        async setSubscriptionEndDate(id: string, endDate: string | null) {
          calls.push(`end:${id}:${endDate}`);
        },
        async changeSubscriptionValue(id: string, valueCents: number, reference: string) {
          calls.push(`value:${id}:${valueCents}:${reference}`);
        },
      },
    };
  }

  /** Parcela n paga (como o adapter do Asaas monta: período de um mês a partir do vencimento). */
  function parcel(n: number, overrides: Partial<NormalizedPaymentEvent> = {}): NormalizedPaymentEvent {
    return {
      type: "subscription.activated",
      gateway: "asaas",
      externalSubscriptionId: "ext-ciclo",
      externalCustomerId: "cus-1",
      companyId: null,
      planId: null,
      currentPeriodStart: due(n),
      currentPeriodEnd: due(n + 1),
      cancelAtPeriodEnd: false,
      payment: { externalId: `pay-${n}`, grossAmountCents: 500 },
      ...overrides,
    };
  }

  /** Checkout concluído (cria a assinatura) e as parcelas pagas até `paid`. */
  async function subscribed(paid: number, trialEndsAt: string | null = null) {
    const state = { plans: [cyclePlan], subscriptions: [] as Subscription[] };
    const service = createBillingService(makeRepo(state));
    await service.applyPaymentEvent({
      type: "subscription.activated",
      gateway: "asaas",
      externalSubscriptionId: "ext-ciclo",
      externalCustomerId: "cus-1",
      companyId: COMPANY,
      planId: cyclePlan.id,
      currentPeriodStart: trialEndsAt ? "2027-01-03T00:00:00.000Z" : FIRST,
      currentPeriodEnd: trialEndsAt ?? FIRST,
      cancelAtPeriodEnd: false,
      trialEndsAt,
    });
    for (let n = 1; n <= paid; n++) await service.applyPaymentEvent(parcel(n));
    return { state, service, row: () => state.subscriptions.find((s) => !s.deleted_at)!, ...gatewaySpy() };
  }

  it("o ciclo começa na primeira cobrança e tem as parcelas do plano", async () => {
    const { row } = await subscribed(0);
    expect(row()).toMatchObject({ renews: true, term_ends_at: due(4), status: "active" });
  });

  it("com teste grátis, o ciclo começa no fim do teste", async () => {
    const { row } = await subscribed(0, "2027-01-10T00:00:00.000Z");
    expect(row()).toMatchObject({ status: "trialing", term_ends_at: due(4) });
  });

  it("cada parcela estende o acesso um mês; o ciclo só renova na parcela que começa no fim dele", async () => {
    const { service, row } = await subscribed(3);
    expect(row()).toMatchObject({ current_period_end: due(4), term_ends_at: due(4) });
    expect(remainingInstallments(row())).toBe(0);
    await service.applyPaymentEvent(parcel(4));
    expect(row()).toMatchObject({ current_period_end: due(5), term_ends_at: due(7) });
    // Repetido (RECEIVED depois do CONFIRMED) não renova de novo; aviso atrasado da parcela 3 não volta nada.
    await service.applyPaymentEvent(parcel(4));
    await service.applyPaymentEvent(parcel(3));
    expect(row()).toMatchObject({ current_period_end: due(5), term_ends_at: due(7) });
  });

  it("vencimento alguns dias antes do fim do ciclo (dia 31, ajuste do gateway) ainda abre o ciclo seguinte", async () => {
    const { service, row } = await subscribed(3);
    const early = new Date(Date.parse(due(4)) - 3 * 86400000).toISOString();
    await service.applyPaymentEvent(parcel(4, { currentPeriodStart: early, currentPeriodEnd: due(5) }));
    expect(row().term_ends_at).toBe(due(7));
  });

  it("parcelas que faltam e fidelidade: só no ciclo já cobrado e com parcela a vencer", async () => {
    const one = await subscribed(1);
    expect(remainingInstallments(one.row())).toBe(2);
    expect(hasCommitment(one.row())).toBe(true);
    expect(hasCommitment((await subscribed(3)).row())).toBe(false);
    expect(hasCommitment((await subscribed(0, "2027-01-10T00:00:00.000Z")).row())).toBe(false);
    expect(hasCommitment(makeSubscription({ current_period_end: due(2) }))).toBe(false); // mensal
  });

  it("cancelar no meio do ciclo desliga só a renovação: data final no gateway e acesso até o fim do ciclo", async () => {
    const { service, gateway, calls, row } = await subscribed(1);
    const result = await service.cancelSubscription(COMPANY, gateway);
    expect(result.keepsChargingUntil).toBe(due(4));
    // Data final entre a última parcela (10/03) e a primeira do ciclo seguinte (10/04).
    expect(calls).toEqual([`end:ext-ciclo:${chargesEndDate(due(4))}`]);
    expect(chargesEndDate(due(4))).toBe("2027-03-26");
    expect(row()).toMatchObject({ status: "active", renews: false, term_ends_at: due(4) });
    expect(isEndingAtTermEnd(row(), new Date("2027-02-01T00:00:00Z"))).toBe(true);
    await expect(service.cancelSubscription(COMPANY, gateway)).rejects.toThrow(/já está desligada/);

    // As parcelas restantes seguem e estendem o acesso até o fim do ciclo, sem renovar.
    await service.applyPaymentEvent(parcel(2));
    await service.applyPaymentEvent(parcel(3));
    expect(row()).toMatchObject({ current_period_end: due(4), term_ends_at: due(4), renews: false });
    expect(hasPlanAccess(row(), new Date("2027-04-09T00:00:00Z"))).toBe(true);
    expect(hasPlanAccess(row(), new Date("2027-04-11T00:00:00Z"))).toBe(false);
  });

  it("parcela em atraso durante a fidelidade: o acesso vai só até o período pago", async () => {
    const { service, gateway, row } = await subscribed(1);
    await service.cancelSubscription(COMPANY, gateway);
    await service.applyPaymentEvent(parcel(2, { type: "payment.failed", payment: undefined }));
    expect(row().status).toBe("past_due");
    expect(hasPlanAccess(row(), new Date("2027-02-11T00:00:00Z"))).toBe(false);
  });

  it("cancelar com o ciclo todo pago, ou no teste, para na hora", async () => {
    const paid = await subscribed(3);
    expect((await paid.service.cancelSubscription(COMPANY, paid.gateway)).keepsChargingUntil).toBeNull();
    expect(paid.calls).toEqual(["cancel:ext-ciclo"]);
    expect(paid.row()).toMatchObject({ status: "canceled" });
    expect(hasPlanAccess(paid.row(), new Date("2027-04-09T00:00:00Z"))).toBe(true);

    const trial = await subscribed(0, "2027-01-10T00:00:00.000Z");
    await trial.service.cancelSubscription(COMPANY, trial.gateway);
    expect(trial.calls).toEqual(["cancel:ext-ciclo"]);
    expect(trial.row().status).toBe("canceled");
  });

  it("religar a renovação tira a data final e o ciclo volta a renovar", async () => {
    const { service, gateway, calls, row } = await subscribed(1);
    await expect(service.resumeRenewal(COMPANY, gateway)).rejects.toThrow();
    await service.cancelSubscription(COMPANY, gateway);
    await service.resumeRenewal(COMPANY, gateway);
    expect(calls.at(-1)).toBe("end:ext-ciclo:null");
    expect(row().renews).toBe(true);
    for (const n of [2, 3, 4]) await service.applyPaymentEvent(parcel(n));
    expect(row().term_ends_at).toBe(due(7));
  });

  it("estorno integral da parcela atual encerra também na fidelidade, parando o gateway", async () => {
    const { service, gateway, calls, row } = await subscribed(2);
    await service.cancelSubscription(COMPANY, gateway);
    await service.applyPaymentEvent(
      { ...parcel(2), type: "payment.refunded", payment: undefined, refund: { externalPaymentId: "pay-2", refundedCents: null } },
      gateway,
    );
    expect(calls.at(-1)).toBe("cancel:ext-ciclo");
    expect(row().status).toBe("canceled");
  });

  it("evento de termo antigo (renovação do modelo anterior) não muda nada", async () => {
    const { service, row } = await subscribed(1);
    row().ended_external_ids = ["ext-termo-velho"];
    const result = await service.applyPaymentEvent({ ...parcel(2), externalSubscriptionId: "ext-termo-velho" });
    expect(result.ignored).toBe(true);
    expect(row().current_period_end).toBe(due(2));
  });
});

describe("troca de plano", () => {
  const COMPANY = "company-1";
  const monthly = makePlan({ id: "plan-m", price_cents: 10000 });
  const better = makePlan({ id: "plan-max", code: "max", price_cents: 20000 });
  const quarterly = makePlan({ id: "plan-q", code: "tri", price_cents: 24000, billing_interval: "year", term_payments: 3 });
  const worse = makePlan({ id: "plan-low", code: "low", price_cents: 5000 });
  const periodEnd = new Date(Date.now() + 10 * 86400000).toISOString();

  function setup(subOverrides: Partial<Subscription> = {}, currentPlan: Plan = monthly) {
    const state = {
      plans: [currentPlan, better, quarterly, worse],
      subscriptions: [
        makeSubscription({
          plan_id: currentPlan.id,
          contracted_price_cents: currentPlan.price_cents,
          current_period_end: periodEnd,
          ...subOverrides,
        }),
      ],
    };
    const calls: string[] = [];
    const gateway = {
      async cancelSubscription(id: string) {
        calls.push(`cancel:${id}`);
      },
      async setSubscriptionEndDate(id: string, endDate: string | null) {
        calls.push(`end:${id}:${endDate}`);
      },
      async changeSubscriptionValue(id: string, valueCents: number, reference: string) {
        calls.push(`value:${id}:${valueCents}:${reference}`);
      },
    };
    return { state, calls, gateway, service: createBillingService(makeRepo(state)) };
  }

  const paidFrom = (start: string, planId: string | null = null): NormalizedPaymentEvent => ({
    type: "subscription.activated",
    gateway: "asaas",
    externalSubscriptionId: "ext-1",
    externalCustomerId: "cus-1",
    companyId: null,
    planId,
    currentPeriodStart: start,
    currentPeriodEnd: addMonths(start, 1),
    cancelAtPeriodEnd: false,
    payment: { externalId: `pay-${start}`, grossAmountCents: 100 },
  });

  it("mensal: o valor muda já no gateway (mesma assinatura e cartão) e o plano só no fim do período", async () => {
    const { service, gateway, state, calls } = setup({ payment_method_token: null });
    await service.scheduleSwitch(COMPANY, better, gateway);
    expect(calls).toEqual([`value:ext-1:20000:${COMPANY}:plan-max`]);
    expect(state.subscriptions[0]).toMatchObject({ plan_id: "plan-m", scheduled_plan_id: "plan-max", scheduled_change_at: periodEnd, status: "active" });
  });

  it("a cobrança que começa na data da troca aplica o plano novo; antes dela, nada muda", async () => {
    const { service, gateway, state } = setup();
    await service.scheduleSwitch(COMPANY, better, gateway);
    // Aviso atrasado de uma cobrança anterior, já com a referência nova do gateway: o plano segue o atual.
    await service.applyPaymentEvent({ ...paidFrom(addMonths(periodEnd, -1), "plan-max"), currentPeriodEnd: periodEnd });
    expect(state.subscriptions[0]).toMatchObject({ plan_id: "plan-m", scheduled_plan_id: "plan-max" });
    await service.applyPaymentEvent(paidFrom(periodEnd, "plan-max"));
    expect(state.subscriptions[0]).toMatchObject({ plan_id: "plan-max", scheduled_plan_id: null, scheduled_change_at: null, term_ends_at: null });
  });

  it("mensal para ciclo: a parcela é o total dividido, e o ciclo começa na troca", async () => {
    const { service, gateway, calls, state } = setup();
    await service.scheduleSwitch(COMPANY, quarterly, gateway);
    expect(calls).toEqual([`value:ext-1:8000:${COMPANY}:plan-q`]);
    await service.applyPaymentEvent(paidFrom(periodEnd));
    expect(state.subscriptions[0]).toMatchObject({ plan_id: "plan-q", term_ends_at: addMonths(periodEnd, 3), renews: true });
  });

  it("plano de cortesia (público ou privado, com ou sem prazo) nunca entra na troca", async () => {
    const { service, gateway, calls, state } = setup();
    const courtesies = [
      makePlan({ id: "c-publica", code: "cortesia-14", price_cents: 0, is_public: true, courtesy_days: 14 }),
      makePlan({ id: "c-privada", code: "piloto", price_cents: 0, is_public: false, courtesy_days: null }),
    ];
    for (const courtesy of courtesies) {
      await expect(service.scheduleSwitch(COMPANY, courtesy, gateway)).rejects.toMatchObject({ code: "validation_error" });
    }
    expect(calls).toEqual([]);
    expect(state.subscriptions[0]).toMatchObject({ plan_id: "plan-m", scheduled_plan_id: null });
  });

  it("recusa plano pior ou igual, troca já agendada e assinatura sem renovação", async () => {
    const { service, gateway } = setup();
    await expect(service.scheduleSwitch(COMPANY, worse, gateway)).rejects.toThrow();
    await expect(service.scheduleSwitch(COMPANY, monthly, gateway)).rejects.toThrow();
    await service.scheduleSwitch(COMPANY, better, gateway);
    await expect(service.scheduleSwitch(COMPANY, quarterly, gateway)).rejects.toThrow(/agendada/);
    await expect(setup({ renews: false }).service.scheduleSwitch(COMPANY, better, gateway)).rejects.toThrow();
  });

  it("se o gateway falha, nada fica agendado", async () => {
    const { service, state } = setup();
    const gateway = {
      async changeSubscriptionValue() {
        throw new Error("fora do ar");
      },
    };
    await expect(service.scheduleSwitch(COMPANY, better, gateway)).rejects.toThrow();
    expect(state.subscriptions[0].scheduled_plan_id).toBeNull();
  });

  it("ciclo no meio: a troca vale no fim do ciclo; o valor só muda quando a última parcela é paga", async () => {
    const annual = makePlan({ id: "plan-y", code: "ano", price_cents: 12000, billing_interval: "year", term_payments: 3 });
    const start = new Date(Date.now() - 5 * 86400000).toISOString();
    const termEnd = addMonths(start, 3);
    const { service, state, calls, gateway } = setup({ current_period_start: start, current_period_end: addMonths(start, 1), term_ends_at: termEnd }, annual);
    await service.scheduleSwitch(COMPANY, better, gateway);
    expect(calls).toEqual([]);
    expect(state.subscriptions[0]).toMatchObject({ scheduled_plan_id: "plan-max", scheduled_change_at: termEnd });

    // Parcela 2: ainda não é a última.
    await service.applyPaymentEvent(paidFrom(addMonths(start, 1)));
    expect(await service.afterPayment(paidFrom(addMonths(start, 1)), gateway)).toBe(false);
    // Parcela 3 (a última): a cobrança seguinte já gerada passa para o valor do plano novo.
    await service.applyPaymentEvent(paidFrom(addMonths(start, 2)));
    expect(await service.afterPayment(paidFrom(addMonths(start, 2)), gateway)).toBe(true);
    expect(calls).toEqual([`value:ext-1:20000:${COMPANY}:plan-max`]);
    expect(state.subscriptions[0].plan_id).toBe("plan-y");
    // A cobrança do fim do ciclo aplica o plano novo, que é mensal: sem ciclo.
    await service.applyPaymentEvent(paidFrom(termEnd));
    expect(state.subscriptions[0]).toMatchObject({ plan_id: "plan-max", scheduled_plan_id: null, term_ends_at: null });
  });

  it("cancelar desfaz a troca agendada", async () => {
    const { service, gateway, state } = setup();
    await service.scheduleSwitch(COMPANY, better, gateway);
    await service.cancelSubscription(COMPANY, gateway);
    expect(state.subscriptions[0]).toMatchObject({ status: "canceled", scheduled_plan_id: null, scheduled_change_at: null });
  });

  it("troca do modelo antigo (assinatura nova já criada): o cancelamento da antiga é ignorado e cancelar para a nova", async () => {
    const { service, gateway, state, calls } = setup({ scheduled_plan_id: "plan-max", scheduled_change_at: periodEnd, scheduled_external_subscription_id: "ext-novo" });
    const result = await service.applyPaymentEvent({ type: "subscription.canceled", gateway: "asaas", externalSubscriptionId: "ext-1", externalCustomerId: "cus-1", companyId: COMPANY, planId: "plan-m", currentPeriodStart: null, currentPeriodEnd: null, cancelAtPeriodEnd: false });
    expect(result.ignored).toBe(true);
    expect(state.subscriptions[0].status).toBe("active");
    await service.cancelSubscription(COMPANY, gateway);
    expect(calls).toEqual(["cancel:ext-novo"]);
  });
});

describe("plano piloto (preço 0, privado, sem prazo)", () => {
  const PILOT_PLAN = makePlan({ id: "pilot", code: "piloto", name: "Piloto", price_cents: 0, is_public: false });
  const pilotSubscription = (overrides: Partial<Subscription> = {}) =>
    makeSubscription({ plan_id: "pilot", external_subscription_id: null, external_customer_id: null, gateway_provider: null, contracted_price_cents: 0, current_period_end: null, ...overrides });

  it("assinatura ativa, sem gateway e sem fim é piloto, e dá acesso para sempre", () => {
    const pilot = pilotSubscription();
    expect(isPilotSubscription(pilot)).toBe(true);
    expect(hasPlanAccess(pilot, new Date("2099-01-01T00:00:00Z"))).toBe(true);
  });

  it("assinatura paga ou com prazo não é piloto", () => {
    expect(isPilotSubscription(null)).toBe(false);
    expect(isPilotSubscription(makeSubscription({}))).toBe(false);
    expect(isPilotSubscription(pilotSubscription({ current_period_end: "2026-12-01T00:00:00Z" }))).toBe(false);
    expect(isPilotSubscription(pilotSubscription({ renews: false }))).toBe(false);
    expect(isPilotSubscription(pilotSubscription({ status: "trialing" }))).toBe(false);
  });

  it("depois de encerrada, a empresa fica sem acesso e cai na tela de assinar", async () => {
    const state = { plans: [PILOT_PLAN, makePlan({ id: "free", code: DEFAULT_PLAN_CODE, price_cents: 0 })], subscriptions: [pilotSubscription()] };
    const service = createBillingService(makeRepo(state));
    expect((await service.getAccessState("company-1")).hasAccess).toBe(true);

    await service.endPilot("company-1", "admin-1");

    const after = await service.getAccessState("company-1");
    expect(after.hasAccess).toBe(false);
    expect(await service.getEffectivePlan("company-1")).toMatchObject({ code: DEFAULT_PLAN_CODE });
  });

  it("só ativa plano privado, de preço 0, mensal, ativo e que não seja o padrão", async () => {
    const state = { plans: [PILOT_PLAN], subscriptions: [] as Subscription[] };
    const service = createBillingService(makeRepo(state));

    const subscription = await service.activatePilot("company-1", PILOT_PLAN, "user-1");
    expect(isPilotSubscription(subscription)).toBe(true);
    expect(subscription.contracted_price_cents).toBe(0);

    for (const plan of [
      null,
      makePlan({ price_cents: 9900, is_public: false }),
      makePlan({ price_cents: 0, is_public: true, code: "gratis" }),
      makePlan({ price_cents: 0, is_public: false, code: "free" }),
      makePlan({ price_cents: 0, is_public: false, code: "piloto", is_active: false }),
      makePlan({ price_cents: 0, is_public: false, code: "piloto", billing_interval: "year" }),
    ]) {
      await expect(service.activatePilot("company-1", plan, "user-1")).rejects.toMatchObject({ code: "not_found" });
    }
    expect(state.subscriptions).toHaveLength(1);
  });
});

describe("withValidReference", () => {
  const base: NormalizedPaymentEvent = {
    type: "subscription.activated", gateway: "asaas", externalSubscriptionId: "sub_1", externalCustomerId: "cus_1",
    companyId: "11111111-1111-4111-8111-111111111111", planId: "22222222-2222-4222-8222-222222222222",
    currentPeriodStart: null, currentPeriodEnd: null, cancelAtPeriodEnd: false,
  };

  it("mantém empresa e plano com ids válidos, e evento sem referência", () => {
    expect(withValidReference(base)).toBe(base);
    const semReferencia = { ...base, companyId: null, planId: null };
    expect(withValidReference(semReferencia)).toBe(semReferencia);
  });

  it("referência mal formada vira evento sem empresa, que a cobrança ignora sem erro", async () => {
    const event = withValidReference({ ...base, companyId: "company-teste", planId: "plan-anual" });
    expect(event).toMatchObject({ companyId: null, planId: null, externalSubscriptionId: "sub_1" });
    const service = createBillingService(makeRepo({ plans: [], subscriptions: [] }));
    await expect(service.applyPaymentEvent(event)).resolves.toEqual({ ignored: true });
  });
});


describe("cortesia com prazo", () => {
  // Último dia 23/12: o banco grava a meia-noite de Brasília seguinte (24/12 03:00 UTC).
  const end = "2026-12-24T03:00:00.000Z";
  const courtesy = () =>
    makeSubscription({
      is_courtesy: true,
      status: "active",
      renews: false,
      external_subscription_id: null,
      external_customer_id: null,
      gateway_provider: null,
      contracted_price_cents: 0,
      current_period_end: end,
    });

  it("reconhece a cortesia com prazo, e não a sem prazo nem a paga", () => {
    expect(isCourtesyWithDeadline(courtesy())).toBe(true);
    expect(isCourtesyWithDeadline(makeSubscription({ ...courtesy(), current_period_end: null, renews: true }))).toBe(false);
    expect(isCourtesyWithDeadline(makeSubscription({ status: "active", renews: false, current_period_end: end }))).toBe(false);
  });

  it("o último dia é o dia anterior à meia-noite gravada, em Brasília", () => {
    expect(courtesyLastDay(end)).toBe("2026-12-23");
  });

  it("dá acesso até o fim do último dia e pausa no dia seguinte", () => {
    expect(hasPlanAccess(courtesy(), new Date("2026-12-24T02:59:00.000Z"))).toBe(true); // 23/12 23:59 em Brasília
    expect(hasPlanAccess(courtesy(), new Date("2026-12-24T03:00:00.000Z"))).toBe(false);
  });

  it("conta os dias que faltam pelo calendário de Brasília", () => {
    expect(courtesyDaysLeft("2026-12-23", new Date("2026-12-21T12:00:00.000Z"))).toBe(2);
    expect(courtesyDaysLeft("2026-12-23", new Date("2026-12-23T23:00:00.000Z"))).toBe(0); // 20h em Brasília
  });

  it("informa o último dia no estado de acesso", async () => {
    const service = createBillingService(makeRepo({ plans: [], subscriptions: [courtesy()] }));
    const state = await service.getAccessState("company-1", new Date("2026-12-20T12:00:00.000Z"));
    expect(state.hasAccess).toBe(true);
    expect(state.courtesyEndsOn).toBe("2026-12-23");
  });

  it("não deixa cancelar: a cortesia termina sozinha", async () => {
    const service = createBillingService(makeRepo({ plans: [], subscriptions: [courtesy()] }));
    await expect(service.cancelSubscription("company-1", { cancelSubscription: async () => {}, setSubscriptionEndDate: async () => {} })).rejects.toThrow(/termina sozinha/);
  });

  it("prorroga de 1 a 90 dias", async () => {
    const service = createBillingService(makeRepo({ plans: [], subscriptions: [courtesy()] }));
    await expect(service.extendCourtesy("company-1", 0)).rejects.toThrow(/1 a 90/);
    const extended = await service.extendCourtesy("company-1", 7);
    expect(courtesyLastDay(extended.current_period_end!)).toBe("2026-12-30");
  });

  it("a cortesia já usada some da lista de planos sem cobrança; os pagos ficam", async () => {
    const service = createBillingService(makeRepo({ plans: [], subscriptions: [], usedCourtesyPlanIds: ["cortesia"] }));
    const plans = [
      { id: "cortesia", noCharge: true },
      { id: "outra-cortesia", noCharge: true },
      { id: "mensal", noCharge: false },
    ];
    expect((await service.courtesyPlansAvailable("company-1", plans)).map((plan) => plan.id)).toEqual(["outra-cortesia", "mensal"]);
  });
});
