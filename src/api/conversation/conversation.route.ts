import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { ConversationController } from "./conversation.controller";
import { ConversationService } from "../../services/conversation.service";

type PreHandler = (request: FastifyRequest, reply: FastifyReply) => void | Promise<void>;

const ParamsSchema = z.object({ id: z.string().min(1) });
const CreateBodySchema = z.object({
  channelId: z.string().min(1),
  participantIds: z.array(z.string().min(1)).min(1),
});

export function conversationRoutes(
  app: FastifyInstance,
  service: ConversationService,
  preHandler?: PreHandler
): void {
  const controller = new ConversationController(service);
  const opts = preHandler ? { preHandler } : {};

  // List all conversations (optionally filtered by channel)
  app.get(
    "/conversations",
    opts,
    controller.listConversations.bind(controller)
  );

  // Get a single conversation
  app.get(
    "/conversations/:id",
    opts,
    controller.getConversation.bind(controller)
  );

  // Create a new conversation (public - no auth required for now)
  app.post(
    "/conversations",
    {},
    controller.createConversation.bind(controller)
  );

  // List conversations a user participates in
  app.get(
    "/users/:userId/conversations",
    opts,
    controller.listConversationsForUser.bind(controller)
  );
}
