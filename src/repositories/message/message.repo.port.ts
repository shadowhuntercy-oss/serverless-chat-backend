import { BaseRepoPort } from "../base.repo.port";
import { Message } from "../../models/message.model";

export type MessageKey = { PK: string; SK: string };

export interface MessagePageOptions {
  /** Maximum number of DynamoDB items to read in this page. */
  limit: number;
  /** Opaque key returned by the previous page, if any. */
  exclusiveStartKey?: Record<string, unknown>;
}

export interface MessagePage {
  items: Message[];
  lastEvaluatedKey?: Record<string, unknown>;
}

export interface MessageRepoPort
  extends BaseRepoPort<Message, MessageKey> {
  findById(conversationId: string, messageId: string): Promise<Message | null>;
  findByConversationId(conversationId: string): Promise<Message[]>;
  /** Newest-first page of messages for a conversation. */
  findByConversationIdPage(
    conversationId: string,
    options: MessagePageOptions
  ): Promise<MessagePage>;
  /** Count non-deleted messages after `after` that were sent by someone else. */
  countUnreadAfter(
    conversationId: string,
    userId: string,
    after: string
  ): Promise<number>;
}
