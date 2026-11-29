import { z } from 'zod'
import { BaseSchema } from './base.model'

export const ChannelSchema = BaseSchema.extend({
    name: z.string().min(3).max(100),
    description: z.string().max(500).optional(),
});

export type Channel = z.infer<typeof ChannelSchema>;