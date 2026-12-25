import { z } from "zod";
import { PLAN_FEATURES } from "@/config/planFeatures";
import { PAYMENT_METHODS, DEFAULT_TRIAL_DAYS } from "@/config/paymentMethods";
import { DEFAULT_TERM_PAYMENTS } from "@/config/planFeatures";
import { parseMoneyToCents } from "@/lib/money";
import { HIGHLIGHT_MAX_LENGTH } from "@/lib/planHighlight";

/** Validação do formulário de planos: roda no navegador e de novo no servidor. */

const moneySchema = z.string().transform((value, context) => {
  const cents = parseMoneyToCents(value);
  if (cents === null) {
    context.addIssue({ code: "custom", message: "Informe um valor válido, como 149,90." });
    return z.NEVER;
  }
  return cents;
});

const planFieldsSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome do plano.").max(60, "Use até 60 caracteres."),
  priceCents: moneySchema,
  extraSeatPriceCents: moneySchema,
  customText: z
    .string()
    .trim()
    .max(2000, "Use até 2000 caracteres no texto livre.")
    .transform((value) => value || null),
  highlightLabel: z
    .string()
    .trim()
    .max(HIGHLIGHT_MAX_LENGTH, `Use até ${HIGHLIGHT_MAX_LENGTH} caracteres no selo.`)
    .transform((value) => value || null),
  highlightUntil: z.union([z.iso.date({ error: "Informe uma data válida para o selo." }), z.literal("")]).transform((value) => value || null),
  saleStartsOn: z.union([z.iso.date({ error: "Informe uma data válida para o início da venda." }), z.literal("")]).transform((value) => value || null),
  saleEndsOn: z.union([z.iso.date({ error: "Informe uma data válida para o fim da venda." }), z.literal("")]).transform((value) => value || null),
});

export const planCodeSchema = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9_]{1,29}$/, "Use de 2 a 30 letras minúsculas, números ou _, começando por letra.");

export type PlanFeatureValues = Record<string, number | boolean | null>;

/** Lê os campos feature:<chave> do formulário. Só chaves da lista fechada entram. */
export function parsePlanFeatures(formData: FormData): PlanFeatureValues {
  const features: PlanFeatureValues = {};
  for (const feature of PLAN_FEATURES) {
    const raw = formData.get(`feature:${feature.key}`);
    if (feature.type === "flag") {
      features[feature.key] = raw === "on";
      continue;
    }
    const text = typeof raw === "string" ? raw.trim() : "";
    if (text === "") {
      features[feature.key] = null;
      continue;
    }
    if (!/^\d{1,9}$/.test(text)) {
      throw new z.ZodError([
        { code: "custom", path: [feature.key], message: `${feature.label}: use um número inteiro ou deixe vazio para ilimitado.` },
      ]);
    }
    features[feature.key] = Number(text);
  }
  return features;
}

export interface PlanFormValues {
  name: string;
  priceCents: number;
  extraSeatPriceCents: number;
  features: PlanFeatureValues;
  customText: string | null;
  highlightLabel: string | null;
  highlightUntil: string | null;
  saleStartsOn: string | null;
  saleEndsOn: string | null;
  paymentMethods: string[];
  trialDays: number;
  courtesyDays: number | null;
  isPublic: boolean;
  billingInterval: "month" | "year";
  termPayments: number;
}

/** Só o formulário de criação tem o campo; sem ele (edição) vale mensal e o serviço usa o tipo do plano. */
function parseBillingInterval(formData: FormData): "month" | "year" {
  return formData.get("billingInterval") === "year" ? "year" : "month";
}

/** Parcelas do ciclo: só importam no anual. Vazio vira 12; inteiro de 1 a 12. */
function parseTermPayments(formData: FormData, interval: "month" | "year"): number {
  if (interval !== "year") return DEFAULT_TERM_PAYMENTS;
  const raw = formData.get("termPayments");
  const text = typeof raw === "string" ? raw.trim() : "";
  if (text === "") return DEFAULT_TERM_PAYMENTS;
  if (!/^\d{1,2}$/.test(text) || Number(text) < 1 || Number(text) > 12) {
    throw new z.ZodError([{ code: "custom", path: ["termPayments"], message: "Parcelas do ciclo: use um número de 1 a 12." }]);
  }
  return Number(text);
}

/** Dias de teste: vazio vira o padrão; inteiro de 0 a 90. */
function parseTrialDays(formData: FormData): number {
  const raw = formData.get("trialDays");
  const text = typeof raw === "string" ? raw.trim() : "";
  if (text === "") return DEFAULT_TRIAL_DAYS;
  if (!/^\d{1,2}$/.test(text) || Number(text) > 90) {
    throw new z.ZodError([{ code: "custom", path: ["trialDays"], message: `Dias de teste: use um número de 0 a 90, ou deixe vazio para ${DEFAULT_TRIAL_DAYS}.` }]);
  }
  return Number(text);
}

/** Dias de cortesia (só no plano sem cobrança): vazio = sem prazo; inteiro de 1 a 365. */
function parseCourtesyDays(formData: FormData): number | null {
  const raw = formData.get("courtesyDays");
  const text = typeof raw === "string" ? raw.trim() : "";
  if (text === "") return null;
  if (!/^\d{1,3}$/.test(text) || Number(text) < 1 || Number(text) > 365) {
    throw new z.ZodError([{ code: "custom", path: ["courtesyDays"], message: "Dias de cortesia: use um número de 1 a 365, ou deixe vazio para não ter prazo." }]);
  }
  return Number(text);
}

export function parsePlanForm(formData: FormData): PlanFormValues {
  const fields = planFieldsSchema.parse({
    name: formData.get("name"),
    priceCents: formData.get("price"),
    extraSeatPriceCents: formData.get("extraSeatPrice"),
    customText: formData.get("customText") ?? "",
    highlightLabel: formData.get("highlightLabel") ?? "",
    highlightUntil: formData.get("highlightUntil") ?? "",
    saleStartsOn: formData.get("saleStartsOn") ?? "",
    saleEndsOn: formData.get("saleEndsOn") ?? "",
  });
  const paymentMethods = PAYMENT_METHODS.filter((method) => formData.get(`method:${method.key}`) === "on").map((method) => method.key);
  if (paymentMethods.length === 0) {
    throw new z.ZodError([{ code: "custom", path: ["paymentMethods"], message: "Escolha ao menos um meio de pagamento." }]);
  }
  const billingInterval = parseBillingInterval(formData);
  return {
    ...fields,
    features: parsePlanFeatures(formData),
    paymentMethods,
    trialDays: parseTrialDays(formData),
    courtesyDays: parseCourtesyDays(formData),
    isPublic: formData.get("isPrivate") !== "on",
    billingInterval,
    termPayments: parseTermPayments(formData, billingInterval),
  };
}

/** Primeira mensagem de um erro de validação, para mostrar no formulário. */
export function firstValidationMessage(error: unknown): string | null {
  return error instanceof z.ZodError ? (error.issues[0]?.message ?? "Dados inválidos.") : null;
}
