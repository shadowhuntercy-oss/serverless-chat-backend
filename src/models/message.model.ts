import {z} from 'zod'
import {BaseSchema} from './base.model'

export const MessageSchema = BaseSchema.extend({
    conversationId: z.string().min(1).max(100),
    senderId: z.string().min(1).max(100),
    // E2EE envelopes are larger than the plaintext they protect.
    content: z.string().min(1).max(40000),
    /** True when `content` is a client-side encrypted envelope. */
    encrypted: z.boolean().optional(),
})

export type Message = z.infer<typeof MessageSchema>