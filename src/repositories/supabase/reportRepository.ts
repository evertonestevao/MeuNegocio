import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import type { ReportRepository } from "@/services/reportService";
import type { PaymentMethod } from "@/types/finance";
import type { ReportRow } from "@/types/report";

const PAGE = 1000;
const MAX_ROWS = 20_000;

type Named = { name: string } | null;
interface OutRow {
  id: string;
  number: number;
  due_date: string;
  amount_cents: number;
  paid_on: string | null;
  expense: {
    description: string;
    expense_date: string;
    payment_method: PaymentMethod | null;
    card_id: string | null;
    category: Named;
    supplier_ref: Named;
    card: Named;
    installments: { deleted_at: string | null }[] | null;
  };
}
interface InRow {
  id: string;
  received_on: string;
  received_cents: number;
  method: PaymentMethod | null;
  quote: { number: number; title: string | null; invoice_number?: string | null; client: Named } | null;
  /** Faturamento (medição) da parcela: a nota fica nele. */
  revenue?: { invoice_number: string | null } | null;
}
type PageResult = PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>;

const OUT_SELECT =
  "id, number, due_date, amount_cents, paid_on, expense:expenses!inner(description, expense_date, payment_method, card_id, deleted_at, category:expense_categories(name), supplier_ref:suppliers(name), card:payment_cards(name), installments:expense_installments(deleted_at))";

/** Lê tudo em páginas: a API devolve até 1000 linhas, e relatório cortado daria total errado. */
async function readAll<T>(page: (from: number, to: number) => PageResult): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new AppError("internal_error", "Falha ao montar o relatório", error);
    const items = (data ?? []) as T[];
    rows.push(...items);
    if (items.length < PAGE) return rows;
    if (rows.length >= MAX_ROWS) throw new AppError("validation_error", "São lançamentos demais para um relatório. Escolha um período menor.");
  }
}

function outRow(row: OutRow, date: string): ReportRow {
  const count = (row.expense.installments ?? []).filter((item) => !item.deleted_at).length;
  return {
    id: row.id,
    date,
    direction: "out",
    description: row.expense.description,
    party: row.expense.supplier_ref?.name ?? null,
    category: row.expense.category?.name ?? null,
    method: row.expense.payment_method,
    cardId: row.expense.card_id,
    cardName: row.expense.card?.name ?? null,
    installment: count > 1 ? `${row.number} de ${count}` : null,
    purchaseDate: row.expense.expense_date,
    paidOn: row.paid_on,
    amountCents: row.amount_cents,
  };
}

export function createSupabaseReportRepository(client: SupabaseClient): ReportRepository {
  return {
    async listReceived(companyId, from, to) {
      const rows = await readAll<InRow>((start, end) =>
        client
          .from("receivables")
          .select("id, received_on, received_cents, method, revenue:revenues(invoice_number), quote:quotes(number, title, invoice_number, client:clients(name))")
          .eq("company_id", companyId)
          .is("deleted_at", null)
          .gte("received_on", from)
          .lte("received_on", to)
          .order("received_on")
          .order("id")
          .range(start, end),
      );
      return rows.map((row) => {
        // Nota do faturamento da parcela; parcela antiga, sem faturamento ligado, usa a do orçamento.
        const invoice = row.revenue ? row.revenue.invoice_number : (row.quote?.invoice_number ?? null);
        return {
        id: row.id,
        date: row.received_on,
        direction: "in" as const,
        description: row.quote
          ? `Orçamento #${String(row.quote.number).padStart(4, "0")}${row.quote.title ? ` · ${row.quote.title}` : ""}${invoice ? ` · NF ${invoice}` : ""}`
          : "Recebimento",
        party: row.quote?.client?.name ?? null,
        category: null,
        method: row.method,
        cardId: null,
        cardName: null,
        installment: null,
        purchaseDate: null,
        paidOn: row.received_on,
        amountCents: row.received_cents,
        };
      });
    },

    async listPaid(companyId, from, to) {
      const rows = await readAll<OutRow>((start, end) =>
        client
          .from("expense_installments")
          .select(OUT_SELECT)
          .eq("company_id", companyId)
          .is("deleted_at", null)
          .is("expense.deleted_at", null)
          .gte("paid_on", from)
          .lte("paid_on", to)
          .order("paid_on")
          .order("id")
          .range(start, end),
      );
      return rows.map((row) => outRow(row, row.paid_on ?? row.due_date));
    },

    async listCardDue(companyId, from, to) {
      const rows = await readAll<OutRow>((start, end) =>
        client
          .from("expense_installments")
          .select(OUT_SELECT)
          .eq("company_id", companyId)
          .is("deleted_at", null)
          .is("expense.deleted_at", null)
          .eq("expense.payment_method", "credit")
          .gte("due_date", from)
          .lte("due_date", to)
          .order("due_date")
          .order("id")
          .range(start, end),
      );
      return rows.map((row) => outRow(row, row.due_date));
    },
  };
}
