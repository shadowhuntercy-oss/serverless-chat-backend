import {
  BaseRepository,
  type BaseRepositoryOptions,
} from "../base.repository";
import { getDynamoDBDocumentClient } from "../../db/dynamodb.client";
import {
  GSI1,
  Gsi1Pk,
  withMessageGsi1,
} from "../../db/table-design";
import { Message } from "../../models/message.model";
import { MessageRepoPort, MessageKey } from "./message.repo.port";

export class MessageRepository extends BaseRepository<
  Message,
  MessageKey
> implements MessageRepoPort
{
  constructor(options: BaseRepositoryOptions = {}) {
    super(options);
  }

  static conversationPk(conversationId: string): string {
    return `CONVERSATION#${conversationId}`;
  }

  static messageSk(messageId: string): string {
    return `MESSAGE#${messageId}`;
  }

  static key(conversationId: string, messageId: string): MessageKey {
    return {
      PK: MessageRepository.conversationPk(conversationId),
      SK: MessageRepository.messageSk(messageId),
    };
  }

  /** Add the time-sorted GSI keys; base SK stays ID-based for GetItem. */
  static withGsi1(message: Message): Message {
    return withMessageGsi1(message);
  }

  override async put(item: Message): Promise<void> {
    await super.put(MessageRepository.withGsi1(item));
  }

  async findById(
    conversationId: string,
    messageId: string,
  ): Promise<Message | null> {
    return this.getByKey(MessageRepository.key(conversationId, messageId));
  }

  async findByConversationId(conversationId: string): Promise<Message[]> {
    const items = await this.queryAll({
      IndexName: GSI1.name,
      KeyConditionExpression: "#gsi1pk = :pk",
      ExpressionAttributeNames: { "#gsi1pk": GSI1.pk },
      ExpressionAttributeValues: {
        ":pk": Gsi1Pk.messages(conversationId),
      },
      ScanIndexForward: false,
    });

    return items.filter((message) => !message.isDeleted);
  }
}
