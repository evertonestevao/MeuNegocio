/**
 * Custo por hora de quem recebe por mês: valor mensal com os encargos, dividido pelas horas do mês.
 * O banco faz a mesma conta ao salvar (`save_employee`); esta serve para a prévia na tela.
 */
export function hourlyCostFromMonthly(monthlyCents: number, chargesPercent: number | null, monthlyHours: number): number {
  if (monthlyCents <= 0 || monthlyHours <= 0) return 0;
  return Math.round((monthlyCents * (100 + (chargesPercent ?? 0))) / 100 / monthlyHours);
}

export const DEFAULT_MONTHLY_HOURS = 220;
