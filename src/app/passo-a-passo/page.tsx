import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import { brand, salesWhatsappHref } from "@/config/brand";
import { DEFAULT_TRIAL_DAYS } from "@/config/paymentMethods";
import { WalkthroughPlayer } from "@/features/walkthrough/components/walkthrough-player";
import { WalkthroughSteps } from "@/features/walkthrough/components/walkthrough-steps";
import { walkthroughChapters, walkthroughIntro, walkthroughVideo } from "@/features/walkthrough/content";
import { isSignupOpen } from "@/server/signup";

// O cadastro aberto ou fechado vem do servidor: a página não pode ficar presa ao build.
export const dynamic = "force-dynamic";

const pageTitle = `${walkthroughIntro.title} — ${brand.name}`;

export const metadata: Metadata = {
  title: { absolute: pageTitle },
  description: walkthroughIntro.description,
  alternates: { canonical: "/passo-a-passo" },
  openGraph: { type: "website", locale: "pt_BR", url: "/passo-a-passo", siteName: brand.name, title: pageTitle, description: walkthroughIntro.description },
  twitter: { card: "summary_large_image", title: pageTitle, description: walkthroughIntro.description },
};

const YELLOW_BUTTON = "bg-sidebar-primary text-sidebar-primary-foreground hover:bg-sidebar-primary/90";

export default function WalkthroughPage() {
  const signupOpen = isSignupOpen();
  const contactHref = salesWhatsappHref(`Olá! Vi o passo a passo e quero conhecer o ${brand.name}.`);

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b bg-background">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-3 px-4">
          <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <BrandMark className="size-7" />
            {brand.name}
          </Link>
          <nav className="flex items-center gap-1 sm:gap-2" aria-label="Principal">
            <a href="/apresentacao" className="hidden px-2 text-sm text-muted-foreground hover:text-foreground sm:block">
              Apresentação
            </a>
            <a href="/demo" className="hidden px-2 text-sm text-muted-foreground hover:text-foreground sm:block">
              Demonstração
            </a>
            <Button size="sm" nativeButton={false} render={signupOpen ? <Link href="/comecar" /> : <a href={contactHref} target="_blank" rel="noreferrer" />}>
              {signupOpen ? `Testar ${DEFAULT_TRIAL_DAYS} dias grátis` : "Falar com a gente"}
            </Button>
          </nav>
        </div>
      </header>

      <main id="conteudo" className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-10 px-4 py-10 lg:py-14">
        <div className="flex max-w-3xl flex-col gap-3">
          <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{walkthroughIntro.title}</h1>
          <p className="text-pretty text-muted-foreground lg:text-lg">{walkthroughIntro.description}</p>
        </div>
        <WalkthroughPlayer video={walkthroughVideo} chapters={walkthroughChapters} />
        <section className="flex flex-col gap-4">
          <h2 className="text-2xl font-semibold tracking-tight">Cada passo, por escrito</h2>
          <WalkthroughSteps chapters={walkthroughChapters} />
        </section>
        <section className="flex flex-col items-center gap-4 rounded-2xl bg-sidebar px-4 py-12 text-center text-sidebar-foreground">
          <h2 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">Faça o seu primeiro orçamento</h2>
          <div className="flex flex-wrap justify-center gap-3">
            <Button size="lg" className={YELLOW_BUTTON} nativeButton={false} render={signupOpen ? <Link href="/comecar" /> : <a href={contactHref} target="_blank" rel="noreferrer" />}>
              {signupOpen ? `Testar ${DEFAULT_TRIAL_DAYS} dias grátis` : "Quero contratar"} <ArrowRight className="size-4" aria-hidden />
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="border-sidebar-border bg-transparent text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground dark:bg-transparent"
              nativeButton={false}
              render={<a href="/demo" />}
            >
              Ver demonstração
            </Button>
          </div>
        </section>
      </main>
    </div>
  );
}
