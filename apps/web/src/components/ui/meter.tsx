import { step } from "./mark";

export function Meter({ value, label, i = 0 }: { value: number; label: string; i?: number }) {
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      className="h-1.5 w-full overflow-hidden rounded-xs bg-elevated"
    >
      <div
        className="now-grow h-full rounded-xs bg-fg"
        style={{ ...step(i), width: `${Math.max(1, Math.min(100, value * 100))}%` }}
      />
    </div>
  );
}
