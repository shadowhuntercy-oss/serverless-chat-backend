import {z} from 'zod'
import {BaseSchema} from './base.model'

export const UserSchema = BaseSchema.extend({
    username: z.string().min(3).max(100),
    email: z.string().email(),
    passwordHash: z.string().min(60).max(60), 
    passwordSalt: z.string().uuidv7(),
})

export type User = z.infer<typeof UserSchema>

export const UserJWTClaimsSchema = z.object({
    username: z.string(),
    userID: z.string(),
    channelID: z.string()
})

export type UserJwtClaim = z.infer<typeof UserJWTClaimsSchema>