import { z } from "zod";

/** Path params for message endpoints */
export const MessageParamsSchema = z.object({
  id: z.string().min(1).describe("Conversation ID"),
});
export type MessageParams = z.infer<typeof MessageParamsSchema>;

/** Request body for POST /conversations/:id/messages */
export const SendMessageRequestSchema = z.object({
  senderId: z.string().min(1),
  content: z.string().min(1).max(1000),
});
export type SendMessageRequest = z.infer<typeof SendMessageRequestSchema>;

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
