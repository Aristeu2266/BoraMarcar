import { hash, verify } from "@node-rs/argon2";

// Parâmetros mínimos recomendados pela OWASP para Argon2id (19 MiB, 2 iterações).
const OPTIONS = { memoryCost: 19456, timeCost: 2, outputLen: 32, parallelism: 1 };

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

/** Senha temporária legível (sem 0/O/1/l) para o admin passar a quem esqueceu a sua. */
export function generateTemporaryPassword(length = 10): string {
  const alphabet = "abcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}
