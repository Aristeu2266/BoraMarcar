/**
 * Erro de regra de negócio. A mensagem já vem em português, pronta para a tela;
 * o código serve para testes e para a interface reagir (ex.: pedir confirmação).
 */
export class DomainError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "DomainError";
  }
}

export function fail(code: string, message: string): never {
  throw new DomainError(code, message);
}
