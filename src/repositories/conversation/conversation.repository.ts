import { TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import {
  BaseRepository,
  type BaseRepositoryOptions,
} from "../base.repository";
import {
  GSI1,
  Gsi1Pk,
  Gsi1Sk,
  UnreadCounter,
  gsi1Key,
} from "../../db/table-design";
import { Conversation } from "../../models/conversation.model";
import {
  ConversationRepoPort,
  ConversationKey,
  MarkReadResult,
} from "./conversation.repo.port";

type LinkItem = { conversationId: string };

export class ConversationRepository extends BaseRepository<
  Conversation,
  ConversationKey
> implements ConversationRepoPort
{
  constructor(options: BaseRepositoryOptions = {}) {
    super(options);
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

  /** One small item per secondary access pattern, all pointing at the entity. */
  static links(conversation: Conversation): Record<string, unknown>[] {
    const id = conversation.PK.replace(/^CONVERSATION#/, "");
    const base = { PK: ConversationRepository.pk(id), conversationId: id };
    const sortKey = Gsi1Sk.conversation(conversation.createdAt, id);

    return [
      {
        ...base,
        SK: "LINK#ALL",
        ...gsi1Key(Gsi1Pk.conversationList, sortKey),
      },
      {
        ...base,
        SK: `LINK#CHANNEL#${conversation.channelId}`,
        ...gsi1Key(Gsi1Pk.channel(conversation.channelId), sortKey),
      },
      ...Array.from(new Set(conversation.participants)).map((participantId) => ({
        ...base,
        SK: `LINK#PARTICIPANT#${participantId}`,
        ...gsi1Key(Gsi1Pk.participant(participantId), sortKey),
      })),
    ];
  }

  /**
   * One counter item per participant. DynamoDB `ADD` on `count` is atomic, so
   * these replace the read-modify-write of `conversation.unreadMessage`.
   */
  static unreadCounters(conversation: Conversation): Record<string, unknown>[] {
    const id = conversation.PK.replace(/^CONVERSATION#/, "");

    return Array.from(new Set(conversation.participants)).map((userId) => ({
      ...UnreadCounter.key(id, userId),
      conversationId: id,
      userId,
      [UnreadCounter.attribute]: conversation.unreadMessage?.[userId] ?? 0,
    }));
  }

  /** Keep the conversation, its GSI links and its unread counters consistent. */
  override async put(item: Conversation): Promise<void> {
    await this.putManyAtomic(
      [
        { item },
        ...ConversationRepository.links(item).map((link) => ({
          item: link as unknown as Conversation,
        })),
        ...ConversationRepository.unreadCounters(item).map((counter) => ({
          item: counter as unknown as Conversation,
        })),
      ],
    );
  }

  async findById(id: string): Promise<Conversation | null> {
    // Mark-read uses updatedAt as an optimistic version, so a stale read here
    // would make the transaction condition fail unnecessarily.
    return this.getByKey(ConversationRepository.key(id), {
      ConsistentRead: true,
    });
  }

  private async findByGsi1Pk(pk: string): Promise<Conversation[]> {
    const links = (await this.queryAll({
      IndexName: GSI1.name,
      KeyConditionExpression: "#gsi1pk = :pk",
      ExpressionAttributeNames: { "#gsi1pk": GSI1.pk },
      ExpressionAttributeValues: { ":pk": pk },
      ScanIndexForward: false,
    })) as unknown as LinkItem[];

    const conversations = await this.getMany(
      links.map((link) => ConversationRepository.key(link.conversationId)),
    );

    return conversations
      .filter((conversation) => !conversation.isDeleted)
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
  }

  async listConversations(): Promise<Conversation[]> {
    return this.findByGsi1Pk(Gsi1Pk.conversationList);
  }

  async findByChannelId(channelId: string): Promise<Conversation[]> {
    return this.findByGsi1Pk(Gsi1Pk.channel(channelId));
  }

  async findByParticipant(userId: string): Promise<Conversation[]> {
    return this.findByGsi1Pk(Gsi1Pk.participant(userId));
  }

  /** Read the atomic counters back from the conversation's own partition. */
  async getUnreadCounts(conversationId: string): Promise<Record<string, number>> {
    const counters = (await this.queryAll({
      KeyConditionExpression: "#pk = :pk AND begins_with(#sk, :sk)",
      ExpressionAttributeNames: { "#pk": "PK", "#sk": "SK" },
      ExpressionAttributeValues: {
        ":pk": ConversationRepository.pk(conversationId),
        ":sk": UnreadCounter.skPrefix,
      },
    })) as unknown as Array<{ SK: string; count: number }>;

    return Object.fromEntries(
      counters.map((counter) => [
        counter.SK.replace(/^UNREAD#/, ""),
        counter.count,
      ]),
    );
  }

  /**
   * Move one user's read watermark forward and replace their unread count in a
   * single transaction.
   *
   * The conversation ConditionCheck requires the same `lastMessageId` the
   * caller read before counting, so a send committed in between cancels this
   * write and the service retries. The ID is unique per send, so this remains
   * correct even when two messages share a millisecond timestamp. The counter
   * Update is additionally conditional on the stored watermark being older
   * than `readAt`, which makes the operation monotonic even when two mark-read
   * requests finish out of order: the later-positioned request can never be
   * undone by an in-flight older one.
   */
  async markRead(
    conversationId: string,
    userId: string,
    unread: number,
    readAt: string,
    expectedLastMessageId?: string
  ): Promise<MarkReadResult> {
    const hasLastMessageId = expectedLastMessageId !== undefined;

    try {
      await this.client.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              ConditionCheck: {
                TableName: this.getTableName(),
                Key: ConversationRepository.key(conversationId),
                ConditionExpression: hasLastMessageId
                  ? "attribute_exists(#pk) AND #lastMessageId = :lastMessageId"
                  : "attribute_exists(#pk) AND attribute_not_exists(#lastMessageId)",
                ExpressionAttributeNames: {
                  "#pk": "PK",
                  "#lastMessageId": "lastMessageId",
                },
                ...(hasLastMessageId
                  ? {
                      ExpressionAttributeValues: {
                        ":lastMessageId": expectedLastMessageId,
                      },
                    }
                  : {}),
              },
            },
            {
              Update: {
                TableName: this.getTableName(),
                Key: UnreadCounter.key(conversationId, userId),
                UpdateExpression: "SET #count = :unread, #lastReadAt = :readAt",
                ConditionExpression:
                  "attribute_not_exists(#lastReadAt) OR #lastReadAt <= :readAt",
                ExpressionAttributeNames: {
                  "#count": UnreadCounter.attribute,
                  "#lastReadAt": UnreadCounter.lastReadAtAttribute,
                },
                ExpressionAttributeValues: {
                  ":unread": unread,
                  ":readAt": readAt,
                },
              },
            },
          ],
        })
      );
      return { status: "applied", unread };
    } catch (error) {
      if (
        !(error instanceof Error) ||
        error.name !== "TransactionCanceledException"
      ) {
        throw error;
      }

      // Either the conversation moved (a concurrent send) or another request
      // already advanced the watermark. Re-read the counter to tell them apart.
      const current = await this.getUnreadState(conversationId, userId);
      if (current?.lastReadAt && current.lastReadAt >= readAt) {
        return { status: "stale", unread: current.count };
      }
      return { status: "conflict", unread: current?.count ?? unread };
    }
  }

  /** Consistent read of one user's counter and read watermark. */
  private async getUnreadState(
    conversationId: string,
    userId: string
  ): Promise<{ count: number; lastReadAt?: string } | null> {
    const item = await this.getByKey(
      UnreadCounter.key(conversationId, userId) as ConversationKey,
      { ConsistentRead: true }
    );
    if (!item) return null;

    const counter = item as unknown as Record<string, unknown>;
    return {
      count: (counter[UnreadCounter.attribute] as number | undefined) ?? 0,
      lastReadAt: counter[UnreadCounter.lastReadAtAttribute] as
        | string
        | undefined,
    };
  }
}
