import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  foreignKey,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/*
 * Modelo de dados do BoraMarcar (docs/adr/002 e docs/modelo-de-dados.md).
 * No código o rolê se chama "event", porque "role" confunde com o papel do usuário.
 * Datas de calendário são DATE e horários são TIME (sem fuso): o fuso do app é
 * fixo em America/Sao_Paulo e só instantes reais (created_at etc.) usam timestamptz.
 */

// "deleted": conta apagada pelo admin; a linha fica anônima, como "Ex-membro" (docs/adr/023).
// "pending" e "rejected" saíram na migração dos grupos: o cadastro não pede mais aprovação (docs/adr/024).
export const userStatus = pgEnum("user_status", ["approved", "disabled", "deleted"]);
export const userRole = pgEnum("user_role", ["member", "admin"]);
export const proposalField = pgEnum("proposal_field", ["time", "place", "date"]);
export const proposalStatus = pgEnum("proposal_status", ["open", "accepted", "rejected", "expired"]);
export const voteValue = pgEnum("vote_value", ["for", "against"]);
export const notificationType = pgEnum("notification_type", [
  "proposal_opened",
  "proposal_accepted",
  "proposal_rejected",
  "proposal_expired",
  "creator_transferred",
  // Sino (docs/adr/030)
  "event_created",
  "group_invite",
  "friend_request",
  "friend_accepted",
  "removed_from_group",
  // Saída do dono (docs/adr/031)
  "group_inherited",
  "group_deleted",
]);
export const requestStatus = pgEnum("request_status", ["pending", "accepted", "declined", "cancelled"]);

// Quem pode criar rolê ou convite num grupo (docs/adr/026): qualquer membro, membros escolhidos ou só o dono.
export const groupPolicy = pgEnum("group_policy", ["anyone", "selected", "owner"]);
// Quem vê um grupo ou rolê. Por enquanto só "group" (membros); "public" virá com grupos e rolês públicos.
export const visibility = pgEnum("visibility", ["group"]);
/** Permissões que o dono dá a membros escolhidos quando a política é "selected" (docs/adr/029). */
export const groupPermission = pgEnum("group_permission", ["create_event", "create_invite"]);

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    username: text("username").notNull(),
    displayName: text("display_name").notNull(),
    // Vazio em conta criada pelo Google, que entra sem senha (docs/adr/024).
    passwordHash: text("password_hash"),
    // "sub" do ID token do Google: identifica a conta Google para sempre (o email pode mudar).
    googleSub: text("google_sub"),
    // Só para mostrar no perfil qual conta Google está ligada.
    googleEmail: text("google_email"),
    avatarColor: text("avatar_color").notNull(),
    status: userStatus("status").notNull().default("approved"),
    role: userRole("role").notNull().default("member"),
    // "Permitir que não amigos te convidem para um grupo" (docs/adr/030).
    allowNonFriendInvites: boolean("allow_non_friend_invites").notNull().default(true),
    // "Permitir que outros grupos sejam transferidos para mim" (docs/adr/031).
    allowGroupTransfers: boolean("allow_group_transfers").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("users_username_key").on(t.username),
    // Uma conta Google liga a uma conta só.
    uniqueIndex("users_google_sub_key").on(t.googleSub),
    // Toda conta tem pelo menos um jeito de entrar.
    check("users_has_login", sql`${t.passwordHash} is not null or ${t.googleSub} is not null`),
    check("users_username_lowercase", sql`${t.username} = lower(${t.username})`),
    // Só pode existir um admin.
    uniqueIndex("users_single_admin").on(t.role).where(sql`${t.role} = 'admin'`),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    // SHA-256 do token que vai no cookie: vazar o banco não vaza sessões.
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("sessions_user_id_idx").on(t.userId)],
);

/** Grupo de amigos (docs/adr/026): um dono, membros e rolês. Só contas com Google são donas. */
export const groups = pgTable(
  "groups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    // Foto do grupo (docs/adr/032): id aleatório novo a cada troca, servido em /boramarcar/arquivos/<id>.webp.
    photoId: text("photo_id"),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id),
    createEventPolicy: groupPolicy("create_event_policy").notNull().default("anyone"),
    createInvitePolicy: groupPolicy("create_invite_policy").notNull().default("anyone"),
    visibility: visibility("visibility").notNull().default("group"),
    createdAt: createdAt(),
    // Grupo apagado (dono saiu sem sucessor): some para todos, com o histórico.
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("groups_owner_id_idx").on(t.ownerId),
    uniqueIndex("groups_photo_id_key").on(t.photoId),
    // Nome único entre os grupos ativos do mesmo dono, sem diferenciar maiúsculas.
    uniqueIndex("groups_owner_name_key")
      .on(t.ownerId, sql`lower(${t.name})`)
      .where(sql`${t.deletedAt} is null`),
  ],
);

export const groupMembers = pgTable(
  "group_members",
  {
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
    // Grupo ligado no meu calendário, como as agendas do Google Calendar (docs/adr/028).
    visibleInCalendar: boolean("visible_in_calendar").notNull().default(true),
  },
  (t) => [primaryKey({ columns: [t.groupId, t.userId] }), index("group_members_user_id_idx").on(t.userId)],
);

/** Membros escolhidos pelo dono para "Quem pode criar um rolê/convite: apenas selecionados". */
export const groupPermissionGrants = pgTable(
  "group_permission_grants",
  {
    groupId: uuid("group_id").notNull(),
    userId: uuid("user_id").notNull(),
    permission: groupPermission("permission").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.groupId, t.userId, t.permission] }),
    // Sair do grupo leva a permissão junto.
    foreignKey({
      name: "group_permission_grants_membership_fk",
      columns: [t.groupId, t.userId],
      foreignColumns: [groupMembers.groupId, groupMembers.userId],
    }).onDelete("cascade"),
  ],
);

/** Pessoas bloqueadas num grupo: não entram por nenhum convite até o dono desbloquear (docs/adr/029). */
export const groupBans = pgTable(
  "group_bans",
  {
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    bannedBy: uuid("banned_by")
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.groupId, t.userId] })],
);

/**
 * Links de convite (docs/adr/029). O código é o que vai na URL /convite/<código>. max_age_seconds guarda a
 * opção escolhida em "Expira após" (null = nunca), para reaproveitar o link quando a configuração não muda.
 */
export const groupInviteLinks = pgTable(
  "group_invite_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    // null = ilimitado
    maxUses: integer("max_uses"),
    uses: integer("uses").notNull().default(0),
    maxAgeSeconds: integer("max_age_seconds"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("group_invite_links_code_key").on(t.code),
    index("group_invite_links_group_id_idx").on(t.groupId),
    check("group_invite_links_uses_check", sql`${t.uses} >= 0 and (${t.maxUses} is null or ${t.uses} <= ${t.maxUses})`),
  ],
);

export const availabilities = pgTable(
  "availabilities",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    day: date("day", { mode: "string" }).notNull(),
    // Vazio = livre o dia todo.
    availableFrom: time("available_from"),
    // "Visível para: Todos", inclusive grupos em que eu entrar depois. Sem ela, vale a lista
    // em availability_groups (docs/adr/028).
    allGroups: boolean("all_groups").notNull().default(true),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] }), index("availabilities_day_idx").on(t.day)],
);

/**
 * Grupos marcados num "Visível para" que não é "Todos". As duas chaves estrangeiras em cascata
 * fazem o trabalho sozinhas: desmarcar o dia apaga a lista, e sair do grupo tira o grupo dela.
 */
export const availabilityGroups = pgTable(
  "availability_groups",
  {
    userId: uuid("user_id").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    groupId: uuid("group_id").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.day, t.groupId] }),
    foreignKey({
      name: "availability_groups_availability_fk",
      columns: [t.userId, t.day],
      foreignColumns: [availabilities.userId, availabilities.day],
    }).onDelete("cascade"),
    foreignKey({
      name: "availability_groups_membership_fk",
      columns: [t.groupId, t.userId],
      foreignColumns: [groupMembers.groupId, groupMembers.userId],
    }).onDelete("cascade"),
    index("availability_groups_group_id_idx").on(t.groupId),
  ],
);

export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    date: date("date", { mode: "string" }).notNull(),
    arrivalTime: time("arrival_time").notNull(),
    place: text("place").notNull(),
    creatorId: uuid("creator_id")
      .notNull()
      .references(() => users.id),
    // Todo rolê pertence a um grupo e só os membros dele veem (docs/adr/026).
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id),
    visibility: visibility("visibility").notNull().default("group"),
    createdAt: createdAt(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [index("events_date_idx").on(t.date), index("events_group_id_idx").on(t.groupId)],
);

export const attendances = pgTable(
  "attendances",
  {
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.userId] })],
);

export const proposals = pgTable(
  "proposals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    field: proposalField("field").notNull(),
    // Proposta de data (docs/adr/019): new_date obrigatório e new_time opcional (muda o horário junto).
    newDate: date("new_date", { mode: "string" }),
    newTime: time("new_time"),
    newPlace: text("new_place"),
    proposedBy: uuid("proposed_by")
      .notNull()
      .references(() => users.id),
    status: proposalStatus("status").notNull().default("open"),
    createdAt: createdAt(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (t) => [
    index("proposals_event_id_idx").on(t.eventId),
    check(
      "proposals_value_matches_field",
      // Compara como texto: o valor 'date' do enum entra na mesma migração, e o Postgres não deixa
      // usar um valor novo de enum na transação que o criou.
      sql`(${t.field}::text = 'time' and ${t.newTime} is not null and ${t.newPlace} is null and ${t.newDate} is null)
        or (${t.field}::text = 'place' and ${t.newPlace} is not null and ${t.newTime} is null and ${t.newDate} is null)
        or (${t.field}::text = 'date' and ${t.newDate} is not null and ${t.newPlace} is null)`,
    ),
  ],
);

export const proposalVotes = pgTable(
  "proposal_votes",
  {
    proposalId: uuid("proposal_id")
      .notNull()
      .references(() => proposals.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    vote: voteValue("vote").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.proposalId, t.userId] })],
);

export const comments = pgTable(
  "comments",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("comments_event_id_idx").on(t.eventId, t.id)],
);

/** Amizade aceita, guardada uma vez por par (user_a_id < user_b_id). */
export const friendships = pgTable(
  "friendships",
  {
    userAId: uuid("user_a_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    userBId: uuid("user_b_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userAId, t.userBId] }),
    index("friendships_user_b_id_idx").on(t.userBId),
    check("friendships_ordered", sql`${t.userAId} < ${t.userBId}`),
  ],
);

export const friendRequests = pgTable(
  "friend_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fromUserId: uuid("from_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    toUserId: uuid("to_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: requestStatus("status").notNull().default("pending"),
    createdAt: createdAt(),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
  },
  (t) => [
    // Um pedido aberto por par, em qualquer direção.
    uniqueIndex("friend_requests_open_pair_key")
      .on(sql`least(${t.fromUserId}, ${t.toUserId})`, sql`greatest(${t.fromUserId}, ${t.toUserId})`)
      .where(sql`${t.status} = 'pending'`),
    index("friend_requests_to_user_id_idx").on(t.toUserId),
    check("friend_requests_not_self", sql`${t.fromUserId} <> ${t.toUserId}`),
  ],
);

/** Convite para grupo dentro do app: a pessoa aceita ou recusa no sino. Vale 7 dias. */
export const groupInvites = pgTable(
  "group_invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    fromUserId: uuid("from_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    toUserId: uuid("to_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: requestStatus("status").notNull().default("pending"),
    createdAt: createdAt(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
  },
  (t) => [
    // Um convite aberto por pessoa e grupo.
    uniqueIndex("group_invites_open_key").on(t.groupId, t.toUserId).where(sql`${t.status} = 'pending'`),
    index("group_invites_to_user_id_idx").on(t.toUserId),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: notificationType("type").notNull(),
    eventId: uuid("event_id").references(() => events.id, { onDelete: "cascade" }),
    proposalId: uuid("proposal_id").references(() => proposals.id, { onDelete: "cascade" }),
    groupId: uuid("group_id").references(() => groups.id, { onDelete: "cascade" }),
    // Quem fez a ação (convidou, pediu amizade, aceitou).
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "cascade" }),
    groupInviteId: uuid("group_invite_id").references(() => groupInvites.id, { onDelete: "cascade" }),
    friendRequestId: uuid("friend_request_id").references(() => friendRequests.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    seenAt: timestamp("seen_at", { withTimezone: true }),
  },
  (t) => [index("notifications_user_unseen_idx").on(t.userId).where(sql`${t.seenAt} is null`)],
);

export type User = typeof users.$inferSelect;
export type Group = typeof groups.$inferSelect;
export type Event = typeof events.$inferSelect;
export type Proposal = typeof proposals.$inferSelect;
