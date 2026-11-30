import { z } from "zod";
import { addDays } from "@/lib/dates";

/** Filtros do relatório: validados no navegador e de novo no servidor. */

/** Gasto no crédito sem cartão informado. */
export const NO_CARD = "none";

export const reportFilterSchema = z
  .object({
    kind: z.enum(["statement", "cards"], { error: "Escolha o relatório." }),
    from: z.iso.date({ error: "Informe a data inicial." }),
    to: z.iso.date({ error: "Informe a data final." }),
    includeIn: z.boolean(),
    includeOut: z.boolean(),
    method: z.union([z.enum(["pix", "cash", "debit", "credit", "boleto", "transfer", "other"]), z.literal("")]),
    /** null = todos, inclusive os excluídos e sem cartão. */
    cardIds: z.array(z.union([z.uuid(), z.literal(NO_CARD)])).max(100).nullable(),
  })
  .refine((value) => value.to >= value.from, { message: "A data final precisa ser depois da inicial." })
  .refine((value) => value.to <= addDays(value.from, 366), { message: "Escolha um período de até 1 ano." })
  .refine((value) => value.kind !== "statement" || value.includeIn || value.includeOut, { message: "Marque entradas, saídas ou as duas." })
  .refine((value) => value.kind !== "cards" || value.cardIds === null || value.cardIds.length > 0, { message: "Marque ao menos um cartão." });

export type ReportFilters = z.output<typeof reportFilterSchema>;
