"use client";

import { useId } from "react";
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartLegend, SERIES_TOKENS } from "@/components/charts/chart-base";
import { formatMonth } from "@/lib/calendar";
import { formatCents } from "@/lib/money";
import type { Projection } from "@/services/financeService";

const SERIES = [
  { key: "in", label: "Entra", color: SERIES_TOKENS[0] },
  { key: "out", label: "Sai", color: SERIES_TOKENS[1] },
  { key: "balance", label: "Saldo acumulado", color: "var(--foreground)" },
] as const;

const signed = (cents: number) => `${cents > 0 ? "+" : cents < 0 ? "−" : ""}${formatCents(Math.abs(cents))}`;
const tone = (cents: number) => (cents < 0 ? "text-destructive" : cents > 0 ? "text-success" : "text-muted-foreground");
const compact = (reais: number) =>
  Math.abs(reais) >= 1000 ? `R$ ${(reais / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : `R$ ${Math.round(reais)}`;

/** Os próximos 6 meses: o que já está lançado para entrar e sair, mês a mês, e o saldo que vai sobrando. */
export function ProjectionCard({ projection }: { projection: Projection }) {
  const chartId = useId();
  const data = projection.months.map((month) => ({
    label: formatMonth(month.start).slice(0, 3),
    in: month.inCents / 100,
    out: month.outCents / 100,
    balance: month.cumulativeCents / 100,
  }));
  const tightest = projection.months.reduce((worst, month) => (month.cumulativeCents < worst.cumulativeCents ? month : worst), projection.months[0]);
  const empty = projection.inCents === 0 && projection.outCents === 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Próximos {projection.months.length} meses</CardTitle>
        <CardDescription>O que já está lançado para entrar (parcelas a receber) e sair (contas a pagar e recorrentes), mês a mês. Não conta o dinheiro que você já tem no banco.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {empty ? (
          <p className="rounded-lg bg-muted px-3 py-3 text-muted-foreground">Nada lançado para os próximos meses. Ao fechar serviços com parcelas e lançar contas a pagar, a projeção aparece aqui.</p>
        ) : (
          <>
            <ChartLegend items={SERIES.map((series) => ({ label: series.label, color: series.color }))} />
            <div className="h-60" aria-describedby={chartId}>
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2}>
                  <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                  <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "var(--border)" }} tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} tickMargin={8} />
                  <YAxis width={78} tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} tickFormatter={compact} />
                  <Tooltip
                    cursor={{ fill: "var(--muted)", opacity: 0.4 }}
                    content={({ active, payload, label }) =>
                      active && payload?.length ? (
                        <div className="rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
                          <p className="mb-1 font-medium">{String(label)}</p>
                          {SERIES.map((series) => {
                            const value = payload.find((entry) => entry.dataKey === series.key)?.value;
                            return (
                              <p key={series.key} className="flex items-center gap-1.5">
                                <span className="inline-block size-2 rounded-full" style={{ backgroundColor: series.color }} aria-hidden />
                                <span className="text-muted-foreground">{series.label}:</span>
                                <span className="font-medium tabular-nums">{formatCents(Math.round(Number(value ?? 0) * 100))}</span>
                              </p>
                            );
                          })}
                        </div>
                      ) : null
                    }
                  />
                  <Bar dataKey="in" name="Entra" fill={SERIES[0].color} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
                  <Bar dataKey="out" name="Sai" fill={SERIES[1].color} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
                  <Line dataKey="balance" name="Saldo acumulado" type="monotone" stroke={SERIES[2].color} strokeWidth={2} strokeDasharray="4 3" dot={{ r: 3, strokeWidth: 0, fill: SERIES[2].color }} isAnimationActive={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            <ul className="flex flex-col divide-y" id={chartId} aria-label="Projeção mês a mês">
              <li className="hidden grid-cols-[1fr_repeat(3,8rem)] gap-3 pb-2 text-xs font-medium text-muted-foreground sm:grid">
                <span>Mês</span>
                <span className="text-right">Entra</span>
                <span className="text-right">Sai</span>
                <span className="text-right">Saldo acumulado</span>
              </li>
              {projection.months.map((month, index) => (
                <li key={month.start} className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 py-2 sm:grid-cols-[1fr_repeat(3,8rem)] sm:items-center">
                  <span className="font-medium first-letter:uppercase">
                    {formatMonth(month.start)}
                    {index === 0 ? <span className="font-normal text-muted-foreground"> (a partir de hoje)</span> : null}
                  </span>
                  <span className="text-right tabular-nums sm:order-last">
                    <span className="text-xs text-muted-foreground sm:hidden">Saldo </span>
                    <span className={`font-semibold ${tone(month.cumulativeCents)}`}>{signed(month.cumulativeCents)}</span>
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums sm:text-right sm:text-sm sm:text-foreground">
                    <span className="sm:hidden">Entra </span>
                    {formatCents(month.inCents)}
                  </span>
                  <span className="text-right text-xs text-muted-foreground tabular-nums sm:text-sm sm:text-foreground">
                    <span className="sm:hidden">Sai </span>
                    {formatCents(month.outCents)}
                  </span>
                </li>
              ))}
            </ul>
            {tightest.cumulativeCents < 0 ? (
              <p className="rounded-lg bg-destructive/10 px-3 py-2">
                Em {formatMonth(tightest.start).toLowerCase()}, o lançado para sair passa o que entra em {formatCents(-tightest.cumulativeCents)}. Confira se o saldo do banco cobre.
              </p>
            ) : null}
            {projection.overdueCents > 0 ? <p className="text-muted-foreground">Fora da conta: {formatCents(projection.overdueCents)} atrasados, que entram quando forem cobrados.</p> : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}
