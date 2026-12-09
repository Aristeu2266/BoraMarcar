import { z } from "zod";
import { isValidDate, isValidTime } from "@/lib/time";

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_.]{3,24}$/, "Usuário: de 3 a 24 caracteres, só letras sem acento, números, ponto e _.");

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, "Diga como quer ser chamado.")
  .max(40, "Nome muito longo (máximo 40 caracteres).");

export const passwordSchema = z
  .string()
  .min(8, "A senha precisa de pelo menos 8 caracteres.")
  .max(128, "Senha muito longa.");

export const dateSchema = z.string().refine(isValidDate, "Data inválida.");
export const timeSchema = z.string().refine(isValidTime, "Horário inválido.");

export const eventTitleSchema = z.string().trim().min(1, "Dê um nome ao rolê.").max(80, "Nome muito longo (máximo 80).");
export const eventDescriptionSchema = z.string().trim().max(2000, "Descrição muito longa (máximo 2000).");
export const placeSchema = z.string().trim().min(1, "Diga onde é.").max(200, "Local muito longo (máximo 200).");
export const commentSchema = z.string().trim().min(1, "Escreva alguma coisa.").max(1000, "Mensagem muito longa (máximo 1000).");

export function parseOrFail<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new ValidationError(result.error.issues[0]?.message ?? "Dados inválidos.");
  }
  return result.data;
}

export class ValidationError extends Error {
  readonly code = "invalid";
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

export const groupNameSchema = z.string().trim().min(1, "Dê um nome ao grupo.").max(50, "Nome muito longo (máximo 50).");
export const groupDescriptionSchema = z.string().trim().max(300, "Descrição muito longa (máximo 300).");
