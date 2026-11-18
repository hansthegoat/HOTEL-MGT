import { describe, expect, it } from "vitest";
import { formatCedis, formatCurrency } from "@/lib/utils";

describe("money format", () => {
  it("shows whole cedis without decimals", () => {
    expect(formatCedis(1250)).toBe("GH₵ 1,250");
    expect(formatCedis(0)).toBe("GH₵ 0");
  });
  it("shows two decimals when there are pesewas", () => {
    expect(formatCedis(12.5)).toBe("GH₵ 12.50");
    expect(formatCedis(1250.75)).toBe("GH₵ 1,250.75");
  });
  it("formatCurrency is the same format", () => {
    expect(formatCurrency(1250)).toBe(formatCedis(1250));
    expect(formatCurrency(12.5)).toBe("GH₵ 12.50");
  });
});
