import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { CallController } from "./call.controller";
import { RealtimePort } from "../../clients/realtime/realtime.port";
import { ConversationRepoPort } from "../../repositories/conversation/conversation.repo.port";

type PreHandler = (request: FastifyRequest, reply: FastifyReply) => void | Promise<void>;

export function callRoutes(
  app: FastifyInstance,
  realtime: RealtimePort | undefined,
  conversationRepo: ConversationRepoPort,
  preHandler?: PreHandler,
): void {
  const controller = new CallController(realtime, conversationRepo);
  const opts = preHandler ? { preHandler } : {};
  app.post("/calls/signal", opts, controller.signal.bind(controller));
}
