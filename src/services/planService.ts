import { PLAN_FEATURES } from "@/config/planFeatures";
import { formatCents } from "@/lib/money";
import { todayInTimezone } from "@/lib/dates";
import { PAYMENT_METHOD_KEYS } from "@/config/paymentMethods";
import { AppError } from "@/lib/errors";
import type { Plan, PlanAccessEntry, PlanAuditEntry, PlanUsage } from "@/types/database";
import { DEFAULT_PLAN_CODE, TRIAL_PLAN_CODE } from "./billingService";

/**
 * Regras do catálogo de planos, operado pelo super_admin em /admin/planos. Quem chama já
 * revalidou o papel no servidor. A escrita e o histórico acontecem juntos, no repositório.
 */

export interface PlanInput {
  name: string;
  priceCents: number;
  extraSeatPriceCents: number;
  features: Record<string, number | boolean | null>;
  customText: string | null;
  /** Selo de destaque e o último dia dele (null = sem prazo). */
  highlightLabel: string | null;
  highlightUntil: string | null;
  /** Período de venda: fora dele o plano some da oferta para novas assinaturas. */
  saleStartsOn: string | null;
  saleEndsOn: string | null;
  paymentMethods: string[];
  trialDays: number;
  /** Só no plano sem cobrança: dias de cortesia (1 a 365). null ou ausente = sem prazo. */
  courtesyDays?: number | null;
  /** false = plano privado, visível só para os e-mails liberados. */
  isPublic: boolean;
  /** Mensal ou anual. Definido na criação; na edição vale o do plano. */
  billingInterval: "month" | "year";
  /** Parcelas do ciclo do anual (1 a 12). Definido na criação; na edição vale o do plano. */
  termPayments: number;
}

/** O selo vale pelo calendário de Brasília (plataforma). */
export const PLAN_TIMEZONE = "America/Sao_Paulo";

/** Menor valor de uma cobrança no cartão do Asaas. */
export const MIN_INSTALLMENT_CENTS = 500;

/** Limite de e-mails por pedido: evita colar uma lista enorme sem querer. */
export const MAX_ACCESS_EMAILS_PER_REQUEST = 200;
const EMAIL_PATTERN = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

/**
 * Lê e-mails de um texto livre (separados por espaço, vírgula, ponto e vírgula ou quebra de linha),
 * em minúsculas e sem repetição. Qualquer item que não seja e-mail recusa o pedido inteiro, para o
 * super admin corrigir em vez de liberar só parte da lista sem perceber.
 */
export function parseAccessEmails(raw: string): string[] {
  const emails = [...new Set(raw.split(/[\s,;]+/).map((item) => item.trim().toLowerCase()).filter(Boolean))];
  if (emails.length === 0) throw new AppError("validation_error", "Informe ao menos um e-mail");
  if (emails.length > MAX_ACCESS_EMAILS_PER_REQUEST) {
    throw new AppError("validation_error", `Use até ${MAX_ACCESS_EMAILS_PER_REQUEST} e-mails por vez`);
  }
  const invalid = emails.find((email) => email.length > 254 || !EMAIL_PATTERN.test(email));
  if (invalid) throw new AppError("validation_error", `E-mail inválido: ${invalid}`);
  return emails;
}

export interface PlanRepository {
  list(): Promise<Plan[]>;
  getById(id: string): Promise<Plan | null>;
  getByCode(code: string): Promise<Plan | null>;
  save(params: { planId: string | null; code: string; input: PlanInput; actorId: string }): Promise<Plan>;
  setActive(params: { planId: string; isActive: boolean; actorId: string }): Promise<Plan>;
  listAudit(limit: number): Promise<PlanAuditEntry[]>;
  listUsage(): Promise<PlanUsage[]>;
  /** Exclui (lógico) e registra no histórico. O banco reconfere o uso e recusa se alguém usa o plano. */
  remove(params: { planId: string; actorId: string }): Promise<Plan>;
  listAccess(): Promise<PlanAccessEntry[]>;
  /** Libera ou remove e-mails e devolve só os que de fato mudaram. */
  setAccess(params: { planId: string; emails: string[]; grant: boolean; actorId: string }): Promise<string[]>;
}

function assertKnownFeatures(features: PlanInput["features"]): void {
  const known = new Map(PLAN_FEATURES.map((feature) => [feature.key, feature.type]));
  for (const [key, value] of Object.entries(features)) {
    const type = known.get(key);
    const valid =
      type === "flag"
        ? typeof value === "boolean"
        : type === "limit" && (value === null || (Number.isInteger(value) && Number(value) >= 0));
    if (!valid) throw new AppError("validation_error", "Limite ou recurso inválido no plano");
  }
  if (PLAN_FEATURES.some((feature) => !(feature.key in features))) {
    throw new AppError("validation_error", "Preencha todos os limites e recursos do plano");
  }
}

/** Planos de que o sistema depende e que, por isso, nunca se excluem. */
const SYSTEM_PLANS: Record<string, string> = {
  [DEFAULT_PLAN_CODE]: "plano padrão de quem não tem assinatura",
  [TRIAL_PLAN_CODE]: "plano do teste grátis sem cartão",
};

export function isSystemPlan(code: string): boolean {
  return code in SYSTEM_PLANS;
}

/**
 * Por que o plano não pode ser excluído agora, ou null se pode. Plano do sistema nunca; plano em uso
 * (empresa assinando, vínculo de vendedor ou regra de comissão) também não: desative-o, que ele sai da
 * oferta e quem já assina continua nele.
 */
export function describeDeletionBlock(code: string, usage: PlanUsage | undefined): string | null {
  const system = SYSTEM_PLANS[code];
  if (system) return `O sistema depende deste plano (${system}). Edite ou desative em vez de excluir.`;
  const subscribers = usage?.subscribers ?? 0;
  if (subscribers > 0) {
    const who = subscribers === 1 ? "1 empresa" : `${subscribers} empresas`;
    return `Em uso por ${who}. Só dá para excluir quando ninguém usa o plano; desative-o para tirá-lo da oferta.`;
  }
  if ((usage?.reseller_links ?? 0) > 0 || (usage?.commission_rules ?? 0) > 0) {
    return "Há vínculos ou regras de comissão de vendedores neste plano. Remova-os antes de excluir.";
  }
  return null;
}

export function createPlanService(repo: PlanRepository) {
  function validate(code: string, input: PlanInput): void {
    assertKnownFeatures(input.features);
    // O plano padrão vale para quem não tem assinatura, então não há como cobrá-lo.
    if (code === DEFAULT_PLAN_CODE && (input.priceCents !== 0 || input.extraSeatPriceCents !== 0)) {
      throw new AppError("validation_error", "O plano padrão, sem assinatura, precisa ser gratuito");
    }
    if (input.paymentMethods.length === 0) {
      throw new AppError("validation_error", "Escolha ao menos um meio de pagamento para o plano");
    }
    if (!input.paymentMethods.every((method) => PAYMENT_METHOD_KEYS.includes(method as never))) {
      throw new AppError("validation_error", "Meio de pagamento inválido no plano");
    }
    if (code === DEFAULT_PLAN_CODE && !input.isPublic) {
      throw new AppError("validation_error", "O plano padrão, sem assinatura, não pode ser privado");
    }
    // Preço 0 fora do plano padrão é a cortesia: mensal e sem membro extra. Aberta a todos, só com prazo
    // (dias de cortesia): um plano de graça e sem fim aberto a todos acabaria com a oferta.
    if (code !== DEFAULT_PLAN_CODE && input.priceCents === 0) {
      if (input.isPublic && input.courtesyDays == null) {
        throw new AppError(
          "validation_error",
          "Plano de preço zero aberto a todos precisa de dias de cortesia. Sem prazo, só privado: libere por e-mail quem pode usar",
        );
      }
      if (input.billingInterval !== "month") {
        throw new AppError("validation_error", "Plano de preço zero precisa ser mensal");
      }
      if (input.extraSeatPriceCents !== 0) {
        throw new AppError("validation_error", "Plano de preço zero não vende membro extra: deixe o valor em 0");
      }
    }
    if (input.billingInterval !== "month" && input.billingInterval !== "year") {
      throw new AppError("validation_error", "Escolha a cobrança do plano: mensal ou anual");
    }
    if (!Number.isInteger(input.termPayments) || input.termPayments < 1 || input.termPayments > 12) {
      throw new AppError("validation_error", "Parcelas do ciclo: use um número de 1 a 12");
    }
    if (code === DEFAULT_PLAN_CODE && input.billingInterval !== "month") {
      throw new AppError("validation_error", "O plano padrão, sem assinatura, precisa ser mensal");
    }
    if (input.billingInterval === "year") {
      if (input.extraSeatPriceCents !== 0) {
        throw new AppError("validation_error", "O plano anual não vende membro extra: deixe o valor em 0");
      }
      if (input.priceCents > 0 && Math.round(input.priceCents / input.termPayments) < MIN_INSTALLMENT_CENTS) {
        throw new AppError(
          "validation_error",
          `Cada parcela precisa ter pelo menos ${formatCents(MIN_INSTALLMENT_CENTS)} (mínimo do Asaas). Aumente o preço ou reduza as parcelas`,
        );
      }
    }
    if (!Number.isInteger(input.trialDays) || input.trialDays < 0 || input.trialDays > 90) {
      throw new AppError("validation_error", "Dias de teste: use um número de 0 a 90");
    }
    if (input.courtesyDays != null) {
      if (!Number.isInteger(input.courtesyDays) || input.courtesyDays < 1 || input.courtesyDays > 365) {
        throw new AppError("validation_error", "Dias de cortesia: use um número de 1 a 365, ou deixe vazio para não ter prazo");
      }
      if (input.priceCents > 0) {
        throw new AppError("validation_error", "Dias de cortesia só valem no plano sem cobrança (preço 0). Deixe o campo vazio");
      }
    }
    const today = todayInTimezone(PLAN_TIMEZONE);
    // Selo com data que já passou nem chegaria a aparecer.
    if (input.highlightLabel && input.highlightUntil && input.highlightUntil < today) {
      throw new AppError("validation_error", "A data do selo já passou: escolha hoje ou um dia à frente, ou deixe vazia");
    }
    if (input.saleStartsOn && input.saleEndsOn && input.saleEndsOn < input.saleStartsOn) {
      throw new AppError("validation_error", "O fim da venda precisa ser no mesmo dia ou depois do início");
    }
    // Para tirar o plano do ar agora, existe "Desativar"; um fim já passado é engano de data.
    if (input.saleEndsOn && input.saleEndsOn < today) {
      throw new AppError("validation_error", "O fim da venda já passou: escolha hoje ou um dia à frente. Para tirar o plano do ar agora, use Desativar");
    }
  }

  return {
    list: () => repo.list(),
    /** Plano ativo, público ou não. Uso interno do painel (ex.: dar um plano ao criar uma empresa). */
    listActive: async () => (await repo.list()).filter((plan) => plan.is_active),
    /** Só o que qualquer visitante pode ver: plano desativado ou privado some da oferta. */
    // Oferta pública: a cortesia (preço 0) não entra, ela só aparece na tela de assinar para quem pode usá-la.
    listPublicActive: async () => (await repo.list()).filter((plan) => plan.is_active && plan.is_public && (plan.price_cents > 0 || plan.code === DEFAULT_PLAN_CODE)),
    listAccess: () => repo.listAccess(),
    listAudit: (limit = 30) => repo.listAudit(limit),
    listUsage: () => repo.listUsage(),

    async create(code: string, input: PlanInput, actorId: string): Promise<Plan> {
      validate(code, input);
      if (await repo.getByCode(code)) {
        throw new AppError("conflict", "Já existe um plano com esse código");
      }
      return repo.save({ planId: null, code, input, actorId });
    },

    /** O code não entra aqui: ele não muda depois de criado. */
    async update(planId: string, input: PlanInput, actorId: string): Promise<Plan> {
      const plan = await repo.getById(planId);
      if (!plan) throw new AppError("not_found", "Plano não encontrado");
      // Código, tipo de cobrança e parcelas não mudam depois de criados: valem os do plano, não os do formulário.
      const effective: PlanInput = { ...input, billingInterval: plan.billing_interval, termPayments: plan.term_payments };
      validate(plan.code, effective);
      return repo.save({ planId, code: plan.code, input: effective, actorId });
    },

    /** Libera e-mails para ver um plano privado. Devolve os que foram adicionados agora. */
    async grantAccess(planId: string, rawEmails: string, actorId: string): Promise<string[]> {
      const emails = parseAccessEmails(rawEmails);
      const plan = await repo.getById(planId);
      if (!plan) throw new AppError("not_found", "Plano não encontrado");
      if (plan.is_public) {
        throw new AppError("validation_error", "Só plano privado tem lista de e-mails. Marque o plano como privado primeiro");
      }
      return repo.setAccess({ planId, emails, grant: true, actorId });
    },

    /** Tira o e-mail da lista. Quem já assina o plano continua nele. */
    async revokeAccess(planId: string, rawEmail: string, actorId: string): Promise<string[]> {
      const emails = parseAccessEmails(rawEmail);
      const plan = await repo.getById(planId);
      if (!plan) throw new AppError("not_found", "Plano não encontrado");
      return repo.setAccess({ planId, emails, grant: false, actorId });
    },

    /** Exclui um plano que ninguém usa. O histórico de alterações guarda quem excluiu e o que havia. */
    async remove(planId: string, actorId: string): Promise<Plan> {
      const plan = await repo.getById(planId);
      if (!plan) throw new AppError("not_found", "Plano não encontrado");
      const usage = (await repo.listUsage()).find((entry) => entry.plan_id === planId);
      const block = describeDeletionBlock(plan.code, usage);
      if (block) throw new AppError(isSystemPlan(plan.code) ? "validation_error" : "conflict", block);
      return repo.remove({ planId, actorId });
    },

    /** Desativar tira o plano da oferta; quem já assina continua nele. */
    async setActive(planId: string, isActive: boolean, actorId: string): Promise<Plan> {
      const plan = await repo.getById(planId);
      if (!plan) throw new AppError("not_found", "Plano não encontrado");
      if (!isActive && plan.code === DEFAULT_PLAN_CODE) {
        throw new AppError("validation_error", "O plano padrão não pode ser desativado");
      }
      return repo.setActive({ planId, isActive, actorId });
    },
  };
}

export type PlanService = ReturnType<typeof createPlanService>;
