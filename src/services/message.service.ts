import { randomUUID } from "crypto";
import { MessageRepoPort } from "../repositories/message/message.repo.port";
import { withMessageGsi1 } from "../db/table-design";
import { ConversationRepoPort } from "../repositories/conversation/conversation.repo.port";
import { Message } from "../models/message.model";
import { WriteTransaction } from "../db/transaction";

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

  /**
   * Enqueue a message and its conversation metadata in the caller's
   * transaction. The caller commits (or rolls back) the unit of work.
   */
  async sendMessage(
    conversationId: string,
    input: { senderId: string; content: string },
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
      createdAt: now,
    };

    const recipients = conversation.participants.filter(
      (participantId) => participantId !== input.senderId
    );

    const unreadMessage = { ...(conversation.unreadMessage ?? {}) };
    for (const participantId of recipients) {
      unreadMessage[participantId] = (unreadMessage[participantId] ?? 0) + 1;
    }

    transaction.put(withMessageGsi1(message));
    transaction.update(
      { PK: conversation.PK, SK: conversation.SK },
      { lastMessage: input.content, unreadMessage }
    );

    return { message, recipients };
  }
}
