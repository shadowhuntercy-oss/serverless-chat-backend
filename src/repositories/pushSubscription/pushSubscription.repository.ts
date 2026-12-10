import { DeleteCommand } from "@aws-sdk/lib-dynamodb";
import { createHash } from "crypto";
import {
  BaseRepository,
  type BaseRepositoryOptions,
} from "../base.repository";
import {
  GSI1,
  Gsi1Pk,
  Gsi1Sk,
  gsi1Key,
} from "../../db/table-design";
import { PushSubscription } from "../../models/pushSubscription.model";
import {
  PushSubscriptionRepoPort,
  PushSubscriptionKey,
} from "./pushSubscription.repo.port";

export class PushSubscriptionRepository
  extends BaseRepository<PushSubscription, PushSubscriptionKey>
  implements PushSubscriptionRepoPort
{
  constructor(options: BaseRepositoryOptions = {}) {
    super(options);
  }

  static endpointHash(endpoint: string): string {
    return createHash("sha256").update(endpoint).digest("hex");
  }

  static pk(userId: string): string {
    return `USER#${userId}`;
  }

  static sk(endpoint: string): string {
    return `PUSHSUB#${PushSubscriptionRepository.endpointHash(endpoint)}`;
  }

  static key(userId: string, endpoint: string): PushSubscriptionKey {
    return {
      PK: PushSubscriptionRepository.pk(userId),
      SK: PushSubscriptionRepository.sk(endpoint),
    };
  }

  async putSubscription(item: PushSubscription): Promise<void> {
    const endpointHash = PushSubscriptionRepository.endpointHash(item.endpoint);
    await this.put({
      ...item,
      PK: PushSubscriptionRepository.pk(item.userId),
      SK: PushSubscriptionRepository.sk(item.endpoint),
      ...gsi1Key(
        Gsi1Pk.pushSubscriptionsByUser(item.userId),
        Gsi1Sk.pushSubscription(endpointHash)
      ),
    } as unknown as PushSubscription);
  }

  async listByUserId(userId: string): Promise<PushSubscription[]> {
    return this.queryAll({
      IndexName: GSI1.name,
      KeyConditionExpression: "#gsi1pk = :pk",
      ExpressionAttributeNames: { "#gsi1pk": GSI1.pk },
      ExpressionAttributeValues: {
        ":pk": Gsi1Pk.pushSubscriptionsByUser(userId),
      },
    }) as unknown as Promise<PushSubscription[]>;
  }

  async deleteByUserAndEndpoint(
    userId: string,
    endpoint: string
  ): Promise<void> {
    await this.client.send(
      new DeleteCommand({
        TableName: this.getTableName(),
        Key: PushSubscriptionRepository.key(userId, endpoint),
      })
    );
  }
}
