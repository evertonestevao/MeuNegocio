import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarClock, ChevronLeft, ChevronRight, HandCoins, Scale, TrendingDown, TrendingUp } from "lucide-react";
import { TAX_UI_ENABLED } from "@/config/features";
import { BarChartCard } from "@/components/charts/bar-chart-card";
import { MetricCard } from "@/components/metric-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EXPENSE_KIND_LABEL } from "@/features/expenses/schemas";
import { formatQuoteNumber } from "@/features/quotes/status";
import { ReceivableList } from "@/features/receivables/components/receivable-list";
import { ReportButton } from "@/features/reports/components/report-button";
import { getExpenseService } from "@/server/finance";
import { ProjectionTable } from "@/features/finance/components/projection-table";
import { CashFlowCard } from "@/features/finance/components/cash-flow-card";
import { addMonths, formatMonth, isValidDate } from "@/lib/calendar";
import { formatDate, todayInTimezone } from "@/lib/dates";
import { revenueResults, serviceResultBases } from "@/lib/billing";
import { formatCents } from "@/lib/money";
import { getServiceAreaService } from "@/server/serviceAreas";
import { groupResultsByArea } from "@/services/serviceAreaService";
import { getFinanceService } from "@/server/home";
import { getCompanyProfileService } from "@/server/quotes";
import { getServiceCostService } from "@/server/serviceCosts";
import { getActiveTenant } from "@/server/tenant";
import { permissionService } from "@/services/permissionService";
import { brand } from "@/config/brand";
import { getDemoProfile } from "@/server/demo/mode";

export const metadata: Metadata = { title: "Financeiro" };

function MonthlyRows({ series, selected, monthHref }: {
  series: { month: string; revenueCents: number; receivedCents: number; expenseCents: number; paidCents: number }[];
  selected: string;
  monthHref: (month: string) => string;
}) {
  return (
    <ul className="flex flex-col divide-y text-sm">
      {series.toReversed().map((item) => {
        // Caixa: o que entrou menos o que saiu (pago). O faturado aparece ao lado, para comparar.
        const balance = item.receivedCents - item.paidCents;
        return (
          <li key={item.month}>
            <Link scroll={false} href={monthHref(item.month)} className="flex items-center justify-between gap-3 py-2 hover:underline">
              <span className="flex min-w-0 flex-col">
                <span className={item.month === selected ? "font-semibold" : undefined}>{formatMonth(item.month)}</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  Faturado {formatCents(item.revenueCents)} · recebido {formatCents(item.receivedCents)} · pago {formatCents(item.paidCents)}
                </span>
              </span>
              <span className="flex shrink-0 flex-col items-end">
                <span className={`font-semibold tabular-nums ${balance < 0 ? "text-destructive" : "text-success"}`}>{formatCents(balance)}</span>
                <span className="text-xs text-muted-foreground">caixa</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function changeHint(change: number | null): string {
  if (change === null) return "Sem base no mês anterior";
  return `${change > 0 ? "+" : ""}${change}% sobre o mês anterior`;
}

export default async function FinancePage({ searchParams }: { searchParams: Promise<{ m?: string; aba?: string }> }) {
  const params = await searchParams;
  const { active } = await getActiveTenant();
  if (!active) return null;
  if (!permissionService.canManageFinance(active.role)) redirect("/dashboard");
  // Na demonstração os telefones são inventados: o lembrete abre o número comercial.
  const reminderPhone = (await getDemoProfile()) !== null ? brand.salesWhatsapp : undefined;

  const profile = await (await getCompanyProfileService()).get(active.id);
  const today = todayInTimezone(profile.timezone);
  const currentMonth = `${today.slice(0, 7)}-01`;
  // A aba Mês a mês vai até o mês atual: o que vem depois é a aba Próximos meses.
  const month = isValidDate(`${params.m}-01`) && `${params.m}-01` <= currentMonth ? `${params.m}-01` : currentMonth;
  // "futuro" era o nome antigo da aba: links já enviados continuam abrindo nela.
  const tab = params.aba === "proximos" || params.aba === "futuro" ? "futuro" : "agora";
  const cards = await (await getExpenseService()).listCards({ companyId: active.id, role: active.role });
  const overview = await (await getFinanceService()).getOverview({ companyId: active.id, role: active.role }, month, today);
  const targetMarginPercent = profile.target_margin_percent ?? 20;
  // Resultado de cada faturamento do mês: o resultado do serviço (a mesma conta de Serviços) e, na obra
  // por medição, a parte de cada medição, proporcional ao valor dela.
  const actor = { companyId: active.id, role: active.role };
  const costService = await getServiceCostService();
  const quoteIds = [...new Set(overview.revenues.map((revenue) => revenue.quote_id))];
  const bases = serviceResultBases(overview.revenues, await costService.billedByQuote(actor, quoteIds));
  const results = await costService.getForQuotes(
    actor,
    quoteIds.map((quoteId) => ({ id: quoteId, totalCents: bases.get(quoteId) ?? 0, plannedCostCents: null })),
    targetMarginPercent,
  );
  const revenueResult = revenueResults(overview.revenues, new Map([...results].map(([quoteId, result]) => [quoteId, result.resultCents])), bases);
  // Do maior resultado para o prejuízo: é onde o dono percebe o que vale a pena.
  const ranked = overview.revenues.toSorted((a, b) => (revenueResult.get(b.id) ?? 0) - (revenueResult.get(a.id) ?? 0));
  // Resultado por área: a soma do resultado de cada faturamento (a mesma conta de cima). Só para quem usa áreas.
  const hasAreas = (await (await getServiceAreaService()).list(actor)).length > 0;
  const areaResults = hasAreas || overview.revenues.some((revenue) => revenue.area_id) ? groupResultsByArea(overview.revenues, revenueResult) : null;

  const monthHref = (target: string) => `/dashboard/finance?m=${target.slice(0, 7)}`;
  const chartData = overview.series.map((item) => ({
    mes: formatMonth(item.month).slice(0, 3),
    faturado: item.revenueCents / 100,
    recebido: item.receivedCents / 100,
    gastos: item.expenseCents / 100,
  }));
  const largestCategory = overview.categories[0]?.totalCents ?? 0;

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      {/* No celular o topo é compacto: título e Relatório (só o ícone) na mesma linha, sem a descrição. */}
      <div className="flex items-center justify-between gap-3 sm:items-start">
        <div>
          <h1 className="font-heading text-2xl font-extrabold tracking-tight">Financeiro</h1>
          <p className="hidden text-sm text-muted-foreground sm:block">Faturado é o que foi vendido (serviços faturados, inteiros ou por medição); recebido é o dinheiro que entrou. Gastos e caixa, lado a lado.</p>
        </div>
        <div data-tour="finance-report">
          <ReportButton companyName={active.name} cards={cards} today={today} compact />
        </div>
      </div>

      {/* Abas: Mês a mês (o mês escolhido nas setas) e Próximos meses (a partir de hoje). */}
      {/* Celular: um controle só, dividido ao meio. Computador: os dois botões arredondados. */}
      <nav data-tour="finance-tabs" className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1 sm:flex sm:gap-2 sm:bg-transparent sm:p-0" aria-label="Período do financeiro">
        {(["agora", "futuro"] as const).map((key) => (
          <Link
            key={key}
            scroll={false}
            href={key === "futuro" ? `/dashboard/finance?aba=proximos&m=${month.slice(0, 7)}` : monthHref(month)}
            aria-current={tab === key ? "page" : undefined}
            className={`rounded-lg px-3 py-2 text-center text-sm sm:rounded-full sm:px-4 lg:py-1.5 ${tab === key ? "bg-primary font-medium text-primary-foreground shadow-sm" : "text-muted-foreground sm:border sm:bg-card sm:text-foreground sm:hover:bg-muted"}`}
          >
            {key === "agora" ? "Mês a mês" : "Próximos meses"}
          </Link>
        ))}
      </nav>

      {tab === "futuro" ? (
        <>
          <p className="-mt-1 text-xs text-muted-foreground sm:-mt-2 sm:text-sm">A partir de hoje, {formatDate(today)}: o que já está lançado para entrar e sair.</p>
          {overview.projection ? (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              <MetricCard icon={HandCoins} tone="success" label="A receber em 6 meses" value={formatCents(overview.projection.inCents)} hint="Parcelas lançadas, sem a taxa do cartão" />
              <MetricCard icon={TrendingDown} tone="warning" label="A pagar em 6 meses" value={formatCents(overview.projection.outCents)} hint="Contas a pagar e gastos fixos" />
              <MetricCard
                icon={Scale}
                tone={overview.projection.netCents < 0 ? "danger" : "success"}
                toneValue
                label="Saldo previsto"
                value={formatCents(overview.projection.netCents)}
                hint="Recebimentos − gastos, sem o saldo do banco"
              />
              <MetricCard
                icon={CalendarClock}
                tone={overview.projection.lowest.cumulativeCents < 0 ? "danger" : "info"}
                label="Mês mais apertado"
                value={overview.projection.lowest.cumulativeCents < 0 ? formatMonth(overview.projection.lowest.month).replace(/ de \d{4}$/, "") : "Nenhum"}
                hint={
                  overview.projection.lowest.cumulativeCents < 0
                    ? `Saldo chega a ${formatCents(overview.projection.lowest.cumulativeCents)}`
                    : "O saldo previsto não fica negativo"
                }
              />
            </div>
          ) : null}
          <div className="grid gap-4 lg:grid-cols-2">
            {overview.projection ? (
              <BarChartCard
                title="Próximos 6 meses"
                description="O que está lançado para receber e para pagar, pelo vencimento, mês a mês."
                data={overview.projection.months.map((item) => ({
                  mes: formatMonth(item.start).slice(0, 3),
                  recebimentos: item.inCents / 100,
                  gastos: item.outCents / 100,
                }))}
                xKey="mes"
                series={[
                  // Mesmas cores do gráfico ao lado: recebido em verde-água, gastos em laranja.
                  { key: "recebimentos", label: "Recebimentos", color: "var(--chart-3)" },
                  { key: "gastos", label: "Gastos", color: "var(--chart-2)" },
                ]}
                valueFormat={{ style: "currency", currency: "BRL", maximumFractionDigits: 0 }}
              />
            ) : null}
            <Card>
              <CardHeader>
                <CardTitle>Previsão</CardTitle>
                <CardDescription>Ainda não entra no saldo: só vira faturamento quando o orçamento for fechado.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col gap-2 text-sm">
                <p className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Aprovados, a fechar</span>
                  <span className="tabular-nums">{formatCents(overview.forecast.approvedCents)}</span>
                </p>
                <p className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Enviados, aguardando resposta</span>
                  <span className="tabular-nums">{formatCents(overview.forecast.sentCents)}</span>
                </p>
                <p className="flex justify-between gap-2 border-t pt-2 font-medium">
                  <span>Possível entrada</span>
                  <span className="tabular-nums">{formatCents(overview.forecast.possibleCents)}</span>
                </p>
                <Link href="/dashboard/quotes" className="w-fit font-medium text-primary hover:underline">
                  Ver orçamentos
                </Link>
              </CardContent>
            </Card>
          </div>
          {overview.projection ? (
            <Card>
              <CardHeader>
                <CardTitle>Resumo por mês</CardTitle>
                <CardDescription>Os números do gráfico, com o saldo que vai sobrando.</CardDescription>
              </CardHeader>
              <CardContent>
                <ProjectionTable projection={overview.projection} />
              </CardContent>
            </Card>
          ) : null}
          {overview.cashFlow ? <CashFlowCard flow={overview.cashFlow} /> : null}
        </>
      ) : (
        <>
          <div className="-my-1 flex items-center justify-center gap-2 sm:my-0 sm:justify-start">
          <Button variant="outline" size="icon-sm" className="max-sm:border-transparent max-sm:bg-transparent max-sm:shadow-none" render={<Link scroll={false} href={monthHref(addMonths(month, -1))} aria-label="Mês anterior" />} nativeButton={false}>
            <ChevronLeft className="size-4" />
          </Button>
          <span className="min-w-36 text-center text-sm font-medium">{formatMonth(month)}</span>
          {month < currentMonth ? (
            <Button variant="outline" size="icon-sm" className="max-sm:border-transparent max-sm:bg-transparent max-sm:shadow-none" render={<Link scroll={false} href={monthHref(addMonths(month, 1))} aria-label="Próximo mês" />} nativeButton={false}>
              <ChevronRight className="size-4" />
            </Button>
          ) : (
            <Button variant="outline" size="icon-sm" className="max-sm:border-transparent max-sm:bg-transparent max-sm:shadow-none" disabled aria-label="Próximo mês (o que vem depois está na aba Próximos meses)" title="O que vem depois está na aba Próximos meses">
              <ChevronRight className="size-4" />
            </Button>
          )}
          </div>
          <div data-tour="finance-metrics" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <MetricCard icon={TrendingUp} tone="info" label="Faturado" value={formatCents(overview.revenueCents)} hint={changeHint(overview.revenueChange)} />
            <MetricCard icon={HandCoins} tone="success" label="Recebido" value={formatCents(overview.receivedCents)} hint={changeHint(overview.receivedChange)} />
            <MetricCard icon={TrendingDown} tone="warning" label="Gastos" value={formatCents(overview.expenseCents)} hint={changeHint(overview.expenseChange)} />
            <MetricCard
              icon={Scale}
              tone={overview.cashCents < 0 ? "danger" : "success"}
              toneValue
              label="Caixa do mês"
              value={formatCents(overview.cashCents)}
              hint={`Recebido − pago. Pelo faturado: ${formatCents(overview.balanceCents)}`}
            />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-2 lg:gap-4">
              <BarChartCard
                title="Últimos 6 meses"
                data={chartData}
                xKey="mes"
                series={[
                  // Gastos na segunda posição: mantém a cor de sempre; recebido ganha a terceira.
                  { key: "faturado", label: "Faturado" },
                  { key: "gastos", label: "Gastos" },
                  { key: "recebido", label: "Recebido" },
                ]}
                valueFormat={{ style: "currency", currency: "BRL", maximumFractionDigits: 0 }}
              />
              {/* No computador fica sempre à vista, ao lado das categorias; no celular, recolhido para não alongar a tela. */}
              <Card className="max-lg:hidden lg:flex-1">
                <CardHeader>
                  <CardTitle>Resumo por mês</CardTitle>
                </CardHeader>
                <CardContent>
                  <MonthlyRows series={overview.series} selected={month} monthHref={monthHref} />
                </CardContent>
              </Card>
              <details className="rounded-xl border bg-card px-4 py-3 text-sm lg:hidden">
                <summary className="cursor-pointer font-medium">Ver resumo por mês</summary>
                <div className="mt-2">
                  <MonthlyRows series={overview.series} selected={month} monthHref={monthHref} />
                </div>
              </details>
            </div>
            <div className="flex min-w-0 flex-col gap-4">
            <Card data-tour="finance-receivables">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <CardTitle>Contas a receber</CardTitle>
                <Link href="/dashboard/finance/recebimentos" className="shrink-0 whitespace-nowrap text-sm font-medium text-primary hover:underline">
                  Ver todas
                </Link>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  <span>
                    A receber <strong className="tabular-nums">{formatCents(overview.receivables.openCents)}</strong>
                  </span>
                  {overview.receivables.overdueCents > 0 ? (
                    <span className="text-destructive">
                      Atrasado <strong className="tabular-nums">{formatCents(overview.receivables.overdueCents)}</strong>
                    </span>
                  ) : null}
                </p>
                <ReceivableList
                  workLabel={profile.work_label}
                  items={overview.receivables.upcoming}
                  today={today}
                  companyName={active.name}
                  reminderPhone={reminderPhone}
                  empty="Nada atrasado nem vencendo nos próximos 30 dias."
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Gastos por categoria</CardTitle>
              </CardHeader>
              <CardContent>
                {overview.categories.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nenhum gasto neste mês.</p>
                ) : (
                  <ul className="flex flex-col gap-3 text-sm">
                    {overview.categories.map((category) => (
                      <li key={category.categoryId} className="flex flex-col gap-1">
                        <span className="flex justify-between gap-2">
                          <span className="min-w-0 break-words">{category.name}</span>
                          <span className="shrink-0 font-medium tabular-nums">{formatCents(category.totalCents)}</span>
                        </span>
                        <span className="h-2 rounded-full bg-muted" aria-hidden>
                          <span className="block h-full rounded-full bg-chart-2" style={{ width: `${(category.totalCents / largestCategory) * 100}%` }} />
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
            {areaResults ? (
              <Card>
                <CardHeader>
                  <CardTitle>Resultado por área</CardTitle>
                  <CardDescription>Faturamentos do mês (inteiros ou por medição), somados pela área. Os custos são os mesmos do resultado por serviço.</CardDescription>
                </CardHeader>
                <CardContent>
                  {areaResults.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Nenhum serviço fechado neste mês.</p>
                  ) : (
                    <ul className="flex flex-col divide-y text-sm">
                      {areaResults.map((area) => {
                        const tone = area.resultCents < 0 ? "text-destructive" : area.marginPercent !== null && area.marginPercent < targetMarginPercent ? "text-warning" : "text-success";
                        return (
                          <li key={area.areaId ?? "sem-area"} className="flex items-center justify-between gap-3 py-2">
                            <span className="flex min-w-0 flex-col">
                              <span className={`break-words ${area.areaId ? "font-medium" : "text-muted-foreground"}`}>{area.name}</span>
                              <span className="text-xs text-muted-foreground">
                                {area.services} {area.services === 1 ? "serviço" : "serviços"} · faturado {formatCents(area.revenueCents)} · custos {formatCents(area.costCents)}
                              </span>
                            </span>
                            <span className="flex shrink-0 flex-col items-end">
                              <span className={`font-semibold tabular-nums ${tone}`}>{formatCents(area.resultCents)}</span>
                              <span className="text-xs text-muted-foreground">{area.marginPercent === null ? "" : `margem ${area.marginPercent}%`}</span>
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </CardContent>
              </Card>
            ) : null}
            <Card className="lg:flex-1">
              <CardHeader>
                <CardTitle>Resultado por serviço</CardTitle>
                <CardDescription>Faturamentos do mês (inteiros ou por medição), descontados os gastos ligados, as horas da equipe{TAX_UI_ENABLED ? " e o imposto estimado" : ""}. Meta de margem: {targetMarginPercent}%.</CardDescription>
              </CardHeader>
              <CardContent>
                {overview.revenues.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Feche um orçamento aprovado para lançar o faturamento.</p>
                ) : (
                  <ul className="flex flex-col divide-y text-sm">
                    {ranked.map((revenue) => {
                      const result = results.get(revenue.quote_id);
                      const share = revenueResult.get(revenue.id) ?? revenue.amount_cents;
                      const tone = result?.status === "loss" ? "text-destructive" : result?.status === "low" ? "text-warning" : "text-success";
                      return (
                      <li key={revenue.id}>
                        <Link href={`/dashboard/quotes/${revenue.quote_id}`} className="flex items-center justify-between gap-3 py-2 hover:underline">
                          <span className="flex min-w-0 flex-col">
                            <span className="break-words">
                              #{formatQuoteNumber(revenue.quote_number)} · {revenue.quote_title ?? "Sem título"}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {formatDate(revenue.competence_date)} · {revenue.client_name}
                              {revenue.area_name ? ` · ${revenue.area_name}` : ""}
                              {revenue.note ? ` · ${revenue.note}` : ""}
                              {revenue.invoice_number ? ` · NF ${revenue.invoice_number}` : ""} · {revenue.quote_status === "approved" ? "medição" : "cobrado"} {formatCents(revenue.amount_cents)}
                            </span>
                          </span>
                          <span className="flex shrink-0 flex-col items-end">
                            <span className={`font-semibold tabular-nums ${tone}`}>{formatCents(share)}</span>
                            <span className="text-xs text-muted-foreground">{result?.marginPercent === null || result === undefined ? "" : `margem ${result.marginPercent}%`}</span>
                          </span>
                        </Link>
                      </li>
                      );
                    })}
                  </ul>
                )}
              </CardContent>
            </Card>
            </div>
          </div>
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle>Lançamentos de gasto</CardTitle>
              <Link href={`/dashboard/expenses?m=${month.slice(0, 7)}&view=list`} className="shrink-0 whitespace-nowrap text-sm font-medium text-primary hover:underline">
                Gerenciar gastos
              </Link>
            </CardHeader>
            <CardContent>
              {overview.expenses.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum gasto neste mês.</p>
              ) : (
                <ul className="flex flex-col divide-y text-sm">
                  {overview.expenses.map((expense) => (
                    <li key={expense.id} className="flex items-center justify-between gap-3 py-2">
                      <span className="flex min-w-0 flex-col">
                        <span className="break-words">{expense.description}</span>
                        <span className="text-xs text-muted-foreground">
                          {formatDate(expense.expense_date)} · {expense.category_name} · {EXPENSE_KIND_LABEL[expense.kind]}
                        </span>
                      </span>
                      <span className="shrink-0 font-medium tabular-nums">{formatCents(expense.amount_cents)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
