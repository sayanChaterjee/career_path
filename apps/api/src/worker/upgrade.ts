import { MAX_UPGRADES } from "./queues";

export type Upgrader = {
  delay: () => Promise<number>;
  schedule: (id: string, round: number, delayMs: number) => Promise<void>;
};

export const MIN_UPGRADE_DELAY_MS = 2 * 60_000;
export const MAX_UPGRADE_DELAY_MS = 24 * 3_600_000;

export async function scheduleUpgrade(
  upgrader: Upgrader | undefined,
  id: string,
  round: number,
  setAt: (at: Date | null) => Promise<void>,
  now: () => number = Date.now,
): Promise<Date | null> {
  if (!upgrader || round > MAX_UPGRADES) {
    await setAt(null);
    return null;
  }
  const wait = await upgrader.delay().catch(() => 0);
  const ms = Math.min(MAX_UPGRADE_DELAY_MS, Math.max(MIN_UPGRADE_DELAY_MS * round, wait));
  const at = new Date(now() + ms);
  await upgrader.schedule(id, round, ms);
  await setAt(at);
  return at;
}
