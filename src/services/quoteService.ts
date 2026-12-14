import type { AddendumInput, CloseQuoteInput, QuoteInput } from "@/features/quotes/schemas";
import { billingSummary } from "@/lib/billing";
import { formatCents } from "@/lib/money";
import { AppError } from "@/lib/errors";
import { estimatedCostCents, marginPercent } from "@/lib/quoteCalc";
import type { ActorContext } from "@/server/actor";
import type { CatalogItem, Quote, QuoteItem, QuoteListItem, QuoteResponse, QuoteHistoryEntry, QuoteStatus, QuoteView, QuoteAddendum, Revenue } from "@/types/database";
import type { PublicQuote } from "@/types/quotes";
import { permissionService } from "./permissionService";
import { normalizePageParams, type PageParams, type Paginated } from "./tenantService";

const QUOTES_PAGE_SIZE = 20;

/** Faturar: o valor, as parcelas, a nota e se o serviço termina aqui. */
export type BillQuoteInput = CloseQuoteInput & {
  invoiceNumber: string | null;
  /** Descrição da medição (ex.: "Etapa 1"). */
  note: string | null;
  /** Conclui o serviço com este faturamento, mesmo abaixo do saldo. */
  finish: boolean;
};

export type QuoteTransition = "send" | "approve" | "refuse" | "expire" | "reopen" | "cancel";

export interface QuoteRepository {
  list(
    companyId: string,
    params: { offset: number; limit: number; status: QuoteStatus | null; clientId: string | null; search?: string | null },
  ): Promise<Paginated<QuoteListItem>>;
  /** Enviados e aprovados: o que está em negociação ou por fechar. */
  listOpen(companyId: string): Promise<QuoteListItem[]>;
  countByStatus(companyId: string): Promise<Partial<Record<QuoteStatus, number>>>;
  /** Conta também os apagados: criar e excluir não libera o limite do mês. */
  countCreatedSince(companyId: string, sinceIso: string): Promise<number>;
  /** Cliente e data de criação dos orçamentos criados desde a data (qualquer situação, sem os excluídos). */
  listClientQuoteDates(companyId: string, since: string): Promise<{ client_id: string; created_at: string }[]>;
  get(companyId: string, quoteId: string): Promise<Quote | null>;
  /** Quando o cliente abriu o link; null se ainda não abriu. */
  getView(companyId: string, quoteId: string): Promise<QuoteView | null>;
  /** O que aconteceu com o orçamento, do mais novo ao mais antigo. */
  history(companyId: string, quoteId: string): Promise<QuoteHistoryEntry[]>;
  listItems(companyId: string, quoteId: string): Promise<QuoteItem[]>;
  listResponses(companyId: string, quoteId: string): Promise<QuoteResponse[]>;
  /** Faturamentos do orçamento (o único, ou as medições), na ordem. */
  listRevenues(companyId: string, quoteId: string): Promise<Revenue[]>;
  listAddenda(companyId: string, quoteId: string): Promise<QuoteAddendum[]>;
  save(companyId: string, quoteId: string | null, input: QuoteInput): Promise<string>;
  transition(companyId: string, quoteId: string, action: QuoteTransition, validUntil: string | null): Promise<void>;
  /** Um faturamento (medição ou o resto) e as parcelas dele, na mesma transação. Devolve o id. */
  bill(companyId: string, quoteId: string, input: BillQuoteInput): Promise<string>;
  /** Desfaz o faturamento mais recente; devolve o orçamento. */
  undoBill(companyId: string, revenueId: string): Promise<string>;
  /** Conclui o serviço com o que já foi faturado. */
  finish(companyId: string, quoteId: string): Promise<void>;
  addAddendum(companyId: string, quoteId: string, input: AddendumInput): Promise<string>;
  /** Devolve o orçamento do aditivo. */
  deleteAddendum(companyId: string, addendumId: string): Promise<string>;
  /** Maior número de obra já usado na empresa (0 sem nenhum). */
  maxWorkNumber(companyId: string): Promise<number>;
  /** Outro orçamento da empresa (não excluído) já tem este número de obra? */
  workNumberInUse(companyId: string, number: number, exceptQuoteId: string): Promise<boolean>;
  setWorkNumber(companyId: string, quoteId: string, number: number): Promise<void>;
  /** Nota fiscal de um faturamento; null tira. Devolve o orçamento. */
  setRevenueInvoiceNumber(companyId: string, revenueId: string, invoiceNumber: string | null): Promise<string>;
  duplicate(companyId: string, quoteId: string): Promise<string>;
  softDelete(companyId: string, quoteId: string): Promise<void>;
}

/** Link público: só o servidor acessa, com service_role. */
export interface PublicQuoteRepository {
  getByToken(token: string): Promise<PublicQuote | null>;
  /** A assinatura é obrigatória ao aprovar; o banco confere que o caminho é da pasta do orçamento. */
  respond(token: string, decision: "approved" | "refused", name: string, comment: string, signaturePath: string | null): Promise<{ companyId: string; quoteId: string }>;
  /** Registra que o link foi aberto. O banco ignora rascunho e não soma recarregamentos seguidos. */
  recordView(token: string): Promise<void>;
}

interface QuoteServiceDeps {
  repo: QuoteRepository;
  /** Limite de orçamentos por mês do plano; null é ilimitado. */
  getMonthlyLimit(companyId: string): Promise<number | null>;
  /** Início do mês corrente no fuso da empresa, em ISO. */
  getMonthStart(companyId: string): Promise<string>;
}

/** Custo, lucro e margem estimados. Só o proprietário e o administrador recebem. */
export function estimateQuoteProfit(
  totalCentsValue: number,
  items: QuoteItem[],
  catalog: Pick<CatalogItem, "id" | "cost_cents">[],
) {
  const costs = new Map(catalog.map((item) => [item.id, item.cost_cents]));
  const costCents = estimatedCostCents(
    items.map((item) => ({
      pricingMode: item.pricing_mode,
      quantity: item.quantity,
      people: item.people,
      costCents: item.catalog_item_id ? (costs.get(item.catalog_item_id) ?? null) : null,
    })),
  );
  return {
    costCents,
    profitCents: totalCentsValue - costCents,
    marginPercent: marginPercent(totalCentsValue, costCents),
  };
}

export function createQuoteService({ repo, getMonthlyLimit, getMonthStart }: QuoteServiceDeps) {
  function requireManage({ role }: ActorContext): void {
    if (!permissionService.canManageQuotes(role)) {
      throw new AppError("forbidden", "Sem permissão para acessar orçamentos");
    }
  }

  function requireClose({ role }: ActorContext): void {
    if (!permissionService.canCloseQuotes(role)) {
      throw new AppError("forbidden", "Só o proprietário e o administrador fecham orçamentos");
    }
  }

  async function assertMonthlyLimit(actor: ActorContext): Promise<void> {
    const limit = await getMonthlyLimit(actor.companyId);
    if (limit === null) return;
    const since = await getMonthStart(actor.companyId);
    if ((await repo.countCreatedSince(actor.companyId, since)) >= limit) {
      throw new AppError(
        "conflict",
        `Seu plano permite até ${limit} orçamentos por mês. Os atuais continuam disponíveis; troque de plano para criar novos.`,
      );
    }
  }

  return {
    async list(actor: ActorContext, params: PageParams & { status?: QuoteStatus | null; clientId?: string | null; search?: string | null }) {
      requireManage(actor);
      const { page, pageSize, offset } = normalizePageParams(params, QUOTES_PAGE_SIZE);
      const [result, counts] = await Promise.all([
        repo.list(actor.companyId, {
          offset,
          limit: pageSize,
          status: params.status ?? null,
          clientId: params.clientId ?? null,
          search: params.search?.trim() || null,
        }),
        repo.countByStatus(actor.companyId),
      ]);
      return { ...result, page, pageSize, counts };
    },

    async getDetail(actor: ActorContext, quoteId: string) {
      requireManage(actor);
      const quote = await repo.get(actor.companyId, quoteId);
      if (!quote) return null;
      const canClose = permissionService.canCloseQuotes(actor.role);
      const [items, responses, revenues, addenda, view, history] = await Promise.all([
        repo.listItems(actor.companyId, quoteId),
        repo.listResponses(actor.companyId, quoteId),
        canClose ? repo.listRevenues(actor.companyId, quoteId) : Promise.resolve([] as Revenue[]),
        canClose ? repo.listAddenda(actor.companyId, quoteId) : Promise.resolve([] as QuoteAddendum[]),
        repo.getView(actor.companyId, quoteId),
        repo.history(actor.companyId, quoteId),
      ]);
      // Só quem vê o financeiro recebe o faturamento; o member vê o contratado (total + aditivos).
      const billing = canClose
        ? billingSummary({ totalCents: quote.total_cents, addendaCents: quote.addenda_cents ?? 0, status: quote.status, revenues })
        : null;
      return { quote, items, responses, revenues, addenda, billing, view, history };
    },

    async save(actor: ActorContext, quoteId: string | null, input: QuoteInput): Promise<string> {
      requireManage(actor);
      if (quoteId === null) await assertMonthlyLimit(actor);
      return repo.save(actor.companyId, quoteId, input);
    },

    async transition(actor: ActorContext, quoteId: string, action: QuoteTransition, validUntil: string | null = null) {
      requireManage(actor);
      await repo.transition(actor.companyId, quoteId, action, validUntil);
    },

    /**
     * Fatura uma parte (medição) ou o resto do serviço aprovado. O saldo é conferido aqui, com a mensagem
     * em reais, e de novo no banco. Devolve se o serviço ficou concluído.
     */
    async bill(actor: ActorContext, quoteId: string, input: BillQuoteInput): Promise<{ closed: boolean; remainingCents: number }> {
      requireClose(actor);
      const quote = await repo.get(actor.companyId, quoteId);
      if (!quote) throw new AppError("not_found", "Orçamento não encontrado.");
      if (quote.status !== "approved") throw new AppError("conflict", "Só orçamentos aprovados podem ser faturados.");
      const before = billingSummary({
        totalCents: quote.total_cents,
        addendaCents: quote.addenda_cents ?? 0,
        status: quote.status,
        revenues: await repo.listRevenues(actor.companyId, quoteId),
      });
      if (input.amountCents > before.remainingCents) {
        throw new AppError(
          "conflict",
          `O valor passa do saldo a faturar (${formatCents(before.remainingCents)}). Para faturar mais, adicione um aditivo.`,
        );
      }
      await repo.bill(actor.companyId, quoteId, input);
      const remainingCents = before.remainingCents - input.amountCents;
      return { closed: input.finish || remainingCents === 0, remainingCents: input.finish ? 0 : remainingCents };
    },

    /** Conclui com o que já foi faturado: o cliente não vai pagar o saldo. */
    async finish(actor: ActorContext, quoteId: string) {
      requireClose(actor);
      await repo.finish(actor.companyId, quoteId);
    },

    /** Desfaz o faturamento mais recente do serviço; devolve o orçamento. */
    async undoBill(actor: ActorContext, revenueId: string): Promise<string> {
      requireClose(actor);
      return repo.undoBill(actor.companyId, revenueId);
    },

    /** Aditivo: valor a mais aprovado pelo cliente. Em serviço concluído, reabre com o saldo do aditivo. */
    async addAddendum(actor: ActorContext, quoteId: string, input: AddendumInput): Promise<string> {
      requireClose(actor);
      return repo.addAddendum(actor.companyId, quoteId, input);
    },

    async deleteAddendum(actor: ActorContext, addendumId: string): Promise<string> {
      requireClose(actor);
      return repo.deleteAddendum(actor.companyId, addendumId);
    },

    /** Sugestão para a próxima aprovação: o maior número de obra já usado + 1. */
    async nextWorkNumber(actor: ActorContext): Promise<number> {
      requireManage(actor);
      return (await repo.maxWorkNumber(actor.companyId)) + 1;
    },

    /**
     * Número da obra informado pelo escritório (na aprovação ou depois). Repetido é recusado antes de
     * gravar, com a mensagem certa; o banco confere de novo (índice único) e só aceita aprovado ou fechado.
     */
    async checkWorkNumberFree(actor: ActorContext, quoteId: string, number: number): Promise<void> {
      requireManage(actor);
      if (await repo.workNumberInUse(actor.companyId, number, quoteId)) {
        throw new AppError("conflict", `O número ${number} já é de outro serviço.`);
      }
    },

    async setWorkNumber(actor: ActorContext, quoteId: string, number: number): Promise<void> {
      requireManage(actor);
      if (await repo.workNumberInUse(actor.companyId, number, quoteId)) {
        throw new AppError("conflict", `O número ${number} já é de outro serviço.`);
      }
      await repo.setWorkNumber(actor.companyId, quoteId, number);
    },

    /** Nota fiscal de um faturamento: quem fatura informa, no faturamento ou depois. Devolve o orçamento. */
    async setRevenueInvoiceNumber(actor: ActorContext, revenueId: string, invoiceNumber: string | null): Promise<string> {
      requireClose(actor);
      return repo.setRevenueInvoiceNumber(actor.companyId, revenueId, invoiceNumber);
    },

    async duplicate(actor: ActorContext, quoteId: string): Promise<string> {
      requireManage(actor);
      await assertMonthlyLimit(actor);
      return repo.duplicate(actor.companyId, quoteId);
    },

    async remove(actor: ActorContext, quoteId: string) {
      if (!permissionService.canDeleteRecords(actor.role)) {
        throw new AppError("forbidden", "Só o proprietário e o administrador podem excluir");
      }
      await repo.softDelete(actor.companyId, quoteId);
    },
  };
}

export type QuoteService = ReturnType<typeof createQuoteService>;
