import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import type { ReceivableRepository } from "@/services/receivableService";
import type { Receivable } from "@/types/finance";

const COLUMNS =
  "id, quote_id, amount_cents, fee_cents, anticipation_cents, due_date, method, received_on, received_cents, revenue:revenues(invoice_number), quote:quotes(number, work_number, invoice_number, title, client_id, client:clients(name, contacts:client_contacts(name, phone, is_primary, deleted_at)))";

type Contact = { name: string; phone: string | null; is_primary: boolean; deleted_at: string | null };
type Row = Omit<Receivable, "quote_number" | "quote_work_number" | "quote_title" | "client_name" | "client_id" | "contact_name" | "contact_phone"> & {
  quote: { number: number; work_number?: number | null; invoice_number?: string | null; title: string | null; client_id: string | null; client: { name: string; contacts: Contact[] | null } | null } | null;
  /** Faturamento (medição) da parcela: a nota fica nele. */
  revenue?: { invoice_number: string | null } | null;
};

function fail(error: { code?: string; message?: string } | null): never {
  // As funções do banco levantam P0001 com mensagem pensada para o usuário.
  if (error?.code === "P0001") throw new AppError("conflict", error.message ?? "Operação recusada", error);
  if (error?.code === "42501") throw new AppError("forbidden", "Sem permissão para esta ação", error);
  throw new AppError("internal_error", "Falha ao acessar os recebimentos", error);
}

function toReceivable({ quote, revenue, ...row }: Row): Receivable {
  // Contato principal, para o lembrete de cobrança; sem ele, o primeiro ativo.
  const contacts = (quote?.client?.contacts ?? []).filter((contact) => !contact.deleted_at);
  const contact = contacts.find((candidate) => candidate.is_primary) ?? contacts[0] ?? null;
  return {
    ...row,
    quote_number: quote?.number ?? 0,
    // A nota é a do faturamento da parcela; parcela antiga, sem faturamento ligado, usa a do orçamento.
    quote_invoice_number: revenue ? revenue.invoice_number : (quote?.invoice_number ?? null),
    quote_work_number: quote?.work_number ?? null,
    quote_title: quote?.title ?? null,
    client_name: quote?.client?.name ?? null,
    client_id: quote?.client_id ?? null,
    contact_name: contact?.name ?? null,
    contact_phone: contact?.phone ?? null,
  };
}

/** Parcelas a receber. A RLS restringe a leitura ao proprietário e ao administrador. */
/** logoUrl transforma o caminho do logo em link para o recibo; sem ela, o recibo sai sem logo. */
export function createSupabaseReceivableRepository(
  client: SupabaseClient,
  logoUrl: (path: string | null | undefined) => string | null = () => null,
): ReceivableRepository {
  return {
    async listOpen(companyId) {
      const { data, error } = await client
        .from("receivables")
        .select(COLUMNS)
        .eq("company_id", companyId)
        .is("deleted_at", null)
        .is("received_on", null)
        .order("due_date", { ascending: true })
        .limit(1000);
      if (error) fail(error);
      return ((data ?? []) as unknown as Row[]).map(toReceivable);
    },

    async listReceived(companyId, from, to) {
      const { data, error } = await client
        .from("receivables")
        .select(COLUMNS)
        .eq("company_id", companyId)
        .is("deleted_at", null)
        .gte("received_on", from)
        .lte("received_on", to)
        .order("received_on", { ascending: false })
        .limit(1000);
      if (error) fail(error);
      return ((data ?? []) as unknown as Row[]).map(toReceivable);
    },

    async listByQuote(companyId, quoteId) {
      const { data, error } = await client
        .from("receivables")
        .select(COLUMNS)
        .eq("company_id", companyId)
        .eq("quote_id", quoteId)
        .is("deleted_at", null)
        .order("due_date", { ascending: true });
      if (error) fail(error);
      return ((data ?? []) as unknown as Row[]).map(toReceivable);
    },

    async receive(companyId, input) {
      const { error } = await client.rpc("receive_installment", {
        p_company_id: companyId,
        p_id: input.id,
        p_received_on: input.receivedOn,
        p_received_cents: input.receivedCents,
        p_method: input.method,
        p_rest_due_date: input.restDueDate,
        p_anticipation_cents: input.anticipationCents,
        p_anticipation_bps: input.anticipationBps,
      });
      if (error) fail(error);
    },

    async undoReceive(companyId, id) {
      const { error } = await client.rpc("undo_receive_installment", { p_company_id: companyId, p_id: id });
      if (error) fail(error);
    },

    async getReceipt(companyId, id) {
      const { data, error } = await client
        .from("receivables")
        .select("id, quote_id, received_on, received_cents, method, quote:quotes(number, title, client:clients(name, document), company:companies(name))")
        .eq("company_id", companyId)
        .eq("id", id)
        .is("deleted_at", null)
        .maybeSingle();
      if (error) fail(error);
      const row = data as unknown as {
        quote_id: string;
        received_on: string | null;
        received_cents: number | null;
        method: Receivable["method"];
        quote: { number: number; title: string | null; client: { name: string; document: string | null } | null; company: { name: string } | null } | null;
      } | null;
      if (!row?.received_on || row.received_cents === null) return null;
      const [siblings, profile] = await Promise.all([
        client.from("receivables").select("id").eq("company_id", companyId).eq("quote_id", row.quote_id).is("deleted_at", null).order("due_date").order("created_at"),
        client.from("company_profiles").select("cnpj, phone, email, address, logo_path").eq("company_id", companyId).is("deleted_at", null).maybeSingle(),
      ]);
      if (siblings.error) fail(siblings.error);
      if (profile.error) fail(profile.error);
      const ids = ((siblings.data ?? []) as { id: string }[]).map((sibling) => sibling.id);
      const company = (profile.data ?? {}) as { cnpj?: string | null; phone?: string | null; email?: string | null; address?: string | null; logo_path?: string | null };
      return {
        company: { name: row.quote?.company?.name ?? "", cnpj: company.cnpj ?? null, phone: company.phone ?? null, email: company.email ?? null, address: company.address ?? null, logoUrl: logoUrl(company.logo_path) },
        client: row.quote?.client ? { name: row.quote.client.name, document: row.quote.client.document } : null,
        quoteNumber: row.quote?.number ?? 0,
        quoteTitle: row.quote?.title ?? null,
        installment: { index: ids.indexOf(id) + 1, total: ids.length },
        receivedCents: row.received_cents,
        receivedOn: row.received_on,
        method: row.method,
      };
    },

    async reschedule(companyId, input) {
      const { error } = await client.rpc("reschedule_installment", {
        p_company_id: companyId,
        p_id: input.id,
        p_due_date: input.dueDate,
        p_method: input.method,
      });
      if (error) fail(error);
    },
  };
}
