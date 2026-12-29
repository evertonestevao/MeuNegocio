import type { CSSProperties } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, ChevronDown, MessageCircle } from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import { brand, salesWhatsappHref } from "@/config/brand";
import { DEFAULT_TRIAL_DAYS } from "@/config/paymentMethods";
import { BrowserFrame, PhoneFrame } from "@/features/marketing/components/device-frames";
import { SampleCharts } from "@/features/marketing/components/sample-charts";
import { SampleServiceResult } from "@/features/marketing/components/sample-service-result";
import { benefits, hero, journey, pains, profitPitch, showcases } from "@/features/marketing/content";
import { PresentationDeck, type PresentationSlide } from "@/features/presentation/components/presentation-deck";
import { presentationFaq, presentationHeadings, presentationIntro } from "@/features/presentation/content";
import { isSignupOpen } from "@/server/signup";

// O cadastro aberto ou fechado vem do servidor: a página não pode ficar presa ao build.
export const dynamic = "force-dynamic";

const pageTitle = `Apresentação — ${brand.name}`;

export const metadata: Metadata = {
  title: { absolute: pageTitle },
  description: hero.description,
  alternates: { canonical: "/apresentacao" },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    url: "/apresentacao",
    siteName: brand.name,
    title: pageTitle,
    description: hero.description,
  },
  twitter: { card: "summary_large_image", title: pageTitle, description: hero.description },
};

const YELLOW_BUTTON = "bg-sidebar-primary text-sidebar-primary-foreground hover:bg-sidebar-primary/90";
const DARK_OUTLINE =
  "border-sidebar-border bg-transparent text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground dark:bg-transparent";

function delay(ms: number) {
  return { "--deck-delay": `${ms}ms` } as CSSProperties;
}

function Eyebrow({ children, className = "text-info" }: { children: React.ReactNode; className?: string }) {
  return <p className={`deck-rise text-sm font-semibold ${className}`}>{children}</p>;
}

function CheckList({ items, className = "" }: { items: string[]; className?: string }) {
  return (
    <ul className={`flex flex-col gap-2 ${className}`}>
      {items.map((item, index) => (
        <li key={item} style={delay(200 + index * 60)} className="deck-rise flex items-start gap-2">
          <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
          {item}
        </li>
      ))}
    </ul>
  );
}

export default async function PresentationPage() {
  const signupOpen = isSignupOpen();
  const contactHref = salesWhatsappHref(`Olá! Vi a apresentação e quero conhecer o ${brand.name} para a minha empresa.`);

  const cover: PresentationSlide = {
    id: "inicio",
    label: "Início",
    tone: "dark",
    content: (
      <div className="flex flex-col items-center gap-6 text-center">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_55%_at_50%_20%,color-mix(in_oklch,var(--sidebar-primary)_24%,transparent),transparent)]"
          aria-hidden
        />
        <BrandMark className="deck-rise relative size-16 sm:size-20" />
        <p style={delay(60)} className="deck-rise relative rounded-full border border-sidebar-border px-3 py-1 text-sm text-sidebar-foreground/85">
          {hero.eyebrow}
        </p>
        <h1 style={delay(120)} className="deck-rise relative max-w-4xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl">
          {hero.title}
        </h1>
        <p style={delay(180)} className="deck-rise relative max-w-2xl text-pretty text-sidebar-foreground/80 lg:text-lg">
          {hero.description}
        </p>
        <ul style={delay(240)} className="deck-rise relative flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm text-sidebar-foreground/80">
          {hero.highlights.map((item) => (
            <li key={item} className="flex items-center gap-1.5">
              <Check className="size-4 text-sidebar-primary" aria-hidden />
              {item}
            </li>
          ))}
        </ul>
        <p style={delay(400)} className="deck-fade relative mt-6 flex flex-col items-center gap-1 text-sm text-sidebar-foreground/65">
          {presentationIntro.hint}
          <ChevronDown className="size-5 motion-safe:animate-bounce" aria-hidden />
        </p>
      </div>
    ),
  };

  const painSlide: PresentationSlide = {
    id: "dores",
    label: "O dia a dia sem sistema",
    tone: "light",
    content: (
      <div className="flex flex-col gap-10">
        <h2 className="deck-rise max-w-3xl text-3xl font-semibold tracking-tight text-balance sm:text-4xl lg:text-5xl">{presentationHeadings.pains}</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {pains.map((pain, index) => (
            <div
              key={pain.title}
              style={delay(150 + index * 100)}
              className="deck-rise flex flex-col gap-2 rounded-xl border border-t-4 border-t-sidebar-primary bg-card p-6 shadow-sm"
            >
              <h3 className="text-lg font-medium">{pain.title}</h3>
              <p className="text-muted-foreground">{pain.description}</p>
            </div>
          ))}
        </div>
      </div>
    ),
  };

  const profitSlide: PresentationSlide = {
    id: "lucro",
    label: profitPitch.eyebrow,
    tone: "muted",
    content: (
      <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
        <div className="flex flex-col gap-5">
          <Eyebrow className="text-success">{profitPitch.eyebrow}</Eyebrow>
          <h2 style={delay(60)} className="deck-rise text-3xl font-semibold tracking-tight text-balance sm:text-4xl lg:text-5xl">
            {profitPitch.title}
          </h2>
          <p style={delay(120)} className="deck-rise text-pretty text-muted-foreground lg:text-lg">
            {profitPitch.description}
          </p>
          <CheckList items={profitPitch.points} />
        </div>
        <div style={delay(200)} className="deck-rise">
          <SampleServiceResult />
        </div>
      </div>
    ),
  };

  const journeySlide: PresentationSlide = {
    id: "caminho",
    label: presentationHeadings.journey,
    tone: "dark",
    content: (
      <div className="flex flex-col gap-10">
        <h2 className="deck-rise text-3xl font-semibold tracking-tight text-balance sm:text-4xl lg:text-5xl">{presentationHeadings.journey}</h2>
        <ol className="grid gap-6 sm:grid-cols-2 lg:grid-cols-5" aria-label="O caminho de um serviço">
          {journey.map((step, index) => (
            <li key={step.title} style={delay(120 + index * 90)} className="deck-rise flex flex-col gap-2">
              <span className="flex size-10 items-center justify-center rounded-full bg-sidebar-primary text-lg font-semibold text-sidebar-primary-foreground">
                {index + 1}
              </span>
              <p className="text-lg font-medium">{step.title}</p>
              <p className="text-sm text-sidebar-foreground/75">{step.description}</p>
            </li>
          ))}
        </ol>
      </div>
    ),
  };

  const screenSlides: PresentationSlide[] = showcases.map((item, index) => ({
    id: `tela-${index + 1}`,
    label: item.eyebrow,
    tone: index % 2 === 0 ? "light" : "muted",
    content: (
      <div className="grid items-center gap-8 lg:grid-cols-5 lg:gap-12">
        <div className={`flex min-w-0 flex-col gap-4 lg:col-span-2 ${index % 2 === 1 ? "lg:order-last" : ""}`}>
          <Eyebrow>{item.eyebrow}</Eyebrow>
          <h2 style={delay(60)} className="deck-rise text-3xl font-semibold tracking-tight text-balance lg:text-4xl">
            {item.title}
          </h2>
          <p style={delay(120)} className="deck-rise text-pretty text-muted-foreground">
            {item.description}
          </p>
          <CheckList items={item.points} className="text-sm" />
        </div>
        <div style={delay(150)} className="deck-rise flex min-w-0 justify-center lg:col-span-3">
          {item.device === "phone" ? (
            <PhoneFrame src={item.image} alt={item.alt} sizes="300px" className="w-[min(18rem,calc((100dvh-11rem)/2.2))]" />
          ) : (
            <BrowserFrame src={item.image} alt={item.alt} sizes="(max-width: 1024px) 100vw, 700px" className="w-full max-w-[calc((100dvh-12rem)*1.6)]" />
          )}
        </div>
      </div>
    ),
  }));

  const numbersSlide: PresentationSlide = {
    id: "numeros",
    label: "Números da empresa",
    tone: "muted",
    content: (
      <div className="flex flex-col gap-8">
        <div className="flex flex-col gap-2">
          <h2 className="deck-rise max-w-3xl text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{presentationHeadings.numbers}</h2>
          <p style={delay(80)} className="deck-rise max-w-2xl text-muted-foreground">
            {presentationHeadings.numbersNote}
          </p>
        </div>
        <div style={delay(160)} className="deck-rise">
          <SampleCharts />
        </div>
      </div>
    ),
  };

  const benefitsSlide: PresentationSlide = {
    id: "funcoes",
    label: presentationHeadings.benefits,
    tone: "light",
    content: (
      <div className="flex flex-col gap-8">
        <h2 className="deck-rise text-3xl font-semibold tracking-tight sm:text-4xl">{presentationHeadings.benefits}</h2>
        <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
          {benefits.map((benefit, index) => (
            <div key={benefit.title} style={delay(80 + index * 50)} className="deck-rise flex gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-info/12 text-info">
                <benefit.icon className="size-5" aria-hidden />
              </span>
              <div className="flex min-w-0 flex-col gap-1">
                <h3 className="font-medium">{benefit.title}</h3>
                <p className="text-sm text-muted-foreground">{benefit.description}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    ),
  };

  const faqSlide: PresentationSlide = {
    id: "duvidas",
    label: "Dúvidas",
    tone: "muted",
    content: (
      <div className="flex flex-col gap-8">
        <h2 className="deck-rise text-3xl font-semibold tracking-tight sm:text-4xl">{presentationHeadings.faq}</h2>
        <dl className="grid gap-x-10 gap-y-6 md:grid-cols-2">
          {presentationFaq().map((item, index) => (
            <div key={item.question} style={delay(80 + index * 60)} className="deck-rise flex flex-col gap-1.5">
              <dt className="font-medium">{item.question}</dt>
              <dd className="text-sm text-muted-foreground">{item.answer}</dd>
            </div>
          ))}
        </dl>
      </div>
    ),
  };

  const closingSlide: PresentationSlide = {
    id: "comecar",
    label: "Começar",
    tone: "dark",
    content: (
      <div className="flex flex-col items-center gap-6 text-center">
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_70%_at_50%_100%,color-mix(in_oklch,var(--sidebar-primary)_22%,transparent),transparent)]"
          aria-hidden
        />
        <BrandMark className="deck-rise relative size-14" />
        <h2 style={delay(60)} className="deck-rise relative text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
          {presentationHeadings.closing}
        </h2>
        <p style={delay(120)} className="deck-rise relative max-w-xl text-pretty text-sidebar-foreground/80 lg:text-lg">
          {presentationHeadings.closingDescription}
        </p>
        {/* Botões só aparecem por opacidade: nunca mudam de lugar embaixo do clique. */}
        <div style={delay(200)} className="deck-fade relative flex flex-wrap justify-center gap-3">
          <Button
            size="lg"
            className={YELLOW_BUTTON}
            nativeButton={false}
            render={signupOpen ? <Link href="/comecar" /> : <a href={contactHref} target="_blank" rel="noreferrer" />}
          >
            {signupOpen ? `Testar ${DEFAULT_TRIAL_DAYS} dias grátis` : "Quero contratar"} <ArrowRight className="size-4" aria-hidden />
          </Button>
          <Button size="lg" variant="outline" className={DARK_OUTLINE} nativeButton={false} render={<a href="/passo-a-passo" />}>
            Ver o passo a passo
          </Button>
          <Button size="lg" variant="outline" className={DARK_OUTLINE} nativeButton={false} render={<a href="/demo" />}>
            Ver demonstração
          </Button>
          {signupOpen ? (
            <Button size="lg" variant="outline" className={DARK_OUTLINE} nativeButton={false} render={<a href={contactHref} target="_blank" rel="noreferrer" />}>
              <MessageCircle className="size-4" aria-hidden /> Falar pelo WhatsApp
            </Button>
          ) : null}
        </div>
        <p style={delay(260)} className="deck-fade relative text-sm text-sidebar-foreground/65">
          {brand.url.replace(/^https:\/\//, "")}
        </p>
      </div>
    ),
  };

  const slides = [cover, painSlide, profitSlide, journeySlide, ...screenSlides, numbersSlide, benefitsSlide, faqSlide, closingSlide];

  return (
    <main id="conteudo">
      <PresentationDeck slides={slides} />
    </main>
  );
}
