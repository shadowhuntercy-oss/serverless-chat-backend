import { BaseRepoPort } from "../base.repo.port";
import { Conversation } from "../../models/conversation.model";

export type ConversationKey = { PK: string; SK: string };

export interface ConversationRepoPort
  extends BaseRepoPort<Conversation, ConversationKey> {
  findById(id: string): Promise<Conversation | null>;
  listConversations(): Promise<Conversation[]>;
  findByChannelId(channelId: string): Promise<Conversation[]>;
  findByParticipant(userId: string): Promise<Conversation[]>;
}
