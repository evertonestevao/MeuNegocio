import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Lightbulb } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { brand, salesWhatsappHref } from "@/config/brand";
import { HELP_ARTICLES } from "@/features/help/articles";
import { HELP_CATEGORIES } from "@/features/help/categories";
import { articlesFor, findArticle } from "@/features/help/lookup";
import { WalkthroughPlayer } from "@/features/walkthrough/components/walkthrough-player";
import { WalkthroughSteps } from "@/features/walkthrough/components/walkthrough-steps";
import { walkthroughChapters, walkthroughVideo } from "@/features/walkthrough/content";
import { getActiveTenant } from "@/server/tenant";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const article = HELP_ARTICLES.find((item) => item.slug === slug);
  return { title: article ? `Ajuda: ${article.title}` : "Ajuda" };
}

export default async function HelpArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { active } = await getActiveTenant();
  if (!active) return null;
  const article = findArticle((await params).slug, active.role);
  if (!article) notFound();
  const related = articlesFor(active.role).filter((item) => item.category === article.category && item.slug !== article.slug);
  const category = HELP_CATEGORIES.find((item) => item.key === article.category)?.label;

  return (
    <div className={`mx-auto flex w-full flex-col gap-6 ${article.video ? "max-w-5xl" : "max-w-2xl"}`}>
      <Link href="/dashboard/ajuda" className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" /> Ajuda
      </Link>
      <div>
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{category}</p>
        <h1 className="font-heading text-2xl font-extrabold tracking-tight">{article.title}</h1>
        <p className="mt-1 text-muted-foreground">{article.summary}</p>
      </div>
      {article.video === "walkthrough" ? <WalkthroughPlayer video={walkthroughVideo} chapters={walkthroughChapters} /> : null}
      <Card>
        <CardContent>
          <ol className="flex flex-col gap-4">
            {article.steps.map((step, index) => (
              <li key={step} className="flex gap-3">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">{index + 1}</span>
                <span className="pt-0.5">{step}</span>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
      {article.tips?.length ? (
        <div className="flex flex-col gap-2 rounded-2xl bg-warning/10 p-4">
          {article.tips.map((tip) => (
            <p key={tip} className="flex gap-2 text-sm">
              <Lightbulb className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden /> {tip}
            </p>
          ))}
        </div>
      ) : null}
      {article.video === "walkthrough" ? (
        <div className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-muted-foreground">Cada passo, por escrito</h2>
          <WalkthroughSteps chapters={walkthroughChapters} />
        </div>
      ) : null}
      {related.length ? (
        <div className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold text-muted-foreground">Veja também</h2>
          {related.map((item) => (
            <Link key={item.slug} href={`/dashboard/ajuda/${item.slug}`} className="text-sm text-primary underline-offset-4 hover:underline">
              {item.title}
            </Link>
          ))}
        </div>
      ) : null}
      <Button variant="outline" className="w-fit" nativeButton={false} render={<a href={salesWhatsappHref(`Olá! Preciso de ajuda com o ${brand.name}. Sobre: ${article.title}.`)} target="_blank" rel="noopener noreferrer" />}>
        Ainda com dúvida? Falar com o suporte
      </Button>
    </div>
  );
}
