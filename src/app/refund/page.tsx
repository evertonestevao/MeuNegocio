import type { Metadata } from "next";
import { LegalPage, type LegalSection } from "@/components/legal-page";
import { brand } from "@/config/brand";

export const metadata: Metadata = { title: "Política de Reembolso", alternates: { canonical: "/refund" } };

const sections: LegalSection[] = [
  {
    title: "1. Direito de arrependimento",
    body: "Na primeira contratação de um plano pago, você pode desistir em até 7 dias corridos, contados da primeira cobrança, e receber o valor integral de volta (Código de Defesa do Consumidor, art. 49). Vale para o plano mensal e para o anual (e os demais planos em ciclo): no anual, nenhuma parcela restante é cobrada.\nO teste grátis não reduz esse prazo: durante o teste nada é cobrado, e os 7 dias só começam na primeira cobrança.\nDepois do estorno, a assinatura é encerrada e o acesso ao painel fica pausado até assinar de novo, com os dados guardados.",
  },
  {
    title: "2. Cancelamento",
    body: "O proprietário da empresa pode cancelar a assinatura a qualquer momento na página de Assinatura do painel.\nPlano mensal: não há novas cobranças, e o plano continua até o fim do período já pago, informado nessa página. Depois disso, o acesso ao painel fica pausado até assinar de novo.\nPlano anual (e os demais planos em ciclo, como trimestral e semestral): é um compromisso pelo número de meses do ciclo (12 no anual), pago em parcelas mensais no cartão, que renova sozinho ao fim de cada ciclo. Cancelar no meio do ciclo desliga a renovação: as parcelas restantes continuam sendo cobradas até o fim do ciclo, e o acesso segue até lá. Até essa data, a renovação pode ser religada na mesma página. Cancelar durante o teste grátis, ou depois de paga a última parcela do ciclo, não gera novas cobranças.",
  },
  {
    title: "3. O que acontece com seus dados sem assinatura",
    body: "Nada é apagado. Orçamentos, clientes, ordens de serviço, fotos e assinaturas continuam guardados. Sem assinatura (no fim do teste grátis, depois do cancelamento ou do estorno), o painel mostra a tela de assinar no lugar das telas do sistema. Os orçamentos já enviados continuam abrindo para os seus clientes, só para consulta. Ao assinar, tudo volta como estava. Ninguém é removido da empresa por causa disso.",
  },
  {
    title: "4. Membros extras e troca de plano",
    body: "O valor de membros extras é ajustado quando entram ou saem pessoas e vale para as cobranças ainda não pagas e as seguintes. Reduzir a equipe não gera devolução de valores já pagos. Editar a tabela de preços não muda o valor de quem já assina: seu preço só muda se você trocar de plano. A troca vale no fim do período já pago (no plano em ciclo, no fim do ciclo) e continua no mesmo cartão.",
  },
  {
    title: "5. Reembolsos após 7 dias",
    body: "Fora do prazo de arrependimento, valores de períodos já iniciados não são reembolsados, salvo falha do serviço ou cobrança indevida.",
  },
  {
    title: "6. Como solicitar",
    body: `Envie um e-mail para ${brand.legal.supportEmail} com o nome da empresa e a data da cobrança. O estorno é feito no mesmo meio de pagamento, seja PIX, boleto ou cartão, no prazo da operadora.`,
  },
];

export default function RefundPage() {
  return <LegalPage title="Política de Reembolso" updatedAt="25/12/2026" sections={sections} />;
}
