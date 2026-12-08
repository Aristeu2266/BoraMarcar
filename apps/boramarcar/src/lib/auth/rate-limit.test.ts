import { describe, expect, it } from "vitest";
import { RateLimiter } from "./rate-limit";

describe("RateLimiter", () => {
  it("bloqueia depois do limite e libera quando a janela passa", () => {
    const limiter = new RateLimiter(2, 1000);
    limiter.hit("a", 0);
    expect(limiter.retryAfter("a", 10)).toBe(0);
    limiter.hit("a", 100);
    expect(limiter.retryAfter("a", 200)).toBe(800);
    expect(limiter.retryAfter("a", 1001)).toBe(0);
    expect(limiter.retryAfter("b", 200)).toBe(0);
  });
  it("reset limpa a chave", () => {
    const limiter = new RateLimiter(1, 1000);
    limiter.hit("a", 0);
    limiter.reset("a");
    expect(limiter.retryAfter("a", 1)).toBe(0);
  });
});
