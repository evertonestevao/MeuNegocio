@AGENTS.md

# CLAUDE.md

Este arquivo orienta o Claude Code ao trabalhar neste repositório. Leia antes de propor qualquer mudança.

## Sobre o projeto

Starter kit SaaS multi-tenant (multiempresa), pensado para ser reutilizado como base de vários produtos futuros. Segurança e desacoplamento de backend são prioridades reais, não formalidade — trate como se estivesse indo para produção.

## Stack

- Next.js (App Router) + TypeScript + React
- Tailwind CSS + Shadcn UI
- Supabase (Auth, Postgres, Storage) — acessado só via camada de services/adapters
- Zod para toda validação
- Vitest (unitários) + Playwright (fluxos críticos)

## Regra arquitetural inegociável

Componentes React **nunca** chamam Supabase diretamente. Fluxo obrigatório:

```
componentes → hooks → services → repositories/adapters → Supabase | API externa
```

Se uma mudança exigir importar `@supabase/supabase-js` dentro de `src/components` ou `src/app`, pare e refatore para passar por `src/services` ou `src/repositories`. Não faça a exceção "só dessa vez".

`service_role` do Supabase nunca aparece em código que roda no client. Só em `src/server` ou route handlers.

## Estrutura de pastas

```
src/
  app/            # rotas (App Router)
  components/     # UI genérica, sem lógica de negócio
  features/       # módulos por domínio (auth, companies, billing...)
  modules/        # módulos opcionais em pasta única (resellers); server.ts interno com server-only pode usar service_role
  services/       # authService, tenantService, billingService, emailService...
  repositories/   # implementação concreta (supabase, rest)
  adapters/       # paymentGateway, emailProvider, storageProvider
  providers/      # contexts (auth, tenant, theme)
  hooks/
  types/
  config/
  lib/            # utils puros, sem I/O
  middleware.ts
  server/         # server actions / route handlers sensíveis
```

Ao criar um arquivo novo, pergunte: "isso é lógica de negócio (service), estado de tela (hook) ou visual puro (component)?" e coloque na pasta certa. Não misture os três no mesmo arquivo.

## Multi-tenant

- Toda tabela de negócio tem `company_id` e `deleted_at` (soft delete)
- Toda query de dados de negócio deve filtrar por `company_id` da empresa ativa — nunca confie apenas em RLS, replique a checagem no service quando a operação for sensível
- Papéis: `owner`, `admin`, `member`
- Nunca escreva uma query que aceite um ID de recurso sem validar que ele pertence à empresa ativa do usuário

## Segurança — regras a seguir sempre

- Validação com Zod no client **e** no server; nunca confiar só na validação do formulário
- RLS deve existir em toda tabela nova com `company_id`; ao criar uma tabela, já escreva a policy junto, na mesma migration
- Migrations sempre versionadas em `supabase/migrations` — nunca oriente editar schema pelo painel do Supabase
- Erros retornados ao usuário nunca incluem stack trace ou detalhes internos; log detalhado fica só no servidor
- Nunca logar senha, token, payload de pagamento cru ou dados de cartão
- Rate limit obrigatório em: login, recuperação de senha, envio de convite
- Ao implementar gateway de pagamento, sempre atrás da interface `PaymentGateway` (`src/adapters/payment`) — nunca chamar SDK do provedor direto de um service ou componente

## Padrões de código

- Services não têm lógica visual; hooks concentram regra de tela; componentes ficam pequenos e "burros"
- Types centralizados em `src/types`, não duplicar interface em vários arquivos
- Um formato único de erro tratado em toda a aplicação (definir em `src/lib/errors`)
- Nomes descritivos; evitar abreviações obscuras
- Evitar overengineering: se uma feature está em fase de "estrutura preparada" (billing, feature flags, auditoria), implemente a interface e o essencial, não construa a versão completa sem necessidade

## Layout e responsividade

- Abaixo de 1024px, navegação por abas fixas embaixo e folha "Mais"; no desktop, sidebar que colapsa para modo "rail" (ícones)
- Abas e sidebar leem a mesma lista (`nav-items.ts`): não duplicar itens de navegação
- Tabelas devem ter modo alternativo em cards para telas pequenas
- Tema dark/light via CSS variables; cor primária configurável em um único arquivo de tokens
- Cartões lado a lado no computador terminam na mesma altura: sem vão vazio embaixo de um deles. Em grade, não use `items-start` entre cartões; numa coluna com vários cartões, o último ocupa o resto (`flex-1`). Exceção: a lateral fixa ao rolar (sticky), como a do editor de orçamento; nesse caso é a coluna principal que estica. No celular, um embaixo do outro, a regra não se aplica

## Documentação de funcionalidades

- `FUNCIONALIDADES.md` (raiz) descreve todas as funções do sistema: o que fazem, quem pode usar e quais regras se aplicam
- Toda mudança que cria, altera ou remove uma funcionalidade, permissão, limite, rota ou integração **atualiza a seção correspondente de `FUNCIONALIDADES.md` no mesmo commit**, junto com a data de "Última atualização"
- Mudança só interna (refatoração, teste, estilo) que não altera comportamento não precisa atualizar

## Central de Ajuda (manual dentro do app)

- Os artigos ficam em `src/features/help/articles.ts`, escritos para o cliente: uma tarefa por artigo, passos curtos, com os nomes exatos dos botões da tela. A página "Ajuda" e o assistente do botão "?" leem a mesma lista: não duplicar texto em outro lugar.
- Toda mudança que cria, renomeia ou altera um botão, uma tela, um fluxo ou uma regra que o cliente usa **atualiza o artigo correspondente no mesmo commit**, junto do `FUNCIONALIDADES.md`. Funcionalidade nova que o cliente vai usar ganha artigo novo.
- Tela nova no menu precisa de artigo com a rota dela em `screens`, para cada papel que a vê; o teste `src/features/help/helpArticles.test.ts` falha sem isso, e também quando um artigo aponta para uma tela que não existe.
- Só o que o sistema faz hoje. Antes de escrever um passo, confira o rótulo do botão no código.

## Página inicial e demonstração

A página inicial (`src/app/page.tsx`) vende o produto com telas reais e a demonstração (`/demo`) mostra o sistema com dados fictícios. As duas precisam acompanhar o sistema:

- Mudou o layout ou um componente que aparece nas telas da página inicial (Início, Agenda, Orçamentos, Serviços, Financeiro, ordem de serviço no celular)? **No mesmo commit**, suba a versão em `LANDING_SCREENS` (`src/features/marketing/content.ts`, ex.: `/landing/v3` → `/landing/v4`) e regenere as imagens com o app no ar na porta 3000: `node scripts/generate-landing-screens.mjs`. Apague a pasta da versão anterior. A versão nova no caminho evita que o navegador mostre a imagem antiga do cache.
- Funcionalidade nova que seja argumento de venda (algo que o cliente perceberia e citaria) entra nos textos de `src/features/marketing/content.ts` no mesmo commit: `benefits`, e quando fizer sentido `showcases`, `journey` e `faq`. Só o que o sistema faz hoje: nada de promessa.
- A demonstração precisa mostrar a funcionalidade nova com dados que façam sentido (`src/server/demo/fixtures.json`) e continuar sem tocar no banco.
- Confira as imagens geradas antes de commitar: sem faixa da demonstração, sem dado real, sem tela vazia.

### Apresentação (`/apresentacao`)

A apresentação comercial lê os mesmos textos e telas da página inicial (`src/features/marketing/content.ts` e `LANDING_SCREENS`): o que muda lá muda nela sozinho. O que só ela usa fica em `src/features/presentation/content.ts`.

- Mudança no sistema que torne falso algo da apresentação (um título de slide, uma dúvida, um botão do fechamento) **atualiza a apresentação no mesmo commit**, junto da página inicial.
- Funcionalidade nova que vira argumento de venda entra em `content.ts` (e aparece nos dois lugares); se pedir um slide próprio, ele vai em `src/app/apresentacao/page.tsx`.
- As dúvidas da apresentação são escolhidas pela pergunta exata em `faq`; o teste `src/features/presentation/presentationContent.test.ts` falha se uma delas for renomeada ou removida.
- Confira os slides no computador (1366x768 e 1440x900) e no celular depois de mudar: nada cortado, nada escondido atrás das setas ou do contador.

### Passo a passo em vídeo (`/passo-a-passo` e Central de Ajuda)

O vídeo é gravado no sistema de verdade por `scripts/passo-a-passo/gravar.mjs`: cria uma empresa fictícia no Supabase LOCAL, faz o serviço inteiro clicando nos botões reais (cliente → orçamento → WhatsApp → aprovação no celular → agenda → ordem de serviço → gastos → faturamento) e monta o vídeo com legendas e capítulos.

- Mudou um botão, uma tela ou um passo desse fluxo? **No mesmo commit**, grave de novo com a versão seguinte (`FFMPEG=<ffmpeg> node scripts/passo-a-passo/gravar.mjs v2`, com o Supabase local no ar e o build feito), apague a pasta da versão anterior em `public/passo-a-passo/` e atualize o texto do capítulo em `src/features/walkthrough/content.ts`.
- Se um rótulo mudar, a gravação para com erro: corrija a cena em `scripts/passo-a-passo/cenas.mjs` em vez de contornar.
- Confira o vídeo antes de commitar: sem texto cortado, sem tela de erro, sem dado real.

## Testes

- Toda function de `services` com regra de negócio (ex: `canAccessFeature`, cálculo de limite de plano) precisa de teste unitário
- Mudança em policy de RLS exige teste (SQL/pgTAP) confirmando que outro tenant não acessa o dado
- Fluxos cobertos por Playwright: login → dashboard, criar empresa → convidar membro, trocar empresa ativa

## Comandos do projeto

```bash
npm run dev          # ambiente local
npm run test         # testes unitários (Vitest)
npm run test:e2e     # Playwright
npm run lint
npm run typecheck
npx supabase migration up   # aplicar migrations locais
bash scripts/atualizar-minipc.sh   # atualiza o stage (mini PC): migrations locais, build e reinício
```

## Publicação: stage primeiro, produção depois

Há dois ambientes, e a ordem é sempre a mesma:

- **Stage** = mini PC (`https://meunegocio.everapps.com.br`), com o Supabase local. Só muda quando se roda `bash scripts/atualizar-minipc.sh`.
- **Produção** = Vercel (`https://www.negocioapp.com.br`), com o Supabase na nuvem. Publica sozinha a cada push na `master`.

Fluxo de toda mudança:

1. Fazer e testar (typecheck, lint, testes, e o que a mudança pedir).
2. Commitar na branch de trabalho e subir **a branch**, nunca a `master`.
3. **Atualizar o stage** (`bash scripts/atualizar-minipc.sh`) e avisar que ele já reflete a mudança, com prints quando for tela.
4. **Esperar a aprovação do dono.** Só depois dela, publicar na `master` (avanço simples, sem forçar). Aprovação para uma mudança não vale para a seguinte.
5. Mudança com migration: aplicar no banco de produção **antes** de publicar na `master`, senão a produção quebra. A senha do banco é temporária e o dono a troca depois.

## O que NÃO fazer sem perguntar antes

- Não adicionar dependência nova sem justificar por que é necessária
- Não criar tabela sem `company_id` e sem policy de RLS na mesma migration
- Não implementar integração de pagamento fora da interface `PaymentGateway`
- Não remover ou enfraquecer uma policy de RLS existente para "resolver" um bug de acesso — investigar a causa raiz primeiro
## Banco de produção a partir do terminal

Credencial em `.env.prod` (fora do git, `chmod 600`): `DB` (Session pooler) e `DB_SSL_CA`. Nunca abrir, imprimir ou logar o arquivo nem a connection string; para conferir, rodar um comando que use a credencial.

```bash
npm run prod:query -- "select ..."                    # leitura (transação read only)
npm run prod:check -- supabase/migrations/*.sql       # aplicada x PENDENTE, sem escrever
npm run prod:apply -- supabase/migrations/<arquivo>.sql
```

Regras:

- Leitura em produção pode ser feita direto. Migration, push/merge na `master` ou escrita de dados: mostrar antes o que vai ser feito e esperar o "ok" explícito do dono, que vale só para aquela alteração.
- Mudança de estrutura só por arquivo novo em `supabase/migrations`, versionado no repo. Nunca SQL solto, nunca pelo painel. Correção de dados também por arquivo versionado.
- Tabela nova nasce com RLS, policies e `REVOKE ALL` antes dos `GRANT`s no mesmo arquivo (no Supabase, tabela e função nascem acessíveis a anon/authenticated).
- Antes de aplicar: `prod:check` mostrando que só a migration esperada está pendente, e a migration já testada no banco local.
- Migration que ADICIONA vai antes do código que depende dela. A que REMOVE ou RENOMEIA vai depois do código que deixou de usar.
- Antes de subir código: lint, typecheck e testes passando.
