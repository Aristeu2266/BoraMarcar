import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createApp, totals } from "./server.mjs";

async function start(t, dir = mkdtempSync(join(tmpdir(), "cerveja-"))) {
  const server = createApp(dir);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}/cerveja`;
  return {
    dir,
    get: async (path = "", cookie = "") => (await fetch(base + path, { headers: { cookie } })).text(),
    post: (fields, cookie = "") =>
      fetch(base, { method: "POST", body: new URLSearchParams(fields), redirect: "manual", headers: { cookie } }),
  };
}

test("soma por pessoa, sem contar maiúsculas, acentos e espaços", () => {
  assert.deepEqual(
    totals([
      { name: "João", beers: 2 },
      { name: "Bia", beers: 4 },
      { name: " joao ", beers: 3 },
    ]),
    [{ name: "João", beers: 5 }, { name: "Bia", beers: 4 }],
  );
});

test("nome, quantidade, confirmação e total", async (t) => {
  const app = await start(t);
  assert.match(await app.get(), /Qual é o seu nome\?/);
  assert.match(await app.get("?nome=Ana"), /Ana, quantas cervejas\?/);
  const res = await app.post({ nome: "Ana", cervejas: "3" });
  assert.equal(res.status, 303);
  assert.equal(res.headers.get("location"), "/cerveja/pronto?cervejas=3");
  assert.match(await app.get("/total"), /<td>Ana<\/td><td>3<\/td>/);
});

test("recusa nome vazio e quantidade inválida", async (t) => {
  const app = await start(t);
  assert.match(await app.get("?nome=%20"), /Escreva um nome/);
  assert.equal((await app.post({ nome: " ", cervejas: "1" })).status, 400);
  for (const cervejas of ["", "0", "-1", "1.5", "31", "abc"]) {
    assert.equal((await app.post({ nome: "Ana", cervejas })).status, 400, cervejas);
  }
  assert.match(await app.get("/total"), /Ninguém registrou/);
});

test("toque duplo no Confirmar conta uma vez só", async (t) => {
  const app = await start(t);
  const form = { nome: "Ana", cervejas: "2", id: crypto.randomUUID() };
  await Promise.all([app.post(form), app.post(form)]);
  assert.match(await app.get("/total"), /2 cervejas no total/);
});

test("os registros sobrevivem a reinício, mesmo com a última linha cortada", async (t) => {
  const first = await start(t);
  await first.post({ nome: "Ana", cervejas: "2" });
  appendFileSync(join(first.dir, "registros.jsonl"), '{"id":"x"');
  const second = await start(t, first.dir);
  await second.post({ nome: "Ana", cervejas: "1" });
  const third = await start(t, first.dir);
  assert.match(await third.get("/total"), /3 cervejas no total/);
});

test("nome com HTML aparece como texto", async (t) => {
  const app = await start(t);
  await app.post({ nome: "<b>Ana</b>", cervejas: "1" });
  assert.doesNotMatch(await app.get("/total"), /<b>/);
});

test("guarda o nome no celular e cumprimenta na próxima vez", async (t) => {
  const app = await start(t);
  const res = await app.post({ nome: "João", cervejas: "1" });
  const cookie = res.headers.get("set-cookie").split(";")[0];
  assert.match(await app.get("", cookie), /Olá, João! Quantas cervejas dessa vez\?/);
  assert.match(await app.get("?trocar=1", cookie), /Anotar para quem\?/);
});

test("anotar para outra pessoa só troca o nome guardado se a caixa for marcada", async (t) => {
  const app = await start(t);
  const cookie = "cerveja_nome=Ana";
  const other = await app.post({ nome: "Bia", cervejas: "1" }, cookie);
  assert.equal(other.headers.get("set-cookie"), null);
  assert.match(await app.get("?nome=Bia&lembrar=1", cookie), /name="lembrar" value="1"/);
  const change = await app.post({ nome: "Bia", cervejas: "1", lembrar: "1" }, cookie);
  assert.match(change.headers.get("set-cookie"), /^cerveja_nome=Bia;/);
});

test("nome guardado inválido é ignorado", async (t) => {
  const app = await start(t);
  for (const value of ["%E0%A4%A", "%20", "a".repeat(41)]) {
    assert.match(await app.get("", `cerveja_nome=${value}`), /Qual é o seu nome\?/);
  }
});
