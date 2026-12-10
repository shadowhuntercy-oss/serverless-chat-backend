import { FastifyReply, FastifyRequest } from "fastify";
import { MessageService } from "../../services/message.service";
import { beginTransaction } from "../../db/transaction";
import { RealtimePort } from "../../clients/realtime/realtime.port";
import { TOPIC } from "../../clients/realtime/topics";
import type { PushNotificationService } from "../../services/pushNotification.service";
import type { UserRepoPort } from "../../repositories/user/user.repo.port";
import {
  MarkReadRequestSchema,
  MessageParams,
  MessageParamsSchema,
  SendMessageRequest,
  SendMessageRequestSchema,
} from "./message.dto";

export class MessageController {
  constructor(
    private readonly service: MessageService,
    private readonly realtime?: RealtimePort,
    private readonly pushNotifications?: PushNotificationService,
    private readonly userRepo?: UserRepoPort
  ) {}

  /** GET /conversations/:id/messages */
  async listMessages(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<unknown> {
    const params = MessageParamsSchema.parse(request.params) as MessageParams;
    const messages = await this.service.listMessages(params.id);
    return reply.send(messages);
  }

  /** POST /conversations/:id/read */
  async markRead(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<unknown> {
    const params = MessageParamsSchema.parse(request.params) as MessageParams;
    const body = MarkReadRequestSchema.parse(request.body ?? {});
    const userId = request.user?.userID;
    if (!userId) {
      return reply.code(401).send({ message: "Missing token" });
    }

    const result = await this.service.markRead(
      params.id,
      userId,
      body.lastReadAt
    );
    return reply.send({ conversationId: params.id, unread: result.unread });
  }

  /** POST /conversations/:id/messages */
  async sendMessage(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<unknown> {
    const params = MessageParamsSchema.parse(request.params) as MessageParams;
    const body = SendMessageRequestSchema.parse(request.body) as SendMessageRequest;

    const senderId = request.user?.userID;
    if (!senderId) {
      return reply.code(401).send({ message: "Missing token" });
    }

    const transaction = beginTransaction();
    try {
      const { message, recipients } = await this.service.sendMessage(
        params.id,
        { senderId, content: body.content },
        transaction
      );
      await transaction.commit();

      if (this.realtime) {
        for (const userId of recipients) {
          try {
            await this.realtime.publish({
              channel: userId,
              event: TOPIC.PRIVATE_MESSAGE,
              payload: {
                conversationId: params.id,
                messageId: message.SK.replace(/^MESSAGE#/, ""),
                senderId: message.senderId,
                content: message.content,
                createdAt: message.createdAt,
              },
            });
          } catch (error) {
            console.error("Failed to publish realtime message event", error);
          }
        }
      }

      if (this.pushNotifications?.isConfigured() && this.userRepo) {
        const sender = await this.userRepo.findById(senderId).catch(() => null);
        const title = sender?.username ? `New message from ${sender.username}` : "New message";
        const bodyText = message.content.length > 120 ? `${message.content.slice(0, 117)}...` : message.content;
        const url = `/messages?conversationId=${encodeURIComponent(params.id)}`;
        for (const userId of recipients) {
          try {
            await this.pushNotifications.sendToUser(userId, {
              title,
              body: bodyText,
              url,
              conversationId: params.id,
              senderId,
            });
          } catch (error) {
            console.error("Failed to send web push notification", error);
          }
        }
      }

      return reply.code(201).send(message);
    } catch (error) {
      transaction.rollback();
      throw error;
    }
  }
}
