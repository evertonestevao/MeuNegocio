import { describe, expect, it } from "vitest";
import { faq } from "@/features/marketing/content";
import { PRESENTATION_FAQ_QUESTIONS, presentationFaq } from "./content";
import { slideFromHash, slideKeyAction, targetSlide } from "./slideNavigation";

describe("apresentação", () => {
  it("toda dúvida da apresentação existe na página inicial, com a mesma resposta", () => {
    const questions = faq.map((item) => item.question);
    for (const question of PRESENTATION_FAQ_QUESTIONS) expect(questions).toContain(question);
    expect(presentationFaq()).toHaveLength(PRESENTATION_FAQ_QUESTIONS.length);
  });

  it("teclado: setas, Page Up/Down, Espaço, Home e End", () => {
    expect(slideKeyAction("ArrowDown", false)).toBe("next");
    expect(slideKeyAction("ArrowRight", false)).toBe("next");
    expect(slideKeyAction("PageUp", false)).toBe("previous");
    expect(slideKeyAction(" ", false)).toBe("next");
    expect(slideKeyAction(" ", true)).toBe("previous");
    expect(slideKeyAction("Home", false)).toBe("first");
    expect(slideKeyAction("End", false)).toBe("last");
    expect(slideKeyAction("a", false)).toBeNull();
  });

  it("não passa do primeiro nem do último slide", () => {
    expect(targetSlide("previous", 0, 10)).toBe(0);
    expect(targetSlide("next", 9, 10)).toBe(9);
    expect(targetSlide("next", 3, 10)).toBe(4);
    expect(targetSlide("last", 3, 10)).toBe(9);
    expect(targetSlide("first", 3, 10)).toBe(0);
  });

  it("abre no slide do endereço (#3) e ignora número inválido", () => {
    expect(slideFromHash("#3", 10)).toBe(2);
    expect(slideFromHash("#0", 10)).toBe(0);
    expect(slideFromHash("#11", 10)).toBe(0);
    expect(slideFromHash("", 10)).toBe(0);
    expect(slideFromHash("#abc", 10)).toBe(0);
  });
});
