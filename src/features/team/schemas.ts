import { z } from "zod";
import { parseMoneyToCents } from "@/lib/money";
import { formatDocument, formatPhone, isValidPhone } from "@/lib/masks";
import { DEFAULT_MONTHLY_HOURS, hourlyCostFromMonthly } from "@/lib/monthlyPay";

/** Validação da equipe: roda no navegador e de novo no servidor. */

const optionalText = (max: number) =>
  z.string().trim().max(max, `Use até ${max} caracteres.`).transform((value) => value || null);

const money = z.string().transform((value, context) => {
  const cents = parseMoneyToCents(value === "" ? "0" : value);
  if (cents === null) {
    context.addIssue({ code: "custom", message: "Informe um valor válido, como 35,00." });
    return z.NEVER;
  }
  return cents;
});

export const CONTRACT_LABEL = { clt: "CLT", pj: "PJ", freelancer: "Autônomo" } as const;

/** Número inteiro opcional dentro de uma faixa: vazio vira null. */
const optionalInteger = (min: number, max: number, message: string) =>
  z.string().trim().transform((value, context) => {
    if (value === "") return null;
    const number = Number(value);
    if (!Number.isInteger(number) || number < min || number > max) {
      context.addIssue({ code: "custom", message });
      return z.NEVER;
    }
    return number;
  });

const employeeFields = z.object({
  name: z.string().trim().min(2, "Informe o nome.").max(160, "Use até 160 caracteres."),
  jobTitle: optionalText(120),
  active: z.boolean(),
  userId: z.union([z.uuid(), z.literal("")]).transform((value) => value || null),
  phone: optionalText(30)
    .refine((value) => value === null || isValidPhone(value), "Informe o telefone com DDD.")
    .transform((value) => (value ? formatPhone(value) : null)),
  contractType: z.enum(["clt", "pj", "freelancer"], { error: "Escolha o contrato." }),
  hourlyCostCents: money,
  hourlyPayCents: money,
  legalName: optionalText(160),
  taxId: z
    .string()
    .trim()
    .refine((value) => {
      const digits = value.replace(/\D/g, "");
      return value === "" || digits.length === 11 || digits.length === 14;
    }, "Informe um CPF com 11 dígitos ou um CNPJ com 14.")
    .transform((value) => (value ? formatDocument(value) : null)),
  pixKey: optionalText(140),
  /** Só PJ e autônomo escolhem: por hora (fechamento das horas) ou valor fixo por mês. CLT recebe por mês. */
  payMode: z.enum(["hourly", "monthly"]),
  monthlyPayCents: money,
  chargesPercent: z.string().trim().transform((value, context) => {
    if (value === "") return null;
    const number = Number(value.replace(",", "."));
    if (!Number.isFinite(number) || number < 0 || number > 200) {
      context.addIssue({ code: "custom", message: "Informe os encargos entre 0 e 200%." });
      return z.NEVER;
    }
    return Math.round(number * 100) / 100;
  }),
  monthlyHours: optionalInteger(1, 744, "Informe as horas por mês, de 1 a 744."),
  payDay: optionalInteger(1, 28, "Informe o dia do pagamento, de 1 a 28."),
  linkTemplateId: z.union([z.uuid(), z.literal("")]).transform((value) => value || null),
  /** Como a recorrência do pagamento mensal é paga: débito automático ou marcar quando pagar. */
  autoPay: z.boolean(),
});

/**
 * Quem recebe por mês: CLT com salário informado, ou PJ e autônomo com "valor fixo por mês". Nesse caso,
 * o valor pago por hora some (o fechamento das horas pagaria em dobro) e o custo por hora é calculado.
 */
export const employeeSchema = employeeFields
  .superRefine((input, context) => {
    const monthly = input.contractType === "clt" || input.payMode === "monthly";
    if (input.contractType !== "clt" && input.payMode === "monthly" && input.monthlyPayCents <= 0) {
      context.addIssue({ code: "custom", path: ["monthlyPayCents"], message: "Informe o valor pago por mês." });
    }
    if (monthly && input.monthlyPayCents > 0 && input.payDay === null) {
      context.addIssue({ code: "custom", path: ["payDay"], message: "Informe o dia do pagamento, de 1 a 28." });
    }
  })
  .transform(({ payMode, ...input }) => {
    const monthly = (input.contractType === "clt" || payMode === "monthly") && input.monthlyPayCents > 0;
    return {
      ...input,
      monthlyPayCents: monthly ? input.monthlyPayCents : null,
      chargesPercent: monthly ? input.chargesPercent : null,
      monthlyHours: monthly ? (input.monthlyHours ?? DEFAULT_MONTHLY_HOURS) : null,
      payDay: monthly ? input.payDay : null,
      hourlyPayCents: monthly ? 0 : input.hourlyPayCents,
      hourlyCostCents: monthly
        ? hourlyCostFromMonthly(input.monthlyPayCents, input.chargesPercent, input.monthlyHours ?? DEFAULT_MONTHLY_HOURS)
        : input.hourlyCostCents,
      linkTemplateId: monthly ? input.linkTemplateId : null,
      autoPay: monthly ? input.autoPay : false,
    };
  });

export type EmployeeInput = z.output<typeof employeeSchema>;

export function parseEmployeeForm(formData: FormData): EmployeeInput {
  const text = (key: string) => {
    const value = formData.get(key);
    return typeof value === "string" ? value : "";
  };
  return employeeSchema.parse({
    name: text("name"),
    jobTitle: text("jobTitle"),
    active: formData.get("active") === "on",
    userId: text("userId"),
    phone: text("phone"),
    contractType: text("contractType"),
    hourlyCostCents: text("hourlyCost"),
    hourlyPayCents: text("hourlyPay"),
    legalName: text("legalName"),
    taxId: text("taxId"),
    pixKey: text("pixKey"),
    payMode: text("payMode") === "monthly" ? "monthly" : "hourly",
    monthlyPayCents: text("monthlyPay"),
    chargesPercent: text("chargesPercent"),
    monthlyHours: text("monthlyHours"),
    payDay: text("payDay"),
    linkTemplateId: text("linkTemplateId"),
    autoPay: text("autoPay") === "auto",
  });
}
