import { FastifyReply, FastifyRequest } from "fastify";
import type { PushSubscriptionRepoPort } from "../../repositories/pushSubscription/pushSubscription.repo.port";
import {
  PushSubscribeBodySchema,
  PushUnsubscribeBodySchema,
} from "./push.dto";

export class PushController {
  constructor(private readonly repo: PushSubscriptionRepoPort) {}

  async subscribe(request: FastifyRequest, reply: FastifyReply): Promise<unknown> {
    const userId = request.user?.userID;
    if (!userId) {
      return reply.code(401).send({ message: "Missing token" });
    }
    const body = PushSubscribeBodySchema.parse(request.body);
    const { subscription } = body;

    await this.repo.putSubscription({
      PK: "",
      SK: "",
      userId,
      endpoint: subscription.endpoint,
      keys: subscription.keys,
      expirationTime: subscription.expirationTime ?? null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    } as any);

    return reply.code(201).send({ ok: true });
  }

  async unsubscribe(request: FastifyRequest, reply: FastifyReply): Promise<unknown> {
    const userId = request.user?.userID;
    if (!userId) {
      return reply.code(401).send({ message: "Missing token" });
    }
    const body = PushUnsubscribeBodySchema.parse(request.body);
    await this.repo.deleteByUserAndEndpoint(userId, body.endpoint);
    return reply.send({ ok: true });
  }
}
