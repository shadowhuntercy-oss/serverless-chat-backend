import { z } from "zod";

/** Path params for conversation endpoints */
export const ConversationParamsSchema = z.object({
  id: z.string().min(1).describe("Conversation ID"),
});
export type ConversationParams = z.infer<typeof ConversationParamsSchema>;

/** Query params for GET /conversations */
export const ConversationListQuerySchema = z.object({
  channelId: z.string().min(1).optional().describe("Filter by channel ID"),
});
export type ConversationListQuery = z.infer<typeof ConversationListQuerySchema>;

/** Path params for GET /users/:userId/conversations */
export const UserConversationsParamsSchema = z.object({
  userId: z.string().min(1).describe("User ID"),
});
export type UserConversationsParams = z.infer<
  typeof UserConversationsParamsSchema
>;

/** Request body for POST /conversations */
export const CreateConversationBodySchema = z.object({
  channelId: z.string().min(1),
  participantIds: z.array(z.string().min(1)).min(1),
});
export type CreateConversationBody = z.infer<typeof CreateConversationBodySchema>;

/** Response body for conversation endpoints */
export const ConversationResponseSchema = z.object({
  PK: z.string(),
  SK: z.string(),
  channelId: z.string(),
  participants: z.array(z.string()),
  participantNames: z.array(z.string()),
  lastMessage: z.string(),
  unreadMessage: z.record(z.string(), z.number()),
  createdAt: z.string(),
});
export type ConversationResponse = z.infer<typeof ConversationResponseSchema>;

/** JSON Schema for Fastify route docs, derived from the DTOs above. */
export const ConversationParamsJsonSchema: Record<string, unknown> = z.toJSONSchema(
  ConversationParamsSchema,
  { target: "draft-7" },
);
export const ConversationListQueryJsonSchema: Record<string, unknown> = z.toJSONSchema(
  ConversationListQuerySchema,
  { target: "draft-7" },
);
export const UserConversationsParamsJsonSchema: Record<string, unknown> = z.toJSONSchema(
  UserConversationsParamsSchema,
  { target: "draft-7" },
);
export const CreateConversationBodyJsonSchema: Record<string, unknown> = z.toJSONSchema(
  CreateConversationBodySchema,
  { target: "draft-7" },
);
