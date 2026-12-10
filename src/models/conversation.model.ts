import {z} from 'zod'
import {BaseSchema} from './base.model'

export const ConversationSchema = BaseSchema.extend({
    channelId: z.string().min(1).max(100),
    participants: z.array(z.string().min(1).max(100)).min(1),
    participantNames: z.array(z.string().min(1)).default([]),
    lastMessage: z.string().default(""),
    /** Message ID of the newest send; unique optimistic version for mark-read. */
    lastMessageId: z.string().optional(),
    unreadMessage: z.record(z.string(), z.number().int().nonnegative()).default({}),
})

export type Conversation = z.infer<typeof ConversationSchema>