import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { sessions, users } from "@/db/schema";
import {
  authenticate,
  changeMemberStatus,
  changePassword,
  ensureAdmin,
  resetMemberPassword,
  signUp,
  updateProfile,
} from "@/domain/accounts";
import { DomainError } from "@/domain/errors";
import { createSession, generateSessionToken, hashToken, validateSessionToken } from "@/lib/auth/session";
import { db, resetDb } from "./helpers";

async function expectCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toSatisfy((e: unknown) => e instanceof DomainError && e.code === code);
}

beforeEach(resetDb);

describe("cadastro e login", () => {
  it("conta nasce pendente, com usuário em minúsculas", async () => {
    const { id } = await signUp(db, { username: "  Ana.Souza ", displayName: "Ana", password: "segredo123" });
    const [u] = await db.select().from(users).where(eq(users.id, id));
    expect(u).toMatchObject({ username: "ana.souza", status: "pending", role: "member" });
    expect(u.passwordHash).toMatch(/^\$argon2id\$/);
  });

  it("usuário repetido ou 'admin' é recusado", async () => {
    await signUp(db, { username: "ana", displayName: "Ana", password: "segredo123" });
    await expectCode(signUp(db, { username: "ANA", displayName: "Outra", password: "segredo123" }), "username_taken");
    await expectCode(signUp(db, { username: "admin", displayName: "X", password: "segredo123" }), "username_taken");
  });

  it("valida senha curta e usuário inválido", async () => {
    await expect(signUp(db, { username: "ana", displayName: "Ana", password: "curta" })).rejects.toThrow(/8 caracteres/);
    await expect(signUp(db, { username: "a b", displayName: "Ana", password: "segredo123" })).rejects.toThrow(/Usuário/);
  });

  it("login confere a senha e o status", async () => {
    const { id } = await signUp(db, { username: "ana", displayName: "Ana", password: "segredo123" });
    await expectCode(authenticate(db, "ana", "errada123"), "invalid_credentials");
    await expectCode(authenticate(db, "ninguem", "segredo123"), "invalid_credentials");
    expect((await authenticate(db, "ANA", "segredo123")).id).toBe(id); // pendente entra (vê a tela de espera)
    await changeMemberStatus(db, id, "reject");
    await expectCode(authenticate(db, "ana", "segredo123"), "account_rejected");
  });
});

describe("admin", () => {
  it("cria o admin uma vez só", async () => {
    expect(await ensureAdmin(db, "senhadoadmin")).toEqual({ created: true });
    expect(await ensureAdmin(db, "outrasenha1")).toEqual({ created: false });
    const admin = await authenticate(db, "admin", "senhadoadmin");
    expect(admin.role).toBe("admin");
  });

  it("transições de status válidas e derrubada de sessão ao desativar", async () => {
    const { id } = await signUp(db, { username: "ana", displayName: "Ana", password: "segredo123" });
    await expectCode(changeMemberStatus(db, id, "disable"), "invalid_transition");
    await changeMemberStatus(db, id, "approve");
    const token = generateSessionToken();
    await createSession(db, token, id);
    await changeMemberStatus(db, id, "disable");
    expect(await db.select().from(sessions).where(eq(sessions.userId, id))).toEqual([]);
    await changeMemberStatus(db, id, "enable");
    expect((await authenticate(db, "ana", "segredo123")).status).toBe("approved");
  });

  it("admin não muda o status do próprio admin", async () => {
    await ensureAdmin(db, "senhadoadmin");
    const [admin] = await db.select().from(users).where(eq(users.role, "admin"));
    await expectCode(changeMemberStatus(db, admin.id, "disable"), "not_found");
  });

  it("senha temporária funciona e derruba as sessões antigas", async () => {
    const { id } = await signUp(db, { username: "ana", displayName: "Ana", password: "segredo123" });
    await createSession(db, generateSessionToken(), id);
    const temp = await resetMemberPassword(db, id);
    expect(temp).toHaveLength(10);
    expect((await authenticate(db, "ana", temp)).id).toBe(id);
    expect(await db.select().from(sessions).where(eq(sessions.userId, id))).toEqual([]);
  });
});

describe("perfil", () => {
  it("troca nome e cor (só cores da paleta)", async () => {
    const { id } = await signUp(db, { username: "ana", displayName: "Ana", password: "segredo123" });
    await updateProfile(db, id, { displayName: "Ana Souza", avatarColor: "#0f766e" });
    await expectCode(updateProfile(db, id, { displayName: "Ana", avatarColor: "#123456" }), "invalid_color");
    const [u] = await db.select().from(users).where(eq(users.id, id));
    expect(u).toMatchObject({ displayName: "Ana Souza", avatarColor: "#0f766e" });
  });

  it("troca de senha mantém só a sessão atual", async () => {
    const { id } = await signUp(db, { username: "ana", displayName: "Ana", password: "segredo123" });
    const current = await createSession(db, generateSessionToken(), id);
    await createSession(db, generateSessionToken(), id);
    await expectCode(changePassword(db, id, { current: "errada", next: "novasenha1" }, current.id), "invalid_credentials");
    await changePassword(db, id, { current: "segredo123", next: "novasenha1" }, current.id);
    const left = await db.select().from(sessions).where(eq(sessions.userId, id));
    expect(left.map((s) => s.id)).toEqual([current.id]);
  });
});

describe("sessões", () => {
  it("guarda só o hash do token, expira e renova", async () => {
    const { id } = await signUp(db, { username: "ana", displayName: "Ana", password: "segredo123" });
    const token = generateSessionToken();
    const t0 = new Date("2026-12-01T00:00:00Z");
    await createSession(db, token, id, t0);
    const [row] = await db.select().from(sessions);
    expect(row.id).toBe(await hashToken(token));
    expect(row.id).not.toBe(token);

    const fresh = await validateSessionToken(db, token, new Date("2026-12-02T00:00:00Z"));
    expect(fresh?.session.renewed).toBe(false);
    const renewed = await validateSessionToken(db, token, new Date("2026-12-20T00:00:00Z"));
    expect(renewed?.session.renewed).toBe(true);
    expect(await validateSessionToken(db, token, new Date("2027-02-01T00:00:00Z"))).toBeNull();
    expect(await validateSessionToken(db, "token-inventado", t0)).toBeNull();
  });
});

describe("desativar membro", () => {
  it("tira a pessoa dos rolês futuros, passa a coroa e reconta a maioria", async () => {
    const { createEvent, joinEvent } = await import("@/domain/events");
    const { createProposal, voteOnTimeProposal } = await import("@/domain/proposals");
    const { eventDetail } = await import("@/domain/queries");
    const now = new Date();
    const date = new Date(now.getTime() + 5 * 864e5).toISOString().slice(0, 10);
    const mk = async (u: string) => {
      const { id } = await signUp(db, { username: u, displayName: u, password: "segredo123" });
      await changeMemberStatus(db, id, "approve");
      return id;
    };
    const [ana, bia, caio, davi] = [await mk("ana"), await mk("bia"), await mk("caio"), await mk("davi")];
    const event = await createEvent(db, ana, { title: "X", description: "", date, arrivalTime: "18:00", place: "Bar" });
    for (const id of [bia, caio, davi]) await joinEvent(db, id, event.id);
    const p = await createProposal(db, bia, event.id, { field: "time", value: "20:00" });
    await voteOnTimeProposal(db, bia, p.id, "for");
    await voteOnTimeProposal(db, caio, p.id, "for"); // 2 de 4: não decide

    await changeMemberStatus(db, ana, "disable");
    const d = await eventDetail(db, event.id, bia);
    expect(d?.creatorId).toBe(bia);
    expect(d?.attendees.map((a) => a.id)).toEqual([bia, caio, davi]);
    expect(d?.arrivalTime).toBe("20:00"); // 2 de 3 agora decide
  });
});
