import { describe, expect, it } from "vitest";
import { activePlanHighlight } from "./planHighlight";

describe("selo do plano", () => {
  it("sem data, aparece sempre", () => {
    expect(activePlanHighlight({ highlight_label: "Promocional", highlight_until: null }, "2026-12-07")).toBe("Promocional");
  });

  it("vale até o fim do dia informado e some no dia seguinte", () => {
    const plan = { highlight_label: "Promocional", highlight_until: "2026-12-31" };
    expect(activePlanHighlight(plan, "2026-12-31")).toBe("Promocional");
    expect(activePlanHighlight(plan, "2027-01-01")).toBeNull();
  });

  it("sem texto, nada", () => {
    expect(activePlanHighlight({ highlight_label: "  ", highlight_until: null }, "2026-12-07")).toBeNull();
    expect(activePlanHighlight({}, "2026-12-07")).toBeNull();
  });
});
