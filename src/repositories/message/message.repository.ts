import { ScanCommand } from "@aws-sdk/lib-dynamodb";
import { BaseRepository } from "../base.repository";
import { getDynamoDBDocumentClient } from "../../db/dynamodb.client";
import { Message } from "../../models/message.model";
import { MessageRepoPort, MessageKey } from "./message.repo.port";

export class MessageRepository extends BaseRepository<
  Message,
  MessageKey
> implements MessageRepoPort {
  constructor() {
    super({ client: getDynamoDBDocumentClient() });
  }

  static conversationPk(conversationId: string): string {
    return `CONVERSATION#${conversationId}`;
  }

  static messageSk(messageId: string): string {
    return `MESSAGE#${messageId}`;
  }

  static key(
    conversationId: string,
    messageId: string
  ): MessageKey {
    return {
      PK: MessageRepository.conversationPk(conversationId),
      SK: MessageRepository.messageSk(messageId),
    };
  }

  async findById(
    conversationId: string,
    messageId: string
  ): Promise<Message | null> {
    return this.getByKey(MessageRepository.key(conversationId, messageId));
  }

  async findByConversationId(conversationId: string): Promise<Message[]> {
    const items = await this.list({
      FilterExpression:
        "conversationId = :cid AND (attribute_not_exists(isDeleted) OR isDeleted = :false)",
      ExpressionAttributeValues: { ":cid": conversationId, ":false": false },
    });
    return items.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }
}
