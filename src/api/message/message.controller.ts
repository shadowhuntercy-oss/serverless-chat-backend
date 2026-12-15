import { FastifyReply, FastifyRequest } from "fastify";
import { ZodError } from "zod";
import { MessageService } from "../../services/message.service";
import { beginTransaction } from "../../db/transaction";
import { RealtimePort } from "../../clients/realtime/realtime.port";
import { TOPIC } from "../../clients/realtime/topics";
import { UnreadCounter } from "../../db/table-design";
import type { PushNotificationService } from "../../services/pushNotification.service";
import type { UserRepoPort } from "../../repositories/user/user.repo.port";
import {
  LinkPreviewQuerySchema,
  ListMessagesQuerySchema,
  MarkReadRequestSchema,
  MessageByIdParamsSchema,
  MessageParams,
  MessageParamsSchema,
  SendMessageRequest,
  SendMessageRequestSchema,
  SendMessagesBulkRequestSchema,
  CreateAttachmentUploadRequestSchema,
} from "./message.dto";
import { fetchLinkPreview } from "../../services/linkPreview.service";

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

  /** GET /link-preview?url=... */
  async getLinkPreview(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<unknown> {
    const userId = request.user?.userID;
    if (!userId) {
      return reply.code(401).send({ message: "Missing token" });
    }
    let url: string;
    try {
      url = LinkPreviewQuerySchema.parse(request.query ?? {}).url;
    } catch (error) {
      if (error instanceof ZodError) {
        return reply.code(400).send({ message: "A valid url query param is required" });
      }
      throw error;
    }

    try {
      return reply.send(await fetchLinkPreview(url));
    } catch (error) {
      const statusCode =
        error instanceof Error && typeof (error as Error & { statusCode?: number }).statusCode === "number"
          ? (error as Error & { statusCode: number }).statusCode
          : 502;
      return reply.code(statusCode).send({
        message: error instanceof Error ? error.message : "Unable to fetch link preview",
      });
    }
  }

  /** GET /conversations/:id/messages/:messageId */
  async getMessage(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<unknown> {
    const params = MessageByIdParamsSchema.parse(request.params);
    const userId = request.user?.userID;
    if (!userId) {
      return reply.code(401).send({ message: "Missing token" });
    }
    const message = await this.service.getMessageForUser(
      params.id,
      params.messageId,
      userId
    );
    return reply.send(message);
  }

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

  private async publishMessage(
    conversationId: string,
    senderId: string,
    message: any,
    recipients: string[]
  ): Promise<void> {
    if (this.realtime) {
      for (const userId of recipients) {
        try {
          await this.realtime.publish({
            channel: userId,
            event: TOPIC.PRIVATE_MESSAGE,
            payload: {
              conversationId,
              messageId: message.SK.replace(/^MESSAGE#/, ""),
              senderId: message.senderId,
              content: message.content,
              ...(message.encrypted ? { encrypted: true } : {}),
              ...(message.attachment ? { attachment: message.attachment } : {}),
              ...(message.linkPreview ? { linkPreview: message.linkPreview } : {}),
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
      const title = sender?.username
        ? `New message from ${sender.username}`
        : "New message";

      // Never leak ciphertext/plaintext into the notification body. For
      // encrypted messages the server cannot read the content anyway.
      const hasAttachment = Boolean(message.attachment);
      const bodyText = message.encrypted
        ? (hasAttachment ? "Sent a photo" : "Sent an encrypted message")
        : hasAttachment && !message.content
          ? "Sent a photo"
          : message.content.length > 120
            ? `${message.content.slice(0, 117)}...`
            : message.content;

      const url = `/messages?conversationId=${encodeURIComponent(conversationId)}`;

      // Web Push payloads must stay small (~4KB). Encrypted envelopes and
      // attachment metadata can exceed that limit, which prevents delivery.
      // The service worker can still sync the message after showing the alert.
      const includeContent =
        !message.encrypted &&
        !hasAttachment &&
        typeof message.content === "string" &&
        message.content.length <= 3000;

      for (const userId of recipients) {
        try {
          await this.pushNotifications.sendToUser(userId, {
            title,
            body: bodyText,
            url,
            conversationId,
            senderId,
            senderName: sender?.username,
            messageId: message.SK.replace(/^MESSAGE#/, ""),
            encrypted: message.encrypted,
            ...(includeContent ? { content: message.content } : {}),
            // Keep push payloads small: the full preview is restored from
            // realtime/sync, so only the URL is needed here.
            ...(message.linkPreview
              ? { linkPreview: { url: message.linkPreview.url } }
              : {}),
            createdAt: message.createdAt,
          });
        } catch (error) {
          console.error("Failed to send web push notification", error);
        }
      }
    }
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
          // Link metadata is supplied by the client (the server cannot inspect
          // encrypted content). It is treated as untrusted display metadata and
          // validated by the request schema before being stored.
          ...(body.linkPreview ? { linkPreview: body.linkPreview } : {}),
        },
        transaction
      );
      await transaction.commit();
      await this.publishMessage(params.id, senderId, message, recipients);
      return reply.code(201).send(message);
    } catch (error) {
      transaction.rollback();
      throw error;
    }
  }

  /**
   * POST /messages/bulk
   *
   * Flushes messages composed while offline. The client sends every queued
   * message in one request, already sorted by its original compose time, so the
   * server can persist them atomically and preserve that order.
   *
   * The conversation preview is only updated once per conversation, using the
   * last (newest) message for that conversation in the batch.
   */
  async sendMessagesBulk(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<unknown> {
    let body: ReturnType<typeof SendMessagesBulkRequestSchema.parse>;
    try {
      body = SendMessagesBulkRequestSchema.parse(request.body);
    } catch (error) {
      if (error instanceof ZodError) {
        return reply.code(400).send({
          message: "Invalid bulk message payload",
          errors: error.issues.map((issue) => issue.message),
        });
      }
      throw error;
    }

    const senderId = request.user?.userID;
    if (!senderId) {
      return reply.code(401).send({ message: "Missing token" });
    }

    // The last item per conversation updates its preview, so a batch that spans
    // several conversations still ends with the correct last message in each.
    const lastIndexByConversation = new Map<string, number>();
    body.messages.forEach((item, index) => {
      lastIndexByConversation.set(item.conversationId, index);
    });

    const transaction = beginTransaction();
    try {
      const created: Array<{
        message: any;
        recipients: string[];
        clientMessageId?: string;
      }> = [];

      // DynamoDB transactions allow only one operation per item. Several queued
      // messages can target the same unread counter, so aggregate the increments
      // and apply each counter once.
      const unreadIncrements = new Map<
        string,
        { conversationId: string; userId: string; count: number }
      >();

      for (let index = 0; index < body.messages.length; index++) {
        const item = body.messages[index];
        const isLastForConversation =
          lastIndexByConversation.get(item.conversationId) === index;
        const { message, recipients } = await this.service.sendMessage(
          item.conversationId,
          {
            senderId,
            content: item.content,
            encrypted: item.encrypted,
            attachment: item.attachment,
            ...(item.linkPreview ? { linkPreview: item.linkPreview } : {}),
            createdAt: item.createdAt,
          },
          transaction,
          {
            updateConversation: isLastForConversation,
            incrementUnread: false,
          }
        );
        for (const recipient of recipients) {
          const key = `${item.conversationId}\u0000${recipient}`;
          const entry = unreadIncrements.get(key);
          if (entry) {
            entry.count += 1;
          } else {
            unreadIncrements.set(key, {
              conversationId: item.conversationId,
              userId: recipient,
              count: 1,
            });
          }
        }
        created.push({
          message,
          recipients,
          clientMessageId: item.clientMessageId,
        });
      }

      for (const { conversationId, userId, count } of unreadIncrements.values()) {
        transaction.increment(
          UnreadCounter.key(conversationId, userId),
          UnreadCounter.attribute,
          count
        );
      }

      await transaction.commit();

      for (let index = 0; index < created.length; index++) {
        const item = created[index];
        await this.publishMessage(
          body.messages[index].conversationId,
          senderId,
          item.message,
          item.recipients
        );
      }

      return reply.code(201).send({
        messages: created.map((item) => ({
          ...item.message,
          ...(item.clientMessageId
            ? { clientMessageId: item.clientMessageId }
            : {}),
        })),
      });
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
