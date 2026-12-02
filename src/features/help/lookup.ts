import { searchTerms } from "@/lib/search";
import type { RoleCode } from "@/types/database";
import type { HelpArticle } from "@/types/help";
import { HELP_ARTICLES } from "./articles";

/** Artigos que o papel vê. */
export function articlesFor(role: RoleCode, articles: HelpArticle[] = HELP_ARTICLES): HelpArticle[] {
  return articles.filter((article) => !article.roles || article.roles.includes(role));
}

export function findArticle(slug: string, role: RoleCode, articles: HelpArticle[] = HELP_ARTICLES): HelpArticle | null {
  return articlesFor(role, articles).find((article) => article.slug === slug) ?? null;
}

const normalize = (text: string) => searchTerms(text).text;

/**
 * Busca sem acento e sem maiúsculas. Cada palavra digitada precisa aparecer no artigo; o título e as
 * palavras-chave pesam mais que o texto dos passos.
 */
export function searchArticles(query: string, role: RoleCode, articles: HelpArticle[] = HELP_ARTICLES): HelpArticle[] {
  const words = normalize(query).split(" ").filter((word) => word.length >= 2);
  if (words.length === 0) return [];
  return articlesFor(role, articles)
    .map((article) => {
      const head = normalize(`${article.title} ${article.keywords.join(" ")}`);
      const body = normalize(`${article.summary} ${article.steps.join(" ")} ${(article.tips ?? []).join(" ")}`);
      let score = 0;
      for (const word of words) {
        if (head.includes(word)) score += 3;
        else if (body.includes(word)) score += 1;
        else return { article, score: 0 };
      }
      return { article, score };
    })
    .filter((item) => item.score > 0)
    .toSorted((a, b) => b.score - a.score)
    .map((item) => item.article);
}

/** Ajuda da tela aberta: o artigo com a rota mais específica que bate com o endereço. */
export function articleForScreen(pathname: string, role: RoleCode, articles: HelpArticle[] = HELP_ARTICLES): HelpArticle | null {
  let best: { article: HelpArticle; length: number } | null = null;
  for (const article of articlesFor(role, articles)) {
    for (const screen of article.screens) {
      const matches = screen === "/dashboard" ? pathname === screen : pathname === screen || pathname.startsWith(`${screen}/`);
      if (matches && (!best || screen.length > best.length)) best = { article, length: screen.length };
    }
  }
  return best?.article ?? null;
}
