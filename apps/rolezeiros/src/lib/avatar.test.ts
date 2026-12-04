import { describe, expect, it } from "vitest";
import { AVATAR_COLORS, initials, isAvatarColor, randomAvatarColor } from "./avatar";

describe("initials", () => {
  it("usa a primeira e a última palavra", () => expect(initials("Ana Paula Souza")).toBe("AS"));
  it("nome único usa duas letras", () => expect(initials("joão")).toBe("JO"));
  it("ignora espaços extras", () => expect(initials("  maria   clara ")).toBe("MC"));
  it("vazio vira ?", () => expect(initials("  ")).toBe("?"));
});

describe("cores", () => {
  it("sorteia sempre uma cor da paleta", () => {
    expect(randomAvatarColor(() => 0)).toBe(AVATAR_COLORS[0]);
    expect(randomAvatarColor(() => 0.9999)).toBe(AVATAR_COLORS[AVATAR_COLORS.length - 1]);
  });
  it("valida cores", () => {
    expect(isAvatarColor(AVATAR_COLORS[3])).toBe(true);
    expect(isAvatarColor("#000000")).toBe(false);
  });
});
