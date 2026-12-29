import { Kalam } from "next/font/google";

/** Letra de mão do tour (texto e título). Sem preload: só baixa quando um tour abre. */
export const tourHandFont = Kalam({
  weight: ["400", "700"],
  subsets: ["latin"],
  display: "swap",
  preload: false,
  variable: "--font-tour-hand",
});
