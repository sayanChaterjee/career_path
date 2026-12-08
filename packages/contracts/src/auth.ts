import { z } from "zod";

export const SessionUser = z.object({
  id: z.uuid(),
  email: z.string(),
  name: z.string().nullable(),
  picture: z.string().nullable(),
});
export type SessionUser = z.infer<typeof SessionUser>;

export const Me = z.object({ user: SessionUser });
export type Me = z.infer<typeof Me>;
