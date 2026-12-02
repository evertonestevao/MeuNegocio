import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { navItems } from "@/components/app-shell/nav-items";
import { HELP_ARTICLES } from "./articles";
import { HELP_CATEGORIES } from "./categories";
import { articleForScreen, articlesFor, findArticle, searchArticles } from "./lookup";

/**
 * Mantém a Central de Ajuda em dia com o sistema: tela nova no menu sem artigo, artigo apontando para
 * tela que não existe ou papel que não vê a tela do próprio artigo fazem o teste falhar.
 */
const routeExists = (route: string) => existsSync(path.join(process.cwd(), "src/app", route));

describe("Central de Ajuda em dia com o sistema", () => {
  it("toda tela do menu tem artigo, para cada papel que a vê", () => {
    for (const item of navItems) {
      for (const role of item.roles) {
        expect(articleForScreen(item.href, role), `${item.title} (${role}) sem artigo de ajuda`).not.toBeNull();
      }
    }
  });

  it("toda tela citada nos artigos existe", () => {
    for (const article of HELP_ARTICLES) {
      for (const screen of article.screens) expect(routeExists(screen), `${article.slug}: ${screen} não existe`).toBe(true);
    }
  });

  it("slugs únicos, categorias conhecidas e conteúdo curto o bastante para ler no celular", () => {
    const slugs = HELP_ARTICLES.map((article) => article.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    const categories = new Set(HELP_CATEGORIES.map((category) => category.key));
    for (const article of HELP_ARTICLES) {
      expect(categories.has(article.category), article.slug).toBe(true);
      expect(article.slug).toMatch(/^[a-z0-9-]+$/);
      expect(article.steps.length, article.slug).toBeGreaterThanOrEqual(2);
      expect(article.steps.length, article.slug).toBeLessThanOrEqual(7);
      for (const step of article.steps) expect(step.length, `${article.slug}: passo longo`).toBeLessThanOrEqual(220);
      expect(article.keywords.length, article.slug).toBeGreaterThan(0);
    }
  });

  it("cada categoria tem artigo", () => {
    for (const category of HELP_CATEGORIES) expect(HELP_ARTICLES.some((article) => article.category === category.key), category.key).toBe(true);
  });
});

describe("busca e ajuda da tela", () => {
  it("acha sem acento e sem maiúscula, com o título primeiro", () => {
    expect(searchArticles("CARTAO", "owner")[0].slug).toBe("cartoes");
    expect(searchArticles("orcamento whatsapp", "owner")[0].slug).toBe("criar-e-enviar-orcamento");
    expect(searchArticles("x", "owner")).toEqual([]);
    expect(searchArticles("palavrainexistente", "owner")).toEqual([]);
  });

  it("o técnico não vê artigo do escritório, nem pela busca nem pelo endereço", () => {
    expect(searchArticles("gasto", "technician")).toEqual([]);
    expect(findArticle("lancar-gasto", "technician")).toBeNull();
    expect(articlesFor("technician").map((article) => article.slug)).toContain("ordem-de-servico");
  });

  it("a tela aberta escolhe a rota mais específica", () => {
    expect(articleForScreen("/dashboard", "owner")?.slug).toBe("comece-por-aqui");
    expect(articleForScreen("/dashboard/quotes/123", "owner")?.slug).toBe("criar-e-enviar-orcamento");
    expect(articleForScreen("/dashboard/work-orders/abc", "technician")?.slug).toBe("ordem-de-servico");
    expect(articleForScreen("/dashboard/expenses", "member")).toBeNull();
  });
});
