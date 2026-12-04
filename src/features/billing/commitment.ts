/**
 * Texto do aceite do compromisso (fidelidade) do plano em ciclo. O mesmo na tela de assinar, na página
 * Assinatura e na troca de plano: o cliente vê sempre a mesma regra antes de pagar.
 */
export function commitmentAgreement(months: number): string {
  return `Entendi que este plano tem compromisso de ${months} meses, pagos em ${months} parcelas mensais no cartão. Se eu cancelar antes, só a renovação é desligada: as parcelas restantes continuam sendo cobradas até o fim do ciclo, e eu uso o sistema até lá.`;
}
