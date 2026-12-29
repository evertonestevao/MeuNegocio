import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft, ChevronRight, CreditCard, Repeat, Tag, Wallet } from "lucide-react";
import { ActionButton } from "@/components/action-button";
import { InfoHint } from "@/components/info-hint";
import { EmptyState } from "@/components/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  CardFormButton,
  CategoryFormButton,
  DeleteCardButton,
  DeleteCategoryButton,
  DeleteExpenseButton,
  DeleteTemplateButton,
  EditExpenseButton,
  EditTemplateButton,
  type ExpenseFormOptions,
  NewExpenseButton,
  NewTemplateButton,
  SupplierFormButton,
} from "@/features/expenses/components/expense-forms";
import { EXPENSE_KIND_LABEL, PAYMENT_METHOD_LABEL } from "@/features/expenses/schemas";
import { SupplierPanel } from "@/features/expenses/components/supplier-panel";
import { ReportButton } from "@/features/reports/components/report-button";
import { PayableList } from "@/features/expenses/components/payable-list";
import { addMonths, formatLongDay, formatMonth, isValidDate, monthGrid } from "@/lib/calendar";
import { addDays, formatDate, todayInTimezone } from "@/lib/dates";
import { formatCents } from "@/lib/money";
import { formatWorkNumber } from "@/lib/workNumber";
import { paymentSummary, summarizePayables } from "@/lib/payables";
import { cn } from "@/lib/utils";
import { generateMonthExpensesAction } from "@/server/actions/expenses";
import { getExpenseService } from "@/server/finance";
import { getCompanyProfileService } from "@/server/quotes";
import { getEmployeeService } from "@/server/schedule";
import { getServiceCostService } from "@/server/serviceCosts";
import { formatServiceLabel } from "@/features/quotes/status";
import { getActiveTenant } from "@/server/tenant";
import { permissionService } from "@/services/permissionService";
import type { Expense } from "@/types/finance";

export const metadata: Metadata = { title: "Gastos" };

const WEEKDAY_LABELS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

/** Situação do pagamento do gasto, em uma linha: pago, a pagar ou quantas parcelas já foram pagas. */
function PaymentLine({ expense, today }: { expense: Expense; today: string }) {
  const summary = paymentSummary(expense.installments ?? [], today);
  if (summary.scheduledOn) {
    return <span className="text-xs font-medium text-muted-foreground">{`${summary.label} em ${formatDate(summary.scheduledOn)}`}</span>;
  }
  if (summary.settled) return <span className="text-xs font-medium text-success">{summary.label}</span>;
  const overdue = summary.nextDue !== null && summary.nextDue < today;
  const next = summary.nextDue ? (overdue ? `venceu em ${formatDate(summary.nextDue)}` : summary.nextDue === today ? "vence hoje" : `vence em ${formatDate(summary.nextDue)}`) : null;
  return (
    <span className={`text-xs font-medium ${overdue ? "text-destructive" : "text-warning"}`}>
      {summary.label}
      {next ? ` · ${summary.label === "A pagar" ? "" : "próxima "}${next}` : ""}
    </span>
  );
}

function ExpenseList({ items, options }: { items: Expense[]; options: ExpenseFormOptions }) {
  return (
    <ul className="flex flex-col divide-y">
      {items.map((expense) => (
        <li key={expense.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm first:pt-0 last:pb-0">
          <div className="flex min-w-0 flex-1 basis-52 flex-col gap-0.5">
            <span className="font-medium break-words">{expense.description}</span>
            <PaymentLine expense={expense} today={options.today} />
            <span className="text-xs text-muted-foreground">
              {[
                formatDate(expense.expense_date),
                expense.category_name,
                EXPENSE_KIND_LABEL[expense.kind],
                expense.supplier,
                expense.payment_method ? PAYMENT_METHOD_LABEL[expense.payment_method] : null,
                expense.card_name,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
            {expense.quote_number ? (
              <span className="text-xs break-words text-muted-foreground">
                Serviço {formatServiceLabel(expense.quote_number, expense.quote_title, expense.quote_client, formatWorkNumber(options.workLabel, expense.quote_work_number))}
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            <span className="font-medium tabular-nums">{formatCents(expense.amount_cents)}</span>
            <div className="flex">
              {expense.kind === "contractor" ? null : <EditExpenseButton expense={expense} options={options} />}
              <DeleteExpenseButton expense={expense} />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}


export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; view?: string; m?: string; d?: string; p?: string; s?: string }>;
}) {
  const params = await searchParams;
  const { active } = await getActiveTenant();
  if (!active) return null;
  if (!permissionService.canManageFinance(active.role)) redirect("/dashboard");

  const actor = { companyId: active.id, role: active.role };
  const profile = await (await getCompanyProfileService()).get(active.id);
  const today = todayInTimezone(profile.timezone);
  const month = isValidDate(`${params.m}-01`) ? `${params.m}-01` : `${today.slice(0, 7)}-01`;
  const lastDay = addDays(addMonths(month, 1), -1);
  const tab =
    params.tab === "payables" || params.tab === "recurring" || params.tab === "categories" || params.tab === "suppliers" || params.tab === "cards" ? params.tab : "entries";
  // Contas a pagar: as que faltam pagar ou as pagas no mês.
  const paidView = tab === "payables" && params.s === "paid";
  // Período das contas por fornecedor: últimos 3 meses, 12 meses ou tudo.
  const period = params.p === "3m" || params.p === "all" ? params.p : "12m";
  const periodStart = period === "all" ? null : addDays(today, period === "3m" ? -90 : -365);
  const view = params.view === "list" ? "list" : "calendar";

  const service = await getExpenseService();
  const [expenses, templates, categories, employees, quoteOptions, suppliers, supplierStats, payables, paidPayables, cards] = await Promise.all([
    service.list(actor, month, lastDay),
    service.listTemplates(actor),
    service.listCategories(actor),
    (await getEmployeeService()).list(actor, today),
    (await getServiceCostService()).listQuoteOptions(actor),
    service.listSuppliers(actor),
    tab === "suppliers" ? service.supplierStats(actor, periodStart) : Promise.resolve(null),
    service.listPayables(actor),
    paidView ? service.listPaid(actor, month, lastDay) : Promise.resolve([]),
    service.listCards(actor),
  ]);
  const payableTotals = summarizePayables(payables, today);
  const paidTotal = paidPayables.reduce((sum, item) => sum + item.amount_cents, 0);
  const options = {
    categories,
    employees: employees.map(({ id, name, active: isActive }) => ({ id, name, active: isActive })),
    quotes: quoteOptions.map((quote) => ({ ...quote, work: formatWorkNumber(profile.work_label, quote.work_number) })),
    workLabel: profile.work_label,
    suppliers: suppliers.map(({ id, name }) => ({ id, name })),
    cards,
    today,
  };
  const total = expenses.reduce((sum, expense) => sum + expense.amount_cents, 0);
  const defaultDate = today.slice(0, 7) === month.slice(0, 7) ? today : month;
  // Sem dia escolhido na URL, a tela abre já no dia de hoje (quando o mês mostrado é o atual).
  const selected =
    isValidDate(params.d) && params.d.slice(0, 7) === month.slice(0, 7)
      ? params.d
      : !params.d && month.slice(0, 7) === today.slice(0, 7)
        ? today
        : null;
  const isFutureMonth = month > `${today.slice(0, 7)}-01`;

  function href(overrides: Record<string, string | undefined>): string {
    const merged: Record<string, string | undefined> = { tab, view, m: month.slice(0, 7), ...overrides };
    const query = Object.entries(merged).filter((entry): entry is [string, string] => Boolean(entry[1]));
    return `/dashboard/expenses?${new URLSearchParams(query).toString()}`;
  }

  const onDay = (day: string) => expenses.filter((expense) => expense.expense_date === day);
  const toggle = (on: boolean) =>
    cn("whitespace-nowrap rounded-full px-3.5 py-2 text-sm lg:py-1.5", on ? "bg-primary font-medium text-primary-foreground" : "border bg-card hover:bg-muted");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3 max-sm:[&>*]:w-full">
        <div>
          <h1 className="font-heading text-2xl font-extrabold tracking-tight">Gastos</h1>
          <p className="text-sm text-muted-foreground">Despesas fixas, pontuais e de funcionários, e o que falta pagar.</p>
        </div>
        <div className="flex flex-wrap gap-2 max-sm:[&>*]:flex-1">
        <ReportButton companyName={active.name} cards={cards} today={today} />
        {tab === "entries" ? <NewExpenseButton options={options} defaultDate={selected ?? defaultDate} tourId="expenses-new" /> : null}
        {tab === "payables" ? <NewExpenseButton options={options} defaultDate={today} tourId="expenses-new" /> : null}
        {tab === "recurring" ? <NewTemplateButton options={options} defaultStart={`${today.slice(0, 7)}-01`} /> : null}
        {tab === "categories" ? <CategoryFormButton /> : null}
        {tab === "suppliers" ? <SupplierFormButton /> : null}
        {tab === "cards" ? <CardFormButton /> : null}
        </div>
      </div>

      <nav className="flex flex-wrap gap-2" aria-label="Seção de gastos">
        <Link scroll={false} href={href({ tab: "entries" })} className={toggle(tab === "entries")}>
          Lançamentos
        </Link>
        <Link scroll={false} href={href({ tab: "payables", s: undefined })} className={toggle(tab === "payables")}>
          A pagar
          {payableTotals.openCount > 0 ? (
            <span className={cn("ml-1.5 rounded-full px-1.5 text-xs tabular-nums", payableTotals.overdueCount > 0 ? "bg-destructive text-white" : "opacity-70")}>
              {payableTotals.openCount}
            </span>
          ) : null}
        </Link>
        <Link scroll={false} href={href({ tab: "recurring" })} className={toggle(tab === "recurring")}>
          Recorrentes
        </Link>
        <Link scroll={false} href={href({ tab: "categories" })} className={toggle(tab === "categories")}>
          Categorias
        </Link>
        <Link scroll={false} href={href({ tab: "suppliers" })} className={toggle(tab === "suppliers")}>
          Fornecedores
        </Link>
        <Link scroll={false} href={href({ tab: "cards" })} className={toggle(tab === "cards")}>
          Cartões
        </Link>
      </nav>

      {tab === "entries" ? (
        <>
          <div className="flex items-center justify-between gap-2 rounded-2xl bg-card p-2 shadow-xs ring-1 ring-foreground/8 sm:w-fit">
            <Button variant="outline" size="icon-sm" render={<Link scroll={false} href={href({ m: addMonths(month, -1).slice(0, 7) })} aria-label="Mês anterior" />} nativeButton={false}>
              <ChevronLeft className="size-4" />
            </Button>
            <span className="min-w-36 text-center text-sm font-medium">{formatMonth(month)}</span>
            <Button variant="outline" size="icon-sm" render={<Link scroll={false} href={href({ m: addMonths(month, 1).slice(0, 7) })} aria-label="Próximo mês" />} nativeButton={false}>
              <ChevronRight className="size-4" />
            </Button>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-2xl bg-destructive/8 px-4 py-3">
            <span className="flex items-center gap-1 text-sm font-medium">
              Total do mês
              <InfoHint text="Soma dos gastos pela data do gasto (quando a compra aconteceu), inclusive os que ainda vão ser pagos. O que falta pagar fica na aba “A pagar”." />
            </span>
            <strong className="text-xl font-semibold tabular-nums">{formatCents(total)}</strong>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link scroll={false} href={href({ view: "calendar" })} className={toggle(view === "calendar")}>
              Calendário
            </Link>
            <Link scroll={false} href={href({ view: "list" })} className={toggle(view === "list")}>
              Lista
            </Link>
            {isFutureMonth ? (
              <span className="text-xs text-muted-foreground">Meses futuros ainda não geram lançamentos.</span>
            ) : (
              <ActionButton action={generateMonthExpensesAction} fields={{ month }}>
                <Repeat className="size-4" /> Gerar recorrentes do mês
              </ActionButton>
            )}
          </div>

          {/* O calendário aparece mesmo sem gasto no mês: é onde se escolhe o dia. */}
          {view === "list" && expenses.length === 0 ? (
            <EmptyState icon={Wallet} title="Nenhum gasto neste mês" description="Lance um gasto ou cadastre recorrências para gerar os fixos automaticamente." />
          ) : view === "list" ? (
            <Card>
              <CardContent>
                <ExpenseList items={expenses} options={options} />
              </CardContent>
            </Card>
          ) : (
            <>
              <Card className="py-0">
                <div className="grid grid-cols-7 border-b text-center text-xs font-medium text-muted-foreground">
                  {WEEKDAY_LABELS.map((label) => (
                    <div key={label} className="py-2">
                      {label}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-7">
                  {monthGrid(month).map((day) => {
                    const list = onDay(day);
                    const sum = list.reduce((acc, expense) => acc + expense.amount_cents, 0);
                    const outside = day.slice(0, 7) !== month.slice(0, 7);
                    return (
                      <Link
                        key={day}
                        scroll={false} href={href({ d: day, m: day.slice(0, 7) })}
                        aria-label={`${formatLongDay(day)}, ${list.length} gasto(s)`}
                        aria-current={day === selected ? "date" : undefined}
                        className={cn(
                          "flex min-h-14 min-w-0 flex-col gap-0.5 border-r border-b p-1 text-xs hover:bg-muted/60 lg:min-h-20 lg:p-1.5 [&:nth-child(7n)]:border-r-0",
                          outside && "text-muted-foreground/50",
                          day === selected && "bg-primary/10",
                        )}
                      >
                        <span className="w-fit rounded-full px-1 tabular-nums">{Number(day.slice(8))}</span>
                        {list.length > 0 ? (
                          <>
                            <span className="hidden font-medium tabular-nums lg:block">{formatCents(sum)}</span>
                            <span className="hidden text-muted-foreground lg:block">{list.length === 1 ? "1 gasto" : `${list.length} gastos`}</span>
                            <span className="w-fit rounded-full bg-destructive/15 px-1.5 font-medium text-destructive tabular-nums lg:hidden">{list.length}</span>
                          </>
                        ) : null}
                      </Link>
                    );
                  })}
                </div>
              </Card>
              {selected ? (
                <Card>
                  <CardContent className="flex flex-col gap-3">
                    <h3 className="font-medium first-letter:uppercase">{formatLongDay(selected)}</h3>
                    {onDay(selected).length === 0 ? (
                      <p className="text-sm text-muted-foreground">Nenhum gasto neste dia.</p>
                    ) : (
                      <ExpenseList items={onDay(selected)} options={options} />
                    )}
                  </CardContent>
                </Card>
              ) : (
                <p className="text-sm text-muted-foreground">Toque em um dia para ver os gastos dele.</p>
              )}
            </>
          )}
        </>
      ) : null}

      {tab === "payables" ? (
        <>
          <div className="grid grid-cols-3 gap-3 text-sm">
            <Card size="sm">
              <CardContent className="flex flex-col">
                <span className="flex items-center gap-1 text-muted-foreground">
                  A pagar
                  <InfoHint text="Tudo o que ainda falta pagar, de todos os meses, somando as parcelas em aberto." />
                </span>
                <strong className="font-heading text-sm tabular-nums sm:text-lg">{formatCents(payableTotals.openCents)}</strong>
              </CardContent>
            </Card>
            <Card size="sm">
              <CardContent className="flex flex-col">
                <span className="text-muted-foreground">Atrasado</span>
                <strong className={cn("font-heading text-sm tabular-nums sm:text-lg", payableTotals.overdueCents > 0 && "text-destructive")}>{formatCents(payableTotals.overdueCents)}</strong>
              </CardContent>
            </Card>
            <Card size="sm">
              <CardContent className="flex flex-col">
                <span className="text-muted-foreground">Em 7 dias</span>
                <strong className="font-heading text-sm tabular-nums sm:text-lg">{formatCents(payableTotals.dueSoonCents)}</strong>
              </CardContent>
            </Card>
          </div>

          <nav className="flex flex-wrap gap-2" aria-label="Situação das contas">
            <Link scroll={false} href={href({ tab: "payables", s: undefined })} className={toggle(!paidView)}>
              A pagar <span className="ml-1 text-xs opacity-70">{payableTotals.openCount}</span>
            </Link>
            <Link scroll={false} href={href({ tab: "payables", s: "paid" })} className={toggle(paidView)}>
              Pagas
            </Link>
          </nav>

          {paidView ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="icon-sm" render={<Link scroll={false} href={href({ tab: "payables", s: "paid", m: addMonths(month, -1).slice(0, 7) })} aria-label="Mês anterior" />} nativeButton={false}>
                <ChevronLeft className="size-4" />
              </Button>
              <span className="min-w-36 text-center text-sm font-medium">{formatMonth(month)}</span>
              <Button variant="outline" size="icon-sm" render={<Link scroll={false} href={href({ tab: "payables", s: "paid", m: addMonths(month, 1).slice(0, 7) })} aria-label="Próximo mês" />} nativeButton={false}>
                <ChevronRight className="size-4" />
              </Button>
              <span className="text-sm text-muted-foreground">
                Pago no mês: <strong className="text-foreground tabular-nums">{formatCents(paidTotal)}</strong>
              </span>
            </div>
          ) : null}

          <Card>
            <CardContent>
              {paidView ? (
                <PayableList items={paidPayables} today={today} empty="Nada pago neste mês." />
              ) : (
                <PayableList items={payables} today={today} empty="Nenhuma conta a pagar. Tudo em dia." />
              )}
            </CardContent>
          </Card>
        </>
      ) : null}

      {tab === "recurring" ? (
        templates.length === 0 ? (
          <EmptyState icon={Repeat} title="Nenhuma recorrência" description="Cadastre aluguel, salários e outros fixos. Um lançamento é gerado por mês, sozinho." />
        ) : (
          <Card>
            <CardContent>
              <ul className="flex flex-col divide-y">
                {templates.map((template) => {
                  const employee = employees.find((person) => person.id === template.employee_id);
                  return (
                    <li key={template.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm first:pt-0 last:pb-0">
                      <div className="flex min-w-0 flex-1 basis-52 flex-col gap-0.5">
                        <span className="flex flex-wrap items-center gap-2 font-medium">
                          {template.description}
                          {template.active ? null : <Badge variant="outline">Inativa</Badge>}
                          {employee ? <Badge variant="secondary">Folha</Badge> : null}
                          {template.team_managed ? <Badge variant="info">Da Equipe</Badge> : null}
                          <Badge variant="outline">{template.auto_pay ? "Débito automático" : "Marco quando pagar"}</Badge>
                        </span>
                        <span className="text-xs text-muted-foreground">
                          Todo dia {template.day_of_month} · {template.category_name}
                          {employee ? ` · ${employee.name}` : ""} · desde {formatDate(template.starts_on)}
                          {template.ends_on ? ` até ${formatDate(template.ends_on)}` : ""}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-medium tabular-nums">{formatCents(template.amount_cents)}</span>
                        {template.team_managed ? (
                          <Link href="/dashboard/team" className="text-xs font-medium text-primary hover:underline">
                            Alterar na Equipe
                          </Link>
                        ) : (
                          <div className="flex">
                            <EditTemplateButton template={template} options={options} />
                            <DeleteTemplateButton template={template} />
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>
        )
      ) : null}

      {tab === "categories" ? (
        categories.length === 0 ? (
          <EmptyState icon={Tag} title="Nenhuma categoria" />
        ) : (
          <Card>
            <CardContent>
              <ul className="flex flex-col divide-y">
                {categories.map((category) => (
                  <li key={category.id} className="flex items-center justify-between gap-2 py-2 text-sm first:pt-0 last:pb-0">
                    <span className="flex flex-wrap items-center gap-2">
                      {category.name}
                      {category.system_key ? <Badge variant="outline">Usada pelo sistema</Badge> : null}
                    </span>
                    <div className="flex">
                      <CategoryFormButton category={category} />
                      {category.system_key ? null : <DeleteCategoryButton category={category} />}
                    </div>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )
      ) : null}
      {tab === "cards" ? (
        cards.length === 0 ? (
          <EmptyState icon={CreditCard} title="Nenhum cartão" description="Cadastre o apelido de cada cartão da empresa para separar os gastos no relatório." />
        ) : (
          <Card>
            <CardContent>
              <ul className="flex flex-col divide-y">
                {cards.map((card) => (
                  <li key={card.id} className="flex items-center justify-between gap-2 py-2 text-sm first:pt-0 last:pb-0">
                    <span>{card.name}</span>
                    <div className="flex">
                      <CardFormButton card={card} />
                      <DeleteCardButton card={card} />
                    </div>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )
      ) : null}
      {tab === "suppliers" && supplierStats ? (
        <SupplierPanel
          stats={supplierStats.stats}
          byCategory={supplierStats.byCategory}
          period={period}
          periodHref={(value) => href({ tab: "suppliers", p: value })}
        />
      ) : null}
    </div>
  );
}
