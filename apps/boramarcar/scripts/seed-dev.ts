/**
 * Dados de exemplo para desenvolvimento: 5 amigos aprovados (senha "rolezeiro"),
 * uma conta desativada, disponibilidades e dois rolês com votação aberta.
 * Uso: npm run db:seed
 */
import { eq } from "drizzle-orm";
import { createDb } from "../src/db";
import { users } from "../src/db/schema";
import { setAvailability } from "../src/domain/availability";
import { postComment } from "../src/domain/comments";
import { createEvent, joinEvent } from "../src/domain/events";
import { createProposal, supportProposal, voteOnTimeProposal } from "../src/domain/proposals";
import { hashPassword } from "../src/lib/auth/password";
import { addDays, localNow } from "../src/lib/time";

const db = createDb(process.env.DATABASE_URL ?? "postgres://rolezeiros:rolezeiros@localhost:5432/rolezeiros");

const FRIENDS = [
  ["ana", "Ana Paula", "#dc2626"],
  ["bruno", "Bruno Lima", "#1d4ed8"],
  ["carla", "Carla Dias", "#15803d"],
  ["davi", "Davi", "#6d28d9"],
  ["edu", "Eduardo Reis", "#ea580c"],
] as const;

async function main() {
  const [existing] = await db.select().from(users).where(eq(users.username, "ana"));
  if (existing) {
    console.log("Seed já aplicado.");
    process.exit(0);
  }
  const passwordHash = await hashPassword("rolezeiro");
  const people = [];
  for (const [username, displayName, avatarColor] of FRIENDS) {
    const [u] = await db.insert(users).values({ username, displayName, avatarColor, passwordHash, status: "approved" }).returning();
    people.push(u);
  }
  await db.insert(users).values({ username: "fabi", displayName: "Fabiana", avatarColor: "#a21caf", passwordHash, status: "disabled" });

  const today = localNow().date;
  for (let i = 1; i <= 20; i++) {
    for (const [j, p] of people.entries()) {
      if ((i + j) % 3 === 0) {
        await setAvailability(db, p.id, { day: addDays(today, i), availableFrom: (i + j) % 2 ? null : "19:00" });
      }
    }
  }

  const churras = await createEvent(db, people[0].id, {
    title: "Churrasco de fim de ano",
    description: "Cada um leva sua bebida. Carne por conta da vaquinha (R$ 40).",
    date: addDays(today, 6),
    arrivalTime: "13:00",
    place: "Casa da Ana",
  });
  for (const p of people.slice(1, 4)) await joinEvent(db, p.id, churras.id);
  const time = await createProposal(db, people[1].id, churras.id, { field: "time", value: "15:00" });
  await voteOnTimeProposal(db, people[1].id, time.id, "for");
  const place = await createProposal(db, people[2].id, churras.id, { field: "place", value: "Sítio do Bruno" });
  await supportProposal(db, people[2].id, place.id, true);
  await postComment(db, people[3].id, churras.id, "Bora! Levo o carvão 🔥");
  await postComment(db, people[0].id, churras.id, "Fechou, Davi!");

  const bar = await createEvent(db, people[4].id, {
    title: "Happy hour",
    description: "",
    date: addDays(today, 2),
    arrivalTime: "19:30",
    place: "Bar do Zé",
  });
  await joinEvent(db, people[0].id, bar.id);
  console.log("Seed aplicado: usuários ana, bruno, carla, davi, edu (senha: rolezeiro).");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
