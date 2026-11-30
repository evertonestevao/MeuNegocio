import { addMonths } from "@/lib/calendar";
import { addDays } from "@/lib/dates";

/** Atalhos de período. A semana vai de segunda a domingo. */
export function reportPeriods(today: string): { key: string; label: string; from: string; to: string }[] {
  const month = `${today.slice(0, 7)}-01`;
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  const monday = addDays(today, -((weekday + 6) % 7));
  const monthEnd = (start: string) => addDays(addMonths(start, 1), -1);
  const lastMonth = addMonths(month, -1);
  return [
    { key: "this-month", label: "Este mês", from: month, to: monthEnd(month) },
    { key: "last-month", label: "Mês passado", from: lastMonth, to: monthEnd(lastMonth) },
    { key: "this-week", label: "Esta semana", from: monday, to: addDays(monday, 6) },
    { key: "last-week", label: "Semana passada", from: addDays(monday, -7), to: addDays(monday, -1) },
  ];
}
