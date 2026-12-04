/** Datas de negócio são texto AAAA-MM-DD, sem hora, para o fuso nunca deslocar o dia. */

export function formatDate(date: string | null | undefined): string {
  if (!date) return "—";
  const [year, month, day] = date.slice(0, 10).split("-");
  return `${day}/${month}/${year}`;
}

export function todayInTimezone(timezone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(now);
}

/** Hora atual "HH:MM" na timezone da empresa. Para comparar com o horário de uma visita. */
export function timeInTimezone(timezone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hour12: false }).format(now);
}

export function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

/** Dias de `from` até `to` (datas AAAA-MM-DD); negativo se `to` vem antes. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

export function formatTimestamp(timestamp: string | null | undefined, timezone = "America/Sao_Paulo"): string {
  if (!timestamp) return "—";
  return new Date(timestamp).toLocaleDateString("pt-BR", { timeZone: timezone });
}

/** Data e hora com segundos, para registros que servem de prova: "06/11/2026 14:32:05". */
export function formatDateTimeSeconds(timestamp: string | null | undefined, timezone = "America/Sao_Paulo"): string {
  if (!timestamp) return "—";
  return new Date(timestamp).toLocaleString("pt-BR", {
    timeZone: timezone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).replace(",", "");
}

/** Número decimal para exibir: 2,5 em vez de 2.5. */
export function formatQuantity(value: number): string {
  return value.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
}

/** Saudação conforme a hora no fuso da empresa. */
export function greetingFor(timezone: string, now: Date = new Date()): string {
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: timezone, hour: "numeric", hourCycle: "h23" }).format(now));
  if (hour >= 5 && hour < 12) return "Bom dia!";
  if (hour >= 12 && hour < 18) return "Boa tarde!";
  return "Boa noite!";
}
