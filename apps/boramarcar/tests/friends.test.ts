import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { groupMembers, notifications, users } from "@/db/schema";
import {
  answerFriendRequest,
  cancelFriendRequest,
  listFriends,
  pendingFriendRequests,
  removeFriend,
  searchUsers,
  sendFriendRequest,
} from "@/domain/friends";
import { answerGroupInvite, inviteCandidates, sendGroupInvite } from "@/domain/group-invites";
import { getOrCreateInviteLink, joinByInvite } from "@/domain/invites";
import { banMember, removeMember } from "@/domain/memberships";
import { listNotifications, markAllSeen, NOTIFICATION_RETENTION_DAYS, unseenCount } from "@/domain/notifications";
import { at, db, makeGroup, makeUser, resetDb } from "./helpers";

const NOW = at("2026-12-04", "12:00");
const only = { inDefaultGroup: false };
const daysLater = (d: number) => new Date(NOW.getTime() + d * 86_400_000);

beforeEach(resetDb);

async function people() {
  return {
    ana: await makeUser("Ana", "approved", only),
    bia: await makeUser("Bia", "approved", only),
    caio: await makeUser("Caio", "approved", only),
  };
}

const names = (list: { displayName: string }[]) => list.map((p) => p.displayName);

describe("amizades", () => {
  it("pedido aceito vale para os dois lados e avisa quem pediu", async () => {
    const { ana, bia } = await people();
    expect(await sendFriendRequest(db, ana.id, bia.id, NOW)).toBe("sent");
    expect(await sendFriendRequest(db, ana.id, bia.id, NOW)).toBe("already_sent");

    const { received } = await pendingFriendRequests(db, bia.id);
    expect(received.map((r) => r.person.displayName)).toEqual(["Ana"]);
    expect((await pendingFriendRequests(db, ana.id)).sent).toHaveLength(1);
    const [bell] = await listNotifications(db, bia.id, NOW);
    expect(bell.text).toBe("Ana quer ser seu amigo.");
    expect(bell.action).toEqual({ kind: "friend_request", id: received[0].requestId, state: "pending" });

    await answerFriendRequest(db, bia.id, received[0].requestId, true, NOW);
    expect(names(await listFriends(db, ana.id))).toEqual(["Bia"]);
    expect(names(await listFriends(db, bia.id))).toEqual(["Ana"]);
    expect((await listNotifications(db, ana.id, NOW)).map((n) => n.text)).toEqual(["Bia aceitou seu pedido de amizade."]);
    expect((await listNotifications(db, bia.id, NOW))[0].action?.state).toBe("accepted");
    await expect(answerFriendRequest(db, bia.id, received[0].requestId, true, NOW)).rejects.toMatchObject({ code: "request_answered" });
    await expect(sendFriendRequest(db, bia.id, ana.id, NOW)).rejects.toMatchObject({ code: "already_friends" });
  });

  it("pedidos cruzados viram amizade na hora", async () => {
    const { ana, bia } = await people();
    await sendFriendRequest(db, ana.id, bia.id, NOW);
    expect(await sendFriendRequest(db, bia.id, ana.id, NOW)).toBe("now_friends");
    expect(names(await listFriends(db, ana.id))).toEqual(["Bia"]);
    expect(await pendingFriendRequests(db, ana.id)).toEqual({ received: [], sent: [] });
  });

  it("depois de recusado, só pode pedir de novo após 7 dias; a pessoa que recusou pode pedir quando quiser", async () => {
    const { ana, bia } = await people();
    await sendFriendRequest(db, ana.id, bia.id, NOW);
    const [request] = (await pendingFriendRequests(db, bia.id)).received;
    await answerFriendRequest(db, bia.id, request.requestId, false, NOW);
    expect(await listFriends(db, ana.id)).toEqual([]);
    // Recusar não avisa quem pediu.
    expect(await listNotifications(db, ana.id, NOW)).toEqual([]);
    await expect(sendFriendRequest(db, ana.id, bia.id, daysLater(6))).rejects.toMatchObject({ code: "friend_request_cooldown" });
    expect(await sendFriendRequest(db, ana.id, bia.id, daysLater(8))).toBe("sent");
  });

  it("cancelar tira o pedido do sino de quem ia receber; desfazer a amizade vale para os dois", async () => {
    const { ana, bia } = await people();
    await sendFriendRequest(db, ana.id, bia.id, NOW);
    const [sent] = (await pendingFriendRequests(db, ana.id)).sent;
    await expect(cancelFriendRequest(db, bia.id, sent.requestId, NOW)).rejects.toMatchObject({ code: "request_not_found" });
    await cancelFriendRequest(db, ana.id, sent.requestId, NOW);
    expect(await listNotifications(db, bia.id, NOW)).toEqual([]);

    await sendFriendRequest(db, ana.id, bia.id, NOW);
    await sendFriendRequest(db, bia.id, ana.id, NOW);
    await removeFriend(db, bia.id, ana.id);
    expect(await listFriends(db, ana.id)).toEqual([]);
    await expect(removeFriend(db, ana.id, bia.id)).rejects.toMatchObject({ code: "not_friends" });
  });

  it("não adiciona a si mesmo nem contas desativadas", async () => {
    const { ana } = await people();
    const off = await makeUser("Off", "disabled", only);
    await expect(sendFriendRequest(db, ana.id, ana.id, NOW)).rejects.toMatchObject({ code: "invalid" });
    await expect(sendFriendRequest(db, ana.id, off.id, NOW)).rejects.toMatchObject({ code: "user_not_found" });
  });

  it("busca pelo começo do nome de usuário, com a relação de cada um", async () => {
    const { ana, bia, caio } = await people();
    await db.update(users).set({ username: "bia_santos" }).where(eq(users.id, bia.id));
    await db.update(users).set({ username: "biazinha" }).where(eq(users.id, caio.id));
    await sendFriendRequest(db, ana.id, caio.id, NOW);
    expect(await searchUsers(db, ana.id, "b")).toEqual([]);
    const found = await searchUsers(db, ana.id, "@BIA");
    expect(found.map((u) => [u.username, u.relation])).toEqual([
      ["bia_santos", "none"],
      ["biazinha", "request_sent"],
    ]);
    // "_" é letra, não curinga.
    expect((await searchUsers(db, ana.id, "bia_")).map((u) => u.username)).toEqual(["bia_santos"]);
  });
});

describe("convite para grupo pelo app", () => {
  it("lista amigos primeiro, depois quem divide grupo comigo, sem membros nem bloqueados", async () => {
    const { ana, bia, caio } = await people();
    const davi = await makeUser("Davi", "approved", only);
    const edu = await makeUser("Edu", "approved", only);
    const group = await makeGroup(ana.id, [], "Praia");
    await makeGroup(ana.id, [caio.id, davi.id, edu.id], "Trabalho");
    await sendFriendRequest(db, ana.id, bia.id, NOW);
    await sendFriendRequest(db, bia.id, ana.id, NOW);
    await db.update(users).set({ allowNonFriendInvites: false }).where(eq(users.id, edu.id));

    const list = await inviteCandidates(db, ana.id, group.id, "", NOW);
    expect(list.map((c) => [c.displayName, c.friend, c.sharedGroup])).toEqual([
      ["Bia", true, null],
      ["Caio", false, "Trabalho"],
      ["Davi", false, "Trabalho"],
    ]);

    await db.insert(groupMembers).values({ groupId: group.id, userId: caio.id });
    await banMember(db, ana.id, group.id, caio.id, NOW);
    expect(names(await inviteCandidates(db, ana.id, group.id, "", NOW))).toEqual(["Bia", "Davi"]);
  });

  it("a busca filtra já na primeira letra: quem começa com o texto vem antes de quem só contém", async () => {
    const ana = await makeUser("Ana", "approved", only);
    const ota = await makeUser("ota", "approved", only);
    const bruna = await makeUser("Bruna", "approved", only);
    const beto = await makeUser("Beto", "approved", only);
    const zeca = await makeUser("Zeca", "approved", only);
    const group = await makeGroup(ana.id, [], "Praia");
    await makeGroup(ana.id, [ota.id, bruna.id, beto.id], "Trabalho");
    await sendFriendRequest(db, ana.id, ota.id, NOW);
    await sendFriendRequest(db, ota.id, ana.id, NOW);
    // Usuários fixos: os de makeUser têm letras aleatórias, que poderiam casar com a busca.
    for (const [user, username] of [[ota, "ota"], [bruna, "bruna"], [beto, "beto"], [zeca, "zeca_bruno"]] as const) {
      await db.update(users).set({ username }).where(eq(users.id, user.id));
    }

    // "z": ninguém que eu conheço tem z, e com uma letra só não procuro desconhecidos.
    expect(names(await inviteCandidates(db, ana.id, group.id, "z", NOW))).toEqual([]);
    // "b": Beto e Bruna começam com b; ota não tem b.
    expect(names(await inviteCandidates(db, ana.id, group.id, "b", NOW))).toEqual(["Beto", "Bruna"]);
    // "t": ninguém começa com t, todos contêm: amigos primeiro.
    expect(names(await inviteCandidates(db, ana.id, group.id, "t", NOW))).toEqual(["ota", "Beto"]);
    // "ta": ota contém; com duas letras, desconhecidos só aparecem pelo começo do usuário.
    expect(names(await inviteCandidates(db, ana.id, group.id, "ta", NOW))).toEqual(["ota"]);
    // "br": Bruna começa com br (primeiro); "zeca_bruno" é desconhecido e não começa com br.
    expect(names(await inviteCandidates(db, ana.id, group.id, "br", NOW))).toEqual(["Bruna"]);
    expect(names(await inviteCandidates(db, ana.id, group.id, "zeca", NOW))).toEqual(["Zeca"]);
  });

  it("aceitar põe no grupo; o convite vale 7 dias e não se repete", async () => {
    const { ana, bia } = await people();
    const group = await makeGroup(ana.id, [], "Praia");
    expect(await sendGroupInvite(db, ana.id, group.id, bia.id, NOW)).toEqual({ sent: true });
    expect(await sendGroupInvite(db, ana.id, group.id, bia.id, NOW)).toEqual({ sent: false });
    expect((await inviteCandidates(db, ana.id, group.id, "bia", NOW)).map((c) => c.invited)).toEqual([]);

    const [bell] = await listNotifications(db, bia.id, NOW);
    expect(bell.text).toBe("Ana te convidou para o grupo Praia.");
    expect(bell.action?.state).toBe("pending");
    expect(await answerGroupInvite(db, bia.id, bell.action!.id, true, NOW)).toEqual({ groupId: group.id });
    const [after] = await listNotifications(db, bia.id, NOW);
    expect([after.action?.state, after.href, after.seen]).toEqual(["accepted", `/grupos/${group.id}`, true]);
    await expect(sendGroupInvite(db, ana.id, group.id, bia.id, NOW)).rejects.toMatchObject({ code: "already_member" });
  });

  it("convite vencido não entra no grupo e pode ser refeito", async () => {
    const { ana, bia } = await people();
    const group = await makeGroup(ana.id, [], "Praia");
    await sendGroupInvite(db, ana.id, group.id, bia.id, NOW);
    const [bell] = await listNotifications(db, bia.id, NOW);
    expect((await listNotifications(db, bia.id, daysLater(8)))[0].action?.state).toBe("expired");
    await expect(answerGroupInvite(db, bia.id, bell.action!.id, true, daysLater(8))).rejects.toMatchObject({ code: "invite_expired" });
    expect((await listNotifications(db, bia.id, daysLater(8)))[0].action?.state).toBe("expired");
    expect(await sendGroupInvite(db, ana.id, group.id, bia.id, daysLater(8))).toEqual({ sent: true });
  });

  it("recusar não põe no grupo e não deixa responder de novo", async () => {
    const { ana, bia } = await people();
    const group = await makeGroup(ana.id, [], "Praia");
    await sendGroupInvite(db, ana.id, group.id, bia.id, NOW);
    const [bell] = await listNotifications(db, bia.id, NOW);
    await answerGroupInvite(db, bia.id, bell.action!.id, false, NOW);
    expect((await listNotifications(db, bia.id, NOW))[0].action?.state).toBe("declined");
    await expect(answerGroupInvite(db, bia.id, bell.action!.id, true, NOW)).rejects.toMatchObject({ code: "request_answered" });
    await expect(answerGroupInvite(db, ana.id, bell.action!.id, true, NOW)).rejects.toMatchObject({ code: "invite_not_found" });
  });

  it("não amigo com a opção desligada não pode ser convidado; amigo sempre pode", async () => {
    const { ana, bia } = await people();
    const group = await makeGroup(ana.id, [], "Praia");
    await db.update(users).set({ allowNonFriendInvites: false }).where(eq(users.id, bia.id));
    await expect(sendGroupInvite(db, ana.id, group.id, bia.id, NOW)).rejects.toMatchObject({ code: "cannot_invite_user" });
    await sendFriendRequest(db, ana.id, bia.id, NOW);
    await sendFriendRequest(db, bia.id, ana.id, NOW);
    expect(await sendGroupInvite(db, ana.id, group.id, bia.id, NOW)).toEqual({ sent: true });
  });

  it("entrar pelo link apaga o convite pendente", async () => {
    const { ana, bia } = await people();
    const group = await makeGroup(ana.id, [], "Praia");
    await sendGroupInvite(db, ana.id, group.id, bia.id, NOW);
    const link = await getOrCreateInviteLink(db, ana.id, group.id, undefined, NOW);
    await joinByInvite(db, bia.id, link.code, NOW);
    expect(await listNotifications(db, bia.id, NOW)).toEqual([]);
  });
});

describe("sino", () => {
  it("abrir marca tudo como lido, menos convites e pedidos sem resposta", async () => {
    const { ana, bia, caio } = await people();
    const group = await makeGroup(caio.id, [ana.id], "Praia");
    await sendFriendRequest(db, bia.id, ana.id, NOW);
    const other = await makeGroup(bia.id, [], "Trilha");
    await sendGroupInvite(db, bia.id, other.id, ana.id, NOW);
    await removeMember(db, caio.id, group.id, ana.id, NOW);
    expect(await unseenCount(db, ana.id)).toBe(3);

    await markAllSeen(db, ana.id, NOW);
    expect(await unseenCount(db, ana.id)).toBe(2);
    const bell = await listNotifications(db, ana.id, NOW);
    expect(bell.map((n) => [n.text, n.seen])).toEqual([
      ["Você foi removido do grupo Praia.", true],
      ["Bia te convidou para o grupo Trilha.", false],
      ["Bia quer ser seu amigo.", false],
    ]);
  });

  it("apaga as notificações com mais de 30 dias quando a lista é lida", async () => {
    const { ana, bia } = await people();
    await sendFriendRequest(db, bia.id, ana.id, NOW);
    expect(await listNotifications(db, ana.id, daysLater(NOTIFICATION_RETENTION_DAYS - 1))).toHaveLength(1);
    expect(await listNotifications(db, ana.id, daysLater(NOTIFICATION_RETENTION_DAYS + 1))).toEqual([]);
    expect(await db.select().from(notifications)).toEqual([]);
  });
});
