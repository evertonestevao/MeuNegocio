import { formatMonth } from "@/lib/calendar";
import { formatCents } from "@/lib/money";
import type { Projection } from "@/services/financeService";

const signed = (cents: number) => `${cents > 0 ? "+" : cents < 0 ? "−" : ""}${formatCents(Math.abs(cents))}`;
const tone = (cents: number) => (cents < 0 ? "text-destructive" : cents > 0 ? "text-success" : "text-muted-foreground");

/** Os números do gráfico "Próximos 6 meses", mês a mês, com o saldo que vai sobrando e o aviso quando falta. */
export function ProjectionTable({ projection }: { projection: Projection }) {
  const tightest = projection.months.reduce((worst, month) => (month.cumulativeCents < worst.cumulativeCents ? month : worst), projection.months[0]);
  return (
    <div className="flex flex-col gap-3 text-sm">
      <ul className="flex flex-col divide-y" aria-label="Próximos 6 meses, mês a mês">
        <li className="hidden grid-cols-[1fr_repeat(3,minmax(0,7rem))] gap-2 pb-2 text-xs font-medium text-muted-foreground sm:grid">
          <span>Mês</span>
          <span className="text-right">Recebimentos</span>
          <span className="text-right">Gastos</span>
          <span className="text-right">Saldo</span>
        </li>
        {projection.months.map((month, index) => (
          // No celular: mês e saldo na primeira linha, recebimentos e gastos embaixo.
          <li key={month.start} className="grid grid-cols-2 gap-x-2 gap-y-0.5 py-2 sm:grid-cols-[1fr_repeat(3,minmax(0,7rem))] sm:items-center">
            <span className="font-medium first-letter:uppercase">
              {formatMonth(month.start).replace(/ de \d{4}$/, "")}
              {index === 0 ? <span className="block text-xs font-normal text-muted-foreground">a partir de hoje</span> : null}
            </span>
            <span className={`text-right font-semibold tabular-nums sm:order-last ${tone(month.cumulativeCents)}`}>
              <span className="text-xs font-normal text-muted-foreground sm:hidden">Saldo </span>
              {signed(month.cumulativeCents)}
            </span>
            <span className="text-xs text-muted-foreground tabular-nums sm:text-right sm:text-sm sm:text-foreground">
              <span className="sm:hidden">Recebe </span>
              {formatCents(month.inCents)}
            </span>
            <span className="text-right text-xs text-muted-foreground tabular-nums sm:text-sm sm:text-foreground">
              <span className="sm:hidden">Paga </span>
              {formatCents(month.outCents)}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">Saldo: recebimentos menos gastos, somados desde hoje. Não conta o dinheiro que já está no banco.</p>
      {tightest && tightest.cumulativeCents < 0 ? (
        <p className="rounded-lg bg-destructive/10 px-3 py-2">
          Até {formatMonth(tightest.start).toLowerCase()}, os gastos lançados passam os recebimentos em {formatCents(-tightest.cumulativeCents)}. Confira se o saldo do banco cobre.
        </p>
      ) : null}
      {projection.overdueCents > 0 ? <p className="text-muted-foreground">Fora da conta: {formatCents(projection.overdueCents)} atrasados, que entram quando forem cobrados.</p> : null}
    </div>
  );
}
