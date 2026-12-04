-- Termos de Uso versão 3: texto completo (conta, empresa, dados, planos, fidelidade do plano em ciclo,
-- reembolso, uso permitido, suspensão, responsabilidade e foro). Fonte: docs/juridico/termos-de-uso-v3.md.
-- Todos os usuários aceitam de novo no próximo acesso (o aceite guarda data, IP e navegador).
update public.terms_versions set is_current = false where is_current;
insert into public.terms_versions (version, content, is_current)
select coalesce(max(version), 0) + 1,
$terms$1. QUEM SOMOS E O QUE SÃO ESTES TERMOS

1.1. O NegocioApp (o "Sistema") é um software de gestão oferecido pela internet, por assinatura, por 70.103.001 SUELEN PRISCILA CAMARGO SILVA, CNPJ 70.103.001/0001-47, com sede em Guaiçara/SP ("NegocioApp", "nós"). Contato: suporte@negocioapp.com.br. Encarregado de dados: privacidade@negocioapp.com.br.

1.2. Estes Termos regulam o uso do Sistema pelo site negocioapp.com.br, pelo aplicativo instalado a partir do navegador e por qualquer outro meio que oferecermos. Junto com eles valem a Política de Privacidade (negocioapp.com.br/privacy) e a Política de Reembolso (negocioapp.com.br/refund).

1.3. Ao criar uma conta e marcar o aceite, a pessoa declara que leu e concorda com estes Termos. Se não concordar, não deve usar o Sistema.

2. DEFINIÇÕES

• Conta: o acesso pessoal de cada usuário, com e-mail e senha.
• Empresa: o cadastro de um negócio dentro do Sistema. Uma conta pode participar de várias empresas.
• Cliente: a empresa (pessoa jurídica ou profissional) que contrata o Sistema. É representada pelo

Proprietário.
• Proprietário: o usuário responsável pela Empresa no Sistema e pela assinatura dela.
• Membros: os usuários convidados pela Empresa (administrador, membro e técnico).
• Dados da Empresa: tudo o que a Empresa e seus Membros cadastram no Sistema: clientes, contatos,

equipe, orçamentos, agenda, ordens de serviço, fotos, assinaturas, gastos, recebimentos e demais registros.
• Plano: o conjunto de recursos, limites e preço contratado.
• Ciclo: o período de compromisso de um plano em ciclo (por exemplo, 12 meses no Plano Anual).

3. O SISTEMA

3.1. O Sistema permite, entre outros recursos: cadastrar clientes, catálogo de serviços e produtos; criar e enviar orçamentos, inclusive por link de aprovação; organizar a agenda de visitas; registrar ordens de serviço com checklist, fotos e assinatura de quem recebeu o serviço; controlar horas da equipe, gastos, contas a pagar e a receber; e acompanhar o resultado financeiro. A lista de recursos de cada Plano aparece na tela de contratação.

3.2. O Sistema é uma ferramenta de apoio à gestão. Ele não é sistema de emissão de nota fiscal, não faz escrituração contábil e não substitui o contador, o advogado ou outros profissionais. Os cálculos de valores, margens, custos e resultados dependem dos dados informados pelo Cliente e servem como apoio à decisão. A assinatura colhida na tela do celular na ordem de serviço é uma assinatura eletrônica simples, registrada com o nome de quem assinou e o horário.

3.3. Podemos melhorar, alterar ou retirar recursos ao longo do tempo. Mudança que retire um recurso essencial do Plano contratado será avisada com pelo menos 30 dias de antecedência.

3.4. A demonstração pública (negocioapp.com.br/demo) usa dados fictícios e não grava nada.

4. CADASTRO E CONTA

4.1. Para usar o Sistema, é preciso criar uma conta com nome, e-mail e senha, e ter capacidade civil para contratar, sendo maior de 18 anos.

4.2. O usuário é responsável por manter a senha em sigilo e por tudo o que for feito com a conta dele. Uso não autorizado deve ser comunicado ao suporte assim que percebido.

4.3. O usuário se compromete a informar dados verdadeiros e mantê-los atualizados.

4.4. Antes de terminar o cadastro, nome, e-mail e o aceite destes Termos ficam guardados para que a pessoa possa retomar de onde parou. Se o cadastro não for concluído, esses dados são apagados 90 dias depois da última atualização.

5. USO EM NOME DE UMA EMPRESA

5.1. Quem cadastra uma Empresa declara, de forma expressa, ser responsável por ela ou estar autorizado por ela, e que os dados informados (nome, CNPJ, logo, telefone e endereço) são verdadeiros. Essa declaração é guardada com data, IP e navegador.

5.2. É proibido se passar por outra empresa ou pessoa; usar nome, CNPJ, marca ou logo de terceiros sem autorização; e emitir orçamentos, recibos ou outros documentos em nome de quem não autorizou.

5.3. O CNPJ informado pode ser conferido na base pública da Receita Federal. A conferência serve para prevenir fraude e não substitui a responsabilidade de quem fez a declaração.

5.4. Ao receber denúncia ou identificar indício de uso indevido, podemos suspender o acesso da Empresa e os links dos orçamentos dela enquanto apuramos, e guardar os registros pelo tempo necessário para defesa em processo administrativo ou judicial. Qualquer pessoa pode denunciar uso indevido pelo site (negocioapp.com.br/denunciar) ou pelo link do orçamento.

6. PAPÉIS E RESPONSABILIDADE DENTRO DA EMPRESA

6.1. O Proprietário é responsável pela Empresa no Sistema: convida e remove Membros, define os papéis, contrata, troca e cancela o Plano, e pode transferir a propriedade a outro Membro.

6.2. Cada papel tem acessos diferentes (por exemplo, o técnico vê só as próprias visitas e ordens de serviço; custos, valores da equipe e o financeiro ficam com o Proprietário e os administradores). O Cliente é responsável por dar a cada pessoa o papel adequado e por remover quem não deve mais ter acesso.

6.3. O Cliente responde pelos atos dos seus Membros dentro do Sistema.

7. DADOS DA EMPRESA E PROTEÇÃO DE DADOS

7.1. O Cliente é o dono dos Dados da Empresa. Nós não os vendemos, não os usamos para publicidade e só os tratamos para prestar o serviço, manter a segurança e cumprir a lei.

7.2. Em relação aos dados pessoais que a Empresa cadastra (clientes, contatos, equipe, fotos e assinaturas), o Cliente é o controlador e o NegocioApp é o operador, nos termos da LGPD (Lei 13.709/2018). Cabe ao Cliente ter base legal para esse tratamento, informar os titulares e atender os pedidos deles; nós ajudamos no que depender do Sistema.

7.3. Em relação aos dados da conta, da contratação e da segurança da plataforma, o NegocioApp é o controlador. Os detalhes (quais dados, finalidades, bases legais, empresas que nos ajudam a prestar o serviço, cookies, retenção e direitos) estão na Política de Privacidade.

7.4. O Cliente deve registrar só o necessário para o serviço. Fotos da ordem de serviço podem mostrar pessoas, imóveis e outros dados do local.

7.5. O link de aprovação de um orçamento pode ser aberto por qualquer pessoa que o tenha. O Cliente deve enviá-lo só ao destinatário.

7.6. Exportação. O Proprietário pode baixar, a qualquer momento e mesmo sem assinatura ativa, uma cópia dos dados da Empresa em planilhas (clientes, orçamentos, financeiro e outros). Cada usuário pode baixar os próprios dados pessoais em Configurações.

7.7. Exclusão da conta. O usuário pode excluir a própria conta em Configurações. Se for o único membro de uma Empresa, ela é encerrada junto. A exclusão é bloqueada enquanto houver assinatura ativa a cancelar, parcelas de um ciclo a cobrar, ou outros membros na Empresa (é preciso transferir a propriedade antes).

7.8. Segurança. Adotamos medidas técnicas e administrativas para proteger os dados, como isolamento entre empresas, senhas protegidas, controle de acesso por papel, registro das ações (auditoria), armazenamento privado de fotos e assinaturas e limite de tentativas em pontos sensíveis. Nenhum sistema é totalmente imune a incidentes; se ocorrer um que possa causar risco ou dano relevante, comunicaremos o Cliente e a ANPD conforme a LGPD.

8. PLANOS, PREÇO E PAGAMENTO

8.1. Os Planos, preços, limites (como o número de membros incluídos) e recursos são os informados na tela de contratação no momento da assinatura. O pagamento é processado pelo Asaas, por cartão de crédito; não armazenamos dados de cartão.

8.2. Preço contratado. O preço do Plano fica valendo para o Cliente enquanto a assinatura estiver ativa, inclusive nas renovações. Mudanças na tabela de preços valem para novas contratações e para quem trocar de Plano.

8.3. Membros extras. Se o Plano vender membros além dos incluídos, o valor dos extras é somado à mensalidade e ajustado quando entram ou saem pessoas, valendo para as cobranças ainda não pagas e as seguintes. Se o Plano não vender membros extras, novos convites são recusados quando as vagas acabam.

8.4. Teste grátis. Quando o Plano oferecer teste grátis, o cartão é cadastrado na contratação e a primeira cobrança acontece só no fim do teste, na data mostrada na tela. Quem cancelar antes dessa data não paga nada. O teste é oferecido uma única vez por pessoa (Proprietário), em qualquer empresa dela. Enviamos um e-mail de aviso 2 dias antes do fim do teste.

8.5. Cobrança e atraso. A cobrança é feita no cartão cadastrado, nas datas da assinatura. Se uma cobrança não for paga, a assinatura fica "em atraso" e o acesso é mantido por um período de tolerância enquanto o meio de pagamento tenta cobrar. Se a assinatura for encerrada por falta de pagamento, o acesso vai até o fim do período já pago.

9. PLANO MENSAL

9.1. O Plano Mensal é cobrado todo mês, no mesmo dia, de forma automática, até ser cancelado.

9.2. Cada cobrança paga libera um mês de uso a partir da data de vencimento dela.

9.3. O Proprietário pode cancelar a qualquer momento pela página Assinatura. As cobranças param na hora, e o acesso continua até o fim do período já pago, informado nessa página.

10. PLANOS EM CICLO (ANUAL, SEMESTRAL, TRIMESTRAL) E FIDELIDADE

10.1. O que é. Além do Mensal, podem ser oferecidos Planos contratados por um Ciclo de meses (por exemplo, o Plano Anual, de 12 meses). O preço do Plano em ciclo é o valor total do Ciclo, pago em parcelas mensais iguais no cartão de crédito, mais baixas do que a mensalidade do Plano Mensal. O número e o valor das parcelas aparecem na tela de contratação antes do pagamento.

10.2. Compromisso pelo Ciclo (fidelidade). Ao contratar um Plano em ciclo, o Cliente se compromete a permanecer nele até o fim do Ciclo, em troca do preço menor. Antes do pagamento, o Cliente confirma expressamente que leu e entendeu esse compromisso, e a confirmação fica registrada com data e hora.

10.3. Início e duração. O Ciclo começa na data da primeira cobrança. Havendo teste grátis, a primeira cobrança acontece no fim do teste, e o Ciclo começa nessa data.

10.4. Renovação automática. Ao fim de cada Ciclo, o Plano se renova automaticamente por um novo Ciclo de mesma duração, no mesmo cartão e com as parcelas mensais, salvo se o Cliente desligar a renovação antes do fim do Ciclo.

10.5. Cancelamento durante o Ciclo. O Proprietário pode cancelar a qualquer momento pela página Assinatura. No Plano em ciclo, o cancelamento desliga a renovação automática: as parcelas restantes do Ciclo em curso continuam sendo cobradas nas datas previstas, e o Cliente mantém o acesso completo até o fim do Ciclo. Depois disso, não há novas cobranças e o acesso fica pausado (ver cláusula 12).

10.6. Religar a renovação. Até o fim do Ciclo, o Proprietário pode religar a renovação pela mesma página.

10.7. Sem parcelas restantes. O cancelamento durante o teste grátis não gera cobrança. O cancelamento depois do pagamento da última parcela do Ciclo encerra a assinatura sem novas cobranças, com acesso até o fim do período pago.

10.8. Parcela não paga. Se uma parcela não for paga, o acesso fica limitado ao período já pago até a regularização, e as parcelas vencidas continuam devidas.

10.9. Exclusão da conta. Enquanto houver parcelas do Ciclo a cobrar, a conta do Proprietário não pode ser excluída pelo Sistema; o Cliente pode fazer isso depois do fim do Ciclo ou falar com o suporte.

11. TROCA DE PLANO

11.1. O Proprietário pode trocar para um Plano de mensalidade maior ou de Ciclo maior. Nada muda até a data da troca: no Mensal, ela vale no fim do período já pago; no Plano em ciclo, no fim do Ciclo em curso. A partir dessa data, a cobrança passa a ser a do novo Plano, no mesmo cartão.

11.2. Trocar para um Plano em ciclo exige o mesmo aceite do compromisso da cláusula 10.2.

11.3. A troca para um Plano menor ou de Ciclo menor é feita pelo suporte e vale a partir do fim do período pago ou do Ciclo em curso.

12. SEM ASSINATURA: O QUE ACONTECE COM O ACESSO E OS DADOS

12.1. Ao fim do teste grátis sem assinatura, ao fim do período pago depois do cancelamento, ou depois de um estorno, o acesso às telas do Sistema fica pausado: o painel mostra a tela de assinar.

12.2. Nada é apagado. Os Dados da Empresa continuam guardados e voltam como estavam se o Cliente assinar de novo. Os orçamentos já enviados continuam abrindo para os destinatários, só para consulta. Nenhum Membro é removido por isso. A exportação dos dados (7.6) continua disponível.

13. ARREPENDIMENTO, REEMBOLSO E ESTORNO

13.1. Na primeira contratação de um Plano pago, o Cliente pode desistir em até 7 (sete) dias corridos e receber de volta o valor pago (Código de Defesa do Consumidor, art. 49). A assinatura é encerrada e nenhuma parcela restante é cobrada.

13.2. Fora desse prazo, valores de períodos já iniciados não são reembolsados, salvo falha do serviço ou cobrança indevida.

13.3. O estorno integral da cobrança do período atual encerra a assinatura na hora e pausa o acesso.

13.4. As regras completas e como pedir estão na Política de Reembolso.

14. USO PERMITIDO

14.1. O Cliente e os Membros se comprometem a não:
• usar o Sistema para atividade ilegal, fraudulenta ou que viole direitos de terceiros;
• enviar conteúdo ilícito, ofensivo, discriminatório ou que infrinja direitos autorais e de imagem;
• tentar acessar dados de outras empresas, burlar limites, controles de acesso ou de cobrança;
• copiar, revender, sublicenciar ou fazer engenharia reversa do Sistema;
• sobrecarregar o Sistema de propósito ou usar robôs sem autorização;
• usar o link de aprovação, o WhatsApp ou o e-mail do Sistema para enviar mensagens não solicitadas.

14.2. O descumprimento permite a suspensão do acesso da Empresa ou da conta e, nos casos graves, o encerramento do contrato, sem prejuízo da responsabilidade pelos danos causados.

15. SUSPENSÃO E ENCERRAMENTO POR NOSSA PARTE

15.1. Podemos suspender a Empresa ou a conta, com aviso quando possível, em caso de: uso indevido (cláusulas 5 e 14), suspeita de fraude, ordem de autoridade, ou risco à segurança do Sistema ou de terceiros. Durante a suspensão, os dados ficam guardados, e o Cliente pode falar com o suporte.

15.2. Se decidirmos encerrar o Sistema, avisaremos com antecedência mínima de 60 dias, permitiremos a exportação dos dados e devolveremos o valor proporcional de períodos pagos e não usados.

16. DISPONIBILIDADE E SUPORTE

16.1. Trabalhamos para manter o Sistema disponível o tempo todo, mas podem ocorrer interrupções por manutenção, atualização, falha de fornecedores (hospedagem, banco de dados, pagamento, e-mail) ou de internet. Não garantimos funcionamento ininterrupto nem livre de erros.

16.2. Suporte pelo e-mail suporte@negocioapp.com.br e pela Central de Ajuda dentro do Sistema.

16.3. O Cliente é responsável pela internet, pelos aparelhos e pelos navegadores que usa.

17. LIMITAÇÃO DE RESPONSABILIDADE

17.1. Não respondemos por: decisões tomadas com base nos dados e cálculos do Sistema; dados cadastrados de forma errada pelo Cliente; relação entre o Cliente e os clientes dele (orçamentos, serviços, cobranças, garantias); conteúdo enviado pelos usuários; e danos causados por falhas de terceiros fora do nosso controle.

17.2. Na máxima extensão permitida por lei, a responsabilidade total do NegocioApp fica limitada ao valor pago pelo Cliente nos 12 meses anteriores ao fato.

18. PROPRIEDADE INTELECTUAL

18.1. O Sistema, a marca NegocioApp, o código, o layout e os textos pertencem ao NegocioApp. A assinatura dá ao Cliente uma licença de uso pessoal, não exclusiva e intransferível, enquanto ela estiver ativa.

18.2. Os Dados da Empresa, o logo e as marcas do Cliente continuam dele. O Cliente nos autoriza a usá-los só para prestar o serviço (por exemplo, mostrar o logo no PDF do orçamento).

18.3. Sugestões enviadas pelo Cliente podem ser usadas para melhorar o Sistema, sem obrigação de pagamento.

19. COMUNICAÇÕES

19.1. Enviamos por e-mail mensagens necessárias ao serviço: recuperação de senha, convites, avisos de resposta de orçamento e o aviso de fim do teste grátis. O Asaas, que processa o pagamento, pode enviar os próprios avisos de cobrança e recibos. Comunicações de novidades e ofertas só com o consentimento do usuário, que pode ser retirado a qualquer momento.

19.2. Os avisos sobre estes Termos e sobre a assinatura são enviados ao e-mail do Proprietário e/ou mostrados no Sistema.

20. INDICAÇÃO POR PARCEIROS

20.1. O Cliente pode chegar ao NegocioApp pelo link de um parceiro (revendedor). Nesse caso, um cookie de até 30 dias registra a indicação, e o parceiro pode receber comissão sobre os pagamentos do Cliente. Isso não altera o preço nem as condições do Cliente.

21. ALTERAÇÕES DESTES TERMOS

21.1. Podemos atualizar estes Termos. A versão nova é publicada no site com a data, e o Sistema pede um novo aceite a todos os usuários no próximo acesso. Mudanças em preço contratado e nas condições de Ciclo já em curso não valem para o Ciclo em andamento. Mudanças relevantes são avisadas com pelo menos 15 dias de antecedência.

21.2. Quem não concordar com a versão nova pode cancelar a assinatura, nas condições destas regras.

22. DISPOSIÇÕES GERAIS

22.1. Se alguma cláusula for considerada inválida, as demais continuam valendo.

22.2. A tolerância com um descumprimento não significa renúncia ao direito.

22.3. O Cliente não pode transferir este contrato sem nossa concordância. Podemos transferi-lo em caso de reorganização ou venda do negócio, mantidas as condições.

22.4. As provas do aceite, das declarações e das ações no Sistema (data, IP, navegador e registros de auditoria) podem ser usadas como meio de prova.

23. LEI APLICÁVEL E FORO

23.1. Estes Termos seguem as leis do Brasil.

23.2. Fica eleito o foro da comarca a que pertence Guaiçara/SP, ressalvado o direito do consumidor de propor ação no foro do seu domicílio, quando o CDC se aplicar.$terms$,
true
from public.terms_versions;
