import { describe, expect, it } from "vitest";
import { formatWorkNumber, workWord } from "./workNumber";

describe("número da obra", () => {
  it("com a palavra da empresa", () => {
    expect(formatWorkNumber("obra", 129)).toBe("Obra 129");
    expect(formatWorkNumber("os", 7)).toBe("OS 7");
  });

  it("sem uso ou sem número, nada", () => {
    expect(formatWorkNumber("none", 129)).toBeNull();
    expect(formatWorkNumber(undefined, 129)).toBeNull();
    expect(formatWorkNumber("obra", null)).toBeNull();
    expect(workWord("none")).toBeNull();
    expect(workWord("servico")).toBe("Serviço");
  });
});
