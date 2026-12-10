export function retryWhen(upgradeAt: string, now = Date.now()): string {
  const at = new Date(upgradeAt);
  if (at.getTime() <= now) return "in the next few minutes";
  return `around ${at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
}
