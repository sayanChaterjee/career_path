import { describe, expect, it } from "vitest";
import { bootstrap, pointsInterval, wilson } from "../src/scripts/stats";

describe("eval statistics", () => {
  it("gives a Wilson interval that stays inside 0..1 and narrows with more data", () => {
    const [lo8, hi8] = wilson(8, 8);
    expect(hi8).toBe(1);
    expect(lo8).toBeCloseTo(0.676, 2);
    const small = wilson(5, 10);
    const large = wilson(500, 1000);
    expect(small[1] - small[0]).toBeGreaterThan(large[1] - large[0]);
  });

  it("bootstraps a mean deterministically", () => {
    const values = [0, 1, 0, 1, 1, 0, 1, 1];
    const mean = (ix: number[]) => ix.reduce((s, i) => s + values[i]!, 0) / ix.length;
    const a = bootstrap(values.length, mean);
    expect(a).toEqual(bootstrap(values.length, mean));
    expect(a[0]).toBeLessThan(0.625);
    expect(a[1]).toBeGreaterThan(0.625);
  });

  it("formats a difference in points", () => {
    expect(pointsInterval([-0.03, 0.065])).toBe("−3.0 to +6.5 points");
  });
});
