import "server-only";
import { DomainError } from "@/domain/errors";
import { ValidationError } from "@/domain/validation";

export type ActionState = { error?: string; code?: string; ok?: boolean; message?: string } | undefined;

/** Executa a regra e converte erros de negócio em mensagem para o formulário. */
export async function runAction(fn: () => Promise<ActionState | void>): Promise<ActionState> {
  try {
    return (await fn()) ?? { ok: true };
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message, code: error.code };
    if (error instanceof ValidationError) return { error: error.message, code: "invalid" };
    throw error; // redirect(), notFound() e erros inesperados seguem o fluxo do Next
  }
}

export function str(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}
