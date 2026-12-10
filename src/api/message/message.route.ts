import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { MessageController } from "./message.controller";
import { MessageService } from "../../services/message.service";
import { RealtimePort } from "../../clients/realtime/realtime.port";

type PreHandler = (request: FastifyRequest, reply: FastifyReply) => void | Promise<void>;

export function messageRoutes(
  app: FastifyInstance,
  service: MessageService,
  preHandler?: PreHandler,
  realtime?: RealtimePort
): void {
  const controller = new MessageController(service, realtime);
  const opts = preHandler ? { preHandler } : {};

  // List messages for a conversation
  app.get(
    "/conversations/:id/messages",
    opts,
    controller.listMessages.bind(controller)
  );

  // Send a new message to a conversation
  app.post(
    "/conversations/:id/messages",
    opts,
    controller.sendMessage.bind(controller)
  );

  // Mark the authenticated user's messages in a conversation as read
  app.post(
    "/conversations/:id/read",
    opts,
    controller.markRead.bind(controller)
  );
}
