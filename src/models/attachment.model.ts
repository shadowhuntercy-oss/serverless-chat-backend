import { z } from "zod";

/**
 * Metadata for a message attachment stored in S3. The bytes are uploaded
 * directly by the client with a short-lived presigned PUT URL and fetched with
 * a short-lived presigned GET URL, so the API never proxies image data.
 *
 * When `encrypted` is true the object holds AES-GCM ciphertext produced by the
 * client. The encryption key travels inside the E2EE message envelope and is
 * never stored on the server.
 */
export const MessageAttachmentSchema = z.object({
  /** S3 object key. Always scoped to the conversation that owns the message. */
  key: z.string().min(1).max(1024),
  mimeType: z.string().min(1).max(200),
  /** Size in bytes of the uploaded (possibly encrypted) object. */
  size: z.number().int().nonnegative(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  /** Base64 AES-GCM IV for the object bytes. */
  iv: z.string().min(1).max(64).optional(),
  encrypted: z.boolean().optional(),
});

export type MessageAttachment = z.infer<typeof MessageAttachmentSchema>;