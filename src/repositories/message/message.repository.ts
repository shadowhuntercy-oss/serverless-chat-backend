import { QueryCommand } from "@aws-sdk/lib-dynamodb";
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
import {
  MessageRepoPort,
  MessageKey,
  MessagePage,
  MessagePageOptions,
} from "./message.repo.port";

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

  async findByConversationIdPage(
    conversationId: string,
    options: MessagePageOptions
  ): Promise<MessagePage> {
    const result = await this.client.send(
      new QueryCommand({
        TableName: this.getTableName(),
        IndexName: GSI1.name,
        KeyConditionExpression: "#gsi1pk = :pk",
        ExpressionAttributeNames: { "#gsi1pk": GSI1.pk },
        ExpressionAttributeValues: {
          ":pk": Gsi1Pk.messages(conversationId),
        },
        ScanIndexForward: false,
        Limit: options.limit,
        ...(options.exclusiveStartKey
          ? { ExclusiveStartKey: options.exclusiveStartKey }
          : {}),
      })
    );

    const items = ((result.Items as Message[] | undefined) ?? []).filter(
      (message) => !message.isDeleted
    );

    return {
      items,
      lastEvaluatedKey: result.LastEvaluatedKey as
        | Record<string, unknown>
        | undefined,
    };
  }

  async countUnreadAfter(
    conversationId: string,
    userId: string,
    after: string
  ): Promise<number> {
    // Read the conversation partition directly with ConsistentRead. A GSI
    // query would be eventually consistent, so a message committed moments
    // before mark-read could be missing from the count and then get cleared.
    const items = await this.queryAll({
      KeyConditionExpression: "#pk = :pk AND begins_with(#sk, :sk)",
      ExpressionAttributeNames: { "#pk": "PK", "#sk": "SK" },
      ExpressionAttributeValues: {
        ":pk": MessageRepository.conversationPk(conversationId),
        ":sk": "MESSAGE#",
      },
      ConsistentRead: true,
    });

    return items.filter(
      (message) =>
        !message.isDeleted &&
        message.senderId !== userId &&
        message.createdAt > after
    ).length;
  }
}
