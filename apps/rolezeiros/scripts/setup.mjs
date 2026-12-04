// Roda antes do servidor subir (local e produção):
// 1. aplica as migrações versionadas em ./drizzle;
// 2. cria o usuário admin com ADMIN_PASSWORD se ainda não existir.
// Em JavaScript puro para rodar no container sem TypeScript nem drizzle-kit.
import { hash } from "@node-rs/argon2";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("[setup] DATABASE_URL não definida");
  process.exit(1);
}

const sql = postgres(url, { max: 1, onnotice: () => {} });

async function waitForDatabase(attempts = 30) {
  for (let i = 1; i <= attempts; i++) {
    try {
      await sql`select 1`;
      return;
    } catch (error) {
      if (i === attempts) throw error;
      console.log(`[setup] esperando o Postgres (${i}/${attempts})…`);
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}

try {
  await waitForDatabase();
  await migrate(drizzle(sql), { migrationsFolder: new URL("../drizzle", import.meta.url).pathname });
  console.log("[setup] migrações aplicadas");

  const [admin] = await sql`select id from users where role = 'admin' limit 1`;
  if (admin) {
    console.log("[setup] admin já existe");
  } else {
    const password = process.env.ADMIN_PASSWORD ?? "";
    if (password.length < 8) {
      console.error("[setup] defina ADMIN_PASSWORD (mínimo 8 caracteres) para criar o admin");
      process.exit(1);
    }
    const passwordHash = await hash(password, { memoryCost: 19456, timeCost: 2, outputLen: 32, parallelism: 1 });
    await sql`
      insert into users (username, display_name, password_hash, avatar_color, status, role)
      values ('admin', 'Admin', ${passwordHash}, '#475569', 'approved', 'admin')`;
    console.log("[setup] admin criado (usuário: admin)");
  }
} finally {
  await sql.end();
}
