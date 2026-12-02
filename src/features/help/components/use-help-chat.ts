"use client";

import { useState } from "react";
import { HELP_CATEGORIES } from "@/features/help/categories";
import { articleForScreen, articlesFor, searchArticles } from "@/features/help/lookup";
import type { RoleCode } from "@/types/database";
import type { HelpArticle, HelpCategory } from "@/types/help";

export type ChatOption =
  | { kind: "article"; label: string; article: HelpArticle }
  | { kind: "category"; label: string; category: HelpCategory }
  | { kind: "start"; label: string }
  | { kind: "support"; label: string }
  | { kind: "open"; label: string; href: string };

export type ChatMessage = { from: "bot" | "me"; text: string; steps?: string[]; tips?: string[] };

const SUPPORT: ChatOption = { kind: "support", label: "Falar com o suporte" };
const START: ChatOption = { kind: "start", label: "Outra dúvida" };

/** Conversa de perguntas prontas: as respostas vêm dos artigos da Central de Ajuda, nunca inventadas. */
export function useHelpChat(role: RoleCode, pathname: string) {
  const greeting = (): { messages: ChatMessage[]; options: ChatOption[] } => {
    const screen = articleForScreen(pathname, role);
    const categories = HELP_CATEGORIES.filter((category) => articlesFor(role).some((article) => article.category === category.key));
    return {
      messages: [{ from: "bot", text: screen ? "Oi! Quer ajuda com esta tela ou com outro assunto?" : "Oi! Sobre o que é a sua dúvida?" }],
      options: [
        ...(screen ? [{ kind: "article" as const, label: `Ajuda desta tela: ${screen.title}`, article: screen }] : []),
        ...categories.map((category) => ({ kind: "category" as const, label: category.label, category: category.key })),
        SUPPORT,
      ],
    };
  };
  const [state, setState] = useState(greeting);
  const [lastArticle, setLastArticle] = useState<HelpArticle | null>(null);

  function say(me: string, reply: ChatMessage[], options: ChatOption[]) {
    setState((current) => ({ messages: [...current.messages, { from: "me", text: me }, ...reply], options }));
  }

  function choose(option: ChatOption) {
    if (option.kind === "start") {
      setLastArticle(null);
      const fresh = greeting();
      return say(option.label, fresh.messages, fresh.options);
    }
    if (option.kind === "category") {
      const list = articlesFor(role).filter((article) => article.category === option.category);
      return say(option.label, [{ from: "bot", text: "Escolha a dúvida:" }], [...list.map((article) => ({ kind: "article" as const, label: article.title, article })), START]);
    }
    if (option.kind === "article") {
      setLastArticle(option.article);
      const { article } = option;
      return say(
        option.label.replace(/^Ajuda desta tela: /, ""),
        [{ from: "bot", text: article.summary, steps: article.steps, tips: article.tips }],
        [{ kind: "open", label: "Abrir o artigo completo", href: `/dashboard/ajuda/${article.slug}` }, START, SUPPORT],
      );
    }
  }

  function search(query: string) {
    const found = searchArticles(query, role).slice(0, 5);
    say(
      query,
      [{ from: "bot", text: found.length ? "Achei isto:" : "Não achei nada com essas palavras. Tente outra palavra ou fale com o suporte." }],
      [...found.map((article) => ({ kind: "article" as const, label: article.title, article })), START, SUPPORT],
    );
  }

  return { ...state, choose, search, lastArticle };
}
