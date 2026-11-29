import { BaseRepoPort } from "../base.repo.port";
import { Message } from "../../models/message.model";

export type MessageKey = { PK: string; SK: string };

export interface MessageRepoPort
  extends BaseRepoPort<Message, MessageKey> {
  findById(conversationId: string, messageId: string): Promise<Message | null>;
  findByConversationId(conversationId: string): Promise<Message[]>;
}
