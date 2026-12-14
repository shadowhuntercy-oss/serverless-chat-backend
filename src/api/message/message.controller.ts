import { FastifyReply, FastifyRequest } from "fastify";
import { MessageService } from "../../services/message.service";
import { beginTransaction } from "../../db/transaction";
import { RealtimePort } from "../../clients/realtime/realtime.port";
import { TOPIC } from "../../clients/realtime/topics";
import type { PushNotificationService } from "../../services/pushNotification.service";
import type { UserRepoPort } from "../../repositories/user/user.repo.port";
import {
  ListMessagesQuerySchema,
  MarkReadRequestSchema,
  MessageParams,
  MessageParamsSchema,
  SendMessageRequest,
  SendMessageRequestSchema,
  CreateAttachmentUploadRequestSchema,
} from "./message.dto";

function encodeCursor(
  key: Record<string, unknown> | undefined
): string | null {
  if (!key) return null;
  return Buffer.from(JSON.stringify(key), "utf8").toString("base64url");
}

function decodeCursor(cursor?: string): Record<string, unknown> | undefined {
  if (!cursor) return undefined;
  const parsed: unknown = JSON.parse(
    Buffer.from(cursor, "base64url").toString("utf8")
  );
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid cursor");
  }
  return parsed as Record<string, unknown>;
}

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
    const query = ListMessagesQuerySchema.parse(request.query ?? {});

    let exclusiveStartKey: Record<string, unknown> | undefined;
    try {
      exclusiveStartKey = decodeCursor(query.cursor);
    } catch {
      return reply.code(400).send({ message: "Invalid message cursor" });
    }

    const page = await this.service.listMessagesPage(params.id, {
      limit: query.limit,
      exclusiveStartKey,
    });
    return reply.send({
      messages: page.items,
      nextCursor: encodeCursor(page.lastEvaluatedKey),
    });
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
        {
          senderId,
          content: body.content,
          encrypted: body.encrypted,
          attachment: body.attachment,
        },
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
                ...(message.encrypted ? { encrypted: true } : {}),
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
        const bodyText = message.encrypted
          ? "You received an encrypted message"
          : message.content.length > 120
            ? `${message.content.slice(0, 117)}...`
            : message.content;
        const url = `/messages?conversationId=${encodeURIComponent(params.id)}`;
        for (const userId of recipients) {
          try {
            await this.pushNotifications.sendToUser(userId, {
              title,
              body: bodyText,
              url,
              conversationId: params.id,
              senderId,
              senderName: sender?.username,
              messageId: message.SK.replace(/^MESSAGE#/, ""),
              encrypted: message.encrypted,
              // Base64 ciphertext is larger than the plaintext it protects.
              // Skip oversized envelopes (push services cap payload size) and
              // let the next sync fetch them instead.
              ...(message.content.length <= 3000
                ? { content: message.content }
                : {}),
              createdAt: message.createdAt,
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

  /** POST /conversations/:id/attachments */
  async createAttachmentUpload(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<unknown> {
    const body = CreateAttachmentUploadRequestSchema.parse(request.body ?? {});
    const userId = request.user?.userID;
    if (!userId) {
      return reply.code(401).send({ message: "Missing token" });
    }

    const result = await this.service.createAttachmentUpload({
      conversationId: (request.params as any).id,
      userId,
      mimeType: body.mimeType,
      size: body.size,
    });
    return reply.send(result);
  }

  /** GET /conversations/:id/messages/:messageId/attachment */
  async createAttachmentDownload(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<unknown> {
    const userId = request.user?.userID;
    if (!userId) {
      return reply.code(401).send({ message: "Missing token" });
    }

    const result = await this.service.createAttachmentDownload({
      conversationId: (request.params as any).id,
      messageId: (request.params as any).messageId,
      userId,
    });
    return reply.send(result);
  }
}
