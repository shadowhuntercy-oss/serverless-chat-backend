import { z } from "zod";

/** Schema for a user summary (excluding sensitive fields like passwordHash and passwordSalt) */
export const UserSummarySchema = z.object({
  PK: z.string(),
  SK: z.string(),
  username: z.string(),
  email: z.string().email(),
  createdAt: z.string().datetime(),
});

export type UserSummary = z.infer<typeof UserSummarySchema>;

/** Request query params for listing users */
export const UserListQuerySchema = z.object({
  username: z.string().optional().describe("Filter by username"),
  limit: z.coerce
    .number()
    .min(1)
    .max(100)
    .default(10)
    .describe("Items per page"),
  offset: z.coerce.number().default(0).describe("Offset for pagination"),
});

export type UserListQuery = z.infer<typeof UserListQuerySchema>;

/** Response schema for a list of users */
export const UserListResponseSchema = z.object({
  users: z.array(UserSummarySchema),
  total: z.number(),
  limit: z.number(),
  offset: z.number(),
});

export type UserListResponse = z.infer<typeof UserListResponseSchema>;

/** JSON Schema for Fastify route docs, derived from the DTOs above. */
export const UserListQueryJsonSchema: Record<string, unknown> = z.toJSONSchema(
  UserListQuerySchema,
  { target: "draft-7" },
);
export const UserListResponseJsonSchema: Record<string, unknown> = z.toJSONSchema(
  UserListResponseSchema,
  { target: "draft-7" },
);
