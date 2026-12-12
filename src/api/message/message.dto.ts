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
  content: z.string().min(1).max(40000),
  /** Content is a client-side encrypted envelope; the server never decrypts it. */
  encrypted: z.boolean().optional(),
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

/**
 * Query params for GET /conversations/:id/messages.
 * Pages are newest-first; `cursor` is the opaque value returned by the
 * previous page. Omitting `cursor` starts at the newest message.
 */
export const ListMessagesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().min(1).optional(),
});
export type ListMessagesQuery = z.infer<typeof ListMessagesQuerySchema>;

/** Response body for message endpoints */
export const MessageResponseSchema = z.object({
  PK: z.string(),
  SK: z.string(),
  conversationId: z.string(),
  content: z.string(),
  encrypted: z.boolean().optional(),
  createdAt: z.string().datetime(),
  sender: z.string(),
});
export type MessageResponse = z.infer<typeof MessageResponseSchema>;

/** Response body for GET /conversations/:id/messages. */
export const MessagePageResponseSchema = z.object({
  messages: z.array(MessageResponseSchema),
  nextCursor: z.string().nullable(),
});
export type MessagePageResponse = z.infer<typeof MessagePageResponseSchema>;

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
