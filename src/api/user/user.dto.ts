import { z } from "zod";

/**
 * A device's ECDH public key (JWK JSON). Only public material is ever sent to
 * the server; the matching private key stays non-extractable on the device.
 */
export const DevicePublicKeySchema = z.object({
  deviceId: z.string().min(1).max(100),
  publicKey: z.string().min(1).max(4000),
});
export type DevicePublicKey = z.infer<typeof DevicePublicKeySchema>;

/** Schema for a user summary (excluding sensitive fields like passwordHash and passwordSalt) */
export const UserSummarySchema = z.object({
  PK: z.string(),
  SK: z.string(),
  username: z.string(),
  email: z.string().email(),
  createdAt: z.string().datetime(),
  deviceKeys: z.array(DevicePublicKeySchema).default([]),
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

/** Request body for registering/replacing this device's public key. */
export const RegisterDeviceKeyRequestSchema = z.object({
  deviceId: z.string().min(1).max(100),
  publicKey: z.string().min(1).max(4000),
});
export type RegisterDeviceKeyRequest = z.infer<
  typeof RegisterDeviceKeyRequestSchema
>;

/** Request body for looking up participants' device keys in bulk. */
export const PublicKeysRequestSchema = z.object({
  userIds: z.array(z.string().min(1)).min(1).max(100),
});
export type PublicKeysRequest = z.infer<typeof PublicKeysRequestSchema>;

/** Response body mapping user id to their registered device keys. */
export const PublicKeysResponseSchema = z.object({
  keys: z.record(z.string(), z.array(DevicePublicKeySchema)),
});
export type PublicKeysResponse = z.infer<typeof PublicKeysResponseSchema>;

/** JSON Schema for Fastify route docs, derived from the DTOs above. */
export const UserListQueryJsonSchema: Record<string, unknown> = z.toJSONSchema(
  UserListQuerySchema,
  { target: "draft-7" },
);
export const UserListResponseJsonSchema: Record<string, unknown> = z.toJSONSchema(
  UserListResponseSchema,
  { target: "draft-7" },
);
export const RegisterDeviceKeyRequestJsonSchema: Record<string, unknown> =
  z.toJSONSchema(RegisterDeviceKeyRequestSchema, { target: "draft-7" });
export const PublicKeysRequestJsonSchema: Record<string, unknown> =
  z.toJSONSchema(PublicKeysRequestSchema, { target: "draft-7" });
export const PublicKeysResponseJsonSchema: Record<string, unknown> =
  z.toJSONSchema(PublicKeysResponseSchema, { target: "draft-7" });
