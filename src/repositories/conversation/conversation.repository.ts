import { ScanCommand } from "@aws-sdk/lib-dynamodb";
import { BaseRepository } from "../base.repository";
import { getDynamoDBDocumentClient } from "../../db/dynamodb.client";
import { Conversation } from "../../models/conversation.model";
import {
  ConversationRepoPort,
  ConversationKey,
} from "./conversation.repo.port";

export class ConversationRepository extends BaseRepository<
  Conversation,
  ConversationKey
> implements ConversationRepoPort {
  constructor() {
    super({ client: getDynamoDBDocumentClient() });
  }

  static pk(id: string): string {
    return `CONVERSATION#${id}`;
  }

  static sk(id: string): string {
    return `CONVERSATION#${id}`;
  }

  static key(id: string): ConversationKey {
    return { PK: ConversationRepository.pk(id), SK: ConversationRepository.sk(id) };
  }

  async findById(id: string): Promise<Conversation | null> {
    return this.getByKey(ConversationRepository.key(id));
  }

  async listConversations(): Promise<Conversation[]> {
    const items = await this.list({
      FilterExpression: "attribute_not_exists(isDeleted) OR isDeleted = :false",
      ExpressionAttributeValues: { ":false": false },
    });
    return items.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  async findByChannelId(channelId: string): Promise<Conversation[]> {
    const items = await this.list({
      FilterExpression:
        "channelId = :cid AND (attribute_not_exists(isDeleted) OR isDeleted = :false)",
      ExpressionAttributeValues: { ":cid": channelId, ":false": false },
    });
    return items.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  async findByParticipant(userId: string): Promise<Conversation[]> {
    const items = await this.list({
      FilterExpression:
        "contains(participants, :uid) AND (attribute_not_exists(isDeleted) OR isDeleted = :false)",
      ExpressionAttributeValues: { ":uid": userId, ":false": false },
    });
    return items.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }
}
