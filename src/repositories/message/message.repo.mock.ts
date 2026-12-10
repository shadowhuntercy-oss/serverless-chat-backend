import { BaseRepoMock } from "../base.repo.mock";
import { MessageRepoPort, MessageKey } from "./message.repo.port";
import { Message } from "../../models/message.model";

export class MessageRepoMock
  extends BaseRepoMock<Message, MessageKey>
  implements MessageRepoPort
{
  async findById(
    conversationId: string,
    messageId: string
  ): Promise<Message | null> {
    return this.getByKey({
      PK: `CONVERSATION#${conversationId}`,
      SK: `MESSAGE#${messageId}`,
    });
  }

  async findByConversationId(conversationId: string): Promise<Message[]> {
    return (await this.list())
      .filter((m) => m.conversationId === conversationId)
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
  }

  async countUnreadAfter(
    conversationId: string,
    userId: string,
    after: string
  ): Promise<number> {
    return (await this.findByConversationId(conversationId)).filter(
      (message) =>
        !message.isDeleted &&
        message.senderId !== userId &&
        message.createdAt > after
    ).length;
  }
}
