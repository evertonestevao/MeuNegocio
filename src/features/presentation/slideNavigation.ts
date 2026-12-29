/** Regras puras da troca de slide: sem DOM, para dar para testar. */

export type SlideKey = "next" | "previous" | "first" | "last";

/** Tecla do teclado para a ação da apresentação. Shift+Espaço volta, como num documento. */
export function slideKeyAction(key: string, shiftKey: boolean): SlideKey | null {
  switch (key) {
    case "ArrowDown":
    case "ArrowRight":
    case "PageDown":
      return "next";
    case "ArrowUp":
    case "ArrowLeft":
    case "PageUp":
      return "previous";
    case " ":
      return shiftKey ? "previous" : "next";
    case "Home":
      return "first";
    case "End":
      return "last";
    default:
      return null;
  }
}

export function targetSlide(action: SlideKey, current: number, total: number): number {
  const last = Math.max(total - 1, 0);
  if (action === "first") return 0;
  if (action === "last") return last;
  const next = action === "next" ? current + 1 : current - 1;
  return Math.min(Math.max(next, 0), last);
}

/** Número do slide no endereço (#3 = terceiro). Fora do intervalo, começa do primeiro. */
export function slideFromHash(hash: string, total: number): number {
  const number = Number.parseInt(hash.replace(/^#/, ""), 10);
  if (!Number.isInteger(number) || number < 1 || number > total) return 0;
  return number - 1;
}
