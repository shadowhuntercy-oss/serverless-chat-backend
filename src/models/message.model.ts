import {z} from 'zod'
import {BaseSchema} from './base.model'
import {MessageAttachmentSchema} from './attachment.model'

export const LinkPreviewSchema = z.object({
    url: z.string().url().max(2048),
    title: z.string().max(300).optional(),
    description: z.string().max(1000).optional(),
    image: z.string().url().max(2048).optional(),
    siteName: z.string().max(200).optional(),
})

export type LinkPreview = z.infer<typeof LinkPreviewSchema>

export const MessageSchema = BaseSchema.extend({
    conversationId: z.string().min(1).max(100),
    senderId: z.string().min(1).max(100),
    // E2EE envelopes are larger than the plaintext they protect.
    content: z.string().min(1).max(40000),
    /** True when `content` is a client-side encrypted envelope. */
    encrypted: z.boolean().optional(),
    /** Optional S3-backed attachment uploaded before the message was sent. */
    attachment: MessageAttachmentSchema.optional(),
    /** Open Graph / link metadata resolved by the client via the preview API. */
    linkPreview: LinkPreviewSchema.optional(),
})

export type Message = z.infer<typeof MessageSchema>