import { BaseRepoMock } from "../base.repo.mock";
import { ConversationRepoPort, ConversationKey } from "./conversation.repo.port";
import { Conversation } from "../../models/conversation.model";

export class ConversationRepoMock
  extends BaseRepoMock<Conversation, ConversationKey>
  implements ConversationRepoPort
{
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
