import { NO_CARD, type ReportFilters } from "@/features/reports/schemas";
import { AppError } from "@/lib/errors";
import type { ActorContext } from "@/server/actor";
import type { FinancialReport, ReportGroup, ReportRow } from "@/types/report";
import { permissionService } from "./permissionService";

/** Relatório financeiro: extrato do que entrou e saiu, ou gastos no cartão pelo vencimento da fatura. */

export interface ReportRepository {
  /** Parcelas recebidas no período, pela data do recebimento. */
  listReceived(companyId: string, from: string, to: string): Promise<ReportRow[]>;
  /** Parcelas de gastos pagas no período, pela data do pagamento. */
  listPaid(companyId: string, from: string, to: string): Promise<ReportRow[]>;
  /** Parcelas de gastos no crédito que vencem no período, pagas ou não. */
  listCardDue(companyId: string, from: string, to: string): Promise<ReportRow[]>;
}

const sum = (rows: ReportRow[]) => rows.reduce((total, row) => total + row.amountCents, 0);
const byDate = (a: ReportRow, b: ReportRow) => a.date.localeCompare(b.date) || a.description.localeCompare(b.description, "pt-BR");

export function groupByCard(rows: ReportRow[]): ReportGroup[] {
  const groups = new Map<string, ReportGroup>();
  for (const row of rows) {
    const key = row.cardId ?? NO_CARD;
    const group = groups.get(key) ?? { name: row.cardName ?? "Sem cartão informado", rows: [], totalCents: 0 };
    group.rows.push(row);
    group.totalCents += row.amountCents;
    groups.set(key, group);
  }
  return [...groups.entries()]
    .toSorted(([keyA, a], [keyB, b]) => Number(keyA === NO_CARD) - Number(keyB === NO_CARD) || a.name.localeCompare(b.name, "pt-BR"))
    .map(([, group]) => group);
}

export function createReportService(repo: ReportRepository) {
  return {
    async build(actor: ActorContext, filters: ReportFilters): Promise<FinancialReport> {
      if (!permissionService.canManageFinance(actor.role)) {
        throw new AppError("forbidden", "Só o proprietário e o administrador geram relatórios financeiros");
      }
      const { companyId } = actor;
      const { kind, from, to } = filters;
      let rows: ReportRow[];
      if (kind === "cards") {
        const selected = filters.cardIds === null ? null : new Set(filters.cardIds);
        rows = (await repo.listCardDue(companyId, from, to)).filter((row) => selected === null || selected.has(row.cardId ?? NO_CARD));
      } else {
        const [received, paid] = await Promise.all([
          filters.includeIn ? repo.listReceived(companyId, from, to) : [],
          filters.includeOut ? repo.listPaid(companyId, from, to) : [],
        ]);
        rows = [...received, ...paid].filter((row) => !filters.method || row.method === filters.method);
      }
      rows = rows.toSorted(byDate);
      return {
        kind,
        from,
        to,
        rows,
        groups: kind === "cards" ? groupByCard(rows) : [],
        inCents: sum(rows.filter((row) => row.direction === "in")),
        outCents: sum(rows.filter((row) => row.direction === "out")),
        openCents: kind === "cards" ? sum(rows.filter((row) => !row.paidOn)) : 0,
      };
    },
  };
}

export type ReportService = ReturnType<typeof createReportService>;
