"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CircleHelp, Compass, MessageCircle, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { brand, salesWhatsappHref } from "@/config/brand";
import { cn } from "@/lib/utils";
import { useTenant } from "@/providers/tenant-provider";
import { useTours } from "@/providers/tour-provider";
import { type ChatOption, useHelpChat } from "./use-help-chat";

/** Botão "?" do topo: assistente de perguntas prontas, começando pela ajuda da tela aberta. */
export function HelpAssistant() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const { openPicker } = useTours();
  return (
    <>
      <Button data-tour="help-button" variant="ghost" size="icon" aria-label="Abrir a ajuda" title="Ajuda" onClick={() => setOpen(true)} className="hover:bg-sidebar-accent lg:hover:bg-muted">
        <CircleHelp className="size-5" />
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-md">
          {/* A conversa recomeça a cada vez, já com a tela de onde a pessoa veio. */}
          {open ? (
            <Conversation
              key={pathname}
              pathname={pathname}
              onNavigate={() => setOpen(false)}
              onTours={() => {
                setOpen(false);
                openPicker();
              }}
            />
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}

function Conversation({ pathname, onNavigate, onTours }: { pathname: string; onNavigate: () => void; onTours: () => void }) {
  const { active } = useTenant();
  const chat = useHelpChat(active.role, pathname);
  const [query, setQuery] = useState("");
  const end = useRef<HTMLDivElement>(null);
  // Com chaves: no Chrome atual, scrollIntoView devolve uma promessa, e o React a trataria como limpeza do efeito.
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [chat.messages.length]);

  function option(item: ChatOption) {
    const className = "rounded-full border bg-card px-3 py-2 text-left text-sm hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none";
    if (item.kind === "open") {
      return (
        <Link key={item.label} href={item.href} onClick={onNavigate} className={cn(className, "border-primary/40 font-medium text-primary")}>
          {item.label}
        </Link>
      );
    }
    if (item.kind === "support") {
      const about = chat.lastArticle ? ` Sobre: ${chat.lastArticle.title}.` : "";
      return (
        <a key={item.label} href={salesWhatsappHref(`Olá! Preciso de ajuda com o ${brand.name}.${about}`)} target="_blank" rel="noopener noreferrer" className={cn(className, "inline-flex items-center gap-1.5")}>
          <MessageCircle className="size-4 text-success" aria-hidden /> {item.label}
        </a>
      );
    }
    return (
      <button key={item.label} type="button" onClick={() => chat.choose(item)} className={className}>
        {item.label}
      </button>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <SheetHeader className="border-b px-4 py-3 pr-12">
        <SheetTitle>Ajuda</SheetTitle>
        <SheetDescription>Respostas rápidas sobre o {brand.name}.</SheetDescription>
        <Button variant="outline" size="sm" className="mt-1 self-start" onClick={onTours}>
          <Compass className="size-4" /> Fazer um tour guiado
        </Button>
      </SheetHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain bg-muted/40 p-4" aria-live="polite">
        {chat.messages.map((message, index) => (
          <div key={index} className={cn("max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm shadow-xs", message.from === "me" ? "self-end rounded-br-md bg-primary text-primary-foreground" : "self-start rounded-bl-md bg-card")}>
            <p>{message.text}</p>
            {message.steps ? (
              <ol className="mt-2 flex list-decimal flex-col gap-1.5 pl-5">
                {message.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            ) : null}
            {message.tips?.map((tip) => (
              <p key={tip} className="mt-2 rounded-lg bg-muted px-2.5 py-1.5 text-xs">
                Dica: {tip}
              </p>
            ))}
          </div>
        ))}
        <div className="flex flex-wrap gap-2">{chat.options.map(option)}</div>
        <div ref={end} />
      </div>
      <form
        className="flex gap-2 border-t p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
        onSubmit={(event) => {
          event.preventDefault();
          if (query.trim().length < 2) return;
          chat.search(query.trim());
          setQuery("");
        }}
      >
        <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ou digite uma palavra: cartão, orçamento…" aria-label="Buscar na ajuda" />
        <Button type="submit" size="icon" aria-label="Buscar">
          <Send className="size-4" />
        </Button>
      </form>
    </div>
  );
}
