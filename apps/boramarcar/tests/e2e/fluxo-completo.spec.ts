import { expect, test, type Browser, type Page } from "@playwright/test";
import postgres from "postgres";
import sharp from "sharp";

/*
 * Fluxo principal de ponta a ponta, como os amigos vão usar:
 * cadastro (sem aprovação) → grupo → calendário → rolê → presença →
 * amizade e convite pelo sino → proposta de horário com votação → sino → chat. O login errado não apaga os campos.
 */

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? "adminlocal123";
const suffix = Date.now().toString(36).slice(-5);
const ana = { username: `ana_${suffix}`, name: `Ana ${suffix}`, password: "senhadaana1" };
const bia = { username: `bia_${suffix}`, name: `Bia ${suffix}`, password: "senhadabia1" };

async function newPage(browser: Browser) {
  const context = await browser.newContext();
  return context.newPage();
}

async function signUp(page: Page, user: typeof ana) {
  await page.goto("cadastro");
  await page.getByLabel("Como te chamam").fill(user.name);
  await page.getByLabel("Usuário").fill(user.username);
  await page.getByLabel("Senha", { exact: true }).fill(user.password);
  await page.getByLabel("Repita a senha").fill(user.password);
  await page.getByRole("button", { name: "Criar conta" }).click();
  // A conta já nasce ativa: cai direto no calendário.
  await expect(page).toHaveURL(/boramarcar\/?$/);
}

async function login(page: Page, username: string, password: string) {
  await page.goto("entrar");
  await page.getByLabel("Usuário").fill(username);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

/** Abre o sino e devolve o painel. */
async function openBell(page: Page) {
  await page.getByRole("button", { name: /^Notificações/ }).click();
  return page.getByRole("dialog", { name: "Notificações" });
}

/** Uma data daqui a 10 dias, no formato do input (YYYY-MM-DD). */
function futureDate() {
  const d = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
}

test("do cadastro ao rolê votado", async ({ browser }) => {
  const anaPage = await newPage(browser);
  const biaPage = await newPage(browser);
  const adminPage = await newPage(browser);

  await test.step("cadastro entra direto, sem aprovação", async () => {
    await signUp(anaPage, ana);
    await signUp(biaPage, bia);
  });

  await test.step("Ana cria um grupo e a Bia entra nele", async () => {
    // O e2e não tem como entrar no Google de verdade: dá um Google de mentira à Ana direto no banco.
    // A Bia também entra no grupo pelo banco, até existirem convites.
    const sql = postgres(process.env.DATABASE_URL ?? "postgres://rolezeiros:rolezeiros@localhost:5432/rolezeiros", { max: 1 });
    await sql`update users set google_sub = ${`e2e-${suffix}`}, google_email = ${`${ana.username}@example.com`} where username = ${ana.username}`;

    await anaPage.goto("");
    await expect(anaPage.getByRole("heading", { name: "Comece por um grupo" })).toBeVisible();
    await anaPage.getByRole("button", { name: "+ Novo grupo" }).click();
    const modal = anaPage.getByRole("dialog", { name: "Novo grupo" });
    await modal.getByLabel("Nome do grupo").fill(`Galera ${suffix}`);
    await modal.getByLabel("Descrição").fill("Grupo do teste");
    // Foto do grupo: um PNG retangular vira um quadrado WebP de 256 px.
    const png = await sharp({ create: { width: 640, height: 360, channels: 3, background: "#1d4ed8" } }).png().toBuffer();
    await modal.getByLabel("Foto do grupo").setInputFiles({ name: "galera.png", mimeType: "image/png", buffer: png });
    await expect(modal.getByAltText("Prévia da foto do grupo")).toBeVisible();
    await modal.getByRole("button", { name: "Criar grupo" }).click();
    await expect(anaPage.getByRole("heading", { name: `Galera ${suffix}` })).toBeVisible();
    const photo = anaPage.locator('main img[src*="/boramarcar/arquivos/"]').first();
    await expect(photo).toBeVisible();
    const res = await anaPage.request.get((await photo.getAttribute("src"))!);
    expect(res.headers()["content-type"]).toBe("image/webp");
    expect(res.headers()["cache-control"]).toContain("immutable");
    const meta = await sharp(await res.body()).metadata();
    expect([meta.width, meta.height]).toEqual([256, 256]);
    await expect(anaPage.getByText("você é o dono")).toBeVisible();

    await sql.end();

    // Ana abre "Convidar", muda a configuração do link e copia o novo.
    await anaPage.getByRole("button", { name: "Convidar" }).click();
    const invite = anaPage.getByRole("dialog", { name: `Convidar amigos para Galera ${suffix}` });
    const linkInput = invite.getByLabel("Ou envie um link de convite");
    await expect(linkInput).toHaveValue(/\/boramarcar\/convite\/[A-Za-z0-9]{8}$/);
    await expect(invite.getByText("Seu link de convite expira em 7 dias.")).toBeVisible();
    const firstLink = await linkInput.inputValue();
    await invite.getByRole("button", { name: "Editar link de convite." }).click();
    await invite.getByLabel("Expira após").selectOption({ label: "1 dia" });
    await invite.getByLabel("Número máximo de usos").selectOption({ label: "10 usos" });
    await invite.getByRole("button", { name: "Gerar um novo link" }).click();
    await expect(invite.getByText("Seu link de convite expira em 1 dia e vale para 10 usos.")).toBeVisible();
    const inviteLink = await linkInput.inputValue();
    expect(inviteLink).not.toBe(firstLink);
    await invite.getByRole("button", { name: "Fechar" }).click();

    // A Bia abre o link sem estar logada: entra na conta e o modal aparece sem abrir o link de novo.
    const guest = await newPage(browser);
    await guest.goto(inviteLink);
    await expect(guest).toHaveURL(/\/entrar$/);
    await expect(guest.getByText(`Você foi convidado para o grupo Galera ${suffix}`)).toBeVisible();
    await login(guest, bia.username, bia.password);
    const join = guest.getByRole("dialog", { name: "Entrar no grupo?" });
    await expect(join.getByText(`Galera ${suffix}`)).toBeVisible();
    await join.getByRole("button", { name: "Entrar no grupo" }).click();
    await expect(guest.getByRole("heading", { name: `Galera ${suffix}` })).toBeVisible();
    await guest.context().close();

    await anaPage.reload();
    await expect(anaPage.getByRole("region", { name: "Membros" }).getByRole("listitem").filter({ hasText: bia.name })).toBeVisible();

    // Nas configurações, o convite mostra 1 de 10 usos.
    await anaPage.getByRole("link", { name: "Configurações do grupo" }).click();
    await anaPage.getByRole("tab", { name: "Convites" }).click();
    await expect(anaPage.getByRole("listitem").filter({ hasText: inviteLink.slice(-8) })).toContainText("1/10 usos");
  });

  await test.step("Bia adiciona a Ana como amiga; a Ana aceita no sino e convida a Bia de novo pelo app", async () => {
    await biaPage.goto("amigos");
    await biaPage.getByLabel("Buscar pelo nome de usuário").fill(ana.username);
    await biaPage.getByRole("listitem").filter({ hasText: ana.name }).getByRole("button", { name: "Adicionar amigo" }).click();
    await expect(biaPage.getByRole("listitem").filter({ hasText: ana.name }).getByText("Pedido enviado")).toBeVisible();

    // O número do sino da Ana sobe sem recarregar.
    await expect(anaPage.getByRole("button", { name: "Notificações: 1 não lida" })).toBeVisible();
    const bell = await openBell(anaPage);
    const request = bell.getByRole("listitem").filter({ hasText: `${bia.name} quer ser seu amigo.` });
    await request.getByRole("button", { name: "Aceitar" }).click();
    await expect(request).toContainText("Você aceitou");
    await bell.getByRole("button", { name: "Fechar" }).click();
    await expect(anaPage.getByRole("button", { name: "Notificações", exact: true })).toBeVisible();

    // A Bia sai do grupo e a Ana a chama de volta pelo "Convidar", onde ela aparece como amiga.
    const sql = postgres(process.env.DATABASE_URL ?? "postgres://rolezeiros:rolezeiros@localhost:5432/rolezeiros", { max: 1 });
    await sql`delete from group_members where user_id = (select id from users where username = ${bia.username})`;
    await sql.end();
    await anaPage.goto("");
    await anaPage.locator("summary", { hasText: "Meus grupos" }).click();
    await anaPage.getByRole("link", { name: `Galera ${suffix}` }).first().click();
    await anaPage.getByRole("button", { name: "Convidar" }).click();
    const invite = anaPage.getByRole("dialog", { name: `Convidar amigos para Galera ${suffix}` });
    const row = invite.getByRole("list", { name: "Pessoas para convidar" }).getByRole("listitem").filter({ hasText: bia.name });
    await row.getByRole("button", { name: "Convidar" }).click();
    await expect(row.getByRole("button", { name: "Convidado" })).toBeDisabled();
    await invite.getByRole("button", { name: "Fechar" }).click();

    await biaPage.goto("");
    const biaBell = await openBell(biaPage);
    const groupInvite = biaBell.getByRole("listitem").filter({ hasText: `${ana.name} te convidou para o grupo Galera ${suffix}.` });
    await groupInvite.getByRole("button", { name: "Aceitar" }).click();
    await expect(biaPage.getByRole("heading", { name: `Galera ${suffix}` })).toBeVisible();

    // A lupa do card de membros filtra enquanto digita.
    const members = biaPage.getByRole("list", { name: "Membros do grupo" });
    await biaPage.getByRole("button", { name: "Buscar membro" }).click();
    await biaPage.getByRole("searchbox", { name: "Buscar membro" }).fill(ana.name.slice(0, 2));
    await expect(members.getByRole("listitem").first()).toContainText(ana.name);
    await biaPage.getByRole("searchbox", { name: "Buscar membro" }).fill("zzzz");
    await expect(biaPage.getByText("Ninguém com esse nome no grupo.")).toBeVisible();
    await biaPage.getByRole("button", { name: "Fechar a busca de membros" }).click();
    await expect(members.getByRole("listitem")).toHaveCount(2);
  });

  await test.step("login errado mostra o erro sem apagar os campos", async () => {
    await login(adminPage, "admin", "senha-errada");
    await expect(adminPage.getByRole("alert")).toBeVisible();
    await expect(adminPage.getByLabel("Usuário")).toHaveValue("admin");
    await expect(adminPage.getByLabel("Senha")).toHaveValue("senha-errada");
    await login(adminPage, "admin", ADMIN_PASSWORD);
    await expect(adminPage).toHaveURL(/admin/);
  });

  await test.step("Ana marca que está livre e cria um rolê", async () => {
    await anaPage.goto("");

    // Marca hoje como livre pelo modal do dia e segue para "Marcar rolê" num dia futuro.
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    await anaPage.locator(`[data-day="${today}"]`).click();
    const modal = anaPage.getByRole("dialog");
    await modal.getByRole("button", { name: "Estou livre" }).click();
    await modal.getByRole("radio", { name: "A partir das" }).click();
    await modal.getByLabel("Horário a partir do qual está livre").fill("23:30");
    // Com o único grupo ligado, "Visível para" começa em "Todos".
    await expect(modal.getByRole("checkbox", { name: "Todos" })).toHaveAttribute("aria-checked", "true");
    await modal.getByRole("button", { name: "Confirmar" }).click();
    await expect(modal.getByRole("listitem").filter({ hasText: "(você)" })).toContainText("a partir das 23h30");
    await expect(modal.getByRole("button", { name: "Mudar horário" })).toBeVisible();
    // Sua linha fica no topo da lista, com o "Desmarcar" à direita (sem entrar em "Mudar horário").
    await expect(modal.getByRole("listitem").first()).toContainText("(você)");
    await expect(modal.getByRole("listitem").filter({ hasText: "(você)" }).getByRole("button", { name: "Desmarcar" })).toBeVisible();
    await modal.getByRole("button", { name: "Fechar" }).click();

    const date = futureDate();
    await anaPage.goto(`roles/novo?data=${date}`);
    await anaPage.getByLabel("Nome do rolê").fill(`Churras ${suffix}`);
    await anaPage.getByLabel("Chegada").fill("18:00");
    await anaPage.getByLabel("Local").fill("Casa da Ana");
    // Só um grupo: já vem escolhido.
    await expect(anaPage.getByLabel("Grupo")).toHaveValue(/.+/);
    await anaPage.getByRole("button", { name: "Criar rolê" }).click();
    await expect(anaPage.getByRole("heading", { name: `Churras ${suffix}` })).toBeVisible();
    await expect(anaPage.getByRole("link", { name: `Galera ${suffix}` })).toBeVisible();
    await expect(anaPage.getByLabel("criador")).toBeVisible();
  });

  const eventUrl = anaPage.url();

  await test.step("tema abre escuro e muda no perfil", async () => {
    await expect(anaPage.locator("html")).toHaveAttribute("data-theme", "dark");
    await anaPage.goto("perfil");
    await anaPage.getByRole("radio", { name: /Claro/ }).click();
    await expect(anaPage.locator("html")).toHaveAttribute("data-theme", "light");
    await anaPage.goto(eventUrl);
    await expect(anaPage.locator("html")).toHaveAttribute("data-theme", "light");
  });

  await test.step("Bia desliga o grupo no calendário e a Ana some do dia", async () => {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    await biaPage.goto("");
    const day = biaPage.locator(`[data-day="${today}"]`);
    await day.click();
    await expect(biaPage.getByRole("dialog").getByRole("listitem").filter({ hasText: ana.name })).toBeVisible();
    await biaPage.getByRole("dialog").getByRole("button", { name: "Fechar" }).click();

    // No celular, "Meus grupos" fica recolhido acima do calendário.
    await biaPage.locator("summary", { hasText: "Meus grupos" }).click();
    const toggle = biaPage.getByRole("checkbox", { name: `Mostrar Galera ${suffix} no calendário` });
    await toggle.uncheck();
    await expect(day).toHaveAttribute("aria-label", /: 0 livre/);
    // A escolha fica no banco: a API devolve o grupo desligado e o calendário sem a Ana.
    const groups = await biaPage.evaluate(() => fetch("/boramarcar/api/v1/grupos").then((r) => r.json()));
    expect(groups.grupos[0].visivelNoCalendario).toBe(false);
    const calendar = await biaPage.evaluate((d) => fetch(`/boramarcar/api/v1/calendario?de=${d}&ate=${d}`).then((r) => r.json()), today);
    expect(calendar.dias).toEqual([]);

    await toggle.check();
    await expect(day).toHaveAttribute("aria-label", /: 1 livre/);
  });

  await test.step("Bia vê o rolê na home, entra e propõe outro horário", async () => {
    await biaPage.goto("");
    await biaPage.getByRole("link", { name: new RegExp(`Churras ${suffix}`) }).first().click();
    await biaPage.getByRole("button", { name: /Eu vou/ }).click();
    await expect(biaPage.getByText("2 confirmados")).toBeVisible();
    // Tempo real: a Ana, parada na tela do rolê, vê a Bia entrar sem recarregar.
    await expect(anaPage.getByText("2 confirmados")).toBeVisible();

    await biaPage.getByRole("button", { name: /Chegada às 18h/ }).click();
    await biaPage.getByLabel("Novo horário de chegada").fill("20:00");
    await biaPage.getByRole("button", { name: "Propor" }).click();
    await expect(biaPage.getByText("Chegar às 20h")).toBeVisible();
    // Quem propõe já entra votando a favor.
    await expect(biaPage.getByRole("button", { name: /A favor/ })).toHaveAttribute("aria-pressed", "true");
    await expect(biaPage.getByText("Precisa de 2 de 2 para decidir.")).toBeVisible();
  });

  await test.step("Ana recebe a notificação na hora, vota a favor e o horário muda", async () => {
    // Sem recarregar: o sino conta a proposta e ela aparece na tela do rolê.
    await expect(anaPage.getByRole("button", { name: /Notificações: \d+ não lidas?/ })).toBeVisible();
    const bell = await openBell(anaPage);
    await expect(bell.getByText(/propôs mudar o horário para 20h/)).toBeVisible();
    await bell.getByRole("button", { name: "Fechar" }).click();
    await expect(anaPage.getByText("Chegar às 20h")).toBeVisible();
    await anaPage.getByRole("button", { name: /A favor/ }).click();
    await expect(anaPage.getByText("Chegada às 20h")).toBeVisible();
    await expect(biaPage.getByText("Chegada às 20h")).toBeVisible(); // a Bia vê a mudança sem recarregar
  });

  await test.step("chat entre as duas", async () => {
    // A notificação de "mudança aprovada" chega na hora para a Ana também.
    await expect(anaPage.getByRole("button", { name: /Notificações: \d+ não lidas?/ })).toBeVisible();
    await anaPage.getByLabel("Mensagem").fill("Fechado, 20h então!");
    await anaPage.getByRole("button", { name: "Enviar" }).click();
    // Chega na hora para a Bia, que está com a tela aberta (a consulta de garantia é de 30 s).
    await expect(biaPage.getByText("Fechado, 20h então!")).toBeVisible({ timeout: 5_000 });
  });

  await test.step("criador sai e a coroa passa para a Bia", async () => {
    await anaPage.getByRole("button", { name: "Desmarcar presença" }).click();
    await expect(anaPage.getByText("1 confirmado")).toBeVisible();
    const bell = await openBell(biaPage);
    await expect(bell.getByText(/Agora você é quem manda/)).toBeVisible();
    await bell.getByRole("button", { name: "Fechar" }).click();
  });

  await test.step("Ana sai do grupo e escolhe a Bia para ficar com ele", async () => {
    const sql = postgres(process.env.DATABASE_URL ?? "postgres://rolezeiros:rolezeiros@localhost:5432/rolezeiros", { max: 1 });
    await sql`update users set google_sub = ${`e2e-bia-${suffix}`} where username = ${bia.username}`;
    await sql.end();
    await anaPage.goto("");
    await anaPage.locator("summary", { hasText: "Meus grupos" }).click();
    await anaPage.getByRole("link", { name: `Galera ${suffix}` }).first().click();
    await anaPage.getByRole("link", { name: "Configurações do grupo" }).click();
    await anaPage.getByRole("tab", { name: "Membros" }).click();
    await anaPage.getByRole("button", { name: "Sair do grupo" }).click();
    await anaPage.getByRole("radio", { name: new RegExp(bia.name) }).check();
    await anaPage.getByRole("button", { name: "Passar o grupo e sair" }).click();
    await expect(anaPage.getByRole("heading", { name: "Comece por um grupo" })).toBeVisible();

    const bell = await openBell(biaPage);
    await expect(bell.getByText(`${ana.name} saiu do grupo Galera ${suffix} e agora você é o dono. 👑`)).toBeVisible();
    await bell.getByRole("button", { name: "Fechar" }).click();
  });

  await test.step("admin desativa e apaga a Ana; a mensagem dela vira Ex-membro", async () => {
    await adminPage.goto("admin");
    await adminPage.getByRole("searchbox", { name: "Buscar contas" }).fill(ana.username);
    await adminPage.getByRole("button", { name: "Buscar" }).click();
    await expect(adminPage.getByText("1 resultado")).toBeVisible();
    const row = () => adminPage.getByRole("listitem").filter({ hasText: `@${ana.username}` });
    await row().getByRole("button", { name: "Desativar" }).click();
    await expect(row()).toHaveCount(0);
    // Desativada, a conta passa para o filtro "Desativadas", com a mesma busca.
    await adminPage.getByRole("link", { name: "Desativadas" }).click();
    await row().getByRole("button", { name: "Apagar", exact: true }).click();
    await row().getByRole("button", { name: "Apagar de vez" }).click();
    await expect(row()).toHaveCount(0);

    await biaPage.reload();
    const message = biaPage.getByRole("region", { name: "Chat do rolê" }).locator("div.rounded-2xl").filter({ hasText: "Fechado, 20h então!" });
    await expect(message).toContainText("Ex-membro");
    await expect(message).not.toContainText(ana.name);
  });

  await test.step("admin apaga o grupo pela moderação e a Bia é avisada", async () => {
    await adminPage.getByRole("link", { name: "Grupos" }).click();
    await adminPage.getByRole("searchbox", { name: "Buscar grupos" }).fill(`Galera ${suffix}`);
    await adminPage.getByRole("button", { name: "Buscar" }).click();
    const row = adminPage.getByRole("listitem").filter({ hasText: `Galera ${suffix}` }).first();
    await expect(row).toContainText(`@${bia.username}`);
    await row.getByRole("button", { name: "Apagar grupo" }).click();
    await row.getByRole("button", { name: "Apagar o grupo" }).click();
    await expect(adminPage.getByText("Nada encontrado com essa busca.")).toBeVisible();
    await adminPage.getByRole("link", { name: "Apagados" }).click();
    await expect(adminPage.getByText(`Galera ${suffix}`)).toBeVisible();

    await biaPage.goto("");
    const bell = await openBell(biaPage);
    await expect(bell.getByText(`O grupo Galera ${suffix} foi apagado pela moderação do BoraMarcar.`)).toBeVisible();
  });
});

test("rotas do app exigem login", async ({ page }) => {
  await page.goto("roles/novo");
  await expect(page).toHaveURL(/entrar/);
  const res = await page.request.get("api/v1/notificacoes");
  expect(res.status()).toBe(401);
});

test("API v1: cadastro com token Bearer, perfil e proteção contra outra origem", async ({ request }) => {
  const user = { usuario: `api_${suffix}`, nome: "Pela API", senha: "senhadaapi1" };

  const created = await request.post("api/v1/auth/cadastro", { data: { ...user, sessao: "token" } });
  expect(created.status()).toBe(201);
  const body = await created.json();
  expect(body.usuario).toMatchObject({ usuario: user.usuario, nome: "Pela API", google: null, temSenha: true });
  expect(body.token).toBeTruthy();

  const auth = { Authorization: `Bearer ${body.token}` };
  const me = await request.get("api/v1/eu", { headers: auth });
  expect((await me.json()).usuario.usuario).toBe(user.usuario);

  const patched = await request.patch("api/v1/eu", { headers: auth, data: { nome: "Novo Nome" } });
  expect((await patched.json()).usuario.nome).toBe("Novo Nome");

  // Grupos: conta sem Google não cria; a lista começa vazia.
  expect(await (await request.get("api/v1/grupos", { headers: auth })).json()).toEqual({ grupos: [] });
  const group = await request.post("api/v1/grupos", { headers: auth, data: { nome: "Do app" } });
  expect(group.status()).toBe(403);
  expect(await group.json()).toMatchObject({ erro: "google_required" });

  const repeated = await request.post("api/v1/auth/cadastro", { data: user });
  expect(repeated.status()).toBe(409);
  expect(await repeated.json()).toMatchObject({ erro: "username_taken" });

  const wrong = await request.post("api/v1/auth/login", { data: { usuario: user.usuario, senha: "errada123" } });
  expect(wrong.status()).toBe(401);
  expect((await wrong.json()).mensagem).toBe("Usuário ou senha incorretos.");

  // Com cookie, um pedido vindo de outro site é recusado (CSRF).
  const crossSite = await request.post("api/v1/auth/sair", { headers: { Origin: "https://evil.example" } });
  expect(crossSite.status()).toBe(403);

  expect((await request.post("api/v1/auth/sair", { headers: auth })).status()).toBe(204);
  expect((await request.get("api/v1/eu", { headers: auth })).status()).toBe(401);
});

test("política de privacidade abre sem login e tem link nas telas de entrada", async ({ page }) => {
  await page.goto("entrar");
  await page.getByRole("link", { name: "Política de privacidade" }).click();
  await expect(page).toHaveURL(/privacidade/);
  await expect(page.getByRole("heading", { name: "Política de privacidade" })).toBeVisible();
});

test("API v1: rolê com propostas, votos e chat", async ({ request }) => {
  const signUpApi = async (usuario: string, nome: string) => {
    const res = await request.post("api/v1/auth/cadastro", { data: { usuario, nome, senha: "senhadaapi1", sessao: "token" } });
    expect(res.status()).toBe(201);
    return { Authorization: `Bearer ${(await res.json()).token}` };
  };
  const ana = await signUpApi(`apiana_${suffix}`, "Ana API");
  const bia = await signUpApi(`apibia_${suffix}`, "Bia API");
  const sql = postgres(process.env.DATABASE_URL ?? "postgres://rolezeiros:rolezeiros@localhost:5432/rolezeiros", { max: 1 });
  await sql`update users set google_sub = ${`e2e-apiana-${suffix}`} where username = ${`apiana_${suffix}`}`;
  await sql.end();

  const group = (await (await request.post("api/v1/grupos", { headers: ana, data: { nome: `Pela API ${suffix}` } })).json()).grupo;
  const link = (await (await request.post(`api/v1/grupos/${group.id}/links`, { headers: ana })).json()).link;
  expect((await request.post(`api/v1/convites/${link.codigo}/entrar`, { headers: bia })).status()).toBe(201);

  const created = await request.post("api/v1/roles", {
    headers: ana,
    data: { grupoId: group.id, nome: "Bar", descricao: "", data: futureDate(), horario: "19:00", local: "Bar do Zé" },
  });
  expect(created.status()).toBe(201);
  const roleId = (await created.json()).role.id;
  const role = async (headers = ana) => (await (await request.get(`api/v1/roles/${roleId}`, { headers })).json()).role;

  // Sozinha, a Ana muda direto; com a Bia presente, precisa de proposta.
  const patched = await request.patch(`api/v1/roles/${roleId}`, { headers: ana, data: { nome: "Bar novo", horario: "19:30" } });
  expect((await patched.json()).role).toMatchObject({ nome: "Bar novo", horario: "19:30" });
  expect((await request.put(`api/v1/roles/${roleId}/presenca`, { headers: bia })).status()).toBe(204);
  const blocked = await request.patch(`api/v1/roles/${roleId}`, { headers: ana, data: { local: "Outro" } });
  expect(await blocked.json()).toMatchObject({ erro: "needs_vote" });
  expect(blocked.status()).toBe(409);

  // Horário: a Bia propõe (já vota a favor), a Ana vota e a maioria decide.
  const proposal = await request.post(`api/v1/roles/${roleId}/propostas`, { headers: bia, data: { campo: "horario", valor: "21:00" } });
  expect(proposal.status()).toBe(201);
  const { proposta } = await proposal.json();
  expect(proposta).toMatchObject({ campo: "horario", valor: "21:00", situacao: "aberta", meuVoto: "a_favor" });
  expect((await role()).propostasAbertas).toHaveLength(1);
  expect((await request.put(`api/v1/propostas/${proposta.id}/voto`, { headers: ana, data: { voto: "a_favor" } })).status()).toBe(204);
  expect(await role()).toMatchObject({ horario: "21:00", propostasAbertas: [] });

  // Local: a Bia propõe, apoio não vale para horário, e a criadora decide.
  const place = (await (await request.post(`api/v1/roles/${roleId}/propostas`, { headers: bia, data: { campo: "local", valor: "Praia" } })).json()).proposta;
  expect(await (await request.put(`api/v1/propostas/${proposta.id}/apoio`, { headers: bia })).json()).toMatchObject({ erro: "wrong_field" });
  const notCreator = await request.post(`api/v1/propostas/${place.id}/aceitar`, { headers: bia });
  expect(notCreator.status()).toBe(403);
  expect((await request.post(`api/v1/propostas/${place.id}/aceitar`, { headers: ana })).status()).toBe(204);
  expect((await role(bia)).local).toBe("Praia");

  // Chat.
  const sent = await request.post(`api/v1/roles/${roleId}/mensagens`, { headers: ana, data: { texto: "Fechado!" } });
  expect(sent.status()).toBe(201);
  const { mensagem } = await sent.json();
  expect(mensagem).toMatchObject({ texto: "Fechado!", autor: { nome: "Ana API" } });
  expect((await (await request.get(`api/v1/roles/${roleId}/mensagens`, { headers: bia })).json()).mensagens.map((m: { texto: string }) => m.texto)).toEqual([
    "Fechado!",
  ]);
  expect((await (await request.get(`api/v1/roles/${roleId}/mensagens?depois=${mensagem.id}`, { headers: bia })).json()).mensagens).toEqual([]);
  const empty = await request.post(`api/v1/roles/${roleId}/mensagens`, { headers: bia, data: { texto: "   " } });
  expect(empty.status()).toBe(422);
});
