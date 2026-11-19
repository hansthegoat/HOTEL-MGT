import { describe, expect, it } from "vitest";
import { arrivalsLine, emptyListWords, overviewLine } from "@/features/overview/day-words";

describe("arrivalsLine", () => {
  it("says so plainly when nobody comes or goes", () => {
    expect(arrivalsLine(0, 0)).toBe("No arrivals or departures today.");
  });
  it("never says '0 guests'", () => {
    for (const [a, l] of [[0, 1], [3, 0], [0, 2], [1, 0]] as const) expect(arrivalsLine(a, l)).not.toMatch(/\b0\b/);
  });
  it("reads naturally for one side only", () => {
    expect(arrivalsLine(1, 0)).toBe("1 guest arrives today. Nobody is leaving.");
    expect(arrivalsLine(0, 2)).toBe("2 guests leave today. Nobody is arriving.");
  });
  it("joins both sides with singular and plural verbs", () => {
    expect(arrivalsLine(2, 1)).toBe("2 guests arrive and 1 leaves today.");
    expect(arrivalsLine(1, 3)).toBe("1 guest arrives and 3 leave today.");
  });
});

describe("overviewLine", () => {
  it("shows the date alone while bookings load", () => {
    expect(overviewLine("Thursday 19 November")).toBe("It's Thursday 19 November.");
  });
  it("adds the arrivals line", () => {
    expect(overviewLine("Thursday 19 November", { arriving: 0, leaving: 0 })).toBe(
      "It's Thursday 19 November. No arrivals or departures today.",
    );
  });
});

describe("emptyListWords", () => {
  it("drops 'else' when nobody was due", () => {
    expect(emptyListWords("arriving", 0)).toBe("Nobody is arriving today.");
    expect(emptyListWords("leaving", 0)).toBe("Nobody is leaving today.");
  });
  it("keeps 'else' when some were already dealt with", () => {
    expect(emptyListWords("arriving", 2)).toBe("Nobody else is arriving today.");
  });
});
