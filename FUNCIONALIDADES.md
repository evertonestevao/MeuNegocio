# Funcionalidades do sistema

O que o MeuNegócio faz, quem pode usar cada função e quais regras se aplicam. Para setup,
arquitetura e deploy, veja [DOCUMENTACAO.md](DOCUMENTACAO.md).

> **Mantenha este arquivo atualizado.** Toda mudança que cria, altera ou remove uma
> funcionalidade atualiza a seção correspondente no mesmo commit.

**Última atualização:** 2026-12-29 (passo a passo em vídeo em `/passo-a-passo` e na Central de Ajuda, gravado no sistema de verdade; apresentação comercial em `/apresentacao`, com os mesmos textos e telas da página inicial; página inicial preparada para buscadores: robots.txt, sitemap, endereço canônico, prévia de compartilhamento e dados estruturados; 14 dias de teste grátis no Mensal e no Anual, e 7 dias para desistir contados da primeira cobrança; faturamento por medição, com nota fiscal em cada faturamento, e aditivo de obra; cortesia com prazo, também aberta a todos; área do serviço e resultado por área no Financeiro; número da nota fiscal no fechamento e no orçamento)

## Sumário

1. [Papéis e permissões](#1-papéis-e-permissões)
2. [Conta e autenticação](#2-conta-e-autenticação)
3. [Termos de uso e consentimentos](#3-termos-de-uso-e-consentimentos)
4. [Empresas (multi-tenant)](#4-empresas-multi-tenant)
5. [Membros e convites](#5-membros-e-convites)
6. [Perfil do usuário](#6-perfil-do-usuário)
7. [Seus dados: exportação e exclusão de conta](#7-seus-dados-exportação-e-exclusão-de-conta)
8. [Planos, assinatura e billing](#8-planos-assinatura-e-billing)
9. [Feature flags](#9-feature-flags)
10. [Auditoria](#10-auditoria)
11. [Início e navegação](#11-início-e-navegação)
12. [Páginas públicas](#12-páginas-públicas)
13. [Operação: health check, erros e rate limit](#13-operação-health-check-erros-e-rate-limit)
14. [Integrações e provedores trocáveis](#14-integrações-e-provedores-trocáveis)
15. [Revendedores (em construção)](#15-revendedores-em-construção)
16. [Clientes](#16-clientes)
17. [Catálogo](#17-catálogo)
18. [Orçamentos](#18-orçamentos)
19. [Equipe](#19-equipe)
20. [Agenda](#20-agenda)
21. [Ordem de serviço](#21-ordem-de-serviço)
22. [Horas](#22-horas)
23. [Gastos](#23-gastos)
24. [Financeiro](#24-financeiro)
25. [Custos e resultado por serviço](#25-custos-e-resultado-por-serviço)
26. [Demonstração](#26-demonstração)
27. [Prevenção de fraude e comprovantes](#27-prevenção-de-fraude-e-comprovantes)

---

## 1. Papéis e permissões

Cada usuário tem um papel **por empresa**: a mesma pessoa pode ser owner de uma empresa e
member de outra.

| Capacidade | Owner | Admin | Member | Técnico |
|---|:-:|:-:|:-:|:-:|
| Ver dados da empresa e lista de membros | ✅ | ✅ | ✅ | ✅ |
| Ver, criar e editar clientes, contatos e locais | ✅ | ✅ | ✅ | — |
| Apagar registros de negócio | ✅ | ✅ | — | — |
| Ver o catálogo; criar, editar e enviar orçamentos | ✅ | ✅ | ✅ | — |
| Editar o catálogo e ver custo e margem | ✅ | ✅ | — | — |
| Faturar (por medição ou de uma vez), incluir aditivo e desfazer faturamento | ✅ | ✅ | — | — |
| Ver e alterar toda a agenda | ✅ | ✅ | ✅ | — |
| Ver nome, função e situação da equipe | ✅ | ✅ | ✅ | — |
| Cadastrar a equipe e ver contrato e pagamento | ✅ | ✅ | — | — |
| Ver as ordens de serviço | ✅ | ✅ | ✅ | Só as próprias |
| Preencher a ordem de serviço | Quem está escalado | Quem está escalado | Quem está escalado | Só as próprias |
| Horas, gastos e financeiro | ✅ | ✅ | — | — |
| Editar nome e dados da empresa | ✅ | ✅ | — | — |
| Convidar, revogar convite, mudar papel, remover membro | ✅ | ✅¹ | — | — |
| Ver auditoria | ✅ | ✅ | — | — |
| Assinar, trocar e cancelar plano (o piloto só o super admin encerra) | ✅ | — | — | — |
| Transferir a propriedade da empresa | ✅ | — | — | — |
| Sair da empresa | — ² | ✅ | ✅ | ✅ |

¹ Ações sobre outro membro exigem papel **acima** do papel do alvo: um admin gerencia members,
mas não outros admins nem o owner.
² O owner precisa transferir a empresa antes de sair.

- Toda regra é checada no servidor (services) **e** no banco (RLS). Esconder um botão na tela é
  só conveniência.
- Novos papéis são criados por migration (`public.roles`) mais `defineRole()` em
  `src/services/permissionService.ts`.
- **Super admin** é um papel global da plataforma, separado dos papéis por empresa: fica em
  `public.platform_admins`, que a aplicação só lê. A concessão é feita direto no banco, com
  `insert into public.platform_admins (user_id) select id from auth.users where email = '...';`.

## 2. Conta e autenticação

| Função | Como funciona | Regras |
|---|---|---|
| **Telas de acesso** | Login, cadastro e recuperação de senha têm painel com a marca no computador e cabeçalho compacto no celular. A senha pode ser exibida, e o login oferece a demonstração. | — |
| **Cadastro fechado** | Padrão (`SIGNUP_ENABLED=false`). A página inicial e o login não oferecem criar conta: "Quero contratar" abre o WhatsApp comercial (`brand.salesWhatsapp`) com a mensagem pronta, `/comecar` leva ao login e o servidor recusa o cadastro, salvo para e-mail com convite pendente. Para abrir, `SIGNUP_ENABLED=true`. A conta é sempre criada **pelo servidor** (service_role), nunca pelo `signUp` público — assim o cadastro direto pela API do Supabase pode ficar desligado (`enable_signup=false`) sem afetar o login. | — |
| **Cadastro em etapas** (`/comecar`) | Com o cadastro aberto, "Assinar" e "Testar 14 dias grátis" da página inicial levam a ele. Não há escolha entre assinar e testar: o caminho é sempre o da assinatura, com o destaque "Os primeiros 14 dias são grátis. Escolha o plano no próximo passo. Se cancelar nesse período, não paga nada." **1. Seus dados:** nome, e-mail, aceite dos Termos e da Privacidade (obrigatório) e consentimento de e-mail (opcional). Um aviso com ícone de informação diz que nome e e-mail ficam guardados a partir dali. Ao continuar, tudo é gravado em `signup_leads`, com versão dos termos, IP e navegador. **2. Senha** (`/comecar/senha`): o e-mail vem do passo anterior e não muda ali; "Nome ou e-mail errado? Corrigir" volta ao passo 1 com nome, e-mail e caixas de aceite como estavam. Se o e-mail mudar, o cadastro com o e-mail anterior é apagado. A senha cria a conta, registra o aceite do passo 1 (se a versão ainda é a vigente) e cria a empresa com nome provisório ("Empresa de ‹nome›"). Em seguida vem **3. Assinatura** (`/assinar`), com o teste com cartão quando o meio de pagamento permite e o teste sem cartão no fim da tela. Depois de pagar no gateway, o cliente volta para **"Confirmando pagamento…"** (`/assinar/confirmando`), que espera a confirmação (o webhook é assíncrono) e só então segue — para o passo 4, se o cadastro ainda falta, ou para o painel. Não cai mais no `/assinar` enquanto a confirmação não chega. **4. Sua empresa** (`/onboarding`): nome e telefone obrigatórios, CNPJ opcional e, recolhidos, e-mail, fuso e endereço. Até concluir, o painel manda o proprietário de volta para esse passo. | Primeiro passo: 5 envios por endereço de rede a cada 10 minutos (`SIGNUP_RATE_LIMIT_PER_IP`) e 3 por e-mail por hora. Campo escondido contra robôs: preenchido, responde normal e não grava. O passo 2 só abre com o cookie httpOnly do passo 1 (2 dias) e cria no máximo 5 contas por endereço por hora. Mesmo e-mail de novo atualiza o cadastro, sem duplicar. Senha com no mínimo 8 caracteres. |
| **Cadastro por convite** (`/signup?next=/invites/accept…`) | Nome completo, e-mail e senha, para quem recebeu convite. Sem convite, `/signup` leva a `/comecar` (aberto) ou ao login (fechado). | Rate limit por email. |
| **Login** (`/login`) | Email e senha. Respeita `?next=` para voltar à página de origem. | 10 tentativas por minuto por email. O `?next=` só aceita caminho do próprio site (`src/lib/safeRedirect.ts`): endereço de outro site, `//`, barra invertida ou caractere de controle levam ao destino padrão. Vale também para o cadastro por convite e para `/auth/confirm`. |
| **Logout** | Menu do usuário, no topo do painel. | Encerra só a sessão deste aparelho: o celular continua logado quando se sai no computador, e vice-versa. Aparelho com sessão encerrada no servidor (conta excluída, sessão revogada) cai no login, que limpa os cookies dessa sessão. |
| **Esqueci a senha** (`/forgot-password`) | Envia por e-mail um link de redefinição, com o logo, o botão "Criar nova senha" e o endereço em texto. O sistema mesmo gera o código e monta o link com o endereço público do app (`APP_URL`), e envia pelo `EmailProvider` (Resend): não depende do modelo nem da "Site URL" do painel do Supabase. O link abre `/auth/confirm`, que leva à tela de nova senha, e só vale uma vez. | Sempre responde "se o email existir…", para não revelar quais emails têm conta. Rate limit por email. |
| **Redefinir senha** (`/reset-password`) | Abre pelo link do email (fluxo PKCE via `/auth/confirm`). | Só aceita redirects para domínios permitidos. |

Rotas do painel exigem login. Usuário logado que abre `/login`, `/signup` ou `/comecar` é redirecionado.

**Cadastros iniciados** (`/admin/cadastros`, só super admin): lista os 100 mais recentes em dois blocos: **sem concluir** no topo (quem parou antes da senha ou criou a conta sem terminar, que pode receber um contato) e **concluídos** logo abaixo; cada um com nome, e-mail, até onde chegou (antes da senha; conta criada sem terminar; concluído) e data. A tabela só é lida pelo super admin (RLS) e só o servidor grava. Os registros são apagados automaticamente 90 dias depois da última atualização (`pg_cron`, diário).

Código: `src/services/authService.ts`, `src/services/signupFlowService.ts`, `src/server/actions/auth.ts`, `src/server/actions/signup.ts`, `src/proxy.ts`.

## 3. Termos de uso e consentimentos

| Função | Como funciona |
|---|---|
| **Termos versionados** | Cada versão fica em `terms_versions`; só uma é a vigente. A página pública `/terms` mostra a vigente. |
| **Aceite no cadastro** | No cadastro em etapas, o aceite é marcado no primeiro passo, junto com nome e e-mail, e vira o aceite da conta quando a senha é criada. Quem cria empresa sem ter aceitado (convite, conta antiga) aceita em `/onboarding`. |
| **Reaceite obrigatório** | Ao publicar uma versão nova, todo usuário é levado a `/accept-terms` antes de continuar. |
| **Evidência do aceite** | Grava data, IP e navegador de cada aceite (LGPD). Só o servidor grava, com os dados da request, e o usuário não consegue inserir nem alterar o registro. |
| **Consentimento por finalidade** | Hoje existe a finalidade `email_communications` (opcional, revogável). Cada mudança gera um registro novo, com histórico. |

Publicar termos novos: migration em produção, ou `scripts/publish-terms.sh` em desenvolvimento.

Código: `src/services/termsService.ts`, `src/server/actions/terms.ts`.

## 4. Empresas (multi-tenant)

| Função | Quem | Como funciona |
|---|---|---|
| **Visão geral** (`/admin/visao-geral`) | Super admin | Porta de entrada do super admin: quem entra sem empresa abre aqui, e é o primeiro item do menu da área. **Indicadores**, calculados no banco pela função `admin_overview()`, que só o super admin executa: **receita mensal recorrente** (só assinaturas com cobrança de verdade, ativas ou em atraso e dentro do período; o anual conta dividido pelas parcelas do ciclo (12 por padrão); empresa liberada sem cobrança e teste sem cartão não entram; vagas extras não entram), **assinantes ativos**, **em teste grátis** (e quantos terminam em até 7 dias), **novas empresas** e **cancelamentos** nos últimos 30 dias, cada um com a diferença para os 30 dias anteriores (seta pelo sentido do número, cor por ser bom ou ruim; nos cancelamentos subir é ruim) e a **taxa de cancelamento** (cancelados ÷ ativos + cancelados), e **cobranças em atraso**. **Precisa da sua atenção**: lista só do que tem algo a fazer, do mais grave ao menos grave, e cada linha leva à tela certa — cobranças em atraso (urgente), empresas suspensas, testes que terminam em 7 dias (esses três abrem `/admin/empresas` já filtrada, com o filtro "Todas" para voltar; na lista de testes, cada empresa mostra "Teste acaba em dd/mm/aaaa"), denúncias dos últimos 7 dias, falhas de comissão sem resolver (só com o módulo de revendedores ligado), e cadastros parados há mais de 2 dias. A data do cancelamento é a da última atualização da assinatura cancelada. A receita vem em destaque; novas empresas e cobranças em atraso levam à lista de empresas. **A plataforma:** gráfico de novas empresas nos últimos 6 meses (mês de Brasília); **situação das empresas** (assinando, em teste, em atraso, sem cobrança e sem plano, com número e percentual); e **próximas datas** (até 5, nos próximos 30 dias): fim de teste, próxima cobrança ou fim do acesso, cada uma levando à ficha da empresa. |
| **Criar empresa e acesso** (`/admin/empresas`) | Super admin | Cria a empresa, o proprietário e, se escolhido, libera um plano sem cobrança, pelo período dele e sem renovar. Mostra uma senha temporária uma única vez; no primeiro acesso, a pessoa precisa trocá-la. Falhou no meio, nada fica para trás. |
| **Dados essenciais da empresa** (`/onboarding`) | Owner e admin da empresa criada pelo cadastro em etapas | Último passo do cadastro: troca o nome provisório pelo nome de verdade e grava telefone (obrigatórios), CNPJ, e-mail, fuso e endereço; validade e margem ficam no padrão. Erro não apaga o que foi digitado, e todos os problemas aparecem de uma vez, cada um junto do seu campo (com "Mais dados" aberto quando o erro está lá). Concluído, não abre de novo. Empresas antigas ou criadas pelo super admin não passam por aqui. |
| **Criar empresa** (`/onboarding`, conta sem empresa; o item "Nova empresa" do seletor está **escondido por enquanto**, flag `NEW_COMPANY_MENU_ENABLED` em `src/config/features.ts`) | Com o cadastro aberto, qualquer usuário logado; fechado, só o super admin | Quem cria vira owner. O slug é gerado a partir do nome (com sufixo se já existir). No primeiro acesso, pede também os dados da empresa usados nos orçamentos: CNPJ, telefone, e-mail, endereço, fuso, validade padrão e observações. Só o nome é obrigatório. Dado inválido é recusado antes de criar a empresa, sem apagar o que foi digitado. A empresa nova começa sem dados de exemplo. O banco só cria a empresa para quem já aceitou os termos, e limita a 5 empresas por usuário (anti criação em massa). |
| **Várias empresas por usuário** | Todos | O seletor no topo do painel troca a **empresa ativa**. |
| **Empresa ativa** | Todos | Guardada em cookie só como preferência. A cada request o servidor confere se o usuário ainda é membro. |
| **Editar nome** (Configurações) | Owner, admin | — |
| **Transferir propriedade** (Membros › ⋯) | Owner | Escolhe um membro ativo, que vira owner. O owner antigo vira admin. A troca é atômica e auditada. |
| **Sair da empresa** (Configurações) | Admin, member | — |

Isolamento: toda tabela de negócio tem `company_id`, RLS e soft delete (`deleted_at`). Um usuário
nunca vê nem altera dados de uma empresa da qual não é membro, o que é provado por
`supabase/tests/rls_test.sql`.

Código: `src/services/tenantService.ts`, `src/server/actions/tenant.ts`, `src/server/tenant.ts`.

## 5. Membros e convites

| Função | Quem | Regras |
|---|---|---|
| **Listar membros** (`/dashboard/members`) | Owner, admin | Paginado (20 por página). Vira tabela no desktop e cards no mobile. |
| **Convidar por email** | Owner, admin | Papel admin, member ou técnico. O convite expira em 7 dias. Limite de 20 convites por hora por pessoa. |
| **Revogar convite pendente** | Owner, admin | — |
| **Aceitar convite** (`/invites/accept`) | O convidado | Pelo link do email ou em Configurações › "Convites pendentes para você". O menu mostra um badge com a contagem. |
| **Mudar papel** (entre admin, member e técnico) | Owner, admin | Hierarquia: só sobre papéis abaixo do seu. |
| **Remover membro** | Owner, admin | Soft delete. O owner nunca pode ser removido. |

Cada convite pendente reserva uma vaga (seat). Passar da franquia depende do plano: se ele vende
membro extra, o convite passa e a cobrança é recalculada (ver seção 8); se não vende, como o Free, o
convite é recusado até liberar uma vaga. Um convite já emitido também é recusado no aceite se a
empresa não tiver mais vaga, por exemplo depois de um downgrade. Ninguém é removido por isso.

Essas regras também valem no banco, para quem chama a API direto: entrar na empresa só por convite,
ação sobre outro membro só com papel acima do dele, e o papel owner muda apenas por transferência.
Convite não pode ser para owner e, depois de criado, só pode ser revogado.

Código: `src/services/inviteService.ts`, `src/services/tenantService.ts`.

## 6. Perfil do usuário

| Função | Regras |
|---|---|
| **Editar nome** (Configurações) | De 2 a 120 caracteres. |
| **Foto de perfil** | Não existe: por decisão do produto, a pessoa não envia foto. O menu e a lista de membros mostram as iniciais. O banco não aceita gravar foto (bucket `avatars` sem policy de escrita; em `profiles`, o usuário só altera o nome). A única imagem que a empresa envia é o logo. |

Código: `src/services/userService.ts`, `src/server/actions/user.ts`.

## 7. Seus dados: exportação e exclusão de conta

Direitos do titular previstos na LGPD (art. 18). Ficam em **Configurações › Seus dados**.

| Função | Como funciona |
|---|---|
| **Baixar meus dados** | Gera um JSON com conta, perfil, empresas e papéis, aceites de termos (com IP e navegador) e histórico de consentimentos. Rota `GET /api/account/export`. |
| **Excluir minha conta** | Pede o email do usuário como confirmação. A exclusão é definitiva. |

Regras da exclusão:

- **Bloqueada** se o usuário é owner de uma empresa com outros membros: precisa transferir a
  propriedade antes.
- **Bloqueada** se o usuário é o único membro de uma empresa com assinatura ativa, em teste ou em
  atraso: precisa cancelar antes.
- **Bloqueada** se o plano em ciclo foi cancelado no meio (renovação desligada) e ainda tem parcelas a
  cobrar: a exclusão fica liberada depois do fim do ciclo (ou pelo suporte).
- Empresas em que o usuário é o único membro são **encerradas** (soft delete) junto com a conta.
- Nas demais empresas fica um registro na auditoria (`member.account_deleted`).
- São apagados: avatar, usuário, perfil, memberships, aceites e consentimentos. Registros de
  auditoria permanecem, mas ficam sem o vínculo com a pessoa.
- Exportação e exclusão têm limite de 5 tentativas por hora por usuário.

Código: `src/services/accountService.ts`, `src/server/account.ts`, `src/server/actions/account.ts`.

## 8. Planos, assinatura e billing

Seed inicial dos planos (depois de aplicado, quem manda é o super admin, em `/admin/planos`):

| Plano | Preço | Cobrança | Membros inclusos | Membro extra | Clientes e orçamentos | Link de aprovação, OS e horas |
|---|---|---|---|---|---|:-:|
| Anual | 12x de R$ 329,90 | Assinatura mensal no cartão, 12 cobranças por ano (total R$ 3.958,80), **compromisso de 12 meses** e **renovação automática** a cada ano | 10 | Não vende | Ilimitados | ✅ |
| Mensal | R$ 379,90/mês | Assinatura mensal por PIX, boleto ou cartão | 10 | R$ 19,90/mês | Ilimitados | ✅ |

**Plano em ciclo com fidelidade (anual em 12x; também trimestral, semestral e personalizado):** no Asaas, o plano em ciclo é uma **assinatura mensal sem fim** (`cycle MONTHLY`, sem `maxPayments`) no valor da parcela (total ÷ N), só no cartão. O cliente vê um valor mensal menor, cada parcela sai todo mês no mesmo cartão (sem travar o limite com o valor do ano) e a 1ª é no ato (ou no fim do teste). **O ciclo é controlado no sistema** (`subscriptions.term_ends_at`): começa na 1ª cobrança e dura N meses. **Renovar** é só seguir cobrando: a parcela que começa no fim do ciclo abre o ciclo seguinte (com folga de 7 dias para o vencimento do gateway). Nada depende do token do cartão, que o Asaas não devolve em produção. **Fidelidade:** ao assinar, o cliente marca que entendeu o compromisso de N meses (obrigatório na tela e conferido no servidor; o aceite fica na auditoria com `commitment_months`). Cancelar no meio do ciclo **desliga só a renovação**: a assinatura no Asaas ganha uma data final (`endDate`, 15 dias antes do fim do ciclo, entre a última parcela e a 1ª do ciclo seguinte), as **parcelas restantes continuam sendo cobradas** e o acesso segue até o fim do ciclo. Depois disso, o acesso pausa. Parcela que atrasa nesse meio-tempo limita o acesso ao período pago. O proprietário pode **religar a renovação** ("Manter a renovação") até o fim do ciclo: a data final sai do Asaas. Sem fidelidade (para na hora, como no mensal): no **teste grátis** (nada foi cobrado) e depois que a **última parcela** do ciclo foi paga. **Período pago** (mensal e em ciclo): cada cobrança paga libera **um mês a partir do vencimento dela** (vencimento no dia 31 vai ao último dia do mês seguinte); o sistema não usa o "próximo vencimento" do Asaas, que já aponta para a cobrança seguinte à já gerada. Na cobrança na hora (sem teste), o Asaas costuma avisar o pagamento antes de avisar que o checkout foi concluído, quando a assinatura ainda não existe no sistema; por isso, ao concluir o checkout, o sistema lê no Asaas a cobrança já paga e libera o mês e a comissão dela. Aviso atrasado de uma cobrança antiga (o `PAYMENT_RECEIVED` do cartão) não encurta o período nem abre ciclo. Cada parcela confirmada gera sua comissão, cobrindo 1 mês. O plano em ciclo não vende membro extra; o convite é recusado quando as vagas acabam. **Legado:** assinaturas antigas com termo de N cobranças (`maxPayments`) e os ids de termos renovados (`ended_external_ids`, eventos ignorados) continuam aceitos; `payment_method_token` não é mais gravado. Clientes no modelo de link parcelado (compra única, `renews=false`, sem ciclo) seguem como estavam. No Stripe, troca de plano e plano em ciclo ainda não estão disponíveis (o gateway recusa).

Só os dois acima estão à venda, com o Anual em destaque e a economia calculada sobre o Mensal. O
plano gratuito (`free`) não aparece na oferta e não é um plano de uso: a empresa sem assinatura válida
não entra no painel (ver "Teste grátis e tela de assinar"). Ele só guarda os limites que o banco aplica
a quem tenta usar a API sem assinatura. O Empresarial foi desativado.

**Teste grátis e tela de assinar** (`/assinar`):

- Empresa sem assinatura válida (nova, teste vencido, cancelada depois do período pago ou estornada) vai para `/assinar` em qualquer tela do painel. Os dados ficam guardados; ao assinar, tudo volta como estava. A demonstração nunca é bloqueada.
- **Proprietário:** escolhe o plano (Mensal primeiro, Anual com a economia) e vê o que está incluso. Quando o plano tem teste, o botão grande é **"Começar agora: N dias grátis"** (N são os dias do plano), com: "Nada é cobrado hoje. A primeira cobrança de R$ X será em dd/mm/aaaa. Cancele antes e não pague nada." A data é calculada a partir dos dias de teste do plano escolhido. O teste sem cartão não é oferecido por enquanto (`CARDLESS_TRIAL_OFFERED = false` em `src/services/billingService.ts`): a tela não mostra a opção e o servidor recusa o pedido. Quem já estava num teste sem cartão segue até o fim dele.
- **Teste com cartão** em **qualquer** cobrança (mensal ou em ciclo), só quando o plano tem dias de teste (`trial_days > 0`). Os **dias são os do plano** (ex.: 15 dias), não um valor fixo. No Asaas, usa o **Checkout hospedado** (`POST /checkouts`) com um bloco `subscription` e `nextDueDate` = hoje + dias de teste: o cliente cadastra o cartão na página do Asaas (nunca passa pelo nosso servidor) e **a primeira cobrança só acontece na data futura**. Com teste, o checkout aceita só cartão (PIX/boleto não guardam o meio para a cobrança futura). No plano em ciclo (trimestral, semestral, anual), o teste adia a **1ª parcela** (o aviso na tela diz "A primeira cobrança de R$ X (1ª de N parcelas) será em…", com o valor da parcela, não do total); o ciclo de N meses começa nessa 1ª cobrança e renova sozinho (ver "Plano em ciclo com fidelidade" acima). Cancelar durante o teste para na hora, sem cobrança e sem fidelidade. O Anual que já existia mantém **0 dias de teste** (uma migration zerou o teste dos planos em ciclo existentes); quem quiser teste no anual liga em `/admin/planos`. O teste vale uma vez por dono, em qualquer plano. Na ativação com teste, a assinatura fica "em teste" (trialing) até a primeira cobrança, quando vira ativa.
- **Teste sem cartão** (desligado por enquanto; regras guardadas para quando voltar): 14 dias do plano Mensal completo, sem gateway e sem renovação. **Uma vez por dono**, não por empresa: se o proprietário já testou ou já assinou em qualquer empresa dele (mesmo no histórico), nenhuma empresa dele ganha outro teste — assim criar empresa nova não renova o benefício. A mesma checagem vale para o adiamento do teste com cartão. Durante o teste, o painel mostra "Faltam N dias do seu teste grátis (até dd/mm)", com "Assinar agora" para o proprietário, e `/dashboard/billing` mostra o teste. Não há o que cancelar: ele termina sozinho, sem cobrança.
- **Aviso por e-mail 2 dias antes do fim do teste grátis:** todo dia às **10h (Brasília)** o Supabase (`pg_cron`, tarefa `trial-ending-notice`) confere se há teste acabando em exatamente 2 dias e chama o app (`POST /api/cron/trial-ending`, protegida por `CRON_SECRET`), que envia o e-mail ao **proprietário** da empresa: "Seu teste grátis do NegocioApp acaba em 2 dias", com a data do fim, uma mensagem de incentivo ("Esperamos que você esteja gostando…") e o botão **"Entrar no NegocioApp"** (login). Sem botão de cancelar, sem falar de cobrança e sem convidar a responder, porque o remetente é de "não responder" (`EMAIL_FROM=naoresponda@…`). Vale para o teste com cartão e para o sem cartão. A mesma rotina avisa a **cortesia com prazo** (ver Plano piloto). Não recebe quem cancelou (`cancel_at_period_end`) nem quem já pagou. Cada assinatura é avisada **uma vez** (`subscriptions.trial_ending_notified_at`), e só se marca depois de um envio que deu certo. O fim do teste com cartão é a data da primeira cobrança (o Asaas a guarda como meia-noite UTC; a conta respeita isso). Em produção, sem provedor de e-mail real (`EMAIL_PROVIDER=resend`), a rotina recusa em vez de marcar como enviado. Configuração por ambiente: `app_url` e `cron_secret` no Vault do Supabase e `CRON_SECRET` no app (ver `CHECKLIST-PRODUCAO.md`).
- **Administrador, membro e técnico** veem que quem assina é o proprietário, e que os dados continuam guardados.
- **Link do orçamento** de empresa sem assinatura continua abrindo para o cliente, só para ver e baixar: no lugar de aprovar, "Para aprovar este orçamento, fale direto com a empresa".

**Painel de planos** (`/admin/planos`, só super admin, revalidado no servidor em toda tela e ação):

- Cria planos e edita nome, preço, membro extra, limites, recursos e um texto livre de até 2000
  caracteres, exibido na oferta do plano em `/dashboard/billing`. A página inicial não mostra planos nem preços por enquanto. Ativa e desativa.
- A tela abre só com os planos existentes, como cartões-resumo (preço, limites, recursos, dias de teste e meios de pagamento em etiquetas), com a edição recolhida atrás de "Editar plano". O botão **"Novo plano"**, no topo, abre o formulário de criação acima da lista (e vira "Cancelar"); ao criar, o formulário fecha sozinho e o plano aparece na lista. O plano novo já nasce **ativo** (aparece na oferta, a menos que seja privado); para guardá-lo sem vender, é só desativar depois.
- **Meios de pagamento** aceitos por plano (cartão, PIX, boleto; **padrão só cartão**). No Asaas Mensal (checkout com assinatura), valem **cartão e PIX**: boleto não entra em assinatura recorrente, e no teste com cartão o checkout fica só no cartão (para guardar o meio da cobrança futura). O plano Anual é sempre no cartão (12 cobranças mensais no mesmo cartão, com fidelidade).
- **Selo do plano** (opcional): texto curto de destaque, até 24 caracteres ("Promocional", "Natal"), com **"Selo válido até"** opcional; sem data própria, o selo vale até o fim da venda (se houver). Aparece como etiqueta com ícone, encaixada na borda de cima do cartão, que ganha borda e fundo leve no âmbar da marca (o plano escolhido continua com a borda azul): na tela de assinar (`/assinar`), nos planos de Assinatura (`/dashboard/billing`, inclusive na troca de plano) e no cartão do plano em `/admin/planos` ("Selo até dd/mm/aaaa", "Selo sem prazo" ou "Selo vencido"). No dia seguinte à data, some sozinho (calendário de Brasília); o preço não muda. Data já passada é recusada. A dica do campo lembra de só anunciar promoção com prazo de verdade.
- **Período de venda do plano** (opcional): **"À venda a partir de"** e **"À venda até"**. Fora do período, o plano some sozinho da tela de assinar e da troca de plano, para todos (inclusive e-mails liberados de plano privado); assinar, ativar ou trocar para ele é recusado também no servidor ("Este plano não está à venda agora"). Quem já assina não é afetado: a assinatura segue, renova e mantém o preço contratado. O primeiro e o último dia valem inteiros (Brasília). Fim antes do início, ou fim já passado, é recusado (para tirar do ar na hora, existe "Desativar"). Em `/admin/planos` o cartão mostra "À venda até dd/mm", "Começa a ser vendido em dd/mm" ou "Fora de venda desde dd/mm". Para o cliente, o cartão do plano (tela de assinar e troca de plano) mostra com um relógio **"Disponível até dd/mm"**; nos últimos 3 dias, em vermelho, **"Últimos N dias: até dd/mm"** e, no último, **"Último dia para assinar"**. Selo e período entram no histórico do plano (função `admin_set_plan_offer`, migration `20261207100000`; regra em `src/lib/planHighlight.ts`, testes em `planHighlight.test.ts` e `planService.test.ts`).
- **Cobrança do plano** (escolhida só na criação, em "Novo plano"): **Mensal**, ou um **ciclo de parcelas mensais no cartão** que renova sozinho ao fim: **Trimestral** (3 parcelas), **Semestral** (6), **Anual** (12) ou **Personalizado** (de 1 a 12). O preço de um ciclo é o **total do ciclo**, e o cliente **não paga tudo de uma vez**: paga uma parcela por mês, de total ÷ parcelas, com a 1ª na hora. Cada parcela precisa ter **pelo menos R$ 5,00** (mínimo do Asaas). Plano em ciclo não vende membro extra. O teste grátis também vale no plano em ciclo, com o mesmo padrão de **14 dias** do mensal (0 = cobra a 1ª parcela na hora). A cobrança e as parcelas **não mudam depois de criadas** (como o código): garantem que a receita mensal e os ciclos já contratados não fiquem inconsistentes. Para corrigir, exclui-se o plano (se ninguém usa) e cria-se outro. O cartão mostra "Nx de R$ Y, renova sozinho" e o período ("por trimestre", "por semestre", "por ano", "por ciclo de N meses"). Com **1 parcela**, o ciclo fecha na primeira cobrança paga: serve para testar a renovação sem esperar meses. Na tela de assinar, o selo **"Economize R$ X"** é calculado por plano, contra o mensal pago mais barato da oferta pública, pelos mesmos meses do ciclo. Todo plano em ciclo tem **fidelidade** pelo número de parcelas: cancelar no meio desliga só a renovação, e as parcelas restantes do ciclo continuam (ver "Plano em ciclo com fidelidade").
- **Dias de teste grátis** por plano (0 a 90; **padrão 14**). Guardado no plano e **usado de fato** na 1ª cobrança: no Asaas (checkout hospedado) e no Stripe, a primeira cobrança do Mensal é adiada em `trial_days` dias; com 0 dias, cobra na hora.
- O código do plano não muda depois de criado. **Desativar** tira o plano da oferta, e quem já assina continua nele.
- **Excluir plano** (botão "Excluir" no cartão, com confirmação): só quando **ninguém usa** o plano. Conta como uso: empresa com assinatura no plano (qualquer status, enquanto a assinatura existir), cliente de vendedor ligado ao plano e regra de comissão do plano. Plano em uso fica com o botão travado, e o cartão mostra "Em uso por N". Os planos de que o sistema depende (`free`, o padrão de quem não assina, e `pro`, usado no teste grátis sem cartão) nunca se excluem e mostram "Do sistema". A exclusão é lógica (`deleted_at`): o plano some da lista e da oferta, a lista de e-mails de um plano privado é apagada e o **código fica livre** para um plano novo. Fica no histórico de alterações como "Excluiu". O banco reconfere o uso na hora de excluir, caso a tela esteja desatualizada.
- Limites e recursos vêm de uma lista fechada no código (`src/config/planFeatures.ts`). Limite vazio
  é ilimitado.
- O plano padrão (`free`) não pode ser desativado, cobrado nem privado, porque vale para quem não tem assinatura.
- **Plano privado** (caixa "Plano privado" no formulário; vale na criação e na edição): não aparece para ninguém, só para quem o super admin liberou. Serve para preço especial (ex.: amigo ou parceiro pagando metade), com limites, teste e meios de pagamento próprios. No cartão do plano privado, "Quem pode ver este plano" lista os e-mails liberados: dá para colar vários de uma vez (separados por vírgula, espaço ou linha, até 200 por vez; um e-mail inválido recusa o pedido todo) e remover um a um.
  - **Quem vê o plano:** a pessoa cujo e-mail está na lista **e já confirmou o e-mail da conta** (o cadastro precisa usar exatamente esse e-mail), ou qualquer membro de uma empresa que já assina o plano. Esses veem o plano em `/assinar` e em `/dashboard/billing`, marcado "Exclusivo para você" (na tela de assinar, ele vem selecionado). Quem tem um plano exclusivo mensal já chega nele; os planos públicos continuam na tela.
  - **Quem não vê:** visitantes e demais clientes. A trava é no banco (RLS de `plans`): tentar assinar um plano privado trocando o `planId` da requisição resulta em "Plano não encontrado". O destaque, a lista do que inclui e a economia do anual usam só os planos públicos.
  - **Remover um e-mail** só impede nova escolha do plano: quem já assina continua nele, com o mesmo preço. Tornar um plano público de novo também não afeta quem já assina.
  - Liberar e remover e-mails ficam em `plan_audit_log` ("Liberou e-mails em…" / "Removeu e-mails de…"), assim como mudar a visibilidade. Plano privado não entra na lista de planos dos vendedores.
  - Alternativa sem lista: em `/admin/empresas`, o super admin também pode criar uma empresa já com um plano (inclusive privado), sem cobrança.
- **Plano piloto** (preço zero, privado, mensal, sem membro extra): para uma empresa usar **de graça e sem prazo** até o super admin encerrar. Cria-se em "Novo plano" com preço 0 (o sistema recusa preço 0 anual, com membro extra ou público sem dias de cortesia) e vem um plano **Cortesia** pronto (código `piloto`), copiado do Mensal (`pro`), que se edita e se renomeia como qualquer outro. O cliente nunca vê a palavra "piloto": no cartão aparece o nome do plano, "Grátis" e "Acesso liberado, sem cobrança." Não é o `free` do sistema, que continua só guardando os limites de quem não assina.
  - **Entrar no piloto, de duas formas com a mesma trava:** (1) o super admin cria a empresa em `/admin/empresas` escolhendo o plano Piloto: a assinatura nasce ativa e sem fim; (2) o super admin coloca o e-mail do proprietário na lista do plano, e o proprietário (e-mail confirmado) escolhe o plano em `/assinar`, onde ele aparece como "Grátis" e "Exclusivo para você", com o botão "Ativar o plano Cortesia". O banco confere de novo: plano privado de preço 0, quem ativa é proprietário da empresa e o e-mail está na lista. Quem não está na lista não vê o plano nem consegue ativá-lo trocando o `planId`. A empresa que já tem assinatura com acesso não ativa o piloto por cima.
  - **Durante o piloto:** a empresa tem os limites e recursos do plano, sem passar pelo gateway. A assinatura é "ativa, sem gateway e sem data de fim" (`current_period_end` vazio, `renews = true`). Em `/dashboard/billing` aparece o aviso "acesso liberado", sem cancelar e sem outros planos (o proprietário não troca nem cancela sozinho, e o checkout recusa). Não entra na receita mensal, em assinantes ativos nem gera comissão, e excluir a própria conta não fica travado por ele.
  - **Cortesia com prazo** (campo **"Dias de cortesia"** no plano sem cobrança, de 1 a 365; vazio = sem prazo, como acima): a assinatura nasce ativa, sem gateway, sem renovar e com o **último dia = dia da ativação + N** (calendário de Brasília; o acesso vai até 23h59 desse dia). No card de `/assinar` aparece "Grátis por N dias, sem cartão." e, abaixo do botão, até quando vai. Durante ela, a página Assinatura mostra "Cortesia até dd/mm/aaaa" com o link **"Escolher meu plano"**, e nos **últimos 3 dias** aparece no topo do sistema a faixa "Sua cortesia acaba em N dias" (para o proprietário, com o link "Escolher meu plano"). O proprietário pode assinar um plano pago antes do fim pela tela de assinar (a cobrança começa no dia em que assinar e a cortesia é substituída); ela não tem "cancelar" (termina sozinha). **2 dias antes do último dia** sai o e-mail "Sua cortesia do NegocioApp acaba em 2 dias", com a data e o botão **"Escolher meu plano"** (`/assinar`), na mesma rotina das 10h do aviso de fim de teste (mesma marca de "avisado"). **No dia seguinte ao último dia o acesso pausa sozinho** e a empresa cai em `/assinar` para escolher um plano pago e cadastrar o cartão, **sem o teste grátis** (já usou uma assinatura). **Aberta a todos:** o plano de cortesia pode ser público **só se tiver dias de cortesia** (sem prazo, o sistema exige privado). Aí ele aparece em `/assinar` só para quem **nunca usou o sistema** (nenhum teste, plano pago ou cortesia em nenhuma empresa do dono, a mesma regra do teste grátis); quem já usou não o vê e o banco recusa ativar. Não entra na oferta pública de planos. Para dar cortesia a quem já usou o sistema, use um plano de cortesia privado com o e-mail na lista. A cortesia com prazo vale **uma vez por proprietário e plano**: depois de usada, o plano some de `/assinar` para ele, em qualquer empresa dele, e o banco recusa reativar. Na ficha da empresa (`/admin/empresas/[id]` › "Cortesia"), o super admin vê até quando vai e pode **"+7 dias"** (soma ao último dia; se já venceu, conta de hoje e o acesso volta; o aviso por e-mail volta a valer para o prazo novo; fica na auditoria como "Cortesia prorrogada") ou **encerrar antes**. A Visão geral mostra em "Precisa da sua atenção" as **cortesias que terminam em até 7 dias**, que abrem o filtro de mesmo nome em `/admin/empresas`, com a data em cada empresa.
  - **Encerrar** (`/admin/empresas/[id]` › "Cortesia" › "Encerrar cortesia", com ou sem prazo, vencida ou não, com caixa de confirmação; só super admin): a assinatura vai para o histórico (`deleted_at`) e o e-mail dos proprietários da empresa sai da lista do plano, no mesmo passo. No próximo acesso a empresa cai em `/assinar`, onde o plano liberado já não aparece, e escolhe um plano comum. **Nenhum dado da empresa é apagado**: tudo continua guardado e volta quando ela assina. Fica na auditoria da empresa ("Acesso sem cobrança ativado" / "Acesso sem cobrança encerrado", com os e-mails removidos) e no histórico do plano. Por ter usado uma assinatura, o dono não tem mais o teste grátis de 7 dias (ele é um por dono).
- Limites e recursos valem na hora para todas as empresas do plano.
- Preços não: cada assinatura guarda o preço e o valor do membro extra da contratação
  (`contracted_price_cents`, `contracted_extra_seat_price_cents`). Editar o plano só afeta novas
  assinaturas e trocas de plano.
- Toda alteração fica em `plan_audit_log`, com quem alterou, valor anterior e valor novo.
- Com Stripe, o painel avisa que o preço também precisa ser alterado lá.

| Função | Quem | Como funciona |
|---|---|---|
| **Ver plano e uso de vagas** (`/dashboard/billing`, em Configurações › Assinatura) | Owner | No teste com cartão, mostra até quando vai o teste e o valor (no ciclo, o da parcela) e a data da primeira cobrança; assinatura ativa que renova mostra a data da próxima cobrança (no mensal, com o valor) e, no plano em ciclo, qual parcela é ("parcela 3 de 12") e até quando vai o ciclo. Com a renovação desligada, mostra quantas parcelas faltam, de quanto, a próxima data e até quando vai o plano, com o cartão **"Renovação desligada"** e o botão **"Manter a renovação"**. Datas de cobrança são mostradas como o dia do vencimento. |
| **Trocar de plano** (`/dashboard/billing`) | Owner | Quem tem assinatura paga e renovando vê só planos **melhores para o dono**: mensalidade maior **ou** período maior (vale para trimestral, semestral e anual); o mais barato no mesmo período não aparece. A troca **vale no fim do período já pago** (mensal) ou **no fim do ciclo** (plano em ciclo, que tem fidelidade): até lá nada muda. É sempre a **mesma assinatura no gateway, no mesmo cartão**: só o valor muda (`PUT` com `updatePendingPayments`, que também ajusta a cobrança já gerada; o que já foi pago não muda). Plano atual mensal: o valor muda na hora do agendamento e a cobrança do fim do período já vem no valor novo. Plano atual em ciclo: o valor muda quando a última parcela do ciclo é paga. A cobrança que começa na data da troca aplica o plano novo (e, se ele for em ciclo, abre o ciclo dele). Se o gateway falhar ao agendar, nada fica agendado. Trocar para um plano em ciclo pede o mesmo aceite do compromisso. Uma troca por vez, e cancelar a assinatura cancela também a troca. Quem já tem assinatura ativa não consegue assinar outro plano pelo checkout (evita cobrança em dobro). **No teste com cartão**, a tela avisa que assinar outro plano encerra o teste: quando o plano novo é confirmado, a assinatura do teste é **cancelada no gateway** (nada foi cobrado) e o plano novo cobra na hora, sem novo teste. Se o gateway falhar ao cancelar, nada é gravado e o webhook tenta de novo. Plano com troca agendada não pode ser excluído. |
| **Assinar / trocar plano** | Owner | Página de pagamento hospedada pelo gateway. No Asaas, o cliente escolhe PIX, boleto ou cartão. Com `PAYMENT_GATEWAY=fake`, ativa o plano direto, para desenvolvimento. |
| **Cancelar assinatura** | Owner | O acesso é discreto: um link de texto "Quero cancelar minha assinatura" em Gerenciar assinatura, que abre um diálogo explicando que o acesso segue até o fim do período pago (no plano em ciclo com parcelas a vencer, o diálogo se chama **"Desligar a renovação"** e explica o compromisso: as parcelas restantes, de quanto, continuam sendo cobradas até o fim do ciclo, com acesso até lá; a auditoria registra `subscription.renewal_disabled`, e religar registra `subscription.renewal_resumed`), pedindo o **motivo** (lista; "Prefiro não informar" é opção) e um comentário opcional de até 500 caracteres (com aviso para não escrever dados pessoais), e exigindo marcar que entendeu. O servidor confere motivo e confirmação; o motivo fica na auditoria (`subscription.canceled`). Cancela no gateway, sem novas cobranças. O plano e seus limites seguem até o fim do período pago, informado em `/dashboard/billing`, e depois o acesso pausa até assinar de novo, com os dados guardados. Nesse intervalo o owner pode assinar de novo, o que inicia uma nova cobrança (com a renovação do ciclo desligada, o checkout recusa e indica "Manter a renovação", para não cobrar em dobro). |
| **Baixar cópia dos dados** (`/api/export`) | Owner | Baixa um `.zip` com planilhas (.csv, separador `;`) da empresa ativa: clientes, contatos e locais, orçamentos e itens, aditivos dos orçamentos, contas a receber, receitas, gastos, fornecedores, catálogo, ordens de serviço, visitas, funcionários e horas, mais um `LEIA-ME.txt`. Só registros não excluídos; sem o link público dos orçamentos, sem dados de pagamento de funcionários e sem fotos. Valores em centavos. Funciona **mesmo sem assinatura ativa** (direito aos dados). Aparece no diálogo de cancelar e na tela de assinar de quem está com o acesso pausado. Limite de 5 downloads por hora por empresa; cada download vai para a auditoria ("Cópia dos dados baixada"). Indisponível na demonstração. |
| **Estorno integral** | Automático (Asaas) | Estorno integral da cobrança do período atual cancela a assinatura no gateway e encerra o plano na hora, e o acesso pausa até assinar de novo. Estorno parcial ou de cobrança antiga não muda a assinatura. Fica na auditoria como `subscription.ended_by_refund`. No Stripe, o estorno ainda não é tratado e o encerramento é manual. |
| **Cobrança por seat** | Automático | Ao convidar, revogar ou remover membros, os extras são sincronizados com o gateway: item com quantidade (Stripe) ou novo valor total da assinatura (Asaas). |
| **Webhook de pagamento** (`POST /api/webhooks/[gateway]`, com `/payment` mantida para webhooks já cadastrados) | Gateway | Autenticidade verificada por cada provedor (HMAC no Stripe, token no Asaas; o gateway fake usa `FAKE_WEBHOOK_SECRET`, com valor padrão só para dev). Os eventos atualizam `subscriptions` de forma idempotente e entram na auditoria. Em uma reassinatura, a assinatura anterior da empresa vai para o histórico e a nova assume. **No Asaas, o webhook precisa ter `CHECKOUT_PAID` habilitado** (além dos de pagamento): é o único evento que liga a assinatura do checkout à empresa (`externalReference`); a assinatura é localizada pelo `checkoutSession` e as cobranças seguintes casam pelo id. **Aviso com referência de empresa ou plano mal formada** (não é um id válido, como num teste ou num cadastro feito à mão no Asaas) é aceito e ignorado, com registro no log, em vez de responder erro: erro repetido faz o Asaas pausar a fila e segurar todos os avisos seguintes. **O gateway `fake` é recusado em produção** (`APP_ENV=production`): o boot falha, exigindo um gateway real, para que um webhook forjado não ative nem cancele assinatura. |
| **Limites por plano** | Código e banco | `canAccessFeature()` e `getFeatureLimit()` são o ponto único de checagem no código. Triggers repetem no banco os limites de membros, clientes e orçamentos e a criação de ordem de serviço e de horas. Quem passou do limite por downgrade não perde nada, só não cria mais. |
| **Escrita em assinatura** | Servidor | Só o webhook e o cancelamento gravam em `subscriptions`, com service_role. O usuário apenas lê. |

**Gateways disponíveis** (`PAYMENT_GATEWAY`):

| Gateway | Como cobra | Formas de pagamento | Portal do cliente |
|---|---|---|---|
| `asaas` | Pelo valor do plano no banco. Mensal via Checkout hospedado com assinatura (adia a 1ª cobrança por `nextDueDate`); Plano em ciclo via a mesma assinatura mensal sem fim, no valor da parcela (ciclo e fidelidade no sistema); troca de plano muda o valor da assinatura; fidelidade põe `endDate` | Mensal: cartão, PIX (cartão no teste); Anual: cartão | Não |
| `stripe` | Pelo catálogo de preços (`PAYMENT_PRICE_*`) | Cartão | Sim |
| `fake` | Simulação local | — | Não |

Para adicionar outro provedor, basta um arquivo em `src/adapters/payment/` (passo a passo no
topo de `PaymentGateway.ts`).

Código: `src/services/billingService.ts`, `src/server/actions/billing.ts`, `src/adapters/payment/`.

## 9. Feature flags

Ainda sem tela: a configuração é feita por código ou banco.

- O valor padrão vem das features do plano da empresa.
- Overrides ficam em `settings`:
  - `feature:<chave>` vale para a empresa inteira;
  - `feature:<chave>:user:<userId>` vale para um usuário.
- Precedência: **usuário > empresa > plano**. Override que não seja booleano é ignorado.

Código: `src/services/featureFlagService.ts`.

## 10. Auditoria

| Função | Quem | Como funciona |
|---|---|---|
| **Trilha de auditoria** (`/dashboard/audit`, em Configurações › Auditoria) | Owner, admin | Lista paginada (20 por página) das ações na empresa: quem, o quê, quando. Orçamento, cliente, pessoa da equipe e item do catálogo aparecem com o nome ("Orçamento: Nº 0008 · Instalação de câmeras") enquanto o registro existe; excluído, fica só o tipo. Orçamento e cliente abrem com um clique. O histórico completo fica disponível em todos os planos. |
| **Registro automático** | Sistema | Edição da empresa, mudança de papel, remoção, saída, convites, transferência de propriedade, exclusão de conta, eventos de pagamento. |
| **Imutável** | — | O client não edita nem apaga registros. |
| **Dados sensíveis** | — | Chaves como senha, token, secret e card são removidas antes de gravar. |

Se a gravação da auditoria falhar, a action retorna erro. Uma trilha furada é tratada como pior
que uma operação recusada.

Código: `src/services/auditService.ts`, `src/server/audit.ts`.

## 11. Início e navegação

- **Início** (`/dashboard`): cartões de visitas de hoje e em negociação; visitas de hoje e amanhã (a visita técnica com o atalho "Fazer orçamento" ou "Ver orçamento"); orçamentos aguardando resposta e aprovados por fechar. **Visitas técnicas sem orçamento:** cartão que só aparece quando há alguma visita técnica concluída nos últimos 60 dias sem orçamento ligado e sem nenhum orçamento do mesmo cliente criado no dia da visita ou depois (o orçamento pode ter sido feito por "Novo orçamento", sem o atalho), da mais antiga para a mais nova, com o cliente, a data, há quantos dias e "Fazer orçamento" (até 5; o resto pela agenda). 
- **Primeiros passos** (Início, só proprietário e administrador): enquanto falta algo, um cartão mostra quanto já foi feito e leva a cada passo: enviar o logo, cadastrar serviços no catálogo, trazer os clientes e montar o primeiro orçamento. Some assim que o primeiro orçamento é feito — o objetivo do cartão —, mesmo que o logo ou os clientes não tenham sido preenchidos, ou com "Não mostrar mais", que fica guardado na empresa (some em qualquer aparelho, não só no navegador). Owner e admin também veem o caixa do mês (recebido − gastos), a pagar em 7 dias, o que vence hoje e um aviso de recebimentos atrasados e dos que vencem em 7 dias, com link para Contas a receber. Member não vê saldo nem gastos, e o técnico entra direto em Minhas visitas. Gráficos: agenda dos próximos 7 dias por tipo de visita (todos do escritório) e faturado, recebido e gastos dos últimos 6 meses (owner e admin).
- **A pagar em 7 dias:** soma as contas a pagar que vencem no prazo (parcelas dos gastos ainda não pagas), as recorrências já geradas com data no prazo e, no fim do mês, as do mês seguinte, ainda antes de virarem lançamento. O que já foi pago e o atrasado ficam de fora. "A pagar hoje" lista as que vencem hoje e leva a Gastos › A pagar. A previsão não entra no saldo nem em "A pagar hoje".
- **Caixa do mês (Início):** recebido − pago no mês, com "Recebeu X · pagou Y".
- **Navegação:** no computador, menu lateral que colapsa em ícones ("rail"). Abaixo de 1024 px, abas fixas embaixo (Início, Serviços, Agenda e Orçamentos, ou Minhas visitas para o técnico) e "Mais", com os demais itens, tema e sair.
- **Início, saudação:** mostra bom dia, boa tarde ou boa noite no fuso da empresa e um resumo do mês com faturado, recebido, gastos e caixa.
  Os itens aparecem conforme o papel:

  | Item | Quem vê |
  |---|---|
  | Início | Owner, admin, member. O técnico entra direto em Minhas visitas |
  | Configurações | Todos |
  | Minhas visitas | Técnico |
  | Serviços, Agenda, Orçamentos, Clientes, Catálogo, Equipe | Owner, admin, member |
  | Horas, Gastos, Financeiro, Membros | Owner, admin |

  Assinatura (owner) e Auditoria (owner, admin) ficam dentro de Configurações.

- **Idioma:** tudo o que aparece na tela está em português, inclusive papéis (Proprietário, Administrador, Membro e Técnico), situação da assinatura, ações da auditoria e mensagens de erro. Os códigos em inglês ficam só no banco e no código. Um teste E2E percorre as telas procurando inglês.
- **Máscaras:** CNPJ, CPF, telefone e valores têm máscara ao digitar (`src/components/masked-input.tsx`), e o servidor recusa CNPJ ou telefone incompletos. Valores mostram R$, agrupam milhares e fecham com centavos ao sair do campo: `1500` vira `1.500,00`, nunca `15,00`. Documentos e telefones também aparecem formatados nas listas, no link de aprovação e nos PDFs.
- **Aplicativo instalável (PWA):** instala pela tela inicial, abre em tela cheia, com entrada animada uma vez por abertura e atalhos para Agenda e Novo orçamento. No celular, um aviso dispensável oferece a instalação; no iPhone, explica o caminho pelo Safari. Sem internet, mostra uma tela de "Sem conexão". Guarda no aparelho só arquivos do sistema: telas, dados, fotos e assinaturas sempre vêm do servidor.
- **Ícone na guia:** todas as páginas mostram o "M" da marca na guia do navegador (`src/app/favicon.ico` e `src/app/icon.svg`) e na tela inicial do iPhone (`src/app/apple-icon.png`). Os arquivos saem de `node scripts/generate-pwa-icons.mjs`, junto com os ícones do aplicativo.
- **Tema** claro e escuro, com cor primária em `src/app/globals.css`. O menu lateral é escuro nos dois temas. O escuro só existe dentro do sistema logado (`/dashboard`, `/admin`, `/vendedor`), seguindo o tema do aparelho ou o "Alternar tema" do menu do usuário. Página inicial, login, cadastro, assinar, dados da empresa, páginas legais e o link do orçamento ficam sempre claros, mesmo com o aparelho no escuro; a escolha da pessoa volta ao entrar no painel (`src/config/theme.ts`).
- **Nome do produto:** provisório e editável só em `src/config/brand.ts`. Um teste falha se o nome aparecer fixo em outro arquivo de `src/`.
- **Acessibilidade:** link "Pular para o conteúdo" (primeiro Tab), rótulos em pt-BR para leitores
  de tela, descrição textual nos gráficos.

- **Central de Ajuda** (item "Ajuda" do menu, `/dashboard/ajuda`, para todos os papéis): passo a passo das tarefas do dia a dia, por assunto, com "Comece por aqui" em destaque, busca sem diferença de acento e um artigo por tarefa (`/dashboard/ajuda/[slug]`, com dicas, "Veja também" e "Falar com o suporte"). Cada papel vê só os artigos das telas que usa: o técnico vê os de visitas e ordem de serviço. **Assistente "?"** no topo de toda tela do painel: abre uma conversa de perguntas prontas que começa pela ajuda da tela aberta, oferece os assuntos, aceita uma palavra para buscar e leva ao suporte pelo WhatsApp, com o assunto já escrito. As respostas vêm dos mesmos artigos; não há inteligência artificial nem resposta inventada. O artigo "Passo a passo em vídeo: do orçamento ao caixa" (dono e admin, primeiro de "Comece por aqui") traz o mesmo vídeo de `/passo-a-passo`, com os capítulos. Os artigos ficam em `src/features/help/articles.ts`, e um teste falha se uma tela do menu ficar sem artigo ou se um artigo apontar para uma tela que não existe.

## 12. Páginas públicas

| Página | Conteúdo |
|---|---|
| `/` | Landing page: com o cadastro aberto, "Assinar" no topo, "Testar 14 dias grátis" no início e "Assinar agora" no fim levam ao cadastro em etapas; proposta, dores, caminho do serviço, telas reais do sistema com dados fictícios (`public/landing/`), gráficos de exemplo avisados como fictícios, animações sutis que respeitam a preferência de menos movimento, bloco "Você sabe quanto sobrou no último serviço?" com exemplo fictício de resultado de um serviço, funções, contato pelo WhatsApp comercial (sem planos nem preços por enquanto), dúvidas e dados legais. O texto fica em `src/features/marketing/content.ts`. |
| `/apresentacao` | Apresentação comercial em tela cheia, um slide por vez (13): proposta, dores, lucro por serviço, caminho do serviço, as cinco telas reais da página inicial, números de exemplo avisados como fictícios, funções, seis dúvidas e o fechamento com "Testar 14 dias grátis" (ou "Quero contratar" com o cadastro fechado), "Ver o passo a passo", "Ver demonstração" e WhatsApp. Troca de slide pela roda do mouse ou trackpad (um gesto, um slide), setas do teclado, Page Up/Down, Espaço, Home/End, setas na tela e pontos na lateral; no celular, deslizando. O número do slide fica no endereço (`/apresentacao#5` abre no quinto). Os textos e as telas vêm de `src/features/marketing/content.ts`, os mesmos da página inicial; o que só a apresentação usa fica em `src/features/presentation/content.ts`. Sem planos nem preços. |
| `/passo-a-passo` | Passo a passo em vídeo, do cliente cadastrado ao dinheiro recebido, em 8 capítulos (cliente, orçamento, envio pelo WhatsApp, aprovação no celular, agenda com aviso de conflito, ordem de serviço no celular do técnico, gastos e resultado do serviço, faturamento e baixa). Tocar num capítulo pula para ele; abaixo, cada passo por escrito, com os nomes dos botões. Só no stage, por enquanto. O vídeo é gravado nas telas de verdade, numa empresa fictícia do banco local, por `scripts/passo-a-passo/gravar.mjs`, quando o dono pede (`public/passo-a-passo/<versão>/`, capítulos em `src/features/walkthrough/video.json`, textos em `src/features/walkthrough/content.ts`). Link no topo da página inicial e no fim da apresentação. |
| `/terms` | Termos de Uso vigentes (versionados no banco). |
| `/privacy` | Política de Privacidade: controlador e operador, dados da conta e das empresas, fotos e assinaturas em campo, link de aprovação, bases legais, suboperadores, cookies, retenção e direitos. |
| `/refund` | Política de Reembolso: arrependimento em 7 dias contados da primeira cobrança (CDC; o teste grátis não reduz o prazo), no mensal e no anual, cancelamento, o que acontece sem assinatura (dados guardados, acesso pausado), membros extras e como pedir. |
| `/denunciar` | Denúncia de uso indevido, sem login (seção 27). Também no rodapé da página inicial e no fim do link de cada orçamento. |
| `/demo` | Demonstração sem login: abre as telas reais de `/dashboard` com uma empresa fictícia (seção 26). |
| `/orcamento/[token]` | Link de aprovação do orçamento (seção 18). Sem login e fora de buscadores. |

**Buscadores (Google, Bing):** só a produção é indexada (`VERCEL_ENV=production`, regras em `src/config/seo.ts`).
Lá, `/robots.txt` libera as páginas públicas e esconde o sistema logado, a demonstração, os links privados
(orçamento, convite, indicação), o cadastro e a API; `/sitemap.xml` lista `/`, `/apresentacao`, `/passo-a-passo`, `/terms`, `/privacy` e `/refund`.
O endereço canônico é sempre o com www (`brand.url`). A página inicial traz a prévia de compartilhamento
(`/opengraph-image`, usada no WhatsApp e redes sociais: nome, frase e a tela real do Financeiro no celular, com dados
fictícios, gerada junto das telas da página inicial) e dados estruturados de software (schema.org). No stage e
nas prévias da Vercel, o `robots.txt` bloqueia tudo e as páginas saem com `noindex`.

O rodapé mostra os dados legais da empresa (`brand.legal` em `src/config/brand.ts`): razão social,
CNPJ, endereço, email de suporte e do encarregado de dados.

> Os textos de `/terms`, `/privacy` e `/refund` descrevem o que o sistema faz, mas **ainda não foram revisados por advogado**. Precisam de
> revisão profissional antes do uso com clientes reais.

## 13. Operação: health check, erros e rate limit

| Função | Como funciona |
|---|---|
| **Health check** (`GET /api/health`) | Retorna 200 `{"status":"ok"}` ou 503 com o item que falhou. Checa o banco com timeout de 3 s e não expõe detalhes internos. |
| **Monitoramento de erros** | `ERROR_REPORTER=console` (padrão, só log no servidor) ou `sentry` (exige `SENTRY_DSN`). Captura erros de actions, rotas de API e os que o Next pega sozinho. Remove dados sensíveis antes do envio. |
| **Formato único de erro** | O usuário vê só uma mensagem segura. Stack trace e detalhes ficam no servidor (`src/lib/errors`). |
| **Rate limit** | Login, cadastro e recuperação de senha (por email), denúncia de uso indevido (5 por hora por endereço de rede), início do cadastro (por endereço de rede e por e-mail), criação de conta pelo cadastro em etapas (por endereço de rede), convites (20/hora) e exportação/exclusão de conta (5/hora). Store `memory` (dev) ou `redis` (Upstash, produção). |

## 14. Integrações e provedores trocáveis

Toda integração externa fica atrás de uma interface em `src/adapters/`. Trocar de provedor
significa escrever um adapter novo, sem mexer em regra de negócio.

| Interface | Implementações | Variável |
|---|---|---|
| `PaymentGateway` | Asaas, Stripe, fake | `PAYMENT_GATEWAY` |
| `EmailProvider` | Resend, console | `EMAIL_PROVIDER` |
| `CompanyRegistry` (consulta de CNPJ) | BrasilAPI (base pública da Receita, sem chave), fake (sem rede, para testes) | `COMPANY_REGISTRY` |
| `StorageProvider` | Supabase Storage (logo da empresa em bucket público; fotos e assinaturas em bucket privado, com link temporário) | — |
| `NotificationProvider` | console | `NOTIFICATION_PROVIDER` |
| `ErrorReporter` | Sentry, console | `ERROR_REPORTER` |
| Rate limiter | memória, Upstash Redis | `RATE_LIMIT_STORE` |

Todos os e-mails do sistema saem pelo `EmailProvider`: recuperação de senha, convite de equipe, convite de vendedor, aviso de resposta do orçamento e aviso de denúncia ao suporte. Eles usam um layout único (`src/lib/emailLayout.ts`): faixa escura com o logo e o nome do produto, cartão com o conteúdo, botão de ação, o mesmo endereço em texto e rodapé com o contato de suporte. O remetente aparece como "NegocioApp <endereço de EMAIL_FROM>". O logo vem de `/icons/icon-192.png`, do próprio app. O Supabase Auth não envia e-mail do produto: as contas são criadas já confirmadas, pelo servidor.

## 15. Revendedores (em construção)

O módulo nasce **desligado**. O super admin opera tudo em `/admin/revendedores`.

**Área do vendedor** (`/vendedor`; acesso definido só pelo cadastro em `resellers`):

| Tela | Funções |
|---|---|
| Meu link | Link geral e por plano liberado, com botão de copiar. Bloqueado com o módulo desligado. |
| Meus clientes | Nome, plano, nº da venda, comissão e duração |
| Minhas comissões | Cliente, valor-base, comissão, status e datas |
| Minha conta | Exportar dados (inclui a revenda) e excluir a conta, bloqueada com comissão pendente. Ao excluir, os lançamentos ficam e os dados pessoais do vendedor são anonimizados. |

Depois do login, quem é só vendedor vai para `/vendedor`; quem também é cliente escolhe a área em `/escolher-area` e troca pelo menu do usuário. Suspenso perde o acesso e vê uma tela explicando o bloqueio (`/acesso-suspenso`); módulo desligado só bloqueia o Meu link.

**Painel do super admin** (toda tela e ação revalida o papel no servidor):

| Tela | Funções |
|---|---|
| Vendedores | Ligar/desligar o módulo, cadastrar por convite (código gerado ou informado), totais por vendedor |
| Página do vendedor | Editar nome e código, suspender/reativar, reenviar convite, ajustar comissão por cliente (marca override, vale para os próximos lançamentos), histórico de alterações |
| Regras e planos | Regras por vendedor e plano ou padrão global, com tipo, valor, duração e "a partir da venda nº"; liberar e esconder planos |
| Lançamentos | Filtros por vendedor, plano, status e período; editar valor; marcar vários como pagos, com data; exportar CSV com total por vendedor, respeitando os filtros (sem período, o mês atual) |
| Alertas e falhas | Vendas sem regra aplicável (`LINK_NO_RULE`), com "Vincular agora" sem retroativo, e falhas de comissão com botão de reprocessar |

**Comissão** (gateway Asaas; Stripe não gera comissão):

- **Contratação:** se a empresa nunca pagou, o checkout grava a indicação do cookie e cria o vínculo, só para plano liberado e sem auto-indicação. O nº da venda e a faixa de comissão são definidos no primeiro pagamento confirmado; checkout abandonado não conta.
- **Pagamento confirmado:** gera um lançamento por pagamento recebido, sobre o valor bruto: anual à vista gera 1, e 12 cobranças geram 12. O valor fixo vale por pagamento, sem multiplicar. A duração conta os meses cobertos por pagamento: cada cobrança de assinatura que renova cobre 1 mês (mensal e plano em ciclo, como o anual em 12 parcelas), sem depender do plano vir no aviso do gateway (as cobranças seguintes do checkout do Asaas não o trazem); só a compra antiga à vista cobre o período do plano (anual 12). O valor é proporcional quando resta menos do que o pagamento cobre. Continua gerando com o módulo desligado.
- **Estorno:** reverte ou recalcula o lançamento pendente; o já pago não muda e fica sinalizado.
- **Assinatura cancelada:** encerra o vínculo.
- **Falha:** nunca afeta o pagamento. Fica em `reseller_commission_failures`, com reprocesso manual idempotente pela action `reprocessCommissionFailureAction`, só para o super admin.

**Link de afiliado** (`/r/CODIGO`, ou `?ref=CODIGO` em `/` e `/signup`):

- Grava o cookie `reseller_ref` no servidor (HttpOnly, SameSite=Lax, Secure em HTTPS, 30 dias) e redireciona para a página limpa, preservando os demais parâmetros, como `utm_*`.
- Vale o primeiro vendedor: cookie com código válido não é sobrescrito.
- Código inválido, vendedor suspenso ou módulo desligado são ignorados em silêncio: mesmo redirecionamento, sem cookie.
- Limite de 120 cliques por minuto por IP e instância: acima disso, o código é ignorado em silêncio.
- A validação fica em cache por 60 s por instância, então suspender um vendedor ou desligar o módulo pode levar esse tempo para valer nos cliques.
- Ao criar uma empresa, o código do cookie é gravado em `reseller_referrals`, salvo auto-indicação (mesmo usuário ou mesmo e-mail).

| Quem | O que pode, no banco |
|---|---|
| Super admin | Administra vendedores, regras, vínculos e lançamentos; toda mudança fica em `reseller_audit_log` |
| Vendedor ativo | Lê só os próprios dados, pelas views `reseller_me`, `reseller_my_clients`, `reseller_my_commissions` e `reseller_available_plans` |
| Backend | Vincula clientes e gera ou estorna lançamentos, pelas funções restritas ao `service_role` |

Regras já aplicadas: faixas por nº da venda, duração em meses cobertos, ajuste por cliente válido
só para os próximos lançamentos, um lançamento por pagamento e estorno que reverte o pendente e só
sinaliza o já pago. Pagamento que cobre mais meses que a duração restante gera comissão
proporcional. Cliente que volta reabre o vínculo dentro de `client_return_window_days` (padrão: 90
dias, em `reseller_settings`).

## 16. Clientes

Tela em `/dashboard/clients`, para owner, admin e member. O técnico não acessa os cadastros.

| Função | Quem | Regras |
|---|---|---|
| **Listar e buscar** | Owner, admin, member | Por nome (sem diferença de acento ou maiúscula: "goncalves" acha "Gonçalves"), pelo endereço de qualquer local (rua, bairro, cidade: "promissao" acha os clientes de Promissão), por CPF/CNPJ e pelo telefone de qualquer contato, com ou sem pontuação. Filtros por tipo (pessoa física, pessoa jurídica ou sem CPF/CNPJ, pela quantidade de dígitos do documento: `clients.person_kind`) e por cidade (endereço dos locais: `client_locations.search_text`), que somam com a busca e continuam valendo ao trocar de página; "Limpar filtros" volta à lista toda (migration `20261107140000`). No celular, tipo e cidade ficam atrás do botão "Filtros", que já abre quando há filtro aplicado. O contato principal aparece com o nome só quando é outra pessoa (na importação, ele nasce com o nome do cliente). Número só é procurado como número a partir de 3 dígitos. 20 por página. Tabela no desktop e cards no mobile. O banco guarda o nome sem acento e o documento só com dígitos (`clients.search_text`) e o telefone só com dígitos (`client_contacts.phone_digits`), em colunas geradas. |
| **Orçamentos do cliente** | Owner, admin, member | A tela do cliente lista os orçamentos e as visitas dele, e cria orçamento ou visita já com o cliente preenchido. |
| **Criar e editar cliente** | Owner, admin, member | Nome obrigatório. Documento opcional: CPF ou CNPJ com os dígitos verificadores certos ("CPF inválido. Confira os números."); cliente antigo com documento inválido precisa corrigi-lo ao editar. A criação respeita o limite `max_clients` do plano; acima dele, os dados continuam disponíveis e só não dá para criar novos. |
| **Contatos** | Owner, admin, member | Nome, função, telefone e e-mail. Um único principal por cliente: o primeiro já nasce principal, e marcar outro desmarca o anterior. |
| **Locais de atendimento** | Owner, admin, member | Nome, endereço completo e observações. |
| **Importar planilha** (`/dashboard/clients/importar`, botão na lista e na tela vazia) | Owner, admin, member | Arquivo CSV, como o Excel e o Google Planilhas salvam (separador ";", "," ou tabulação; acento em UTF-8 ou no formato do Excel antigo), até 1000 clientes e 2 MB. "Baixar modelo" traz a planilha pronta. A primeira linha tem os títulos; só o nome é obrigatório, e as colunas são reconhecidas por nomes comuns, com ou sem acento: nome/cliente/razão social, CPF/CNPJ, telefone/celular/WhatsApp, e-mail, contato/responsável, endereço/rua/logradouro, número/nº, complemento, bairro, cidade, estado/UF, CEP e observações. A prévia mostra cada coluna da planilha com um exemplo e o que ela é, reconhecido pelo título; a pessoa troca à mão quando o sistema não reconheceu (ex.: "Fone do cliente" → Telefone) ou marca "Não importar". Cada campo vale para uma coluna só, a conferência das linhas refaz na hora e, sem coluna de nome, o botão de importar fica desligado até ela ser escolhida. Cada linha vira cliente, contato principal (com o nome do contato ou, sem ele, o do cliente) e o local "Principal", com o endereço numa linha só: "Rua das Flores, 120, Loja 2 - Centro, Bauru/SP - CEP 17010-000" (parte vazia some; só a cidade também vale, mesmo curta como "Itu": o banco aceita endereço a partir de 2 caracteres). Antes de gravar, a prévia mostra cada linha, com o endereço montado: pronta, já cadastrada (mesmo CPF/CNPJ, ou mesmo nome sem documento, inclusive repetida na planilha) ou com erro (sem nome, CPF/CNPJ incompleto ou com dígito verificador errado, telefone sem DDD, e-mail inválido), com o número da linha. Nome e documento são conferidos antes do duplicado, e o duplicado antes de contato e endereço. Só as prontas entram, todas numa transação: ou entram todas, ou nenhuma. O servidor confere tudo de novo, pula duplicados e respeita o limite de clientes do plano. Planilha .xlsx pede para salvar em CSV. Entra na auditoria com a quantidade. |
| **Excluir cliente, contato ou local** | Owner, admin | Soft delete. Removido o contato principal, o mais antigo assume. Cliente com orçamento, visita ou hora lançada, ou local com orçamento ou visita, não pode ser excluído. |

Toda alteração entra na auditoria. Isolamento por empresa testado em `supabase/tests/rls_test.sql`.

Código: `src/services/clientService.ts`, `src/server/actions/clients.ts`, `src/features/clients/`.

## 17. Catálogo

Tela em `/dashboard/catalog`, com produtos e serviços.

| Função | Quem | Regras |
|---|---|---|
| **Ver e usar nos orçamentos** | Owner, admin, member | Member vê nome e preço, sem custo nem margem. O técnico não acessa. Ao adicionar ao orçamento, o item leva o nome e a descrição ("Instalação de tomada — 2P+T 10A com caixa e fiação", até 300 caracteres), que dá para editar ali. |
| **Criar e editar** | Owner, admin | Tipo, nome, descrição, unidade, modo de preço (fechado ou por hora, só em serviços), preço, custo e ativo. O **custo é opcional** (às vezes a pessoa faz o serviço sem calcular custo): a tela diz que dá para salvar sem ele e explica que, sem custo, o item entra como R$ 0 na margem dos serviços. Item inativo não aparece ao montar orçamentos. |
| **Excluir** | Owner, admin | Soft delete. Orçamentos guardam cópia dos valores e não mudam ao alterar ou excluir um item. |

O custo fica em uma tabela separada (`catalog_item_costs`), que só owner e admin leem.

Código: `src/services/catalogService.ts`, `src/server/actions/catalog.ts`, `src/features/catalog/`.

## 18. Orçamentos

Telas em `/dashboard/quotes`. O técnico não acessa.

**Lista:** filtro por situação (no celular, uma faixa que desliza para o lado) e busca por cliente (nome sem diferença de acento), número ("12", "0012" ou "#12") e palavra do título (`quotes.search_text`, coluna gerada). Busca e filtro continuam valendo ao trocar de página. Enviados mostram se o cliente já abriu o link ("Visto em 07/11" ou "Não aberto").

**Cliente abriu o link** (tabela `quote_views`, migration `20261107100000`): ao abrir o link de um orçamento que não é rascunho, o servidor grava a primeira e a última abertura e quantas vezes abriu, contando de novo só depois de 30 minutos (recarregar não soma). Não contam a própria empresa conferindo o link logada ("Ver como o cliente") nem robôs que montam a prévia quando o link é colado no WhatsApp ou em redes sociais. A página do orçamento diz "Visto pelo cliente em 07/11/2026 às 14:32" (e quantas vezes abriu) ou, enviado e nunca aberto, "O cliente ainda não abriu o link." Owner, admin e member veem; só o servidor grava (função `record_quote_view`, só com service_role). Falha ao gravar não impede o cliente de ver o orçamento. Isolamento testado em `supabase/tests/rls_test.sql`.

**Área do serviço** (opcional; migration `20261209100000`): cada empresa cadastra as suas áreas (Civil, Elétrica, Mecânica...) em Configurações › **Áreas de serviço** (owner e admin: "Nova área", renomear, desativar, excluir; nome único na empresa, sem diferença de maiúscula). O orçamento é classificado em **"Escolher área"** / **"Área: X"**, no topo da página dele, em qualquer situação (inclusive aprovado ou fechado, porque só classifica e não muda valor), por quem faz orçamento (owner, admin, member); o orçamento novo já pode nascer com a área (campo "Área do serviço" no editor). Só áreas ativas são oferecidas; área desativada ou excluída continua nos orçamentos que já a usam. A troca entra no histórico do orçamento. O banco confere empresa e área ativa (função `set_quote_area`, FK composta pela empresa; RLS: leitura do escritório, cadastro de owner e admin). O botão só aparece para empresa que cadastrou alguma área. Testes: `supabase/tests/service_areas_test.sql`, `src/services/serviceAreaService.test.ts`.

**Número da obra** (opcional, por empresa; migration `20261204150000`): em Configurações › Dados para orçamentos, **"Numeração dos serviços aprovados"** (botão "Salvar dados"): Não usar (padrão), Obra, Serviço, OS ou Contrato. É uma sequência só do que foi aprovado, separada do número do orçamento (que todo orçamento ganha). Ao aprovar, pelo escritório ou pelo cliente no link, o orçamento ganha o próximo número (o maior já usado + 1, incluindo os excluídos). Na aprovação pelo escritório, a janela traz **"Nº da obra"** já preenchido com o próximo, e dá para trocar. No orçamento aprovado ou fechado, **"Alterar nº"** (ou "Informar nº") troca o número, por exemplo para lançar obras antigas com o número da planilha; a sequência continua do maior. Número repetido na empresa é recusado (na tela e no banco, índice único), de 1 a 999999, só em aprovado ou fechado, só o escritório (função `set_quote_work_number`). Com a numeração ligada, "Obra 129" aparece no cabeçalho do orçamento, na lista de orçamentos, em Serviços, no campo "Serviço" dos Gastos (formulário, lançamentos e ficha do fornecedor) e nas contas a receber (Financeiro, Recebimentos e cliente), no lugar do número do orçamento; a busca de orçamentos acha pelo número da obra ("129" ou "obra 129"). O que o cliente recebe (PDF, link, recibo, lembrete) continua com o número do orçamento. Aprovação e troca entram no histórico com o número. Orçamentos já aprovados ou fechados quando a numeração chegou ganharam números na ordem da aprovação. Testes: `supabase/tests/quote_work_number_test.sql`, `src/services/quoteService.test.ts`, `src/lib/workNumber.test.ts`.

**Da visita técnica ao orçamento:** "Fazer orçamento" aparece na visita técnica (Agenda, ficha do cliente, Início e, para o escritório, no topo da ordem de serviço) enquanto ela não tem orçamento; depois vira "Ver orçamento". Abre o orçamento novo (`/dashboard/quotes/new?visit=…`) com cliente e local da visita e o cartão **"Da visita técnica"**: data, local, equipe, observações, relatório do técnico, checklist feito e fotos da ordem de serviço, com "Abrir ordem de serviço". Ao salvar, a visita fica ligada ao orçamento (função `link_visit_quote`, migration `20261204140000`: só o escritório, só orçamento do mesmo cliente e da mesma empresa, só visita ainda sem orçamento; se a ligação falhar, o orçamento fica salvo assim mesmo). Visita que já tem orçamento abre o orçamento dela. Visita cancelada não oferece o atalho. Testes: `supabase/tests/visit_quote_link_test.sql`, `src/services/visitService.test.ts`.

**Do começo ao fim** (na página do orçamento, owner, admin e member): a história do serviço numa linha, com uma marca por etapa (feito, agora, depois, sem registro ou parou aqui): **Visita técnica** (a feita, com data e equipe, levando à ordem de serviço; ou agendada; ou "Sem visita técnica", em cinza: orçamento sem visita é um caminho normal, não pendência), **Orçamento** (enviado em, ou criado e ainda não enviado), **Aprovação** (em que dia e por quem: o nome dado no link ou quem autorizou; ou aguardando o cliente; ou recusado, cancelado ou vencido, quando o caminho para), **Execução** (visitas de execução feitas e a próxima), **Faturamento** (valor e data, ou "Falta concluir e faturar") e, para owner e admin, **Recebimento** (quanto já entrou do faturado). Visita cancelada não conta. Calculado em `src/features/quotes/journey.ts` (testes em `journey.test.ts`).

**Histórico** (na página do orçamento, owner, admin e member): tudo o que aconteceu com ele, do mais novo ao mais antigo, com data e hora no fuso da empresa e quem fez: a pessoa do escritório, o cliente pelo link ("Pelo cliente, no link", com o nome que ele informou) ou o sistema (vencimento automático da validade). Aprovação, recusa e cancelamento registrados pelo escritório mostram quem pediu e a observação ou motivo. Vem da auditoria, pela função `quote_history`, que só o escritório da própria empresa chama (migration `20261107130000`, testada em `supabase/tests/rls_test.sql`).

**Cálculo:** preço fechado = quantidade × preço; por hora = horas × pessoas (mínimo 1) × valor por hora. Arredonda só no fim de cada linha. Total = subtotal − desconto, nunca negativo. O banco recalcula ao salvar. Valores em centavos.

| De | Para | Quem | Regras |
|---|---|---|---|
| Rascunho | Enviado | Owner, admin, member | Exige cliente e ao menos 1 item. Sem validade, usa a padrão da empresa. Enviar pelo WhatsApp já marca como enviado. |
| Rascunho ou enviado | Recusado | Owner, admin, member, ou o cliente pelo link | Recusado é final. Pelo escritório, pede "Quem recusou" e aceita o motivo. |
| Enviado | Aprovado | Owner, admin, member, ou o cliente pelo link | Pode ser registrado à mão quando o cliente responde por telefone ou WhatsApp, sem abrir o link: pede "Quem autorizou" (obrigatório) e uma observação. |
| Enviado, aprovado ou expirado | Cancelado | Owner, admin, member | Para quando o serviço não vai mais acontecer, mesmo depois de aprovado. Pede "Quem pediu o cancelamento" e o motivo. Cancelado é final: sai do que está em andamento, o link mostra ao cliente que foi cancelado e "Duplicar" cria uma nova versão. Fechado não cancela: desfaça o fechamento antes. Pode ser excluído por owner e admin. |
| Enviado | Expirado | Owner, admin, member, ou o job | O job roda de hora em hora e usa o fuso da empresa. |
| Expirado | Rascunho | Owner, admin, member | Reabrir pede nova validade. |
| Aprovado | Aprovado (faturado em parte) | Owner, admin | **"Faturar parte"** (medição): pede valor (> 0, até o saldo; ou o "% do contratado"), data de competência, nota fiscal e descrição opcionais e como o cliente vai pagar; cria um faturamento e as parcelas dele (seção 24). O serviço segue aprovado. |
| Aprovado | Fechado | Owner, admin | **"Concluir e faturar o saldo"** fatura o que falta e conclui. Também fecha sozinho quando o faturado chega ao contratado. **"Concluir sem faturar o saldo"** conclui com o que já foi faturado (exige algo faturado). |
| Fechado | Aprovado | Owner, admin | **"Desfazer faturamento"**, só no faturamento mais recente: apaga esse faturamento e as parcelas dele, inclusive as já recebidas; os anteriores ficam. Incluir um **aditivo** em serviço fechado também o reabre, com o saldo novo. |

**Faturamento por medição e aditivo** (owner e admin; o member não vê valores):

- **Contratado** = total do orçamento + aditivos. **Faturado** = soma dos faturamentos. **Saldo** = contratado − faturado (zero quando concluído). O card **"Faturamento"** do orçamento mostra os três, a barra de progresso, os aditivos e cada medição (data, valor, descrição, NF).
- Não deixa faturar acima do saldo: "O valor passa do saldo a faturar. Para faturar mais, adicione um aditivo." Conferido no formulário, no servidor e no banco.
- **Nota fiscal em cada faturamento**: campo "Nº da nota fiscal" ao faturar e botão **"Informar NF"** / **"NF 1234"** em cada medição, para informar, corrigir ou tirar depois. Letras, números, ponto, barra, traço e espaço, até 30. Com várias, o orçamento mostra "NF 101, 102 e 103". A busca de orçamentos acha por qualquer uma.
- **"Adicionar aditivo"**: o que foi acrescentado, valor, custo previsto (opcional, soma ao custo previsto do serviço), "Aprovado em" (não pode ser no futuro) e "Quem aprovou" (opcional). Só em serviço aprovado ou fechado. Remover um aditivo não pode deixar o contratado abaixo do já faturado; se o saldo zera, o serviço volta a ficar concluído.
- Cancelar um serviço com algo faturado não é permitido: desfaça os faturamentos antes.
- Tudo entra no histórico e na auditoria (faturado, concluído, faturamento desfeito, aditivo incluído e removido).
- Funções `bill_quote`, `finish_quote`, `undo_bill_quote`, `set_revenue_invoice_number`, `add_quote_addendum` e `delete_quote_addendum`; `close_quote` e `undo_close_quote` seguem funcionando por cima delas. Tabela `quote_addenda` com RLS (leitura só owner e admin; escrita só pelas funções). Migration `20261214100000`; testes em `supabase/tests/quote_measurements_test.sql`, `src/lib/billing.test.ts` e `src/services/quoteService.test.ts`.

Outras regras:

- **Número** sequencial por empresa, gerado no banco, sem colisão.
- **Local do serviço:** cliente com um local só já vem com ele escolhido, ao trocar de cliente e ao abrir o orçamento pela tela do cliente.
- **Escolher o cliente:** um único campo de busca (digitar + escolher na mesma lista): ao digitar nome ou CPF/CNPJ, sem diferença de acento, a lista abaixo filtra e a pessoa clica no cliente (ou navega pelo teclado). O escolhido aparece no campo, com um "×" para limpar.
- **Desconto em R$ ou %:** o botão ao lado do campo troca o tipo (e limpa o valor). Em %, a tela mostra quanto dá em R$ sobre o subtotal, arredondado ao centavo, e é esse valor em R$ que vai para o banco, o PDF e o link. Acima de 100% passa do subtotal e o salvar recusa.
- **Só rascunho é editável.** Os demais são somente leitura e aparecem como um resumo compacto, como no PDF (título, cliente, local, validade, itens com quantidade e total, desconto, condições e observações); "Duplicar" cria um rascunho novo com número e link próprios.
- **Salvar** exige cliente, inclusive no primeiro rascunho ("Escolha o cliente."), e desconto até o subtotal ("O desconto não pode passar do subtotal (R$ X)."); campo de desconto apagado vale zero. A regra é a mesma no navegador e no servidor.
- **Alterações não salvas:** o editor mostra "Alterações não salvas" ao lado de "Salvar rascunho" e pede confirmação antes de sair da tela por um link ou de fechar ou recarregar a aba. Enviar, PDF e WhatsApp usam sempre o último salvo.
- **Excluir:** owner e admin, em rascunho, recusado, expirado ou cancelado. Enviado precisa antes ser recusado, cancelado ou expirado; aprovado e fechado não podem ser excluídos.
- **Limite do plano:** `max_quotes_month` vale ao criar e duplicar. Orçamentos excluídos continuam contando no mês. Acima do limite nada é apagado, e os rascunhos existentes seguem editáveis.
- **Custo, imposto, lucro e margem previstos** aparecem só para owner e admin e nunca vão para o PDF nem para o link. O custo de cada item vem do catálogo e pode ser trocado no orçamento. Cada linha mostra o seu custo e a margem (do catálogo ou digitado), e o item **sem custo informado** fica marcado ("não entra na margem"). A caixa "Só você vê" (e a seção de custos do serviço aprovado) mostra a **cobertura**: "custo informado em X de Y itens"; se faltar, avisa que os itens sem custo contam como R$ 0 e a margem pode estar otimista. O imposto usa a alíquota de hoje da empresa (seção 25) sobre o total; sem regime informado, não entra e a tela avisa.
- **Valor a mais por item** (owner e admin, faixa "Só você vê", recolhida em "Valor a mais nesta linha" até ser usada; item com valor a mais já abre com ela): quando o valor unitário digitado é o que a empresa paga (a um parceiro, por exemplo), o campo "A mais nesta linha", em % sobre esse valor ou em R$ por unidade, forma o preço que o cliente vê. O cliente recebe só o preço final no PDF, no link e no WhatsApp. O valor digitado fica guardado como custo do item em `quote_item_costs`, que só owner e admin leem; ao reabrir, o "a mais" aparece em R$. A linha mostra quanto a empresa ganha. Sem "a mais", vale o custo do catálogo. Quando o membro edita o rascunho, ele vê só o preço final e o custo continua. Duplicar leva os custos.
- **PDF** gerado no navegador (`jspdf`), para baixar ou imprimir. O bloco "Para" traz nome e CPF/CNPJ do cliente, telefone e e-mail do contato principal e o local do serviço, no PDF do escritório e no baixado pelo link (função `get_public_quote`, migration `20261107120000`). "Imprimir" abre o PDF numa aba já pedindo a impressão; no celular e no tablet, baixa o arquivo, que se imprime pelo leitor de PDF. **WhatsApp** por link `wa.me`, sem provedor, para o contato principal. "Copiar texto" no rascunho copia a mensagem sem o link de aprovação, que só abre depois de enviado, e avisa isso; enviado, copia com o link. Quando o telefone do contato principal é fixo (DDD + 8 dígitos começando de 2 a 5), um aviso ao lado do botão diz que ele pode não ter WhatsApp e sugere copiar o texto ou cadastrar um celular.
- **Condições de pagamento** (no editor, quem edita orçamentos): a combinar, à vista (com a forma), entrada + parcelas (entrada e forma, restante em N vezes e forma) ou cartão parcelado (N vezes). A tela mostra o texto que o cliente vê, por exemplo "Entrada de R$ 500,00 no PIX e o restante em 2x de R$ 500,00 no boleto". Quando os centavos não dividem, eles ficam na primeira parcela, como no fechamento, e o texto mostra isso para a soma bater: "3x (1x de R$ 286,68 e 2x de R$ 286,66)". Aparece no link, no PDF e na mensagem do WhatsApp. Só muda em rascunho; duplicar leva junto. Ao fechar o serviço, o plano de pagamento já vem com o combinado, com as datas contadas a partir do fechamento.
- **Dados para orçamentos** (Configurações, owner e admin): CNPJ, telefone, e-mail, endereço, validade padrão, observações padrão, fuso e meta de margem. **Logo** da empresa no mesmo lugar (e, opcional, no último passo do cadastro): PNG, JPG ou WebP, reduzido no aparelho e convertido para PNG (fundo transparente mantido), até 500 KB; envia assim que escolhido, com prévia, "Trocar logo" e "Remover". Aparece no topo do PDF do orçamento, do link de aprovação, do PDF da ordem de serviço (numa caixa branca sobre a faixa escura) e do recibo; sem logo, os documentos ficam como antes. Fica no bucket público `company-logos` (`<company_id>/<uuid>.png`, nome novo a cada troca, o antigo é apagado), gravado só pelo servidor depois de conferir o papel; o banco só aceita caminho da pasta da própria empresa. Trocar e remover entram na auditoria. O imposto fica em Configurações › Impostos (seção 25). A leitura do perfil é restrita pela RLS ao escritório (owner, admin e member); o técnico recebe só o subconjunto de contato (CNPJ, telefone, e-mail, endereço, logo, fuso, validade e observações padrão), via função no banco, para montar a ordem de serviço — sem ver regime, alíquota, taxas do cartão nem meta de margem.

**Link de aprovação** (`/orcamento/[token]`, recurso `public_approval` do plano):

- Sem login, com token aleatório próprio de 256 bits, nunca o id do orçamento. Rascunho não abre.
- Mostra só o que o cliente precisa ver e permite baixar o PDF.
- Aceita resposta apenas com status enviado e dentro da validade, uma única vez. Exige nome, e motivo na recusa.
- **Aprovar exige assinatura**, feita com o dedo ou o mouse no mesmo quadro da ordem de serviço. O servidor confere que é uma imagem PNG de até 900 KB e grava no bucket privado `quote-signatures`, na pasta do orçamento; o banco recusa aprovação sem assinatura ou com arquivo de outra pasta. Recusar não pede assinatura. Só o escritório da empresa (owner, admin e member) abre a assinatura, por link temporário de 1 hora: ela aparece na resposta, na página do orçamento, e no PDF baixado de lá.
- **Depois de aprovar**, o link mostra ao cliente a assinatura, o nome, a data e a observação dele, com "Baixar PDF" e "Imprimir". O PDF, do link e do escritório, termina com o bloco "Aprovação do cliente": assinatura, nome, data e observação. No link, a assinatura abre por link temporário gerado pelo servidor só para a pasta do próprio orçamento.
- Rate limit por IP: 10 respostas a cada 10 minutos e 60 visualizações por minuto. A escrita passa pelo servidor.
- A resposta aparece no orçamento e entra na auditoria.
- **Aviso por e-mail:** quando o cliente aprova ou recusa pelo link, o proprietário e os administradores da empresa recebem um e-mail, um para cada um, com quem respondeu, o valor, a observação ou o motivo e o link para o orçamento ("Cerâmica Vale Verde aprovou o orçamento Nº 0012"). O que o cliente digita é escapado no HTML. Falha no envio não desfaz a resposta: vai só para o monitoramento de erros. Sai pelo provedor de e-mail configurado (`EMAIL_PROVIDER`): no modo `console`, só aparece no log do servidor; com `resend`, envia de verdade.

Toda escrita passa por funções do banco; o client só lê estas tabelas. Isolamento e permissões testados em `supabase/tests/rls_test.sql`.

Código: `src/services/quoteService.ts`, `src/lib/quoteCalc.ts`, `src/server/actions/quotes.ts`, `src/features/quotes/`, `supabase/migrations/20261031140000_quotes.sql`.

## 19. Equipe

Tela em `/dashboard/team`. O técnico não acessa.

| Função | Quem | Regras |
|---|---|---|
| **Ver a lista** | Owner, admin, member | Member vê só nome, função, situação e próximas visitas. |
| **Cadastrar e editar** | Owner, admin | Nome, função, telefone, contrato (CLT, PJ ou autônomo), razão social, CPF ou CNPJ, Pix e ativo. **Como recebe:** CLT recebe por mês; PJ e autônomo escolhem **Por hora** (valor pago por hora, pago no fechamento das horas, e custo por hora opcional) ou **Valor fixo por mês**. |
| **Pagamento mensal** (salário do CLT ou valor fixo do PJ e autônomo) | Owner, admin | Valor mensal, **dia do pagamento** (1 a 28), **encargos (%)** opcionais (0 a 200, vazio conta 0; a dica pede para confirmar com o contador) e **horas por mês** (220 por padrão). O **custo por hora é calculado**: valor × (1 + encargos) ÷ horas, mostrado na tela antes de salvar, e é o que entra na mão de obra dos serviços. Ao salvar, a pessoa ganha uma **recorrência em Gastos** com o valor mensal (sem os encargos; guias de FGTS e INSS se lançam à parte), na categoria Funcionários (CLT) ou Prestadores (PJ e autônomo), começando no próximo dia de pagamento a partir de hoje. Tem o mesmo **"Como paga"** da recorrência (padrão: "Eu marco quando pagar", e o salário entra em A pagar). **O lançamento do mês atual sai na hora**, ao salvar (sem esperar o job da madrugada): aparece em Gastos e no Financeiro. Essa recorrência é **da Equipe**: em Gastos aparece com "Da Equipe" e "Alterar na Equipe", não é editada nem excluída lá, e não se cria outra à mão para a mesma pessoa. Mudar valor, dia ou nome na Equipe muda a recorrência e também o lançamento do mês atual que **ainda não venceu**; o que já venceu não muda. Desativar a pessoa, apagar o valor mensal ou passar para "Por hora" para a recorrência e tira o lançamento do mês que ainda não venceu. Lançamento excluído à mão não volta. Se a pessoa já tinha uma recorrência feita à mão em Gastos, o formulário oferece usá-la (já escolhida quando é uma só), para não lançar em dobro. CLT sem salário informado continua com o custo por hora digitado à mão. Com valor mensal não há valor pago por hora (o banco recusa os dois juntos: pagaria em dobro). Pessoa, pagamento e recorrência são gravados juntos pela função `save_employee`. |
| **Vincular usuário** | Owner, admin | Opcional: nem toda pessoa tem login. O usuário precisa ser membro da empresa, e cada usuário se vincula a uma pessoa só. O vínculo é o que dá ao técnico acesso às próprias visitas. |
| **Excluir** | Owner, admin | Soft delete. Quem aparece em visita, gasto ou hora não é excluído, só desativado. |

Telefone, contrato e dados de pagamento ficam em uma tabela separada (`employee_payment_details`), que só owner e admin leem. Esses dados não entram na auditoria.

Código: `src/services/employeeService.ts`, `src/server/actions/team.ts`, `src/features/team/`, `src/lib/monthlyPay.ts` e a função `save_employee` (migration `20261204110000_employee_monthly_pay.sql`). Testes: `src/services/employeeService.test.ts`, `src/lib/monthlyPay.test.ts` e `supabase/tests/employee_monthly_pay_test.sql` (isolamento entre empresas, papéis, recorrência e fechamento recusado).

## 20. Agenda

Tela em `/dashboard/schedule`, com visões de mês e semana, filtros por pessoa e tipo e a lista do dia selecionado.

| Função | Quem | Regras |
|---|---|---|
| **Ver e agendar** | Owner, admin, member | Tipo (visita técnica ou execução), cliente, local, data, início, fim, situação, orçamento opcional, equipe e observações. |
| **Excluir** | Owner, admin | Soft delete. A exclusão libera o horário da equipe. |
| **Agendar a partir de outra tela** | Owner, admin, member | "Agendar visita" no cliente e "Agendar execução" no orçamento aprovado ou fechado já preenchem os dados. |
| **Fazer orçamento da visita técnica** | Owner, admin, member | Na visita técnica sem orçamento, "Fazer orçamento" abre o orçamento novo já ligado a ela; com orçamento, "Ver orçamento" (ver Orçamentos). |

Regras:

- Exige cliente, local do próprio cliente, data, fim depois do início e ao menos 1 pessoa ativa. Quem foi desativado depois de escalado pode continuar na visita, mas não entra em visita nova.
- **Conflito de horário:** a mesma pessoa não fica em duas visitas ativas (agendada ou em andamento) com horário sobreposto. O formulário avisa ao vivo, e o banco bloqueia com uma restrição `EXCLUDE`, à prova de dois usuários salvando ao mesmo tempo. Horários que só encostam não conflitam. Cancelar, concluir ou excluir libera o horário.
- Datas e horas são data + hora local da empresa.
- **Atrasada:** visita agendada cujo horário já passou e que não começou aparece como "Atrasada" (em vermelho) na agenda, no Início e em Minhas visitas, em vez de "Agendada"/"Próxima". É só a forma de mostrar; a situação guardada continua "agendada" até alguém iniciar, concluir ou cancelar.
- O técnico vê só as próprias visitas, sem editar, em Minhas visitas (seção 21).
- Visita com ordem de serviço assinada não pode ser reaberta nem excluída.

Toda escrita passa por funções do banco; o client só lê estas tabelas. Testes em `supabase/tests/rls_test.sql`.

Código: `src/services/visitService.ts`, `src/lib/calendar.ts`, `src/server/actions/visits.ts`, `src/features/visits/`, `supabase/migrations/20261031150000_employees_visits.sql`.

## 21. Ordem de serviço

Tela para celular em `/dashboard/my-visits` (lista) e `/dashboard/work-orders/[visitId]` (ordem de serviço). Recurso `work_orders` do plano.

| Função | Quem | Regras |
|---|---|---|
| **Ver as próprias visitas** | Quem está escalado | Próximas e concluídas recentes. Mostra cliente, local, contato e equipe, sem documento nem observações do cliente. Só funciona com pessoa da equipe vinculada ao usuário. |
| **"Cheguei"** | Quem está escalado | Põe a visita em andamento e cria a ordem de serviço com o checklist do atendimento ou, sem ajuste, o modelo da empresa para o tipo da visita. Repetir não duplica. |
| **Modelos de checklist** (`/dashboard/settings/checklists`, em Configurações › Checklists) | Owner, admin | Uma lista por tipo de visita, até 30 itens de até 120 caracteres. Empresa sem modelo usa a lista padrão. Ordens já iniciadas não mudam. |
| **Checklist do atendimento** (na visita agendada) | Quem edita a agenda | Inclui, altera ou tira itens só daquela visita, sem mudar o modelo. "Usar o modelo" desfaz o ajuste. |
| **Incluir item em campo** | Quem está escalado | Acrescenta itens à ordem aberta, até 50 no total. Não remove os existentes. |
| **Concluir com itens em aberto** | Quem está escalado | Permitido. A tela avisa a quantidade, sem bloquear. |
| **Checklist, relatório e início real** | Quem está escalado | Salvos automaticamente enquanto a ordem está aberta. |
| **Fotos com legenda** | Quem está escalado | Tiradas na hora pela câmera ou enviadas do aparelho. A legenda pode ser incluída ou alterada enquanto a ordem estiver aberta. Até 30 por ordem. Comprimidas no navegador (até 900 KB). O servidor confere o tipo real do arquivo. |
| **Concluir** | Quem está escalado | Exige assinatura, nome de quem assinou e fim depois do início. A visita vira concluída, e a ordem não muda mais. |
| **Ver e baixar PDF** | Owner, admin, member; técnico nas próprias | O escritório só lê. PDF com cabeçalho da empresa, dados do cliente, checklist, relatório, fotos numeradas em duas colunas com legenda e assinatura, gerado no navegador. |

Regras:

- Fotos e assinatura ficam no bucket privado `work-orders`, com policies por empresa e visita, e abrem por link temporário de 1 hora. Nunca ficam como data URL no banco.
- Outro técnico da empresa não abre a visita. Quem não está escalado não preenche, mesmo sendo owner.
- O escritório ainda pode marcar uma visita como concluída direto na agenda, sem ordem de serviço.
- Concluir gera apontamentos pendentes para a equipe da visita, sem duplicar (seção 22).

Toda escrita passa por funções do banco; o client só lê estas tabelas. Testes em `supabase/tests/rls_test.sql`.

Código: `src/services/workOrderService.ts`, `src/server/actions/workOrders.ts`, `src/features/work-orders/`, `supabase/migrations/20261031160000_work_orders.sql`.

## 22. Horas

Tela em `/dashboard/hours`, só para owner e admin, com o recurso `hours` do plano. Serve para gestão e pagamento de prestadores e **não substitui ponto eletrônico de CLT**; a tela avisa isso.

| Função | Regras |
|---|---|
| **Sugestões da agenda** | Visitas até hoje e não canceladas sugerem horas para quem foi escalado. Com ordem de serviço, valem os horários reais. Jornadas acima de 6 h têm intervalo padrão de 1 h. |
| **Ajustar, retirar e incluir de volta** | Ajustar uma sugestão a transforma em apontamento. O que é retirado não conta no total nem no fechamento. |
| **Horas avulsas** | Pessoa, data, entrada, saída, intervalo, cliente opcional e observações. Só até hoje. |
| **Sobreposição** | A mesma pessoa não tem duas horas no mesmo horário; o banco bloqueia. |
| **Status** | Pendente, aprovado ou pago. A ordem de serviço concluída gera pendentes, sem duplicar; quem já tem horas nesse horário continua como sugestão. |
| **Fechar e pagar** | Só PJ e autônomo que recebem por hora, com valor por hora cadastrado. Quem recebe valor fixo por mês não fecha horas (recebe pela recorrência da Equipe; o banco recusa) e aparece com o valor mensal na lista. Paga o que está na lista do mês, inclusive sugestões, lança um gasto e marca como pago, tudo na mesma transação. O valor é calculado sobre o total de minutos. |
| **Pago** | Não muda nem é excluído. Excluir o gasto em Gastos devolve as horas para aprovado, e elas podem ser fechadas de novo. |
| **CLT** | Aparece só ao pedir "Mostrar também CLT" e não fecha horas: recebe por recorrência em Gastos, cadastrada pelo salário na Equipe ou à mão. |

Toda escrita passa por funções do banco. Testes em `supabase/tests/rls_test.sql`.

Código: `src/services/hoursService.ts`, `src/lib/hoursCalc.ts`, `src/server/actions/hours.ts`, `supabase/migrations/20261031170000_hours_expenses.sql`.

## 23. Gastos

Tela em `/dashboard/expenses`, só para owner e admin, com Lançamentos (calendário, que aparece mesmo no mês sem gasto, ou lista), A pagar, Recorrentes, Categorias, Fornecedores e Cartões.

| Função | Regras |
|---|---|
| **Lançamentos** | Descrição, valor total, **data do gasto** (quando a compra aconteceu: é ela que conta no resultado do mês, no custo do serviço e nas contas por fornecedor), categoria, fornecedor, forma de pagamento (PIX, dinheiro, débito, crédito, boleto, transferência ou outro), serviço, funcionário e observações; só os quatro primeiros são obrigatórios. Tipos: pontual, recorrente, folha e prestador. Cada lançamento mostra a situação do pagamento: "Pago", "A pagar · vence em…" ou "1 de 3 parcelas pagas · próxima vence em…" (em vermelho quando venceu). Gasto ligado a um serviço mostra, numa linha própria, o serviço por extenso: "Serviço #0064 · Climatização da recepção - Auto Center Dois Irmãos" (número, título e cliente; o que faltar é omitido), também nas compras da ficha do fornecedor. "Total do mês" soma pela data do gasto, inclusive o que ainda vai ser pago. |
| **Pagamento no lançamento** | Bloco "Pagamento" no formulário, com dicas no ícone ⓘ: **Já paguei** (com "Pago em", padrão a data do gasto, até hoje) ou **Vou pagar depois**, com **Parcelas** (1 = de uma vez, até 60) e **Vencimento da 1ª**. As outras vencem no mesmo dia dos meses seguintes (no mês mais curto, o último dia), e os centavos que sobram vão na 1ª. A tela mostra a prévia de cada parcela antes de salvar. No cartão de crédito: a data do gasto é a da compra e o vencimento é o da fatura (o formulário avisa). Gasto novo com data futura já começa em "Vou pagar depois". Com mais de uma parcela e alguma paga, valor e parcelas ficam travados (a tela mostra as parcelas e diz para desfazer o pagamento antes); o resto do gasto continua editável. O banco reconfere: parcelas somando o valor, de 1 a 60, pagamento até hoje no fuso da empresa (`save_expense`). |
| **A pagar** (aba, com o número de contas em aberto; vermelho se há atrasada) | Totais "A pagar" (tudo em aberto), "Atrasado" e "Em 7 dias", e a lista das parcelas não pagas, da mais antiga para a mais nova: descrição, situação (atrasada há N dias, vence hoje, vence em), "Parcela 2 de 3", fornecedor, categoria e forma. **Dar baixa** registra o pagamento hoje, com "Desfazer" no aviso; **Outra data** (ícone, com a legenda no mouse e o texto no celular) registra o pagamento num dia até hoje. "Pagas" lista as pagas no mês escolhido, com o total, e **Desfazer** devolve a parcela para a pagar. Baixa e desfazer entram na auditoria ("Conta paga" / "Pagamento de conta desfeito"). |
| **Contas que já existiam** | Viraram uma parcela cada: as com data até o dia da mudança ficaram pagas nessa data; as com data futura, a pagar nela. Nenhum valor mudou. Pagamento de prestador gerado conta como pago na data dele; recorrência e folha seguem o "Como paga" da recorrência (débito automático: pago na data; marcar quando pagar: a pagar). |
| **Fornecedor no lançamento** | Ao digitar, lista os fornecedores cadastrados (sem diferença de acento ou maiúscula). Nome novo vira cadastro ao salvar o gasto, sem duplicar um que já existe. |
| **Fornecedores** (aba) | Nome, CNPJ ou CPF, telefone e observações. Mostra, em 3 meses, 12 meses ou tudo, quanto foi para cada fornecedor, número de compras, última compra e categorias principais, e "De quem mais compramos": os 3 fornecedores que mais receberam em cada categoria. Excluir mantém o nome nos gastos já lançados. |
| **Ficha do fornecedor** | Em `/dashboard/expenses/suppliers/[id]` (toque no nome do fornecedor na aba). Mostra o cadastro, a visão geral (total comprado, ticket médio, faixa de preço entre a menor e a maior compra, última compra e desde quando) e o histórico de compras, filtrável por descrição (sem diferença de acento ou maiúscula) e por faixa de preço, com ordenação por mais recentes ou maior valor. Só leitura; editar o cadastro abre o mesmo formulário da aba. |
| **Cartões** (aba) | Cadastro só com o apelido de cada cartão da empresa ("Nubank PJ"); número de cartão é recusado na tela, no servidor e no banco. No gasto com forma "Cartão de crédito", um campo diz qual cartão foi usado (com um cartão só cadastrado, ele já vem escolhido no gasto novo). Excluir o cartão mantém o nome nos gastos já lançados. Só owner e admin; entra na auditoria. |
| **Relatório** (botão em Gastos e no Financeiro; no Financeiro pelo celular, só o ícone de download ao lado do título) | Abre as escolhas e baixa o arquivo, em **PDF ou Excel** (chave de escolha). **Extrato:** entradas pela data do recebimento e saídas pela data do pagamento, com filtro de entradas, saídas e forma de pagamento, e os totais. **Cartões:** gastos no crédito pelo **vencimento da fatura**, pagos ou a pagar, de um ou mais cartões (e os sem cartão informado), com total por cartão e geral. Período livre de até 1 ano, com atalhos (este mês, mês passado, esta semana, semana passada; a semana vai de segunda a domingo). No Excel, valores e datas são números e datas de verdade e os totais são fórmulas, para ajustar na planilha. Mostra só o que foi lançado no sistema: não substitui o extrato do banco. Só owner e admin; funciona na demonstração. |
| **Recorrências** | Valor, categoria, dia de 1 a 28, início, fim opcional, ativa e funcionário opcional. Com funcionário, gera folha. **Como paga:** **"Eu marco quando pagar"** (padrão da recorrência nova): o lançamento do mês entra em **A pagar** com o vencimento no dia e aparece atrasado se passar sem baixa; ou **"Débito automático"**: conta como pago sozinho no dia, e antes dele o lançamento mostra "Débito automático em dd/mm" (não "Pago"). As recorrências que já existiam ficaram em débito automático, como funcionavam antes. A lista mostra a escolha de cada uma. A recorrência criada pelo pagamento mensal da Equipe aparece com **"Da Equipe"** e o link **"Alterar na Equipe"**: só muda por lá (ver Equipe). |
| **Geração mensal** | Um lançamento por mês para cada recorrência, por job idempotente, respeitando início e fim e sem gerar mês futuro. O job roda todo dia, por causa do fuso de cada empresa, e o botão "Gerar recorrentes do mês" faz o mesmo na hora. Excluir o lançamento de um mês não o faz voltar. |
| **Editar um lançamento gerado** | Muda só aquele mês. Editar a recorrência vale para os próximos. |
| **Excluir recorrência** | O que já foi gerado continua. |
| **Pagamento de prestador** | Vem do fechamento das horas e não é editado. Excluir devolve as horas para aprovado. |
| **Categorias** | Toda empresa nasce com as categorias padrão. Categoria em uso ou usada pelo sistema não é excluída. |

Código: `src/services/expenseService.ts`, `src/lib/payables.ts`, `src/server/actions/expenses.ts`, `src/features/expenses/`. Parcelas em `expense_installments` (com `company_id` e RLS: só owner e admin leem; escrita só pelas funções `save_expense`, `pay_expense_installment`, `undo_pay_expense_installment` e `delete_expense`). Testes: `src/lib/payables.test.ts`, `src/services/expenseService.test.ts` e `supabase/tests/payables_test.sql` (isolamento entre empresas e travas).

## 24. Financeiro

Tela em `/dashboard/finance`, só para owner e admin, em duas abas, com o botão Relatório no topo. No celular o topo é compacto: sem a frase de explicação, Relatório só com o ícone e as duas abas num controle único dividido ao meio; as setas do mês ficam centralizadas e sem caixa. **Mês a mês** (padrão), com as setas do mês, que vão até o mês atual (o que vem depois fica na aba Próximos meses; mês futuro no endereço abre o atual): os cartões de faturado, recebido, gastos e caixa, Últimos 6 meses, Mês a mês, Contas a receber, Gastos por categoria, Resultado por serviço e Lançamentos de gasto. **Próximos meses** (a partir de hoje, com a data; as setas não se aplicam): abre com quatro indicadores dos próximos 6 meses (a receber, a pagar, saldo previsto e o mês mais apertado, aquele em que o saldo acumulado fica mais baixo, ou "Nenhum" quando ele não fica negativo), depois o gráfico Próximos 6 meses ao lado da Previsão dos orçamentos, o resumo por mês e as Próximas 4 semanas. A aba fica no endereço (`?aba=proximos`; o antigo `?aba=futuro` continua abrindo nela).

| Função | Regras |
|---|---|
| **Resumo do mês** | Faturado, recebido, gastos e caixa do mês, com a variação sobre o mês anterior. **Faturado** é o que foi vendido; **recebido**, o dinheiro que entrou; **gastos**, o que foi comprado, pela data do gasto (mesmo o que ainda vai ser pago); **caixa**, recebido − **pago** no mês (as parcelas dos gastos pagas nele; pode ficar negativo). Uma compra de outubro paga em novembro conta nos gastos de outubro e no caixa de novembro. O resultado pelo faturado (faturado − gastos) aparece junto do caixa. |
| **Faturado** | Vem dos faturamentos dos orçamentos (cada medição, mesmo com o serviço ainda em andamento), na data de competência. Desfazer o faturamento tira o valor. É a base do resultado do serviço, da margem e do imposto. |
| **Nota fiscal** | Fica em cada faturamento (seção 18, "Faturamento por medição e aditivo"). Aparece no "Do começo ao fim" (Faturamento: "· NF 1234"), no Resultado por serviço (por medição), nas contas a receber e no extrato (relatório). As notas informadas antes desta mudança passaram para o faturamento do orçamento. |
| **Como o cliente paga** (no fechamento) | À vista (forma e se já foi recebido), entrada + parcelas (valor e forma da entrada, restante em N vezes mês a mês a partir de uma data, com a forma), cartão parcelado (N parcelas no crédito, a receber a partir do primeiro repasse) ou personalizado (cada parcela com valor, vencimento, forma e se já foi recebida). Os centavos que sobram da divisão vão na primeira parcela. As parcelas precisam somar o valor fechado, conferido na tela e no banco; até 60. Parcela marcada como recebida entra no caixa no vencimento, sem passar de hoje. |
| **Contas a receber** (cartão no Financeiro e `/dashboard/finance/recebimentos`) | No Financeiro: total a receber, atrasado e as parcelas atrasadas ou que vencem em 30 dias. Na página: a receber, atrasado e em 7 dias, a lista "A receber" (da mais antiga para a mais nova) e "Recebidos" por mês. Cada parcela mostra o orçamento, o cliente, a forma e a situação (atrasada há N dias, vence hoje, vence em, recebida em). Na página do orçamento fechado, "Recebimentos" mostra as parcelas dele e quanto já entrou. |
| **Registrar recebimento** | **Com um toque:** "Dar baixa" registra o valor esperado (já sem a taxa do cartão), com a data de hoje e a forma combinada, e o aviso traz "Desfazer". **Recebeu diferente?** (ícone ao lado) abre o formulário completo: data (até hoje, no fuso da empresa), valor e forma. Valor menor que a parcela deixa o restante como parcela nova a receber, na data escolhida. Dá para desfazer a baixa (a antecipação também é desfeita) e para mudar vencimento e forma de uma parcela a receber; o valor não muda, porque a soma é o faturado. Tudo entra na auditoria. |
| **Antecipação do banco** (em "Recebeu diferente?", opcional) | Quando o cliente antecipa o recebível no próprio banco, fora do sistema, o dono informa o que o banco cobrou: uma **taxa em %** da parcela (de 0,01 a 50) ou um **valor em R$**, nunca os dois. O sistema mostra a prévia ("Taxa de antecipação R$ X · entra R$ Y no caixa") e o valor recebido passa a ser o que sobra. A taxa é gravada na parcela (`receivables.anticipation_cents`) e entra como custo **"Antecipação (banco)"** no resultado e na margem do serviço, junto de gastos, horas e taxa do cartão; o faturado não muda, e o caixa recebe o líquido. Precisa ser menor que o valor a receber da parcela. Sem preencher, a baixa é a de sempre. Só se informa na baixa; desfazer a baixa zera a antecipação. Só owner e admin; a baixa com antecipação entra na auditoria. A conta em % usa o valor da parcela como base e arredonda o centavo (`public.receive_installment`). |
| **Taxa da maquininha** (Configurações › Impostos e taxas) | Crédito e débito em %, de 0 a 20. Cada parcela no crédito ou no débito leva a taxa no fechamento: o caixa recebe o valor sem ela, e a taxa entra como custo do serviço ("Taxa do cartão") no resultado e na margem. A tela de fechamento mostra a taxa de cada parcela e quanto entra no caixa. Mudar a forma de uma parcela a receber recalcula a taxa; na baixa, o valor sugerido já vem sem ela, e receber diferente ajusta a taxa (a mais) ou deixa o restante a receber (a menos). Mudar a taxa vale para os próximos fechamentos. A receber e atrasado já são mostrados sem a taxa. |
| **Recibo** | Nas parcelas recebidas (Contas a receber › Recebidos, e no orçamento fechado), "Recibo" gera o PDF: dados da empresa, Recibo Nº <orçamento>-<parcela>, "Recebemos de <cliente>, CNPJ/CPF, a importância de R$ X (valor por extenso), referente ao pagamento da parcela i de n do orçamento Nº … (título), recebida em <data>, por <forma>", e a linha de assinatura com o nome e o CNPJ da empresa. No celular, abre o compartilhar do aparelho com o PDF anexado (WhatsApp, e-mail); no computador, baixa o arquivo. Só owner e admin, e só de parcela recebida. |
| **Lembrete de cobrança** | Nas parcelas a receber, o botão do WhatsApp abre a conversa com o contato principal do cliente e uma mensagem pronta, com o valor, o orçamento e o vencimento (ou "que venceu em"). Sem provedor: é um link `wa.me`. Na demonstração, abre o número comercial. |
| **No cliente** | A ficha do cliente mostra "A receber deste cliente": o total, o atrasado e as parcelas, com baixa e lembrete. Só owner e admin. |
| **Serviços fechados antes** | Viraram uma parcela única, recebida na data de competência: nenhum valor mudou. |
| **Últimos 6 meses** | Gráfico de faturado, recebido e gastos e, logo abaixo, "Resumo por mês" com faturado, recebido, pago e caixa (recebido − pago) de cada mês (do mais recente ao mais antigo; tocar no mês abre esse mês). No computador fica sempre aberto; no celular, recolhido em "Ver mês a mês". |
| **Próximas 4 semanas** (fluxo de caixa) | A partir de hoje, semana a semana: entra o que vence das parcelas a receber (já sem a taxa do cartão), sai o que vence das contas a pagar (parcelas ainda não pagas), as recorrências já geradas com data de amanhã em diante e as ainda não geradas (dos próximos meses e, no mês atual, a que ainda não gerou o lançamento dele, como a criada hoje, de hoje em diante; lançamento gerado e excluído não volta a contar). O que já foi pago não entra: esse dinheiro já saiu. Mostra o que entra, o que sai, o resultado da semana e o acumulado, mais o total das 4 semanas. Não conta o saldo que já está no banco, e diz isso. O atrasado fica fora das semanas, citado à parte; se o acumulado fica negativo, avisa até quando sai mais do que entra. |
| **Próximos 6 meses** (projeção, ao lado de "Últimos 6 meses") | Gráfico com duas barras por mês, **Recebimentos** (parcelas a receber, já sem a taxa do cartão) e **Gastos** (contas a pagar e recorrentes, inclusive dos meses ainda não gerados), pelo vencimento, nas mesmas cores do gráfico dos últimos meses. Abaixo, a tabela mês a mês com o **saldo** (recebimentos − gastos, somados desde hoje) e o aviso quando ele fica negativo. Mesmas regras das 4 semanas: o mês atual conta de hoje até o fim; o que já foi pago ou recebido não entra; o atrasado fica à parte; serviço ainda não fechado não entra, porque não tem parcela. Não conta o saldo do banco. |
| **Gastos por categoria** | Só do mês escolhido, da maior para a menor. |
| **Resultado por área** | Para empresa que usa áreas: os faturamentos do mês (inclusive medições) somados pela área do serviço, com quantos serviços (cada serviço conta uma vez), faturado, custos, lucro e margem (lucro ÷ faturado), do maior lucro para o menor. O resultado de cada serviço é o mesmo do "Resultado por serviço" (gastos ligados, horas, taxa do cartão, antecipação), então os totais batem. O que não tem área aparece em "Sem área", por último, para o total não sumir. Cor pela meta de margem da empresa. O "Resultado por serviço" mostra a área de cada serviço. |
| **Previsão** | Aprovados a faturar (só o saldo de cada um: contratado − já faturado) e enviados aguardando resposta. Fica separada e não entra no saldo. |
| **Listas** | Orçamentos fechados e lançamentos de gasto do mês. |

Só owner e admin leem as parcelas (`receivables`) e dão baixa; a escrita é pelas funções do banco. Testes em `supabase/tests/security_regression_test.sql` (bloco "Recebimentos"), `src/lib/installments.test.ts` e `src/services/receivableService.test.ts`.

Código: `src/services/financeService.ts`, `src/services/receivableService.ts`, `src/lib/installments.ts`, `src/app/dashboard/finance/`.

## 25. Custos e resultado por serviço

Para orçamentos aprovados ou fechados. Só owner e admin: membro e técnico não veem custos nem margem.

> **O imposto estimado está desligado por ora** (`TAX_UI_ENABLED = false`, em `src/config/features.ts`): nenhuma tela mostra imposto, alíquota ou regime; o resultado dos serviços não desconta imposto; e a página `/dashboard/settings/impostos` vira só **Taxas do cartão** (a maquininha continua ativa). O código, as migrations e os dados ficam; religar é só trocar a flag para `true`. As linhas de imposto abaixo valem quando ela estiver ligada.

| Função | Regras |
|---|---|
| **Serviços** (`/dashboard/services`, logo abaixo de Início e aba fixa no celular) | Em andamento (aprovados) e Concluídos (fechados). Cada serviço mostra visitas feitas, a próxima visita e, para owner e admin, cobrado, custos, resultado e margem, com "Lançar gasto" e "Concluir e faturar". Serviço faturado em parte mostra "Faturado R$ X de R$ Y · saldo R$ Z"; o resultado usa o contratado (com aditivos) enquanto está em andamento e o faturado depois de concluído. Alerta quando o custo passa do previsto ou a margem fica abaixo da meta. O membro vê o andamento, sem valores. |
| **Custos do serviço** (na página do orçamento) | Valor cobrado, custos e imposto, e resultado, com a **margem realizada** (sobre o que já foi gasto) ao lado da **prevista** no orçamento (custo previsto mais imposto, a mesma da lateral do editor) e da meta da empresa: verde na meta ou acima, laranja abaixo, vermelho no prejuízo. Sem gasto nem hora lançados, diz isso em vez de mostrar 100%. O relatório em PDF e a lista de Serviços também dizem "margem realizada". O custo inclui a antecipação cobrada pelo banco do cliente, quando houve, em linha própria. |
| **Imposto estimado** | Alíquota sobre o valor cobrado, descontada do resultado e mostrada como categoria de custo. Vem do padrão da empresa e fica gravada no orçamento quando ele é aprovado (pela tela ou pelo link): mudar o padrão depois não mexe em serviço já aprovado. Owner e admin podem trocar a alíquota de um serviço aprovado ou fechado ("Alterar alíquota"), de 0 a 40% com até duas casas; a troca entra na auditoria. Orçamentos aprovados antes desta função seguem o padrão atual da empresa até alguém definir a alíquota deles. |
| **Impostos** (Configurações › Impostos e taxas, `/dashboard/settings/impostos`, owner e admin) | Regime: não informado, MEI, Simples Nacional ou outro. Sem regime, o resultado não desconta imposto e o serviço mostra o aviso. No MEI a alíquota é zero: o DAS mensal fixo entra como gasto recorrente. Em outro regime, a alíquota é informada em %. No Simples Nacional, a empresa escolhe entre informar a alíquota (a efetiva que o contador passa) e calculá-la pelo faturamento. Mudanças entram na auditoria, sem os valores de faturamento. |
| **Cálculo pelo faturamento (RBT12)** | Opcional, só no Simples Nacional, com o anexo escolhido: III (a maior parte dos serviços), IV (construção civil, limpeza, vigilância) ou V (serviços técnicos e intelectuais). Todo mês, soma o faturamento dos 12 meses anteriores e aplica (RBT12 × alíquota nominal da faixa − parcela a deduzir) ÷ RBT12, pelas tabelas da LC 123/2006. Anexo V com folha de 28% ou mais do faturamento (Fator R, marcado pela empresa) usa o Anexo III. Com menos de 12 meses desde o início das atividades (opcional), usa a média dos meses × 12; no primeiro mês, a primeira faixa. Acima de R$ 4,8 milhões, fica na última faixa e a tela avisa que a empresa passou do teto. **Regime de caixa** (opcional, para quem optou com o contador): o mês conta o que foi recebido (com a taxa do cartão, que o cliente pagou), em vez do faturado; a coluna dos 12 meses passa a se chamar "Recebido". A tela mostra a conta passo a passo e, no modo informado, a alíquota que o cálculo daria como sugestão. A conta é feita no banco, e é ela que fica gravada ao aprovar, inclusive pelo link do cliente. |
| **Faturamento dos 12 meses** | Para cada mês, o lançado no sistema (orçamentos fechados, pela data de competência) e um campo opcional "Informado", que vale no lugar dele: para os meses de antes do sistema ou quando o faturamento real foi outro. Só meses já fechados, dos últimos dois anos. A alíquota é recalculada na tela enquanto se digita. Só owner e admin leem e informam (`company_monthly_revenues`). |
| **Gastos do serviço** | São os mesmos gastos do caixa (`expenses`), com o campo opcional "Serviço (orçamento)" e "Fornecedor". "Lançar gasto" já vem com o orçamento escolhido. Só gasto pontual pode ser ligado, e só a orçamento aprovado ou fechado da mesma empresa (trava no banco). A lista "Gastos lançados" tem duas formas: **Por categoria** (padrão) agrupa os gastos como o resumo "Custos por categoria", na mesma ordem e com o subtotal e a quantidade de cada grupo, e dentro do grupo do mais recente para o mais antigo; **Por data** mostra todos juntos pela data do gasto. A escolha fica guardada no navegador. |
| **Mão de obra** | Horas lançadas nas visitas do orçamento vezes o custo por hora de cada pessoa (em Equipe); sem ele, o valor pago por hora ao prestador. A hora do CLT é custo apropriado: o salário continua saindo uma vez só, no caixa do mês. Horas sem custo cadastrado geram aviso. |
| **Previsto x realizado** | Compara o custo previsto no orçamento (o custo de cada item, ou o do catálogo) com o custo real. Na página, lado a lado: **Realizado: custos por categoria** (com a **Mão de obra** logo abaixo) e **Planejado: itens do orçamento** (cada item com quantidade, valor e total, o desconto, o total orçado e, quando há, o custo previsto). Os gastos lançados ficam embaixo, na largura toda. |
| **Relatório do serviço** | PDF de uso interno com resultado, imposto estimado, custos por categoria, gastos e horas. |
| **Resultado por serviço** (Financeiro) | Faturamentos do mês, do maior resultado ao prejuízo, com a margem, já descontado o imposto estimado. Serviço faturado por medição aparece uma vez por medição (com a descrição e a NF), cada uma com a parte proporcional do resultado do serviço (valor da medição ÷ contratado; depois de concluído, ÷ faturado). |
| **Meta de margem** (Configurações › Dados para orçamentos) | De 0 a 100%, padrão 20%. |

O resultado desconta o imposto estimado, mas não as despesas fixas: é a margem do serviço, não o lucro líquido da empresa. O imposto do serviço é estimativa: a guia paga de verdade entra no caixa como gasto da categoria "Impostos", e só ela conta no saldo do Financeiro. As duas coisas não se somam.

Testes: `src/services/serviceCostService.test.ts`, `src/services/taxService.test.ts`, `src/lib/tax.test.ts`, `src/lib/simplesNacional.test.ts` e os blocos "Imposto do serviço" e "Simples Nacional pelo RBT12" em `supabase/tests/security_regression_test.sql`.

## 26. Demonstração

Os valores de faturamento e gastos da demonstração acompanham o mês atual, para o financeiro nunca abrir zerado na virada do mês.

Qualquer pessoa entra por "Ver demonstração", na página inicial, e navega pelas telas reais sem criar conta.

| Regra | Como funciona |
|---|---|
| **Sem banco** | Com o cookie da demonstração, os clients de servidor e de administrador são trocados por um substituto em memória (`src/server/demo/client.ts`), com dados fixos e sem URL nem chave. O proxy também não cria client. |
| **WhatsApp do orçamento** | "Enviar pelo WhatsApp" abre conversa com o WhatsApp comercial, nunca com os telefones fictícios dos clientes. |
| **Link do orçamento** | `/orcamento/demonstracao-NNNN` abre sem login, com aviso de demonstração e dados fictícios, sem tocar no banco. Aprovar ou recusar responde "Na demonstração não é possível salvar". |
| **Nada é salvo** | Formulários abrem e botões continuam visíveis. Ao salvar, aparece "Na demonstração não é possível salvar". Fotos, assinaturas, logo e pagamento também são recusados. |
| **Dados** | Empresa fictícia em `src/server/demo/fixtures.json`, com logo fictício servido pelo próprio site (`public/demo/logo-refrigeracao-exemplo.png`). As datas são recalculadas para perto de hoje, sem rotina nem escrita. |
| **Perfis** | Escritório, com visão de proprietário, ou técnico, com as próprias visitas e a ordem de serviço. |
| **Saída** | "Sair", ir para outra página do site ou criar conta encerra a demonstração. Sem uso, o cookie expira em 2 horas. |
| **Fora da demonstração** | Painel de planos, revendedores e demais áreas fora de `/dashboard` redirecionam para o início da demonstração. |

Um cookie falso não dá acesso a nada: ele só faz o servidor entregar os dados fictícios.

## 27. Prevenção de fraude e comprovantes

Para dificultar que alguém cadastre uma empresa que não é dela e para guardar prova do que aconteceu.
Nada aqui atrapalha quem é honesto: a declaração é um clique e a conferência do CNPJ só sinaliza.

| Função | Como funciona | Regras |
|---|---|---|
| **Declaração de responsabilidade** | Obrigatória no último passo do cadastro e em "Nova empresa": "Declaro que sou responsável por esta empresa ou estou autorizado por ela a usar o MeuNegócio em seu nome, e que os dados informados são verdadeiros." | Sem marcar, a empresa não é criada nem concluída. Guardada em `company_declarations` com o texto exato, nome e e-mail de quem declarou, empresa e CNPJ da hora, versão dos termos, IP e navegador. Empresas criadas pelo super admin não têm declaração. |
| **CNPJ válido** | O CNPJ dos dados da empresa precisa ter os dígitos verificadores certos ("CNPJ inválido. Confira os números."). | Vale no cadastro e em Configurações. |
| **Conferência na base pública** | No cadastro com CNPJ e a cada troca de CNPJ, consulta a base pública da Receita (BrasilAPI) e guarda em `company_cnpj_checks`: CNPJ confere, nome não confere, CNPJ não ativo, CNPJ não existe ou consulta indisponível; razão social, nome fantasia, situação, abertura e município; e se o nome de quem declarou aparece no quadro de sócios (primeiro e último nome). | Não bloqueia: só sinaliza. A lista de sócios não é guardada, só o sim ou não. Falha da base fica como "indisponível" e não impede o cadastro. |
| **Denúncia** (`/denunciar`) | Sem login: motivo (se passa por outra empresa, cobrança suspeita, outro), relato, nome opcional e contato. Vinda do link de um orçamento ("Denunciar uso indevido" no fim da página), já leva a empresa e o orçamento. O suporte (`brand.legal.supportEmail`) recebe um aviso por e-mail. | 5 por hora por endereço de rede e campo escondido contra robôs. Guardada em `abuse_reports` com IP e navegador. Na demonstração, é recusada. |
| **Sinais em `/admin/empresas`** | **Filtros** com a quantidade de cada um: todas, pagantes, em teste, cortesia (uso sem cobrança), em atraso, sem plano, testes que terminam em até 7 dias, cortesias que terminam em até 7 dias (com "Cortesia até dd/mm/aaaa") e suspensas; sem filtro, aparecem as 20 mais recentes, e com filtro até 100. Cada empresa mostra o **plano**, em verde para quem paga, azul em teste, amarelo em cortesia e vermelho em atraso (com "em teste", "em atraso" ou "cancelado", quando for o caso, ou "Sem plano"), e ainda: suspensa, resultado da última conferência do CNPJ quando não confere, "Fora do quadro de sócios" e o número de denúncias. O nome abre os comprovantes. | Só super admin. |
| **Denúncias** (`/admin/denuncias`) | As 100 mais recentes, com motivo, relato, contato e IP, ligadas à empresa. | Só super admin. |
| **Comprovantes da empresa** (`/admin/empresas/[id]`) | Dados da empresa, declarações, conferências do CNPJ, denúncias e histórico de suspensão. "Imprimir ou salvar em PDF" imprime só o conteúdo, com a data em que foi gerado. | Só super admin. |
| **Suspender e reativar** | Na página de comprovantes, com motivo obrigatório. Suspensa, a empresa não abre nenhuma tela do painel (vai para `/empresa-suspensa`, que mostra o contato do suporte sem citar o motivo), as ações do servidor recusam e os links de orçamento dela deixam de abrir (404). Os dados ficam guardados. | Cada suspensão e reativação vai para `company_suspension_events` (quem, quando, motivo) e para a auditoria da empresa. A empresa não consegue se reativar pela API. |

**Prova guardada.** As quatro tabelas só recebem linhas novas, gravadas pelo servidor: ninguém edita
nem apaga pela aplicação, e só o super admin lê. Cada linha guarda cópia dos dados da hora (nome,
e-mail, empresa), então continua valendo mesmo se a conta for excluída. Não há exclusão automática.

**Termos.** A versão 2 dos Termos (migration `20261106140000`) acrescenta "Uso em nome de uma
empresa": proíbe usar nome, CNPJ ou logo de terceiros e prevê a suspensão. Quem aceitou a versão 1
aceita de novo no próximo acesso.

**Ainda não feito:** confirmação do e-mail no cadastro (depende do envio de e-mail configurado) e
CPF ou CNPJ do pagador na assinatura (junto com a validação do Asaas no sandbox).

