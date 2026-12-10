import { BaseRepoPort } from "../base.repo.port";
import { Conversation } from "../../models/conversation.model";

export type ConversationKey = { PK: string; SK: string };

/**
 * Outcome of a mark-read transaction.
 * - `applied`: the read position advanced and the counter was replaced.
 * - `stale`: a newer read position is already stored, so nothing changed.
 * - `conflict`: the conversation changed concurrently; retry with fresh state.
 */
export type MarkReadResult = {
  status: "applied" | "stale" | "conflict";
  unread: number;
};

export interface ConversationRepoPort
  extends BaseRepoPort<Conversation, ConversationKey> {
  findById(id: string): Promise<Conversation | null>;
  listConversations(): Promise<Conversation[]>;
  findByChannelId(channelId: string): Promise<Conversation[]>;
  findByParticipant(userId: string): Promise<Conversation[]>;
  /** Atomic per-user unread counters for a conversation, keyed by userId. */
  getUnreadCounts(conversationId: string): Promise<Record<string, number>>;
  /**
   * Atomically move the user's read watermark to `readAt` and replace their
   * unread count. The write only applies when the stored watermark is older,
   * so an out-of-order request can never move the read position backwards.
   * The conversation `lastMessageId` snapshot also guards against a message
   * committed between the count query and this write.
   */
  markRead(
    conversationId: string,
    userId: string,
    unread: number,
    readAt: string,
    expectedLastMessageId?: string
  ): Promise<MarkReadResult>;
}
