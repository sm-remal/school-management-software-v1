import { z } from "zod";
import { newPasswordSchema } from "./password-policy";

const loginSchema = {
  body: z.object({
    identity: z
      .string()
      .trim()
      .min(1)
      .max(254)
      .transform((value) => value.toLowerCase()),
    password: z.string().min(1).max(1_024),
  }),
} as const;

const changePasswordSchema = {
  body: z.object({
    currentPassword: z.string().min(1, "Enter your current password").max(1_024),
    newPassword: newPasswordSchema,
  }),
} as const;

export { changePasswordSchema, loginSchema };
