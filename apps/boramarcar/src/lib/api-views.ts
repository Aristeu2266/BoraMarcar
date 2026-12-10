import "server-only";
import type { InviteLink } from "@/domain/invites";
import type { GroupDetail, GroupSummary } from "@/domain/groups";
import type { ChatMessage } from "@/domain/comments";
import type { EventDetail, EventSummary, ProposalView } from "@/domain/queries";

/* Como grupos e rolês saem na API (docs/api/openapi.yaml): nomes de campo em português, como as telas. */

/** Caminho da foto do grupo a partir da raiz do site (com o /boramarcar), ou null. */
export const apiPhoto = (photo: string | null) => (photo ? `/boramarcar${photo}` : null);

const person = (p: { id: string; displayName: string; avatarColor: string }) => ({ id: p.id, nome: p.displayName, corAvatar: p.avatarColor });

export function apiGroup(g: GroupSummary) {
  return {
    id: g.id,
    nome: g.name,
    descricao: g.description,
    donoId: g.ownerId,
    membros: g.memberCount,
    souDono: g.viewerIsOwner,
    possoCriarRole: g.viewerCanCreateEvent,
    possoConvidar: g.viewerCanInvite,
    visivelNoCalendario: g.visibleInCalendar,
    foto: apiPhoto(g.photo),
  };
}

/** Amizade de quem pede com a pessoa, como em GET /usuarios. */
export const API_RELATION = { self: "eu", friend: "amigo", request_sent: "pedido_enviado", request_received: "pedido_recebido", none: "nenhuma" } as const;

export function apiGroupDetail(g: GroupDetail) {
  return {
    ...apiGroup(g),
    quemCriaRole: g.createEventPolicy,
    quemCriaConvite: g.createInvitePolicy,
    listaDeMembros: g.members.map((m) => ({
      ...person(m),
      usuario: m.username,
      entrouEm: m.joinedAt.toISOString(),
      dono: m.isOwner,
      permissoes: m.grants,
      relacao: API_RELATION[m.relation],
    })),
  };
}

export function apiEventSummary(e: EventSummary) {
  return {
    id: e.id,
    nome: e.title,
    data: e.date,
    horario: e.arrivalTime,
    local: e.place,
    criadorId: e.creatorId,
    grupo: { id: e.group.id, nome: e.group.name, foto: apiPhoto(e.group.photo) },
    presentes: e.attendees.map(person),
    euVou: e.viewerIsAttending,
  };
}

export function apiEventDetail(e: EventDetail) {
  return {
    id: e.id,
    nome: e.title,
    descricao: e.description,
    data: e.date,
    horario: e.arrivalTime,
    local: e.place,
    criadorId: e.creatorId,
    grupo: { id: e.group.id, nome: e.group.name, foto: apiPhoto(e.group.photo) },
    comecou: e.started,
    presentes: e.attendees.map((a) => ({ ...person(a), chegouEm: a.joinedAt.toISOString() })),
    euVou: e.viewerIsAttending,
    souCriador: e.viewerIsCreator,
    propostasAbertas: e.openProposals.map(apiProposal),
    propostasFechadas: e.closedProposals.map(apiProposal),
  };
}

export const API_FIELD = { time: "horario", place: "local", date: "data" } as const;
const API_STATUS = { open: "aberta", accepted: "aceita", rejected: "recusada", expired: "expirada" } as const;
const API_VOTE = { for: "a_favor", against: "contra" } as const;

/** Proposta de mudança (docs/adr/033). Horário é por votação; local e data, por apoio e decisão do criador. */
export function apiProposal(p: ProposalView) {
  return {
    id: p.id,
    campo: API_FIELD[p.field],
    valor: p.value,
    novoHorario: p.newTime,
    situacao: API_STATUS[p.status],
    propostaPor: person(p.proposedBy),
    criadaEm: p.createdAt.toISOString(),
    resolvidaEm: p.resolvedAt?.toISOString() ?? null,
    aFavor: p.votesFor.map(person),
    contra: p.votesAgainst.map(person),
    meuVoto: p.viewerVote ? API_VOTE[p.viewerVote] : null,
  };
}

export function apiMessage(m: ChatMessage) {
  return { id: m.id, texto: m.body, enviadaEm: m.createdAt, autor: person(m.user) };
}

export function apiInviteLink(l: InviteLink) {
  return {
    id: l.id,
    codigo: l.code,
    grupoId: l.groupId,
    criadoPor: person(l.createdBy),
    usos: l.uses,
    maxUsos: l.maxUses,
    expiraApos: l.expiry,
    expiraEm: l.expiresAt?.toISOString() ?? null,
    criadoEm: l.createdAt.toISOString(),
  };
}
