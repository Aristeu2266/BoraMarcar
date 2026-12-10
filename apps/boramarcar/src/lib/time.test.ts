import { describe, expect, it } from "vitest";
import { addDays, formatTime, hasStarted, isValidDate, isValidTime, localNow, monthGrid, shiftMonth } from "./time";

describe("localNow", () => {
  it("converte UTC para o horário de São Paulo (UTC-3)", () => {
    expect(localNow(new Date("2026-12-05T02:30:00Z"))).toEqual({ date: "2026-12-04", time: "23:30" });
  });
});

describe("hasStarted", () => {
  const now = new Date("2026-12-04T22:00:00Z"); // 19:00 em SP
  it("dia anterior já começou", () => expect(hasStarted("2026-12-03", "23:00", now)).toBe(true));
  it("mesmo dia, horário passado", () => expect(hasStarted("2026-12-04", "18:59:00", now)).toBe(true));
  it("mesmo dia, exatamente agora conta como começado", () => expect(hasStarted("2026-12-04", "19:00", now)).toBe(true));
  it("mesmo dia, mais tarde ainda não começou", () => expect(hasStarted("2026-12-04", "19:01", now)).toBe(false));
  it("dia seguinte não começou", () => expect(hasStarted("2026-12-05", "00:00", now)).toBe(false));
});

describe("validações", () => {
  it("datas", () => {
    expect(isValidDate("2026-02-28")).toBe(true);
    expect(isValidDate("2026-02-29")).toBe(false);
    expect(isValidDate("2028-02-29")).toBe(true);
    expect(isValidDate("26-1-1")).toBe(false);
  });
  it("horários", () => {
    expect(isValidTime("00:00")).toBe(true);
    expect(isValidTime("23:59")).toBe(true);
    expect(isValidTime("24:00")).toBe(false);
    expect(isValidTime("9:00")).toBe(false);
  });
});

describe("calendário", () => {
  it("addDays atravessa meses e anos", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("monthGrid começa no domingo e cobre o mês inteiro", () => {
    const grid = monthGrid("2026-12"); // 1º de dezembro de 2026 é terça
    expect(grid[0][0]).toBe("2026-11-29");
    expect(grid[0][2]).toBe("2026-12-01");
    expect(grid.flat()).toContain("2026-12-31");
    expect(grid.every((w) => w.length === 7)).toBe(true);
  });
  it("shiftMonth", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  });
  it("formatTime", () => {
    expect(formatTime("19:00:00")).toBe("19h");
    expect(formatTime("08:30")).toBe("8h30");
  });
});

describe("tempo restante dos convites", () => {
  it("em palavras, na unidade mais próxima", async () => {
    const { formatRemaining } = await import("./time");
    expect(formatRemaining(7 * 86_400_000)).toBe("7 dias");
    // Relógio do aparelho um pouco atrás do servidor: continua 7 dias (antes virava 8).
    expect(formatRemaining(7 * 86_400_000 + 90_000)).toBe("7 dias");
    expect(formatRemaining(30 * 86_400_000 + 5 * 60_000)).toBe("30 dias");
    expect(formatRemaining(7 * 86_400_000 - 2 * 3_600_000)).toBe("7 dias");
    expect(formatRemaining(86_400_000 - 1)).toBe("1 dia");
    expect(formatRemaining(5 * 3_600_000 - 60_000)).toBe("5 horas");
    expect(formatRemaining(30 * 60_000)).toBe("30 minutos");
    expect(formatRemaining(10)).toBe("1 minuto");
  });

  it("contagem regressiva", async () => {
    const { formatCountdown } = await import("./time");
    expect(formatCountdown(((6 * 24 + 23) * 60 + 59) * 60_000)).toBe("6d 23h 59min");
    expect(formatCountdown((4 * 60 + 5) * 60_000)).toBe("4h 05min");
    expect(formatCountdown(12 * 60_000 + 9_000)).toBe("12:09");
    expect(formatCountdown(-5)).toBe("00:00");
  });
});
