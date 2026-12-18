import { z } from "zod";

// Same check as the reference version (`::email` in lf.administration.routes).
export const email = z.string().regex(/.+@.+\..+/, "Error: Email format is wrong.");

export const credentials = z.object({ email, password: z.string().min(1) });
export type Credentials = z.infer<typeof credentials>;

export const registration = z.object({ email, password: z.string().min(8) });

export const resetRequest = z.object({ email });

export const tokenAction = z.object({ id: z.uuid(), token: z.string().min(1) });

export const passwordReset = tokenAction.extend({ password: z.string().min(8) });

export const account = z.object({ id: z.uuid(), email: z.string() });
export type Account = z.infer<typeof account>;

export const messageResponse = z.object({ message: z.string() });

export const mailSender = z.object({ address: z.string() });
