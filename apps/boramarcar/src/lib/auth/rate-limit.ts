/**
 * Limite de tentativas de login em memória (janela deslizante).
 * Basta para um único container com poucos usuários; se o app ganhar réplicas,
 * isso vai para o banco ou para um Redis (docs/adr/003).
 */
export class RateLimiter {
  private hits = new Map<string, number[]>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
  ) {}

  /** Quantos ms faltam até liberar a chave; 0 se ainda pode tentar. */
  retryAfter(key: string, now = Date.now()): number {
    const recent = this.prune(key, now);
    if (recent.length < this.max) return 0;
    return recent[0] + this.windowMs - now;
  }

  hit(key: string, now = Date.now()) {
    const recent = this.prune(key, now);
    recent.push(now);
    this.hits.set(key, recent);
  }

  reset(key: string) {
    this.hits.delete(key);
  }

  private prune(key: string, now: number): number[] {
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (recent.length === 0) this.hits.delete(key);
    else this.hits.set(key, recent);
    return recent;
  }
}

const globalForLimiter = globalThis as unknown as {
  loginLimiter?: RateLimiter;
  adminLimiter?: RateLimiter;
  signupLimiter?: RateLimiter;
  googleLimiter?: RateLimiter;
};

/** Membros: 10 erros em 15 minutos por usuário ou IP. */
export const loginLimiter = (globalForLimiter.loginLimiter ??= new RateLimiter(10, 15 * 60 * 1000));
/** Admin (senha compartilhada): 5 erros em 15 minutos. */
export const adminLimiter = (globalForLimiter.adminLimiter ??= new RateLimiter(5, 15 * 60 * 1000));
/** Cadastros: 5 contas novas por hora por IP (docs/adr/024). */
export const signupLimiter = (globalForLimiter.signupLimiter ??= new RateLimiter(5, 60 * 60 * 1000));
/** Login com Google: 30 chamadas em 15 minutos por IP. */
export const googleLimiter = (globalForLimiter.googleLimiter ??= new RateLimiter(30, 15 * 60 * 1000));
