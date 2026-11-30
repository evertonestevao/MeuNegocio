import { describe, expect, it } from "vitest";
import { buildXlsx, excelDate } from "./xlsx";

describe("xlsx", () => {
  it("data no número de série do Excel", () => {
    expect(excelDate("1900-03-01")).toBe(61);
    expect(excelDate("2026-11-30")).toBe(46356);
  });

  it("texto que parece fórmula fica como texto, com caracteres escapados", () => {
    const file = new TextDecoder().decode(buildXlsx({ name: "A", widths: [10], rows: [[{ type: "text", value: "=1+1 <b> & c" }, { type: "money", cents: -1050 }, { type: "sum", formula: "SUM(B1:B1)", cents: -1050 }]] }));
    expect(file).toContain("=1+1 &lt;b&gt; &amp; c");
    expect(file).toContain("<v>-10.50</v>");
    expect(file.match(/<f>/g)).toHaveLength(1);
  });
});
