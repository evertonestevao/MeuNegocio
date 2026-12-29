import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { brand, salesWhatsappHref } from "@/config/brand";
import { HELP_CATEGORIES } from "@/features/help/categories";
import { ToursHelpCard } from "@/features/tours/components/tours-help-card";
import { articlesFor, searchArticles } from "@/features/help/lookup";
import { getActiveTenant } from "@/server/tenant";
import type { HelpArticle } from "@/types/help";

export const metadata: Metadata = { title: "Ajuda" };

function ArticleList({ articles }: { articles: HelpArticle[] }) {
  return (
    <ul className="flex flex-col divide-y">
      {articles.map((article) => (
        <li key={article.slug}>
          <Link href={`/dashboard/ajuda/${article.slug}`} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-3 hover:bg-muted/60">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-medium">{article.title}</span>
              <span className="text-sm text-muted-foreground">{article.summary}</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Central de Ajuda: busca e artigos por assunto, só os que o papel da pessoa usa. */
export default async function HelpPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { active } = await getActiveTenant();
  if (!active) return null;
  const query = ((await searchParams).q ?? "").slice(0, 80);
  const articles = articlesFor(active.role);
  const results = query ? searchArticles(query, active.role) : null;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-heading text-2xl font-extrabold tracking-tight">Ajuda</h1>
        <p className="text-sm text-muted-foreground">Passo a passo das tarefas do dia a dia. Toque no ? no topo de qualquer tela para a ajuda daquela tela.</p>
      </div>
      <form action="/dashboard/ajuda" className="flex gap-2">
        <Input name="q" defaultValue={query} placeholder="O que você quer fazer? Ex.: cartão, orçamento, recibo" aria-label="Buscar na ajuda" className="h-11" />
        <Button type="submit" className="h-11">
          <Search className="size-4" /> Buscar
        </Button>
      </form>

      {results ? null : <ToursHelpCard />}

      {results ? (
        <Card>
          <CardContent className="flex flex-col gap-2">
            <h2 className="font-medium">{results.length ? `Resultados para “${query}”` : `Nada encontrado para “${query}”`}</h2>
            {results.length ? <ArticleList articles={results} /> : <p className="text-sm text-muted-foreground">Tente outra palavra ou fale com o suporte.</p>}
            <Link href="/dashboard/ajuda" className="text-sm text-primary underline-offset-4 hover:underline">
              Ver todos os assuntos
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {HELP_CATEGORIES.map((category) => {
            const list = articles.filter((article) => article.category === category.key);
            return list.length ? (
              <Card key={category.key} className={category.key === "comece" ? "ring-2 ring-primary/30 lg:col-span-2" : undefined}>
                <CardContent className="flex flex-col gap-1">
                  <h2 className="font-heading text-lg font-bold">{category.label}</h2>
                  <ArticleList articles={list} />
                </CardContent>
              </Card>
            ) : null;
          })}
        </div>
      )}

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">Não achou o que procurava?</p>
          <Button variant="outline" nativeButton={false} render={<a href={salesWhatsappHref(`Olá! Preciso de ajuda com o ${brand.name}.`)} target="_blank" rel="noopener noreferrer" />}>
            Falar com o suporte
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
