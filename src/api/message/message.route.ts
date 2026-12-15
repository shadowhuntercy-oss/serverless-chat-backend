import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { MessageController } from "./message.controller";
import { MessageService } from "../../services/message.service";
import { RealtimePort } from "../../clients/realtime/realtime.port";
import type { PushNotificationService } from "../../services/pushNotification.service";
import type { UserRepository } from "../../repositories/user/user.repository";

type PreHandler = (request: FastifyRequest, reply: FastifyReply) => void | Promise<void>;

export function messageRoutes(
  app: FastifyInstance,
  service: MessageService,
  preHandler?: PreHandler,
  realtime?: RealtimePort,
  pushNotificationService?: PushNotificationService,
  userRepo?: UserRepository
): void {
  const controller = new MessageController(
    service,
    realtime,
    pushNotificationService,
    userRepo
  );
  const opts = preHandler ? { preHandler } : {};

  app.get("/link-preview", opts, controller.getLinkPreview.bind(controller));
  app.get("/conversations/:id/messages", opts, controller.listMessages.bind(controller));
  app.get(
    "/conversations/:id/messages/:messageId",
    opts,
    controller.getMessage.bind(controller)
  );
  app.post("/conversations/:id/messages", opts, controller.sendMessage.bind(controller));
  app.post("/messages/bulk", opts, controller.sendMessagesBulk.bind(controller));
  app.post("/conversations/:id/read", opts, controller.markRead.bind(controller));
  app.post(
    "/conversations/:id/attachments",
    opts,
    controller.createAttachmentUpload.bind(controller)
  );
  app.get(
    "/conversations/:id/messages/:messageId/attachment",
    opts,
    controller.createAttachmentDownload.bind(controller)
  );
}
