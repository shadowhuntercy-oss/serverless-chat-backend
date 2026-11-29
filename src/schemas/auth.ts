import { z } from "zod";
import { UserJWTClaimsSchema } from "../models/user.model";

/** Shape of the claims embedded in a signed JWT. */
export const AuthUserSchema = UserJWTClaimsSchema.extend({
  role: z.enum(["user", "admin"]).default("user"),
});

export type AuthUser = z.infer<typeof AuthUserSchema>;

export enum AuthStrategy {
  UNPROTECTED = "unprotected",
  JWT = "jwt",
  ADMIN = "admin-jwt",
}
