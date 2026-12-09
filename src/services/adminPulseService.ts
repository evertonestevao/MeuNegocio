import { addMonths, formatMonth } from "@/lib/calendar";
import { addDays, todayInTimezone } from "@/lib/dates";
import type { Subscription } from "@/types/database";
import type { PulseCompany, PulseSubscription } from "@/types/adminPulse";
import { courtesyLastDay, hasPlanAccess, isCourtesyWithDeadline } from "./billingService";

/** Parte visual da Visão geral do super admin: crescimento, situação da base e próximas datas. */

export interface AdminPulseRepository {
  listCompanies(): Promise<PulseCompany[]>;
  listSubscriptions(): Promise<PulseSubscription[]>;
}

const TIMEZONE = "America/Sao_Paulo";
const MONTHS = 6;
const UPCOMING_DAYS = 30;
const UPCOMING_LIMIT = 5;

export type BaseSituation = "paying" | "trialing" | "pastDue" | "courtesy" | "none";

const SITUATIONS: { key: BaseSituation; label: string }[] = [
  { key: "paying", label: "Assinando" },
  { key: "trialing", label: "Em teste" },
  { key: "pastDue", label: "Em atraso" },
  { key: "courtesy", label: "Sem cobrança" },
  { key: "none", label: "Sem plano" },
];

export interface UpcomingDate {
  companyId: string;
  companyName: string;
  date: string;
  daysLeft: number;
  kind: "trial" | "charge" | "end" | "courtesy";
}

export interface AdminPulse {
  growth: { month: string; companies: number }[];
  base: { key: BaseSituation; label: string; count: number; percent: number }[];
  total: number;
  upcoming: UpcomingDate[];
  /** Cortesias com prazo cujo último dia cai nos próximos 7 dias (hoje incluído). */
  courtesiesEnding: number;
}

export function situationOf(subscription: PulseSubscription | undefined, now: Date): BaseSituation {
  if (!subscription || !hasPlanAccess(subscription as Subscription, now)) return "none";
  if (subscription.status === "trialing") return "trialing";
  if (subscription.status === "past_due") return "pastDue";
  return subscription.gateway_provider ? "paying" : "courtesy";
}

export const NO_PLAN_LABEL = "Sem plano";

/** Plano da empresa em uma etiqueta; a situação só aparece quando foge do normal. */
export function companyPlanLabel(subscription: PulseSubscription | undefined, planName: string | undefined, now: Date): string {
  const situation = situationOf(subscription, now);
  if (situation === "none") return NO_PLAN_LABEL;
  const name = planName ?? "Plano";
  if (situation === "trialing") return `${name} · em teste`;
  if (situation === "pastDue") return `${name} · em atraso`;
  if (subscription?.status === "canceled") return `${name} · cancelado`;
  return name;
}

export function buildPulse(companies: PulseCompany[], subscriptions: PulseSubscription[], now: Date): AdminPulse {
  const today = todayInTimezone(TIMEZONE, now);
  const thisMonth = `${today.slice(0, 7)}-01`;
  const monthOf = (timestamp: string) => todayInTimezone(TIMEZONE, new Date(timestamp)).slice(0, 7);
  const growth = Array.from({ length: MONTHS }, (_, index) => {
    const month = addMonths(thisMonth, index - MONTHS + 1);
    return { month: formatMonth(month).slice(0, 3), companies: companies.filter((company) => monthOf(company.created_at) === month.slice(0, 7)).length };
  });

  const byCompany = new Map(subscriptions.map((subscription) => [subscription.company_id, subscription]));
  const situations = companies.map((company) => situationOf(byCompany.get(company.id), now));
  const base = SITUATIONS.map(({ key, label }) => {
    const count = situations.filter((situation) => situation === key).length;
    return { key, label, count, percent: companies.length > 0 ? Math.round((count / companies.length) * 100) : 0 };
  });

  const limit = addDays(today, UPCOMING_DAYS);
  const upcoming = companies
    .flatMap((company): UpcomingDate[] => {
      const subscription = byCompany.get(company.id);
      if (!subscription?.current_period_end || !["trialing", "active"].includes(subscription.status)) return [];
      // Cortesia com prazo: o fim gravado é a meia-noite (Brasília) depois do último dia; a data é o último dia.
      const courtesy = isCourtesyWithDeadline(subscription as Subscription);
      if (courtesy && !hasPlanAccess(subscription as Subscription, now)) return [];
      // O gateway grava a data civil perto da meia-noite UTC: a data é a do próprio texto.
      const date = courtesy ? courtesyLastDay(subscription.current_period_end) : subscription.current_period_end.slice(0, 10);
      if (date < today || date > limit) return [];
      // Plano em ciclo com a renovação desligada: as parcelas seguem; o acesso só acaba no fim do ciclo.
      const ending = subscription.cancel_at_period_end || (!subscription.renews && (!subscription.term_ends_at || subscription.term_ends_at.slice(0, 10) <= date));
      const kind = courtesy ? "courtesy" : subscription.status === "trialing" ? "trial" : ending ? "end" : "charge";
      return [{ companyId: company.id, companyName: company.name, date, daysLeft: Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000), kind }];
    })
    .toSorted((a, b) => a.date.localeCompare(b.date) || a.companyName.localeCompare(b.companyName, "pt-BR"))
    .slice(0, UPCOMING_LIMIT);

  const courtesiesEnding = buildCompanyList(companies, subscriptions, "cortesias-terminando", now).items.length;
  return { growth, base, total: companies.length, upcoming, courtesiesEnding };
}

/** Filtros da lista de empresas. Os três últimos também são os cartões de "Precisa da sua atenção". */
export const COMPANY_FILTERS = {
  pagantes: "Pagantes",
  "em-teste": "Em teste",
  cortesia: "Cortesia",
  "em-atraso": "Cobranças em atraso",
  "sem-plano": "Sem plano",
  "testes-terminando": "Testes que terminam em até 7 dias",
  "cortesias-terminando": "Cortesias que terminam em até 7 dias",
  suspensas: "Empresas suspensas",
} as const;
export type CompanyFilter = keyof typeof COMPANY_FILTERS;

export function parseCompanyFilter(value: string | undefined): CompanyFilter | null {
  return value && Object.hasOwn(COMPANY_FILTERS, value) ? (value as CompanyFilter) : null;
}

export interface CompanyListItem extends PulseCompany {
  situation: BaseSituation;
  planLabel: string;
  canceled: boolean;
  /** Fim do teste, só para quem está em teste. */
  trialEndsAt: string | null;
  /** Último dia da cortesia com prazo (AAAA-MM-DD), só para quem está nela. */
  courtesyEndsOn: string | null;
}

const FILTER_SITUATION: Partial<Record<CompanyFilter, BaseSituation>> = { pagantes: "paying", "em-teste": "trialing", cortesia: "courtesy", "em-atraso": "pastDue", "sem-plano": "none" };
const WEEK_MS = 7 * 86_400_000;

function matches(item: CompanyListItem, filter: CompanyFilter, now: Date): boolean {
  if (filter === "suspensas") return item.suspended_at !== null;
  if (filter === "testes-terminando") {
    const end = item.trialEndsAt ? Date.parse(item.trialEndsAt) : NaN;
    return end >= now.getTime() && end <= now.getTime() + WEEK_MS;
  }
  if (filter === "cortesias-terminando") {
    if (!item.courtesyEndsOn) return false;
    const today = todayInTimezone(TIMEZONE, now);
    return item.courtesyEndsOn >= today && item.courtesyEndsOn <= addDays(today, 7);
  }
  return item.situation === FILTER_SITUATION[filter];
}

/** Empresas do filtro, da mais nova para a mais antiga, e quantas há em cada filtro. */
export function buildCompanyList(companies: PulseCompany[], subscriptions: PulseSubscription[], filter: CompanyFilter | null, now: Date) {
  const byCompany = new Map(subscriptions.map((subscription) => [subscription.company_id, subscription]));
  const all = companies
    .map((company): CompanyListItem => {
      const subscription = byCompany.get(company.id);
      return {
        ...company,
        situation: situationOf(subscription, now),
        planLabel: companyPlanLabel(subscription, subscription?.plan?.name, now),
        canceled: subscription?.status === "canceled",
        trialEndsAt: subscription?.status === "trialing" ? subscription.current_period_end : null,
        courtesyEndsOn:
          subscription && isCourtesyWithDeadline(subscription as Subscription) ? courtesyLastDay(subscription.current_period_end!) : null,
      };
    })
    .toSorted((a, b) => b.created_at.localeCompare(a.created_at));
  const counts = Object.fromEntries(
    (Object.keys(COMPANY_FILTERS) as CompanyFilter[]).map((key) => [key, all.filter((item) => matches(item, key, now)).length]),
  ) as Record<CompanyFilter, number>;
  return { items: filter ? all.filter((item) => matches(item, filter, now)) : all, counts, total: all.length };
}

export function createAdminPulseService(repo: AdminPulseRepository) {
  return {
    async get(now: Date = new Date()): Promise<AdminPulse> {
      const [companies, subscriptions] = await Promise.all([repo.listCompanies(), repo.listSubscriptions()]);
      return buildPulse(companies, subscriptions, now);
    },
    async listCompanies(filter: CompanyFilter | null, now: Date = new Date()) {
      const [companies, subscriptions] = await Promise.all([repo.listCompanies(), repo.listSubscriptions()]);
      return buildCompanyList(companies, subscriptions, filter, now);
    },
  };
}
