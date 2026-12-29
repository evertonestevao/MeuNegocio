import type { MetadataRoute } from "next";
import { brand } from "@/config/brand";

/**
 * Regras para buscadores (Google, Bing). Só a produção é indexada: o stage (mini PC) e as
 * prévias da Vercel ficam fora, para o Google não achar uma cópia do site em outro endereço.
 * A Vercel define VERCEL_ENV=production só no deploy da master.
 */
export function isIndexable(env: Record<string, string | undefined> = process.env): boolean {
  return env.VERCEL_ENV === "production";
}

/** Páginas públicas que entram no sitemap. Tudo o mais é tela do sistema ou link privado. */
export const SITEMAP_PATHS = ["/", "/apresentacao", "/passo-a-passo", "/terms", "/privacy", "/refund"] as const;

/** Áreas que não interessam a buscadores: sistema logado, links privados, cadastro e API. */
export const CRAWLER_BLOCKED_PREFIXES = [
  "/api/",
  "/dashboard",
  "/admin",
  "/vendedor",
  "/demo",
  "/orcamento/",
  "/r/",
  "/invites",
  "/auth/",
  "/accept-terms",
  "/acesso-suspenso",
  "/escolher-area",
  "/empresa-suspensa",
  "/onboarding",
  "/assinar",
  "/comecar",
  "/reset-password",
] as const;

export function absoluteUrl(path: string): string {
  return new URL(path, brand.url).toString();
}

export function buildRobots(indexable: boolean): MetadataRoute.Robots {
  if (!indexable) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: [...CRAWLER_BLOCKED_PREFIXES] },
    sitemap: absoluteUrl("/sitemap.xml"),
    host: brand.url,
  };
}

export function buildSitemap(): MetadataRoute.Sitemap {
  return SITEMAP_PATHS.map((path) => ({
    url: absoluteUrl(path),
    changeFrequency: path === "/" ? "weekly" : path === "/apresentacao" || path === "/passo-a-passo" ? "monthly" : "yearly",
    priority: path === "/" ? 1 : path === "/apresentacao" || path === "/passo-a-passo" ? 0.7 : 0.3,
  }));
}
