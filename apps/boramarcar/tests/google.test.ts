import { eq } from "drizzle-orm";
import { exportJWK, generateKeyPair, createLocalJWKSet, SignJWT } from "jose";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { users } from "@/db/schema";
import {
  authenticate,
  changeMemberStatus,
  changePassword,
  deleteMember,
  getAccount,
  googleLogin,
  linkGoogle,
  signUp,
  signUpWithGoogle,
  suggestUsername,
} from "@/domain/accounts";
import { DomainError } from "@/domain/errors";
import { verifyGoogleIdToken, type GoogleIdentity } from "@/lib/auth/google";
import { db, resetDb } from "./helpers";

async function expectCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toSatisfy((e: unknown) => e instanceof DomainError && e.code === code);
}

const CLIENT_ID = "123-abc.apps.googleusercontent.com";

describe("verificação do ID token do Google", () => {
  let sign: (claims: Record<string, unknown>, opts?: { kid?: string; exp?: string }) => Promise<string>;
  let keys: ReturnType<typeof createLocalJWKSet>;
  let otherKey: CryptoKey;

  beforeAll(async () => {
    const google = await generateKeyPair("RS256");
    otherKey = (await generateKeyPair("RS256")).privateKey;
    keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(google.publicKey)), kid: "k1", alg: "RS256" }] });
    sign = (claims, opts = {}) =>
      new SignJWT(claims)
        .setProtectedHeader({ alg: "RS256", kid: opts.kid ?? "k1" })
        .setIssuedAt()
        .setExpirationTime(opts.exp ?? "1h")
        .sign(google.privateKey);
  });

  const valid = { iss: "https://accounts.google.com", aud: CLIENT_ID, sub: "1234567890", email: "ana@gmail.com", email_verified: true, name: "Ana Souza" };

  it("aceita token assinado pelo Google para este app", async () => {
    const identity = await verifyGoogleIdToken(await sign(valid), { clientId: CLIENT_ID, keys });
    expect(identity).toEqual({ sub: "1234567890", email: "ana@gmail.com", name: "Ana Souza" });
    // O emissor também pode vir sem https://.
    await verifyGoogleIdToken(await sign({ ...valid, iss: "accounts.google.com" }), { clientId: CLIENT_ID, keys });
  });

  it("recusa token de outro app, de outro emissor, expirado, mal assinado ou sem email confirmado", async () => {
    const opts = { clientId: CLIENT_ID, keys };
    await expectCode(verifyGoogleIdToken(await sign({ ...valid, aud: "outro-app" }), opts), "google_invalid");
    await expectCode(verifyGoogleIdToken(await sign({ ...valid, iss: "https://evil.example" }), opts), "google_invalid");
    await expectCode(verifyGoogleIdToken(await sign(valid, { exp: "-1m" }), opts), "google_invalid");
    const forged = await new SignJWT(valid).setProtectedHeader({ alg: "RS256", kid: "k1" }).setExpirationTime("1h").sign(otherKey);
    await expectCode(verifyGoogleIdToken(forged, opts), "google_invalid");
    await expectCode(verifyGoogleIdToken("nao.e.jwt", opts), "google_invalid");
    await expectCode(verifyGoogleIdToken(undefined, opts), "google_invalid");
    await expectCode(verifyGoogleIdToken(await sign({ ...valid, email_verified: false }), opts), "google_unverified");
  });

  it("fica desligado sem GOOGLE_CLIENT_ID", async () => {
    await expectCode(verifyGoogleIdToken(await sign(valid), { clientId: null, keys }), "google_disabled");
  });
});

describe("contas com Google", () => {
  beforeEach(resetDb);
  const ana: GoogleIdentity = { sub: "g-ana", email: "Ana.Souza@gmail.com", name: "Ana Souza" };

  it("primeiro acesso sugere usuário e nome; depois de criar a conta, é login", async () => {
    const first = await googleLogin(db, ana);
    expect(first).toEqual({ status: "first_access", suggestion: { username: "ana.souza", displayName: "Ana Souza" } });

    const user = await signUpWithGoogle(db, ana, { username: "ana.souza", displayName: "Ana" });
    expect(user).toMatchObject({ username: "ana.souza", status: "approved", passwordHash: null, googleSub: "g-ana" });
    const again = await googleLogin(db, ana);
    expect(again.status === "logged_in" && again.user.id).toBe(user.id);
    // Criar de novo com a mesma conta Google (dois cliques) só entra.
    expect((await signUpWithGoogle(db, ana, { username: "outro", displayName: "Ana" })).id).toBe(user.id);
  });

  it("usuário ocupado ou inválido é recusado no primeiro acesso", async () => {
    await signUp(db, { username: "ana.souza", displayName: "Ana", password: "segredo123" });
    expect((await googleLogin(db, ana)).status === "first_access" && (await suggestUsername(db, ana.email))).toBe("ana.souza2");
    await expectCode(signUpWithGoogle(db, ana, { username: "ANA.SOUZA", displayName: "Ana" }), "username_taken");
    await expectCode(signUpWithGoogle(db, ana, { username: "admin", displayName: "Ana" }), "username_taken");
    await expect(signUpWithGoogle(db, ana, { username: "a", displayName: "Ana" })).rejects.toThrow(/Usuário/);
  });

  it("sugestão limpa acentos e símbolos e completa nomes curtos", async () => {
    expect(await suggestUsername(db, "joão+bar@x.com")).toBe("joaobar");
    expect(await suggestUsername(db, "jo@x.com")).toBe("jouser");
  });

  it("conta só com Google não entra por senha nem troca senha", async () => {
    const user = await signUpWithGoogle(db, ana, { username: "ana", displayName: "Ana" });
    await expectCode(authenticate(db, "ana", ""), "invalid_credentials");
    await expectCode(changePassword(db, user.id, { current: "", next: "novasenha1" }), "no_password");
    expect(await getAccount(db, user.id)).toMatchObject({ hasGoogle: true, hasPassword: false, googleEmail: "Ana.Souza@gmail.com" });
  });

  it("conta desativada não entra pelo Google", async () => {
    const user = await signUpWithGoogle(db, ana, { username: "ana", displayName: "Ana" });
    await changeMemberStatus(db, user.id, "disable");
    await expectCode(googleLogin(db, ana), "account_disabled");
  });

  it("ligar o Google numa conta com senha: entra pelos dois caminhos; uma conta Google liga a uma conta só", async () => {
    const { id } = await signUp(db, { username: "ana", displayName: "Ana", password: "segredo123" });
    const { id: bia } = await signUp(db, { username: "bia", displayName: "Bia", password: "segredo123" });
    await linkGoogle(db, id, ana);
    await linkGoogle(db, id, ana); // repetir não faz nada
    const login = await googleLogin(db, ana);
    expect(login.status === "logged_in" && login.user.id).toBe(id);
    expect((await authenticate(db, "ana", "segredo123")).id).toBe(id);
    expect(await getAccount(db, id)).toMatchObject({ hasGoogle: true, hasPassword: true });

    await expectCode(linkGoogle(db, bia, ana), "google_in_use");
    await expectCode(linkGoogle(db, id, { ...ana, sub: "g-outra" }), "google_already_linked");
  });

  it("apagar a conta libera a conta Google para um cadastro novo", async () => {
    const user = await signUpWithGoogle(db, ana, { username: "ana", displayName: "Ana" });
    await changeMemberStatus(db, user.id, "disable");
    await deleteMember(db, user.id);
    const [row] = await db.select().from(users).where(eq(users.id, user.id));
    expect(row).toMatchObject({ googleSub: null, googleEmail: null, status: "deleted" });
    expect((await googleLogin(db, ana)).status).toBe("first_access");
  });

  it("o banco exige um jeito de entrar", async () => {
    await expect(
      db.insert(users).values({ username: "semlogin", displayName: "X", avatarColor: "#1d4ed8" }),
    ).rejects.toThrow();
  });
});
