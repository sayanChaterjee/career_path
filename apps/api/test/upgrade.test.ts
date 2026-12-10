import { describe, expect, it } from "vitest";
import { MAX_UPGRADES } from "../src/worker/queues";
import {
  MAX_UPGRADE_DELAY_MS,
  MIN_UPGRADE_DELAY_MS,
  scheduleUpgrade,
  type Upgrader,
} from "../src/worker/upgrade";

function fake(delay: number) {
  const scheduled: [string, number, number][] = [];
  const upgrader: Upgrader = {
    delay: async () => delay,
    schedule: async (id, round, ms) => {
      scheduled.push([id, round, ms]);
    },
  };
  return { upgrader, scheduled };
}

describe("scheduleUpgrade", () => {
  const now = () => 1_000_000;

  it("waits until a model is free, at least a little longer each round", async () => {
    const { upgrader, scheduled } = fake(0);
    const marks: (Date | null)[] = [];
    await scheduleUpgrade(upgrader, "r1", 1, async (at) => void marks.push(at), now);
    await scheduleUpgrade(upgrader, "r1", 2, async (at) => void marks.push(at), now);
    expect(scheduled).toEqual([
      ["r1", 1, MIN_UPGRADE_DELAY_MS],
      ["r1", 2, 2 * MIN_UPGRADE_DELAY_MS],
    ]);
    expect(marks[0]?.getTime()).toBe(1_000_000 + MIN_UPGRADE_DELAY_MS);
  });

  it("uses the pool's reset time, capped at a day", async () => {
    const { upgrader, scheduled } = fake(40 * 60_000);
    await scheduleUpgrade(upgrader, "p", 1, async () => undefined, now);
    expect(scheduled[0]![2]).toBe(40 * 60_000);
    const far = fake(5 * 86_400_000);
    await scheduleUpgrade(far.upgrader, "p", 1, async () => undefined, now);
    expect(far.scheduled[0]![2]).toBe(MAX_UPGRADE_DELAY_MS);
  });

  it("gives up after the last round and clears the mark", async () => {
    const { upgrader, scheduled } = fake(0);
    const marks: (Date | null)[] = [];
    const at = await scheduleUpgrade(
      upgrader,
      "r",
      MAX_UPGRADES + 1,
      async (m) => void marks.push(m),
      now,
    );
    expect(at).toBeNull();
    expect(scheduled).toEqual([]);
    expect(marks).toEqual([null]);
  });
});
