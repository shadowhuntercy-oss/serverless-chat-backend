import { z } from "zod";

export const PushSubscriptionKeysDtoSchema = z.object({
  p256dh: z.string().min(1),
  auth: z.string().min(1),
});

export const PushSubscribeBodySchema = z.object({
  subscription: z.object({
    endpoint: z.string().url(),
    expirationTime: z.number().nullable().optional(),
    keys: PushSubscriptionKeysDtoSchema,
  }),
});

export type PushSubscribeBody = z.infer<typeof PushSubscribeBodySchema>;

export const PushUnsubscribeBodySchema = z.object({
  endpoint: z.string().url(),
});

export type PushUnsubscribeBody = z.infer<typeof PushUnsubscribeBodySchema>;
