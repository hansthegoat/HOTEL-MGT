import { describe, expect, it } from "vitest";
import { COMPRESSION_STEPS, HARD_LIMIT_BYTES, TARGET_BYTES, fitWithin, photoPath, pickResult } from "@/lib/photos";

describe("photo size maths", () => {
  it("a 12 MP phone photo becomes 1280 on the longest side, shape kept", () => {
    expect(fitWithin(4000, 3000, 1280)).toEqual({ width: 1280, height: 960 });
    expect(fitWithin(3000, 4000, 1280)).toEqual({ width: 960, height: 1280 });
    expect(fitWithin(4032, 1816, 1280)).toEqual({ width: 1280, height: 577 });
  });

  it("small photos are never made bigger", () => {
    expect(fitWithin(800, 600, 1280)).toEqual({ width: 800, height: 600 });
  });

  it("odd sizes stay at least one pixel; broken sizes give zero", () => {
    expect(fitWithin(10000, 2, 1280)).toEqual({ width: 1280, height: 1 });
    expect(fitWithin(0, 100, 1280)).toEqual({ width: 0, height: 0 });
    expect(fitWithin(Number.NaN, 100, 1280)).toEqual({ width: 0, height: 0 });
  });

  it("first try is 1280px at quality 0.7, then quality and size step down", () => {
    expect(COMPRESSION_STEPS[0]).toEqual({ maxSide: 1280, quality: 0.7 });
    for (let i = 1; i < COMPRESSION_STEPS.length; i++) {
      const a = COMPRESSION_STEPS[i - 1]!;
      const b = COMPRESSION_STEPS[i]!;
      expect(b.maxSide * b.quality).toBeLessThan(a.maxSide * a.quality);
    }
  });

  it("keeps the first try under 300 KB", () => {
    expect(TARGET_BYTES).toBe(307200);
    expect(pickResult([250_000])).toBe(0);
    expect(pickResult([400_000, 290_000, 200_000])).toBe(1);
  });

  it("if none is under 300 KB, keeps the smallest that the bucket accepts; none if all are too big", () => {
    expect(pickResult([900_000, 700_000, 500_000])).toBe(2);
    expect(pickResult([HARD_LIMIT_BYTES + 1, HARD_LIMIT_BYTES + 2])).toBeNull();
    expect(pickResult([])).toBeNull();
  });

  it("file name is <property>/<issue>/<photo>.jpg", () => {
    expect(photoPath("p1", "M-004", "abc")).toBe("p1/M-004/abc.jpg");
  });
});
