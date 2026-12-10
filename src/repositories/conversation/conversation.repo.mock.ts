import { BaseRepoMock } from "../base.repo.mock";
import {
  ConversationRepoPort,
  ConversationKey,
  MarkReadResult,
} from "./conversation.repo.port";
import { Conversation } from "../../models/conversation.model";

export class ConversationRepoMock
  extends BaseRepoMock<Conversation, ConversationKey>
  implements ConversationRepoPort
{
  private readonly unread = new Map<string, Map<string, number>>();
  private readonly readAt = new Map<string, Map<string, string>>();

  /** Test helper: simulate an in-transaction DynamoDB `ADD` on a counter item. */
  async incrementUnread(
    conversationId: string,
    userId: string,
    amount: number
  ): Promise<void> {
    const counters = await this.countersFor(conversationId);
    counters.set(userId, (counters.get(userId) ?? 0) + amount);
  }

  private async countersFor(
    conversationId: string
  ): Promise<Map<string, number>> {
    let counters = this.unread.get(conversationId);
    if (!counters) {
      const conversation = await this.findById(conversationId);
      counters = new Map(
        Object.entries(conversation?.unreadMessage ?? {})
      );
      this.unread.set(conversationId, counters);
    }
    return counters;
  }

  async getUnreadCounts(conversationId: string): Promise<Record<string, number>> {
    return Object.fromEntries(await this.countersFor(conversationId));
  }

  async markRead(
    conversationId: string,
    userId: string,
    unread: number,
    readAt: string,
    expectedLastMessageId?: string
  ): Promise<MarkReadResult> {
    const conversation = await this.findById(conversationId);
    if (!conversation) return { status: "conflict", unread };

    const counters = await this.countersFor(conversationId);
    if (conversation.lastMessageId !== expectedLastMessageId) {
      return { status: "conflict", unread: counters.get(userId) ?? unread };
    }

    const watermarks = await this.readAtFor(conversationId);
    const previous = watermarks.get(userId);
    if (previous !== undefined && previous >= readAt) {
      return { status: "stale", unread: counters.get(userId) ?? 0 };
    }

    counters.set(userId, unread);
    watermarks.set(userId, readAt);
    return { status: "applied", unread };
  }

  private async readAtFor(
    conversationId: string
  ): Promise<Map<string, string>> {
    let watermarks = this.readAt.get(conversationId);
    if (!watermarks) {
      watermarks = new Map();
      this.readAt.set(conversationId, watermarks);
    }
    return watermarks;
  }

  async findById(id: string): Promise<Conversation | null> {
    return this.getByKey({ PK: `CONVERSATION#${id}`, SK: `CONVERSATION#${id}` });
  }

  async listConversations(): Promise<Conversation[]> {
    const items = await this.list();
    return items.sort(
      (a: Conversation, b: Conversation) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  async findByChannelId(channelId: string): Promise<Conversation[]> {
    const items = await this.list();
    return items
      .filter((c) => c.channelId === channelId)
      .sort(
        (a: Conversation, b: Conversation) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
  }

  async findByParticipant(userId: string): Promise<Conversation[]> {
    const items = await this.list();
    return items
      .filter((c) => c.participants.includes(userId))
      .sort(
        (a: Conversation, b: Conversation) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
  }
}
