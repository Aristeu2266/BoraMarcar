import { describe, expect, it } from "vitest";
import { decideTimeProposal, pickWinner } from "./majority";

describe("decideTimeProposal (mais de 50% dos presentes)", () => {
  it("metade exata não decide", () => expect(decideTimeProposal(2, 2, 4)).toBe("open"));
  it("maioria a favor aprova", () => expect(decideTimeProposal(3, 0, 4)).toBe("accepted"));
  it("maioria contra rejeita", () => expect(decideTimeProposal(1, 3, 5)).toBe("rejected"));
  it("2 de 3 aprova", () => expect(decideTimeProposal(2, 0, 3)).toBe("accepted"));
  it("1 de 2 não decide", () => expect(decideTimeProposal(1, 0, 2)).toBe("open"));
  it("sem presentes fica aberta", () => expect(decideTimeProposal(0, 0, 0)).toBe("open"));
});

describe("pickWinner (mais de uma proposta passou de 50% junto)", () => {
  it("vence a com mais votos a favor", () =>
    expect(pickWinner([{ newTime: "18:00", votesFor: 2 }, { newTime: "21:00", votesFor: 3 }])?.newTime).toBe("21:00"));
  it("no empate, vence o horário mais cedo", () =>
    expect(pickWinner([{ newTime: "19:00", votesFor: 2 }, { newTime: "18:00", votesFor: 2 }])?.newTime).toBe("18:00"));
  it("sem candidatas, ninguém vence", () => expect(pickWinner([])).toBeUndefined());
});
