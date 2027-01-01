// Contador de cervejas: nome, quantidade, confirmar. HTML do servidor; o único script da página é o dos botões − e +.
import { createServer } from "node:http";
import { createHash, randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const BASE = "/cerveja";
const MAX_NAME = 40;
const MAX_BEERS = 30;
// A página é aberta: o teto impede que alguém encha o disco do servidor.
const MAX_RECORDS = 5000;
const MAX_BODY = 4096;
const NAME_COOKIE = "cerveja_nome";
const NAME_COOKIE_DAYS = 90;

export const cleanName = (value) =>
  (value ?? "").normalize("NFC").replace(/[\p{C}\s]+/gu, " ").trim();

/** Mesma pessoa: ignora maiúsculas, acentos e espaços ("João" = "joao "). */
export const nameKey = (name) =>
  cleanName(name).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const validName = (name) => /[\p{L}\p{N}]/u.test(name) && [...name].length <= MAX_NAME;

const parseBeers = (value) => {
  const beers = /^\d{1,3}$/.test(value ?? "") ? Number(value) : 0;
  return beers >= 1 && beers <= MAX_BEERS ? beers : null;
};

export function totals(records) {
  const people = new Map();
  for (const { name, beers } of records) {
    const key = nameKey(name);
    const person = people.get(key) ?? { name, beers: 0 };
    person.beers += beers;
    people.set(key, person);
  }
  return [...people.values()].sort((a, b) => b.beers - a.beers || a.name.localeCompare(b.name, "pt-BR"));
}

/** Nome guardado neste celular, ou null. */
function savedName(req) {
  const pair = (req.headers.cookie ?? "").split(/;\s*/).find((c) => c.startsWith(`${NAME_COOKIE}=`));
  if (!pair) return null;
  try {
    const name = cleanName(decodeURIComponent(pair.slice(NAME_COOKIE.length + 1)));
    return validName(name) ? name : null;
  } catch {
    return null;
  }
}

const nameCookie = (name) =>
  `${NAME_COOKIE}=${encodeURIComponent(name)}; Path=${BASE}; Max-Age=${NAME_COOKIE_DAYS * 86400}; HttpOnly; Secure; SameSite=Lax`;

function openStore(dir) {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "registros.jsonl");
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  const records = [];
  for (const line of text.split("\n")) {
    if (!line) continue;
    try {
      records.push(JSON.parse(line));
    } catch {
      console.error("linha ilegível ignorada em registros.jsonl");
    }
  }
  // Uma queda no meio da escrita deixa a última linha sem fim: fecha, para não estragar o próximo registro.
  if (text && !text.endsWith("\n")) appendFileSync(file, "\n");
  const ids = new Set(records.map((r) => r.id));
  return {
    records,
    add(record) {
      if (ids.has(record.id)) return; // toque duplo ou reenvio do mesmo formulário
      appendFileSync(file, JSON.stringify(record) + "\n", { flush: true });
      ids.add(record.id);
      records.push(record);
    },
  };
}

const STEPPER_SCRIPT = `
const input = document.getElementById("cervejas");
for (const button of document.querySelectorAll("[data-step]")) {
  button.addEventListener("click", () => {
    const next = (parseInt(input.value, 10) || 0) + Number(button.dataset.step);
    input.value = Math.min(Math.max(next, 1), ${MAX_BEERS});
  });
}`;
// O hash libera só este script na Content-Security-Policy; qualquer outro continua bloqueado.
const STEPPER_HASH = createHash("sha256").update(STEPPER_SCRIPT).digest("base64");

const esc = (value) =>
  String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const count = (n) => `${n} ${n === 1 ? "cerveja" : "cervejas"}`;

const page = (body) => `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Cerveja</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🍺</text></svg>">
<style>
* { box-sizing: border-box; }
body { margin: 0; min-height: 100dvh; display: grid; place-items: center; padding: 24px;
  background: #f5b82e; color: #2b1a05; font: 18px/1.4 system-ui, sans-serif; }
main { width: 100%; max-width: 420px; }
h1 { font-size: 34px; line-height: 1.15; margin: 0 0 24px; overflow-wrap: anywhere; }
h2 { font-size: 20px; margin: 36px 0 8px; }
label { display: block; }
input { width: 100%; padding: 14px 16px; font: inherit; font-size: 24px; color: inherit;
  background: #fffaf0; border: 2px solid #2b1a05; border-radius: 12px; }
button, .button { display: block; width: 100%; margin-top: 16px; padding: 16px; font: inherit;
  font-size: 20px; font-weight: 700; text-align: center; text-decoration: none; cursor: pointer;
  color: #fffaf0; background: #2b1a05; border: 0; border-radius: 12px; }
a { color: inherit; }
:focus-visible { outline: 3px solid #fffaf0; outline-offset: 2px; }
.stepper { display: flex; justify-content: center; gap: 12px; }
.stepper button { width: 72px; flex: none; margin: 0; padding: 0; font-size: 36px; line-height: 1;
  touch-action: manipulation; }
.stepper input { width: 104px; font-size: 32px; font-weight: 700; text-align: center;
  appearance: textfield; -moz-appearance: textfield; }
.stepper input::-webkit-inner-spin-button, .stepper input::-webkit-outer-spin-button {
  -webkit-appearance: none; margin: 0; }
.check { display: flex; align-items: center; gap: 12px; margin-top: 16px; }
.check input { width: 24px; height: 24px; flex: none; margin: 0; accent-color: #2b1a05; }
.back { display: block; margin-top: 20px; text-align: center; }
.error { font-weight: 700; margin: 0 0 16px; }
table { width: 100%; border-collapse: collapse; }
th, td { text-align: left; padding: 10px 0; border-bottom: 1px solid #2b1a0540; overflow-wrap: anywhere; }
th:last-child, td:last-child { text-align: right; padding-left: 16px; white-space: nowrap; }
.totals td { font-size: 22px; font-weight: 700; }
.log { font-size: 15px; }
</style>
</head>
<body><main>${body}</main></body>
</html>`;

const error = (message) => (message ? `<p class="error" role="alert">${esc(message)}</p>` : "");

/** "saved" é o nome já guardado no celular: outro nome só toma o lugar dele se a pessoa marcar a caixa. */
const nameStep = ({ name = "", message, saved }) => page(`
<form action="${BASE}" method="get">
<label for="nome"><h1>${saved ? "Anotar para quem?" : "Qual é o seu nome?"}</h1></label>
${error(message)}
<input id="nome" name="nome" value="${esc(name)}" maxlength="${MAX_NAME}" required autofocus autocomplete="${saved ? "off" : "name"}" autocapitalize="words">
${saved ? `<label class="check"><input type="checkbox" name="lembrar" value="1"> Usar este nome sempre neste celular</label>` : ""}
<button>Continuar</button>
</form>
${saved ? `<a class="back" href="${BASE}">Voltar para ${esc(saved)}</a>` : ""}`);

const beersStep = ({ name, message, id = randomUUID(), remember = false, greet = false }) => page(`
<form action="${BASE}" method="post">
<label for="cervejas"><h1>${greet ? `Olá, ${esc(name)}! Quantas cervejas dessa vez?` : `${esc(name)}, quantas cervejas?`}</h1></label>
${error(message)}
<input type="hidden" name="nome" value="${esc(name)}">
<input type="hidden" name="id" value="${esc(id)}">
${remember ? `<input type="hidden" name="lembrar" value="1">` : ""}
<div class="stepper">
<button type="button" data-step="-1" aria-label="Menos uma">−</button>
<input id="cervejas" name="cervejas" type="number" inputmode="numeric" value="1" min="1" max="${MAX_BEERS}" step="1" required autocomplete="off">
<button type="button" data-step="1" aria-label="Mais uma">+</button>
</div>
<button>Confirmar</button>
</form>
<a class="back" href="${BASE}?trocar=1">${greet ? "Anotar para outra pessoa" : "Trocar o nome"}</a>
<script>${STEPPER_SCRIPT}</script>`);

const doneStep = (beers) => page(`
<h1>Anotado: ${count(beers)}. Saúde! 🍻</h1>
<a class="button" href="${BASE}">Registrar mais</a>`);

const timeFormat = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
});

const totalPage = (records) => {
  if (!records.length) return page("<h1>Ninguém registrou cerveja ainda</h1>");
  const people = totals(records);
  const sum = people.reduce((acc, p) => acc + p.beers, 0);
  return page(`
<h1>${count(sum)} no total</h1>
<table class="totals"><tbody>
${people.map((p) => `<tr><td>${esc(p.name)}</td><td>${p.beers}</td></tr>`).join("\n")}
</tbody></table>
<h2>Registros</h2>
<table class="log"><tbody>
${records.toReversed().map((r) => `<tr><td>${timeFormat.format(new Date(r.at))}</td><td>${esc(r.name)}</td><td>${r.beers}</td></tr>`).join("\n")}
</tbody></table>`);
};

async function readForm(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) return null;
    chunks.push(chunk);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
}

export function createApp(dir) {
  const store = openStore(dir);

  async function handle(req, res) {
    const url = new URL(req.url, "http://localhost");
    const path = url.pathname.replace(/\/+$/, "");
    const html = (status, body) => {
      res.writeHead(status, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Content-Security-Policy":
          `default-src 'none'; script-src 'sha256-${STEPPER_HASH}'; style-src 'unsafe-inline'; img-src data:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
      });
      res.end(body);
    };
    const redirect = (location, headers = {}) => res.writeHead(303, { Location: location, ...headers }).end();
    const reading = req.method === "GET" || req.method === "HEAD";

    const saved = savedName(req);

    if (path === BASE && reading) {
      if (!url.searchParams.has("nome")) {
        const greet = saved && !url.searchParams.has("trocar");
        return html(200, greet ? beersStep({ name: saved, greet }) : nameStep({ saved }));
      }
      const name = cleanName(url.searchParams.get("nome"));
      if (!validName(name)) return html(400, nameStep({ name, message: "Escreva um nome para continuar.", saved }));
      return html(200, beersStep({ name, remember: url.searchParams.get("lembrar") === "1" }));
    }
    if (path === BASE && req.method === "POST") {
      const form = await readForm(req);
      if (!form) return html(413, nameStep({ message: "Não deu para ler. Tente de novo.", saved }));
      const name = cleanName(form.get("nome"));
      if (!validName(name)) return html(400, nameStep({ name, message: "Escreva um nome para continuar.", saved }));
      const id = /^[\w-]{36}$/.test(form.get("id") ?? "") ? form.get("id") : randomUUID();
      const remember = form.get("lembrar") === "1";
      const beers = parseBeers(form.get("cervejas"));
      if (!beers) return html(400, beersStep({ name, message: `Escreva um número de 1 a ${MAX_BEERS}.`, id, remember }));
      if (store.records.length >= MAX_RECORDS) {
        return html(503, beersStep({ name, message: "O contador está cheio. Avise quem te mandou o link.", id, remember }));
      }
      store.add({ id, name, beers, at: new Date().toISOString() });
      // Redireciona para recarregar a página não registrar de novo.
      // Anotar para outra pessoa não troca o nome guardado, a não ser que ela tenha marcado a caixa.
      const headers = !saved || remember ? { "Set-Cookie": nameCookie(name) } : {};
      return redirect(`${BASE}/pronto?cervejas=${beers}`, headers);
    }
    if (path === `${BASE}/pronto` && reading) {
      const beers = parseBeers(url.searchParams.get("cervejas"));
      return beers ? html(200, doneStep(beers)) : redirect(BASE);
    }
    if (path === `${BASE}/total` && reading) return html(200, totalPage(store.records));
    return redirect(BASE);
  }

  return createServer((req, res) => {
    handle(req, res).catch((err) => {
      console.error(err);
      if (!res.headersSent) res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Algo deu errado e nada foi registrado. Tente de novo.");
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = createApp(process.env.DATA_DIR ?? "dados");
  server.listen(Number(process.env.PORT ?? 3000), () => console.log("contador de cervejas no ar"));
  process.on("SIGTERM", () => server.close(() => process.exit(0)));
}
