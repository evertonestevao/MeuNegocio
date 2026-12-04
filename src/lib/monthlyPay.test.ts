import { describe, expect, it } from "vitest";
import { hourlyCostFromMonthly } from "./monthlyPay";

describe("custo por hora de quem recebe por mês", () => {
  it("soma os encargos e divide pelas horas", () => {
    expect(hourlyCostFromMonthly(300000, 40, 220)).toBe(1909); // 3.000 × 1,4 ÷ 220 = 19,0909
    expect(hourlyCostFromMonthly(440000, null, 176)).toBe(2500);
  });

  it("sem valor ou sem horas, custo zero", () => {
    expect(hourlyCostFromMonthly(0, 40, 220)).toBe(0);
    expect(hourlyCostFromMonthly(300000, 40, 0)).toBe(0);
  });
});
