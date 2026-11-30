import { PAYMENT_METHOD_LABEL } from "@/features/expenses/schemas";
import { formatDate } from "@/lib/dates";
import { formatCents } from "@/lib/money";
import { buildXlsx, type XlsxCell } from "@/lib/xlsx";
import type { FinancialReport, ReportRow } from "@/types/report";

/** Monta o arquivo do relatório (PDF ou Excel), no navegador. */

export const REPORT_TITLE = { statement: "Extrato de entradas e saídas", cards: "Gastos no cartão" } as const;

const methodLabel = (row: ReportRow) => (row.method ? PAYMENT_METHOD_LABEL[row.method] : "");
const situation = (row: ReportRow) => (row.paidOn ? `Paga em ${formatDate(row.paidOn)}` : "A pagar");
const fullDescription = (row: ReportRow) => `${row.description}${row.installment ? ` (${row.installment})` : ""}`;
const period = (report: FinancialReport) => `${formatDate(report.from)} a ${formatDate(report.to)}`;
const text = (value: string | null, bold = false): XlsxCell => (value ? { type: "text", value, bold } : null);
const signed = (row: ReportRow) => (row.direction === "in" ? row.amountCents : -row.amountCents);

export function buildReportXlsx(report: FinancialReport, companyName: string): Uint8Array {
  const rows: XlsxCell[][] = [
    [text(companyName, true)],
    [text(REPORT_TITLE[report.kind], true)],
    [text(`${report.kind === "cards" ? "Vencimento da fatura" : "Período"}: ${period(report)}`)],
    [],
  ];
  if (report.kind === "statement") {
    rows.push(["Data", "Tipo", "Descrição", "Cliente ou fornecedor", "Categoria", "Forma", "Cartão", "Valor"].map((title) => text(title, true)));
    const first = rows.length + 1;
    for (const row of report.rows) {
      rows.push([{ type: "date", value: row.date }, text(row.direction === "in" ? "Entrada" : "Saída"), text(fullDescription(row)), text(row.party), text(row.category), text(methodLabel(row)), text(row.cardName), { type: "money", cents: signed(row) }]);
    }
    const last = rows.length;
    const total = (label: string, formula: string, cents: number) =>
      rows.push([null, null, null, null, null, null, text(label, true), report.rows.length > 0 ? { type: "sum", formula, cents } : { type: "money", cents, bold: true }]);
    rows.push([]);
    total("Entradas", `SUMIF(H${first}:H${last},">0")`, report.inCents);
    total("Saídas", `-SUMIF(H${first}:H${last},"<0")`, report.outCents);
    total("Resultado", `SUM(H${first}:H${last})`, report.inCents - report.outCents);
    return buildXlsx({ name: "Extrato", widths: [12, 10, 44, 28, 20, 18, 18, 16], rows });
  }
  const subtotals: string[] = [];
  for (const group of report.groups) {
    rows.push([text(group.name, true)]);
    rows.push(["Vencimento", "Data da compra", "Descrição", "Parcela", "Fornecedor", "Categoria", "Situação", "Valor"].map((title) => text(title, true)));
    const first = rows.length + 1;
    for (const row of group.rows) {
      rows.push([{ type: "date", value: row.date }, row.purchaseDate ? { type: "date", value: row.purchaseDate } : null, text(row.description), text(row.installment), text(row.party), text(row.category), text(situation(row)), { type: "money", cents: row.amountCents }]);
    }
    const last = rows.length;
    rows.push([null, null, null, null, null, null, text("Total do cartão", true), { type: "sum", formula: `SUM(H${first}:H${last})`, cents: group.totalCents }]);
    subtotals.push(`H${rows.length}`);
    rows.push([]);
  }
  rows.push([null, null, null, null, null, null, text("Total geral", true), subtotals.length > 0 ? { type: "sum", formula: subtotals.join("+"), cents: report.outCents } : { type: "money", cents: 0, bold: true }]);
  return buildXlsx({ name: "Cartões", widths: [13, 15, 44, 12, 28, 20, 22, 16], rows });
}

async function buildReportPdf(report: FinancialReport, companyName: string): Promise<Blob> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "landscape" });
  const width = pdf.internal.pageSize.getWidth();
  const height = pdf.internal.pageSize.getHeight();
  const margin = 14;
  pdf.setFillColor(23, 34, 47).rect(0, 0, width, 26, "F");
  pdf.setFillColor(240, 180, 41).rect(0, 26, width, 1, "F");
  pdf.setFont("helvetica", "bold").setFontSize(14).setTextColor(255).text(companyName, margin, 12);
  pdf.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(205, 213, 224);
  pdf.text(REPORT_TITLE[report.kind], margin, 19);
  pdf.text(`${report.kind === "cards" ? "Vencimento da fatura: " : ""}${period(report)}`, width - margin, 19, { align: "right" });
  const totals =
    report.kind === "cards"
      ? `Total: ${formatCents(report.outCents)}     Pago: ${formatCents(report.outCents - report.openCents)}     A pagar: ${formatCents(report.openCents)}`
      : `Entradas: ${formatCents(report.inCents)}     Saídas: ${formatCents(report.outCents)}     Resultado: ${formatCents(report.inCents - report.outCents)}`;
  pdf.setFont("helvetica", "bold").setFontSize(11).setTextColor(31, 41, 55).text(totals, margin, 36);

  let y = report.kind === "cards" ? 46 : 42;
  const table = (head: string[], body: string[][], foot?: string[]) => {
    autoTable(pdf, {
      startY: y,
      margin: { left: margin, right: margin, bottom: 16 },
      head: [head],
      body,
      foot: foot ? [foot] : undefined,
      showFoot: "lastPage",
      styles: { fontSize: 8, cellPadding: 1.8, overflow: "linebreak" },
      headStyles: { fillColor: [23, 34, 47] },
      footStyles: { fillColor: [244, 246, 249], textColor: [31, 41, 55] },
      columnStyles: { [head.length - 1]: { halign: "right", cellWidth: 30 } },
      didParseCell: (data) => {
        if (data.column.index === head.length - 1) data.cell.styles.halign = "right";
      },
    });
    y = (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  };
  if (report.rows.length === 0) {
    pdf.setFont("helvetica", "normal").setFontSize(10).text("Nenhum lançamento com esses filtros.", margin, y + 4);
  } else if (report.kind === "statement") {
    table(
      ["Data", "Tipo", "Descrição", "Cliente ou fornecedor", "Categoria", "Forma", "Valor"],
      report.rows.map((row) => [formatDate(row.date), row.direction === "in" ? "Entrada" : "Saída", fullDescription(row), row.party ?? "", row.category ?? "", [methodLabel(row), row.cardName].filter(Boolean).join(" · "), formatCents(signed(row))]),
    );
  } else {
    for (const group of report.groups) {
      if (y > height - 40) {
        pdf.addPage();
        y = 18;
      }
      pdf.setFont("helvetica", "bold").setFontSize(11).setTextColor(31, 41, 55).text(group.name, margin, y);
      y += 3;
      table(
        ["Vencimento", "Compra", "Descrição", "Fornecedor", "Categoria", "Situação", "Valor"],
        group.rows.map((row) => [formatDate(row.date), formatDate(row.purchaseDate), fullDescription(row), row.party ?? "", row.category ?? "", situation(row), formatCents(row.amountCents)]),
        ["Total do cartão", "", "", "", "", "", formatCents(group.totalCents)],
      );
    }
  }
  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page).setFont("helvetica", "normal").setFontSize(8).setTextColor(110);
    pdf.text("Mostra o que foi lançado no sistema. Não substitui o extrato do banco.", margin, height - 8);
    pdf.text(`${page} de ${pages}`, width - margin, height - 8, { align: "right" });
  }
  return pdf.output("blob");
}

export async function downloadReport(report: FinancialReport, companyName: string, format: "pdf" | "xlsx"): Promise<void> {
  const blob =
    format === "pdf"
      ? await buildReportPdf(report, companyName)
      : new Blob([buildReportXlsx(report, companyName) as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${report.kind === "cards" ? "cartoes" : "extrato"}-${report.from}-a-${report.to}.${format}`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
