import { z } from "zod";
import { BaseSchema } from "./base.model";

export const PushSubscriptionKeysSchema = z.object({
  p256dh: z.string().min(1),
  auth: z.string().min(1),
});

export const PushSubscriptionSchema = BaseSchema.extend({
  userId: z.string().min(1),
  endpoint: z.string().url(),
  keys: PushSubscriptionKeysSchema,
  expirationTime: z.number().nullable().optional(),
});

export type PushSubscriptionKeys = z.infer<typeof PushSubscriptionKeysSchema>;
export type PushSubscription = z.infer<typeof PushSubscriptionSchema>;
