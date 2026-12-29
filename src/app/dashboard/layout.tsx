import { cookies } from "next/headers";
import { CourtesyBanner } from "@/features/billing/components/courtesy-banner";
import { COURTESY_BANNER_DAYS, courtesyDaysLeft } from "@/services/billingService";
import { redirect } from "next/navigation";
import { AppShell, SIDEBAR_COOKIE } from "@/components/app-shell/app-shell";
import { NEW_COMPANY_MENU_ENABLED } from "@/config/features";
import { createSupabaseInviteRepository } from "@/repositories/supabase/inviteRepository";
import { createSupabaseUserRepository } from "@/repositories/supabase/userRepository";
import { createMemoryRateLimiter } from "@/server/rateLimit";
import { createInviteService } from "@/services/inviteService";
import { getSupabaseServerClient } from "@/server/supabase-server";
import { getActiveTenant } from "@/server/tenant";
import { DemoBanner } from "@/features/demo/components/demo-banner";
import { getDemoProfile } from "@/server/demo/mode";
import { isSignupOpen } from "@/server/signup";
import { isOnboardingPending } from "@/server/signupFlow";
import { getTermsService } from "@/server/terms";
import { createUserService, wereToursOffered } from "@/services/userService";
import { getAreaLinks, getNoCompanyDestination } from "@/modules/resellers/areaAccess";
import { TenantProvider } from "@/providers/tenant-provider";
import { TrialBanner } from "@/features/billing/components/trial-banner";
import { getCompanyAccess } from "@/server/billing";
import { permissionService } from "@/services/permissionService";

/**
 * Layout autenticado: gate de termos vigentes (LGPD) + empresa ativa,
 * validados no servidor a cada request.
 */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  // Sessão primeiro: sem ela o client vira anon, que não lê estas tabelas. Acontece
  // no re-render logo após excluir a conta, quando os cookies já foram limpos.
  const client = await getSupabaseServerClient();
  const { data: userData } = await client.auth.getUser();
  if (!userData.user) {
    redirect("/login");
  }

  // Senha temporária, criada pelo super admin: precisa ser trocada antes de qualquer tela.
  if (userData.user.user_metadata?.must_change_password === true) {
    redirect("/reset-password");
  }

  // Termos primeiro: versão nova publicada força reaceite antes de qualquer
  // tela do dashboard (inclusive para quem entrou por convite).
  const terms = await getTermsService();
  if (!(await terms.hasAcceptedCurrent())) {
    redirect("/accept-terms");
  }

  const { companies, active } = await getActiveTenant();
  const areaLinks = await getAreaLinks();
  if (!active) {
    // Quem só tem outra área não precisa de empresa.
    redirect(await getNoCompanyDestination(areaLinks));
  }

  const [profile, myInvites] = await Promise.all([
    createUserService(createSupabaseUserRepository(client)).getMyProfile(),
    createInviteService({
      repo: createSupabaseInviteRepository(client),
      rateLimiter: createMemoryRateLimiter({ limit: 1000, windowMs: 60_000 }),
    }).listMyPending(),
  ]);

  // Suspensa pelo super admin (fraude, denúncia): nenhuma tela do painel abre.
  if (active.suspended_at) redirect("/empresa-suspensa");

  const demoProfile = await getDemoProfile();
  // Sem assinatura válida (teste acabou, cancelada, nunca assinou): a tela de assinar. A demonstração
  // não tem assinatura de verdade e nunca bloqueia.
  const access = demoProfile ? null : await getCompanyAccess(active.id);
  if (access && !access.hasAccess) redirect("/assinar");
  // Cadastro em etapas: depois de assinar (ou começar o teste), o proprietário completa os dados da empresa.
  if (!demoProfile && permissionService.canEditCompany(active.role) && (await isOnboardingPending(active.id))) redirect("/onboarding");
  const canCreateCompany = NEW_COMPANY_MENU_ENABLED && (isSignupOpen() || areaLinks.some((link) => link.href === "/admin/planos"));
  const cookieStore = await cookies();
  const initialCollapsed = cookieStore.get(SIDEBAR_COOKIE)?.value === "true";

  return (
    <TenantProvider value={{ companies, active }}>
      <AppShell
        initialCollapsed={initialCollapsed}
        userName={profile?.full_name ?? "Usuário"}
        userEmail={userData.user.email ?? ""}
        avatarUrl={profile?.avatar_url ?? null}
        pendingInvitesCount={myInvites.length}
        areaLinks={areaLinks}
        canCreateCompany={canCreateCompany}
        offerTours={!demoProfile && !wereToursOffered(userData.user.user_metadata)}
      >
        {demoProfile ? <DemoBanner profile={demoProfile} signupOpen={isSignupOpen()} /> : null}
        {access?.inCardlessTrial && access.trialEndsAt ? (
          <TrialBanner endsAt={access.trialEndsAt} canSubscribe={permissionService.canManageBilling(active.role)} />
        ) : null}
        {access?.courtesyEndsOn && courtesyDaysLeft(access.courtesyEndsOn) <= COURTESY_BANNER_DAYS ? (
          <CourtesyBanner
            endsOn={access.courtesyEndsOn}
            daysLeft={courtesyDaysLeft(access.courtesyEndsOn)}
            canSubscribe={permissionService.canManageBilling(active.role)}
          />
        ) : null}
        {children}
      </AppShell>
    </TenantProvider>
  );
}
