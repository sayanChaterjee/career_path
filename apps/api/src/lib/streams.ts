import { AppError } from "./errors";

export type StreamSlots = { acquire(owner: string): () => void };

export function streamSlots(maxPerOwner: number): StreamSlots {
  const open = new Map<string, number>();
  return {
    acquire(owner) {
      const count = open.get(owner) ?? 0;
      if (count >= maxPerOwner) {
        throw new AppError(
          429,
          "too_many_streams",
          "Too many live updates are open; close a tab and try again",
        );
      }
      open.set(owner, count + 1);
      let released = false;
      return () => {
        if (released) return;
        released = true;
        const left = (open.get(owner) ?? 1) - 1;
        if (left <= 0) open.delete(owner);
        else open.set(owner, left);
      };
    },
  };
}
