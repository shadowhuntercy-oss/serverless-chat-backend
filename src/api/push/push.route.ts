import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { PushSubscriptionRepoPort } from "../../repositories/pushSubscription/pushSubscription.repo.port";
import { PushController } from "./push.controller";

type PreHandler = (request: FastifyRequest, reply: FastifyReply) => void | Promise<void>;

export function pushRoutes(
  app: FastifyInstance,
  repo: PushSubscriptionRepoPort,
  preHandler: PreHandler
): void {
  const controller = new PushController(repo);
  app.post("/push/subscribe", { preHandler }, controller.subscribe.bind(controller));
  app.post("/push/unsubscribe", { preHandler }, controller.unsubscribe.bind(controller));
}
