import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { groupDetail } from "@/domain/groups";
import { listInviteLinks } from "@/domain/invites";
import { listBans, successorCandidates } from "@/domain/memberships";
import { GroupForm } from "@/components/group-form";
import { GroupIcon } from "@/components/group-icon";
import { requireMember } from "@/lib/auth/current";
import { InviteButton } from "@/components/invite-dialog";
import { InvitesTable } from "./invites-table";
import { LeaveGroupButton, MembersManager, OwnerLeaveButton } from "./members-manager";
import { POLICY_LABEL, PermissionsForm } from "./permissions-form";
import { SettingsTabs, type SettingsSection } from "./settings-tabs";

type Params = { params: Promise<{ id: string }> };

export const metadata: Metadata = { title: "Configurações do grupo" };

/**
 * Configurações do grupo (docs/adr/029). O dono vê tudo: Geral, Permissões, Convites (todos) e Membros
 * (remover, bloquear e desbloquear) e "Sair do grupo" com sucessor (docs/adr/031). Os outros membros veem as
 * permissões, os próprios convites e "Sair".
 */
export default async function GroupSettingsPage({ params }: Params) {
  const user = await requireMember();
  const { id } = await params;
  const db = getDb();
  const group = await groupDetail(db, id, user.id);
  if (!group) notFound();
  const owner = group.viewerIsOwner;
  const [invites, bans, successors] = await Promise.all([
    listInviteLinks(db, user.id, group.id),
    owner ? listBans(db, user.id, group.id) : [],
    owner ? successorCandidates(db, user.id, group.id) : [],
  ]);

  const inviteRows = invites.map((i) => ({
    id: i.id,
    code: i.code,
    createdBy: { displayName: i.createdBy.displayName, avatarColor: i.createdBy.avatarColor },
    uses: i.uses,
    maxUses: i.maxUses,
    expiresAt: i.expiresAt?.toISOString() ?? null,
  }));

  const sections: SettingsSection[] = [];
  if (owner) {
    sections.push({
      key: "geral",
      title: "Geral",
      column: "left",
      content: <GroupForm group={{ id: group.id, name: group.name, description: group.description, photo: group.photo }} />,
    });
  }
  sections.push({
    key: "permissoes",
    title: "Permissões",
    column: "left",
    content: owner ? (
      <PermissionsForm
        groupId={group.id}
        createEventPolicy={group.createEventPolicy}
        createInvitePolicy={group.createInvitePolicy}
        members={group.members.map((m) => ({ id: m.id, displayName: m.displayName, avatarColor: m.avatarColor, isOwner: m.isOwner, grants: m.grants }))}
      />
    ) : (
      <dl className="space-y-2 text-sm">
        <div>
          <dt className="text-muted">Quem pode criar um rolê</dt>
          <dd className="font-semibold">{POLICY_LABEL[group.createEventPolicy]}{group.viewerCanCreateEvent && " (você pode)"}</dd>
        </div>
        <div>
          <dt className="text-muted">Quem pode criar um convite</dt>
          <dd className="font-semibold">{POLICY_LABEL[group.createInvitePolicy]}{group.viewerCanInvite && " (você pode)"}</dd>
        </div>
      </dl>
    ),
  });
  sections.push({
    key: "convites",
    title: owner ? "Convites" : "Meus convites",
    column: "right",
    content: <InvitesTable groupId={group.id} invites={inviteRows} canInvite={group.viewerCanInvite} />,
    action: group.viewerCanInvite ? <InviteButton groupId={group.id} groupName={group.name} label="Criar convite" /> : undefined,
  });
  sections.push({
    key: "membros",
    title: "Membros",
    column: "right",
    content: owner ? (
      <div className="space-y-5">
        <MembersManager
          groupId={group.id}
          ownerId={group.ownerId}
          members={group.members}
          bans={bans.map((b) => ({ id: b.id, username: b.username, displayName: b.displayName, avatarColor: b.avatarColor }))}
        />
        <OwnerLeaveButton groupId={group.id} groupName={group.name} successors={successors} />
      </div>
    ) : (
      <LeaveGroupButton groupId={group.id} groupName={group.name} />
    ),
  });

  return (
    <div className="space-y-5">
      <header className="flex items-center gap-3">
        <Link href={`/grupos/${group.id}`} className="btn-ghost btn-sm -ml-2" aria-label="Voltar ao grupo">‹</Link>
        <GroupIcon id={group.id} name={group.name} photo={group.photo} size="md" />
        <div className="min-w-0">
          <h1 className="truncate text-xl font-black tracking-tight">{group.name}</h1>
          <p className="text-sm text-muted">Configurações do grupo</p>
        </div>
      </header>
      <SettingsTabs sections={sections} />
    </div>
  );
}
