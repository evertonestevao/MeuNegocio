import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { UserPlus } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PaginationControls } from "@/components/pagination-controls";
import { createSupabaseInviteRepository } from "@/repositories/supabase/inviteRepository";
import { InviteMemberForm } from "@/features/companies/components/invite-member-form";
import { MembersList } from "@/features/companies/components/members-list";
import { PendingInvites } from "@/features/companies/components/pending-invites";
import { createMemoryRateLimiter } from "@/server/rateLimit";
import { getSupabaseServerClient } from "@/server/supabase-server";
import { getActiveTenant, getTenantService } from "@/server/tenant";
import { createInviteService } from "@/services/inviteService";
import { permissionService } from "@/services/permissionService";

export const metadata: Metadata = { title: "Membros" };

export default async function MembersPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { page: rawPage } = await searchParams;
  const { active } = await getActiveTenant();
  if (!active) return null;
  // Autorização no servidor, não só no menu escondido.
  if (!permissionService.canManageMembers(active.role)) {
    redirect("/dashboard");
  }

  const client = await getSupabaseServerClient();
  const tenant = await getTenantService();
  const invites = createInviteService({
    repo: createSupabaseInviteRepository(client),
    rateLimiter: createMemoryRateLimiter({ limit: 1000, windowMs: 60_000 }),
  });

  const [members, pendingInvites] = await Promise.all([
    tenant.listMembers(active.id, { page: Number(rawPage) || 1 }),
    invites.listPending(active.id),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-heading text-2xl font-extrabold tracking-tight">Membros</h1>
        <p className="text-sm text-muted-foreground">
          Gerencie quem tem acesso a {active.name}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2 lg:[&>div:first-child]:flex-1">
          <MembersList members={members.items} />
          <PaginationControls
            page={members.page}
            pageSize={members.pageSize}
            total={members.total}
            basePath="/dashboard/members"
          />
          {pendingInvites.length > 0 ? (
            <section className="flex flex-col gap-3">
              <h3 className="text-sm font-medium text-muted-foreground">Convites pendentes</h3>
              <PendingInvites invites={pendingInvites} />
            </section>
          ) : null}
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserPlus className="size-4" />
              Convidar membro
            </CardTitle>
            <CardDescription>O convite expira em 7 dias e pode ser revogado.</CardDescription>
          </CardHeader>
          <CardContent>
            <InviteMemberForm />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
