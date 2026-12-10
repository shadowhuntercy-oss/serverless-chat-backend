import { z } from "zod";

/** Path params for message endpoints */
export const MessageParamsSchema = z.object({
  id: z.string().min(1).describe("Conversation ID"),
});
export type MessageParams = z.infer<typeof MessageParamsSchema>;

/**
 * Request body for POST /conversations/:id/messages.
 * The sender is never taken from the body: it comes from the JWT so unread
 * counters cannot be manipulated by spoofing `senderId`.
 */
export const SendMessageRequestSchema = z.object({
  content: z.string().min(1).max(1000),
});
export type SendMessageRequest = z.infer<typeof SendMessageRequestSchema>;

/**
 * Request body for POST /conversations/:id/read.
 * `lastReadAt` is the timestamp of the newest message the client has rendered.
 * Omitting it treats everything up to the time the request is handled as read.
 */
export const MarkReadRequestSchema = z.object({
  lastReadAt: z.string().datetime().optional(),
});
export type MarkReadRequest = z.infer<typeof MarkReadRequestSchema>;

/** Response body for POST /conversations/:id/read. */
export const MarkReadResponseSchema = z.object({
  conversationId: z.string(),
  unread: z.number().int().nonnegative(),
});
export type MarkReadResponse = z.infer<typeof MarkReadResponseSchema>;

/** Response body for message endpoints */
export const MessageResponseSchema = z.object({
  PK: z.string(),
  SK: z.string(),
  conversationId: z.string(),
  content: z.string(),
  createdAt: z.string().datetime(),
  sender: z.string(),
});
export type MessageResponse = z.infer<typeof MessageResponseSchema>;

/** JSON Schema for Fastify route docs, derived from the DTOs above. */
export const MessageParamsJsonSchema: Record<string, unknown> = z.toJSONSchema(
  MessageParamsSchema,
  { target: "draft-7" },
);
export const SendMessageRequestJsonSchema: Record<string, unknown> = z.toJSONSchema(
  SendMessageRequestSchema,
  { target: "draft-7" },
);
export const MarkReadRequestJsonSchema: Record<string, unknown> = z.toJSONSchema(
  MarkReadRequestSchema,
  { target: "draft-7" },
);
