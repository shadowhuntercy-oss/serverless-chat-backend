import { randomUUID } from "crypto";
import {
  MessagePage,
  MessagePageOptions,
  MessageRepoPort,
} from "../repositories/message/message.repo.port";
import { UnreadCounter, withMessageGsi1 } from "../db/table-design";
import { ConversationRepoPort } from "../repositories/conversation/conversation.repo.port";
import { Message } from "../models/message.model";
import { WriteTransaction } from "../db/transaction";

function errorWithStatus(message: string, statusCode: number): Error {
  return Object.assign(new Error(message), { statusCode });
}

export class MessageService {
  constructor(
    private readonly messageRepo: MessageRepoPort,
    private readonly conversationRepo: ConversationRepoPort
  ) {}

  /** List messages for a conversation (sample data). */
  async listMessages(conversationId: string): Promise<Message[]> {
    const conversation = await this.conversationRepo.findById(conversationId);
    if (!conversation) {
      throw new Error(`Conversation ${conversationId} not found`);
    }
    return this.messageRepo.findByConversationId(conversationId);
  }

  /** One newest-first page of messages, following an opaque cursor. */
  async listMessagesPage(
    conversationId: string,
    options: MessagePageOptions
  ): Promise<MessagePage> {
    const conversation = await this.conversationRepo.findById(conversationId);
    if (!conversation) {
      throw new Error(`Conversation ${conversationId} not found`);
    }
    return this.messageRepo.findByConversationIdPage(conversationId, options);
  }

  /**
   * Enqueue a message and its conversation metadata in the caller's
   * transaction. The caller commits (or rolls back) the unit of work.
   */
  async sendMessage(
    conversationId: string,
    input: { senderId: string; content: string; encrypted?: boolean },
    transaction: WriteTransaction
  ): Promise<{ message: Message; recipients: string[] }> {
    const conversation = await this.conversationRepo.findById(conversationId);
    if (!conversation) {
      throw new Error(`Conversation ${conversationId} not found`);
    }

    const messageId = randomUUID();
    const now = new Date().toISOString();

    const message: Message = {
      PK: `CONVERSATION#${conversationId}`,
      SK: `MESSAGE#${messageId}`,
      conversationId,
      senderId: input.senderId,
      content: input.content,
      ...(input.encrypted ? { encrypted: true } : {}),
      createdAt: now,
    };

    const recipients = conversation.participants.filter(
      (participantId) => participantId !== input.senderId
    );

    // `ADD` on a per-user counter item is atomic in DynamoDB. The old
    // read-modify-write of conversation.unreadMessage could lose counts when
    // two messages were sent concurrently.
    transaction.put(withMessageGsi1(message));
    transaction.update(
      { PK: conversation.PK, SK: conversation.SK },
      {
        lastMessage: input.content,
        // Unique per send, so mark-read can use it as an optimistic version
        // even when two messages share the same millisecond.
        lastMessageId: message.SK,
        updatedAt: now,
      }
    );
    for (const participantId of recipients) {
      transaction.increment(
        UnreadCounter.key(conversationId, participantId),
        UnreadCounter.attribute,
        1
      );
    }

    return { message, recipients };
  }

  /**
   * Mark a conversation read up to `lastReadAt` (the timestamp of the newest
   * message the client has rendered). The unread counter is replaced with the
   * number of messages committed after that point, not blindly set to zero.
   *
   * `ConversationRepository.markRead` guards the write with the conversation's
   * `lastMessageId` snapshot. If a send commits in between, the condition fails
   * and this loop retries with a fresh conversation and message snapshot, so
   * the concurrent message stays unread instead of being lost.
   */
  async markRead(
    conversationId: string,
    userId: string,
    lastReadAt?: string
  ): Promise<{ unread: number }> {
    // Capture the cutoff once so a retry after a concurrent send does not mark
    // messages that arrived while this request was in flight as read.
    const readAt = lastReadAt ?? new Date().toISOString();
    const maxAttempts = 3;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const conversation = await this.conversationRepo.findById(conversationId);
      if (!conversation) {
        throw errorWithStatus(
          `Conversation ${conversationId} not found`,
          404
        );
      }
      if (!conversation.participants.includes(userId)) {
        throw errorWithStatus(
          `User ${userId} is not a participant of conversation ${conversationId}`,
          403
        );
      }

      const unread = await this.messageRepo.countUnreadAfter(
        conversationId,
        userId,
        readAt
      );
      const result = await this.conversationRepo.markRead(
        conversationId,
        userId,
        unread,
        readAt,
        conversation.lastMessageId
      );
      if (result.status === "applied" || result.status === "stale") {
        // `stale` means an out-of-order request is older than the read
        // position already stored; return the current count so the client
        // cannot locally resurrect unread messages it has already seen.
        return { unread: result.unread };
      }
    }

    throw errorWithStatus(
      `Conversation ${conversationId} changed while marking messages as read`,
      409
    );
  }
}
