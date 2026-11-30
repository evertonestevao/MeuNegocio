import type { PaymentMethod } from "./finance";

export type ReportKind = "statement" | "cards";

export interface ReportRow {
  id: string;
  /** Extrato: data do recebimento ou do pagamento. Cartões: vencimento da fatura. */
  date: string;
  direction: "in" | "out";
  description: string;
  /** Cliente ou fornecedor. */
  party: string | null;
  category: string | null;
  method: PaymentMethod | null;
  cardId: string | null;
  cardName: string | null;
  /** "2 de 3", só em compra parcelada. */
  installment: string | null;
  purchaseDate: string | null;
  paidOn: string | null;
  amountCents: number;
}

export interface ReportGroup {
  name: string;
  rows: ReportRow[];
  totalCents: number;
}

export interface FinancialReport {
  kind: ReportKind;
  from: string;
  to: string;
  rows: ReportRow[];
  /** Um por cartão, só no relatório de cartões. */
  groups: ReportGroup[];
  inCents: number;
  outCents: number;
  openCents: number;
}
