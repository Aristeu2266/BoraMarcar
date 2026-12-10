import { describe, expect, it } from "vitest";
import { searchByName } from "./name-search";

const people = [
  { name: "Ana", user: "ana" },
  { name: "Bruna", user: "bru" },
  { name: "Otávio", user: "ota" },
  { name: "Caio", user: "caio_a" },
];
const find = (q: string) => searchByName(people, q, (p) => [p.name, p.user]).map((p) => p.name);

describe("busca por nome", () => {
  it("sem texto, devolve a lista como está", () => {
    expect(find("  ")).toEqual(["Ana", "Bruna", "Otávio", "Caio"]);
  });

  it("quem começa com o texto vem antes de quem só contém, já com uma letra", () => {
    expect(find("a")).toEqual(["Ana", "Bruna", "Otávio", "Caio"]);
    expect(find("i")).toEqual(["Otávio", "Caio"]);
    expect(find("c")).toEqual(["Caio"]);
    expect(find("z")).toEqual([]);
    expect(find("O")).toEqual(["Otávio", "Caio"]);
  });

  it("procura também no usuário, com ou sem @", () => {
    expect(find("@bru")).toEqual(["Bruna"]);
    expect(find("_a")).toEqual(["Caio"]);
  });
});
