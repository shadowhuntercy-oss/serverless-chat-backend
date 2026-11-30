import {
  BaseRepository,
  type BaseRepositoryOptions,
} from "../base.repository";
import { getDynamoDBDocumentClient } from "../../db/dynamodb.client";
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
    return this.getByKey(ConversationRepository.key(id));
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
}
