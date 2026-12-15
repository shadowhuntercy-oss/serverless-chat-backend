import { z } from "zod";

export const CallSignalSchema = z.object({
  conversationId: z.string().min(1),
  toUserId: z.string().min(1),
  type: z.enum([
    "call-invite",
    "call-accept",
    "call-reject",
    "call-cancel",
    "call-end",
    "offer",
    "answer",
    "ice-candidate",
  ]),
  payload: z.unknown().optional(),
});

export type CallSignalRequest = z.infer<typeof CallSignalSchema>;
