import { buildZip } from "./zip";

/** Planilha .xlsx de uma aba, sem dependência. Texto vai como texto: nunca vira fórmula. */

export type XlsxCell =
  | { type: "text"; value: string; bold?: boolean }
  | { type: "date"; value: string }
  | { type: "money"; cents: number; bold?: boolean }
  /** Soma de um intervalo, com o valor já calculado para quem não recalcula. */
  | { type: "sum"; formula: string; cents: number }
  | null;

const escapeXml = (text: string) =>
  text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** Número de série do Excel: dias desde 30/12/1899. */
export function excelDate(date: string): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000);
}

/** Até 26 colunas, o suficiente para os relatórios. */
export const columnName = (index: number) => String.fromCharCode(65 + index);

function cellXml(cell: XlsxCell, ref: string): string {
  if (!cell) return "";
  if (cell.type === "text") return `<c r="${ref}" t="inlineStr" s="${cell.bold ? 1 : 0}"><is><t xml:space="preserve">${escapeXml(cell.value)}</t></is></c>`;
  if (cell.type === "date") return `<c r="${ref}" s="2"><v>${excelDate(cell.value)}</v></c>`;
  if (cell.type === "sum") return `<c r="${ref}" s="4"><f>${escapeXml(cell.formula)}</f><v>${(cell.cents / 100).toFixed(2)}</v></c>`;
  return `<c r="${ref}" s="${cell.bold ? 4 : 3}"><v>${(cell.cents / 100).toFixed(2)}</v></c>`;
}

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG = "http://schemas.openxmlformats.org/package/2006";

export function buildXlsx(sheet: { name: string; widths: number[]; rows: XlsxCell[][] }): Uint8Array {
  const cols = sheet.widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join("");
  const rows = sheet.rows
    .map((row, r) => `<row r="${r + 1}">${row.map((cell, c) => cellXml(cell, `${columnName(c)}${r + 1}`)).join("")}</row>`)
    .join("");
  const font = (bold: boolean) => `<font>${bold ? "<b/>" : ""}<sz val="11"/><name val="Calibri"/></font>`;
  const xf = (format: number, bold: boolean) => `<xf numFmtId="${format}" fontId="${bold ? 1 : 0}" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>`;
  return buildZip([
    {
      name: "[Content_Types].xml",
      content: `${HEAD}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    },
    { name: "_rels/.rels", content: `${HEAD}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: "xl/workbook.xml", content: `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets><sheet name="${escapeXml(sheet.name)}" sheetId="1" r:id="rId1"/></sheets><calcPr fullCalcOnLoad="1"/></workbook>` },
    { name: "xl/_rels/workbook.xml.rels", content: `${HEAD}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/></Relationships>` },
    {
      name: "xl/styles.xml",
      content: `${HEAD}<styleSheet xmlns="${MAIN}"><numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="&quot;R$&quot;\\ #,##0.00;\\-&quot;R$&quot;\\ #,##0.00"/></numFmts><fonts count="2">${font(false)}${font(true)}</fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5">${xf(0, false)}${xf(0, true)}${xf(164, false)}${xf(165, false)}${xf(165, true)}</cellXfs></styleSheet>`,
    },
    { name: "xl/worksheets/sheet1.xml", content: `${HEAD}<worksheet xmlns="${MAIN}"><cols>${cols}</cols><sheetData>${rows}</sheetData></worksheet>` },
  ]);
}
