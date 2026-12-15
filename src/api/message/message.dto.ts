import { z } from "zod";
import { MessageAttachmentSchema } from "../../models/attachment.model";
import { LinkPreviewSchema } from "../../models/message.model";

/** Path params for message endpoints */
export const MessageParamsSchema = z.object({
  id: z.string().min(1).describe("Conversation ID"),
});
export type MessageParams = z.infer<typeof MessageParamsSchema>;

/** Path params for GET /conversations/:id/messages/:messageId. */
export const MessageByIdParamsSchema = z.object({
  id: z.string().min(1).describe("Conversation ID"),
  messageId: z.string().min(1).describe("Message ID"),
});
export type MessageByIdParams = z.infer<typeof MessageByIdParamsSchema>;

/**
 * Request body for POST /conversations/:id/messages.
 * The sender is never taken from the body: it comes from the JWT so unread
 * counters cannot be manipulated by spoofing `senderId`.
 */
export const SendMessageRequestSchema = z.object({
  content: z.string().min(1).max(40000),
  /** Content is a client-side encrypted envelope; the server never decrypts it. */
  encrypted: z.boolean().optional(),
  /** Attachment metadata for an object that was already uploaded to S3. */
  attachment: MessageAttachmentSchema.optional(),
  /** Link metadata fetched by the client (server cannot inspect encrypted text). */
  linkPreview: LinkPreviewSchema.optional(),
  /** Client-generated id echoed back so offline flush can map results. */
  clientMessageId: z.string().min(1).max(120).optional(),
  /** Original client compose time; preserves offline message order on flush. */
  createdAt: z.string().datetime().optional(),
});
export type SendMessageRequest = z.infer<typeof SendMessageRequestSchema>;

/** Request body for POST /messages/bulk. */
export const SendMessagesBulkItemSchema = SendMessageRequestSchema.extend({
  conversationId: z.string().min(1),
});
export type SendMessagesBulkItem = z.infer<typeof SendMessagesBulkItemSchema>;

export const SendMessagesBulkRequestSchema = z.object({
  messages: z.array(SendMessagesBulkItemSchema).min(1).max(25),
});
export type SendMessagesBulkRequest = z.infer<typeof SendMessagesBulkRequestSchema>;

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

/** Query params for GET /link-preview. */
export const LinkPreviewQuerySchema = z.object({
  url: z.string().url().max(2048),
});
export type LinkPreviewQuery = z.infer<typeof LinkPreviewQuerySchema>;

/** Response body for message endpoints */
export const MessageResponseSchema = z.object({
  PK: z.string(),
  SK: z.string(),
  conversationId: z.string(),
  content: z.string(),
  encrypted: z.boolean().optional(),
  attachment: MessageAttachmentSchema.optional(),
  linkPreview: LinkPreviewSchema.optional(),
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

/** Parameters for attachment URL routes. */
export const MessageAttachmentParams = z.object({
  id: z.string(),
  messageId: z.string(),
});
export type MessageAttachmentParams = z.infer<typeof MessageAttachmentParams>;

/** JSON Schema for MessageAttachmentParams. */
export const MessageAttachmentParamsSchema = z.object({
  id: z.string(),
  messageId: z.string(),
});

/** Request body for POST /conversations/:id/attachments. */
export const CreateAttachmentUploadRequestSchema = z.object({
  mimeType: z.string().min(1).max(200),
  size: z.number().int().positive().max(50 * 1024 * 1024),
});
export type CreateAttachmentUploadRequest = z.infer<typeof CreateAttachmentUploadRequestSchema>;

/** Response body for POST /conversations/:id/attachments. */
export const CreateAttachmentUploadResponseSchema = z.object({
  /** Object key to include in the message's attachment metadata. */
  key: z.string().min(1),
  uploadUrl: z.string().url(),
  expiresIn: z.number().int().positive(),
  headers: z.record(z.string(), z.string()).optional(),
});

export const SendMessagesBulkResponseSchema = z.object({
  messages: z.array(MessageResponseSchema.extend({ clientMessageId: z.string().optional() })),
});
export type CreateAttachmentUploadResponse = z.infer<typeof CreateAttachmentUploadResponseSchema>;

/** Parameters for attachment download/get routes. */
export const MessageAttachmentDownloadParams = z.object({
  conversationId: z.string(),
  messageId: z.string(),
});
export type MessageAttachmentDownloadParams = z.infer<typeof MessageAttachmentDownloadParams>;

/** JSON Schema for MessageAttachmentDownloadParams. */
export const MessageAttachmentDownloadParamsSchema = z.object({
  conversationId: z.string(),
  messageId: z.string(),
});

/** Response body for GET /conversations/:id/messages/:messageId/attachment. */
export const CreateAttachmentDownloadResponseSchema = z.object({
  url: z.string().url(),
  expiresIn: z.number().int().positive(),
  mimeType: z.string().min(1).max(200),
});
export type CreateAttachmentDownloadResponse = z.infer<typeof CreateAttachmentDownloadResponseSchema>;

/** JSON Schema for CreateAttachmentDownloadResponse. */
export const CreateAttachmentDownloadResponseJsonSchema: Record<string, unknown> = z.toJSONSchema(
  CreateAttachmentDownloadResponseSchema,
  { target: "draft-7" },
);
