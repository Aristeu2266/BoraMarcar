import { describe, expect, it } from "vitest";
import { orderDayPeople } from "./day-people";

const p = (userId: string, availableFrom: string | null, displayName = userId) => ({ userId, displayName, availableFrom });

describe("orderDayPeople", () => {
  it("separa você e ordena os demais: dia todo primeiro, depois por horário e nome", () => {
    const { mine, others } = orderDayPeople(
      [p("eu", "22:00"), p("c", "20:00"), p("b", null, "Bia"), p("a", "18:30", "Bruno"), p("d", null, "Ana"), p("e", "18:30", "Aaa")],
      "eu",
    );
    expect(mine?.userId).toBe("eu");
    expect(others.map((x) => x.userId)).toEqual(["d", "b", "e", "a", "c"]);
  });

  it("sem você na lista, mine fica vazio", () => {
    const { mine, others } = orderDayPeople([p("a", "19:00"), p("b", null)], "eu");
    expect(mine).toBeUndefined();
    expect(others.map((x) => x.userId)).toEqual(["b", "a"]);
  });
});
