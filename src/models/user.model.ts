import {z} from 'zod'
import {BaseSchema} from './base.model'

/**
 * A client device's ECDH public key (JWK JSON). The server only stores public
 * keys; private keys never leave the device.
 */
export const DevicePublicKeySchema = z.object({
    deviceId: z.string().min(1).max(100),
    publicKey: z.string().min(1).max(4000),
})

export type DevicePublicKey = z.infer<typeof DevicePublicKeySchema>

export const UserSchema = BaseSchema.extend({
    username: z.string().min(3).max(100),
    email: z.string().email(),
    passwordHash: z.string().min(60).max(60), 
    passwordSalt: z.string().uuidv7(),
    deviceKeys: z.array(DevicePublicKeySchema).max(20).optional(),
})

export type User = z.infer<typeof UserSchema>

export const UserJWTClaimsSchema = z.object({
    username: z.string(),
    userID: z.string(),
    channelID: z.string()
})

export type UserJwtClaim = z.infer<typeof UserJWTClaimsSchema>