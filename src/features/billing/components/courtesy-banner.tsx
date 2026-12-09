import Link from "next/link";
import { Gift } from "lucide-react";
import { formatDate } from "@/lib/dates";

/** Faixa dos últimos dias da cortesia com prazo: quando acaba e, para o proprietário, o atalho para escolher o plano. */
export function CourtesyBanner({ endsOn, daysLeft, canSubscribe }: { endsOn: string; daysLeft: number; canSubscribe: boolean }) {
  const when =
    daysLeft <= 0 ? "Hoje é o último dia da sua cortesia" : daysLeft === 1 ? "Sua cortesia acaba amanhã" : `Sua cortesia acaba em ${daysLeft} dias`;
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-primary/10 px-3 py-2 text-sm">
      <span className="flex items-center gap-2">
        <Gift className="size-4 shrink-0 text-primary" />
        {when} (até {formatDate(endsOn)}). {canSubscribe ? "Escolha o seu plano para continuar sem interrupção." : "Fale com o proprietário para escolher o plano."}
      </span>
      {canSubscribe ? (
        <Link href="/assinar" className="font-semibold text-primary hover:underline">
          Escolher meu plano
        </Link>
      ) : null}
    </div>
  );
}
