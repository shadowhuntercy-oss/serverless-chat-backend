import { z } from "zod";

/** Request body for POST /auth/register */
export const RegisterRequestSchema = z.object({
  username: z.string().min(3).max(100),
  email: z.string().email(),
  password: z.string().min(6).max(128),
});
export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

/** Request body for POST /auth/login */
export const LoginRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1).max(128),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

/** Response body for auth endpoints */
export const AuthResponseSchema = z.object({
  user: z.object({
    PK: z.string(),
    SK: z.string(),
    username: z.string(),
    email: z.string(),
    createdAt: z.string(),
  }),
  token: z.string(),
});
export type AuthResponse = z.infer<typeof AuthResponseSchema>;

/** JSON Schema for Fastify route docs, derived from the DTOs above. */
export const RegisterRequestJsonSchema: Record<string, unknown> = z.toJSONSchema(
  RegisterRequestSchema,
  { target: "draft-7" },
);
export const LoginRequestJsonSchema: Record<string, unknown> = z.toJSONSchema(
  LoginRequestSchema,
  { target: "draft-7" },
);
