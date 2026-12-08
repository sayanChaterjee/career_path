import { AppError } from "../../lib/errors";

const WEEKS = /\b(\d{1,3})\s*-?\s*weeks?\b/i;
const HOURS = /\b(\d{1,3})\s*-?\s*(?:hours?|hrs?|h)\b/i;

export function budgetFromMessage(message: string): { weeks?: number; hoursPerWeek?: number } {
  const weeks = WEEKS.exec(message)?.[1];
  const hours = HOURS.exec(message)?.[1];
  return {
    ...(weeks ? { weeks: Number(weeks) } : {}),
    ...(hours ? { hoursPerWeek: Number(hours) } : {}),
  };
}

export function reviseBudget(
  parent: { weeks: number; hoursPerWeek: number },
  input: { message: string; weeks?: number; hoursPerWeek?: number },
): { weeks: number; hoursPerWeek: number } {
  const parsed = budgetFromMessage(input.message);
  const weeks = input.weeks ?? parsed.weeks ?? parent.weeks;
  const hoursPerWeek = input.hoursPerWeek ?? parsed.hoursPerWeek ?? parent.hoursPerWeek;
  if (weeks < 2 || weeks > 26)
    throw new AppError(400, "invalid_budget", "A plan can run from 2 to 26 weeks");
  if (hoursPerWeek < 2 || hoursPerWeek > 40)
    throw new AppError(400, "invalid_budget", "A plan can use from 2 to 40 hours a week");
  return { weeks, hoursPerWeek };
}
