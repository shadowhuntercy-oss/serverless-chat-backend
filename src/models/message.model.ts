import {z} from 'zod'
import {BaseSchema} from './base.model'

export const MessageSchema = BaseSchema.extend({
    conversationId: z.string().min(1).max(100),
    senderId: z.string().min(1).max(100),
    content: z.string().min(1).max(1000),
})

export type Message = z.infer<typeof MessageSchema>