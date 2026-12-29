import { describe, expect, it } from "vitest";
import { brand } from "./brand";
import { buildRobots, buildSitemap, CRAWLER_BLOCKED_PREFIXES, isIndexable, SITEMAP_PATHS } from "./seo";

describe("seo", () => {
  it("só indexa o deploy de produção da Vercel", () => {
    expect(isIndexable({ VERCEL_ENV: "production" })).toBe(true);
    expect(isIndexable({ VERCEL_ENV: "preview" })).toBe(false);
    expect(isIndexable({})).toBe(false);
  });

  it("fora da produção, bloqueia o site inteiro e não anuncia sitemap", () => {
    const robots = buildRobots(false);
    expect(robots.rules).toEqual({ userAgent: "*", disallow: "/" });
    expect(robots.sitemap).toBeUndefined();
  });

  it("na produção, libera a página inicial, esconde o sistema e aponta o sitemap com www", () => {
    const robots = buildRobots(true);
    expect(robots.rules).toMatchObject({ userAgent: "*", allow: "/" });
    expect(brand.url.startsWith("https://www.")).toBe(true);
    expect(robots.sitemap).toBe(`${brand.url}/sitemap.xml`);
    for (const prefix of ["/dashboard", "/admin", "/orcamento/", "/api/"]) {
      expect(CRAWLER_BLOCKED_PREFIXES).toContain(prefix);
    }
  });

  it("nenhuma página do sitemap fica bloqueada no robots", () => {
    for (const path of SITEMAP_PATHS) {
      expect(CRAWLER_BLOCKED_PREFIXES.some((prefix) => path.startsWith(prefix))).toBe(false);
    }
    expect(buildSitemap().map((entry) => entry.url)).toEqual([
      `${brand.url}/`,
      `${brand.url}/apresentacao`,
      `${brand.url}/passo-a-passo`,
      `${brand.url}/terms`,
      `${brand.url}/privacy`,
      `${brand.url}/refund`,
    ]);
  });
});
