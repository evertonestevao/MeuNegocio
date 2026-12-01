import Link from "next/link";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Building2, Hourglass, Minus, TrendingUp, UserMinus, Users, Wallet } from "lucide-react";
import type { DeltaDirection, DeltaTone, OverviewDelta, OverviewTile } from "@/services/adminOverviewService";

/** A cor diz se a mudança é boa ou ruim; a seta diz para onde o número foi. */
const TONE_CLASS: Record<DeltaTone, { className: string; sentence: string }> = {
  good: { className: "text-success", sentence: "melhor" },
  bad: { className: "text-destructive", sentence: "pior" },
  neutral: { className: "text-muted-foreground", sentence: "igual" },
};
const DIRECTION_ICON: Record<DeltaDirection, typeof Minus> = { up: ArrowUpRight, down: ArrowDownRight, flat: Minus };

/** Diferença com o período anterior: sinal, seta e texto, nunca só a cor. */
function Delta({ delta }: { delta: OverviewDelta }) {
  const style = TONE_CLASS[delta.tone];
  const Icon = DIRECTION_ICON[delta.direction];
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 text-sm">
      <span className={`inline-flex items-center gap-0.5 font-semibold tabular-nums ${style.className}`}>
        <Icon className="size-4" aria-hidden />
        {delta.change}
        <span className="sr-only"> ({style.sentence})</span>
      </span>
      <span className="text-muted-foreground">{delta.reference}</span>
    </p>
  );
}

type TileKey = OverviewTile["key"];

/** Ícone, cor e para onde o indicador leva (quando há uma tela com a lista). */
const LOOK: Record<Exclude<TileKey, "mrr">, { icon: typeof Users; className: string; href?: string }> = {
  subscribers: { icon: Users, className: "bg-success/15 text-success" },
  trialing: { icon: Hourglass, className: "bg-warning/15 text-warning" },
  newCompanies: { icon: Building2, className: "bg-info/15 text-info", href: "/admin/empresas" },
  canceled: { icon: UserMinus, className: "bg-muted text-muted-foreground" },
  pastDue: { icon: Wallet, className: "bg-success/15 text-success", href: "/admin/empresas?filtro=em-atraso" },
};

function TileBody({ tile }: { tile: OverviewTile }) {
  const look = LOOK[tile.key as Exclude<TileKey, "mrr">];
  const Icon = tile.alert ? AlertTriangle : look.icon;
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${tile.alert ? "bg-destructive/10 text-destructive" : look.className}`}>
          <Icon className="size-5" aria-hidden />
        </span>
        <p className="text-sm leading-tight font-medium text-muted-foreground">{tile.label}</p>
      </div>
      <p className={`font-heading text-3xl font-extrabold tracking-tight tabular-nums ${tile.alert ? "text-destructive" : ""}`}>{tile.value}</p>
      <div className="flex flex-col gap-0.5">
        {tile.delta ? <Delta delta={tile.delta} /> : null}
        {tile.hint ? <p className="text-sm text-muted-foreground">{tile.hint}</p> : null}
      </div>
    </>
  );
}

/** Receita em destaque e os demais indicadores com ícone e, quando faz sentido, a comparação. */
export function OverviewTiles({ tiles }: { tiles: OverviewTile[] }) {
  const revenue = tiles.find((tile) => tile.key === "mrr");
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {revenue ? (
        <section className="relative flex flex-col justify-between gap-6 overflow-hidden rounded-2xl bg-sidebar p-6 text-sidebar-foreground col-span-2 xl:row-span-2">
          <TrendingUp className="absolute -right-6 -bottom-8 size-48 text-sidebar-primary opacity-15" aria-hidden />
          <p className="flex items-center gap-2 text-sm font-medium">
            <span className="flex size-10 items-center justify-center rounded-xl bg-sidebar-primary text-sidebar-primary-foreground">
              <TrendingUp className="size-5" aria-hidden />
            </span>
            {revenue.label}
          </p>
          <p className="relative font-heading text-4xl font-extrabold tracking-tight sm:text-5xl">{revenue.value}</p>
          <p className="relative max-w-md text-sm opacity-80">{revenue.hint}</p>
        </section>
      ) : null}
      {tiles
        .filter((tile) => tile.key !== "mrr")
        .map((tile) => {
          const href = LOOK[tile.key as Exclude<TileKey, "mrr">].href;
          const className = `flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-xs ${tile.alert ? "border-destructive/50" : ""} ${tile.key === "pastDue" ? "col-span-2 flex-row flex-wrap items-center gap-x-5 xl:col-span-4" : ""}`;
          return href ? (
            <Link key={tile.key} href={href} className={`${className} transition-shadow hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none`}>
              <TileBody tile={tile} />
            </Link>
          ) : (
            <div key={tile.key} className={className}>
              <TileBody tile={tile} />
            </div>
          );
        })}
    </div>
  );
}
