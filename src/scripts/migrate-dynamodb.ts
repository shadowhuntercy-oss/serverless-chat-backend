/**
 * Backfill a legacy `id`-keyed items table into the PK/SK + GSI1 design.
 *
 * Dry-run by default. Pass `--apply` to write to the target table; the target
 * should be a freshly created, empty table.
 *
 *   SOURCE_DYNAMODB_TABLE=serverless-dev-items \
 *   TARGET_DYNAMODB_TABLE=serverless-dev-items-v2 \
 *   pnpm migrate:db            # preview
 *
 *   ... pnpm migrate:db:apply  # write
 */
import {
  ScanCommand,
  TransactWriteCommand,
  type DynamoDBDocumentClient,
} from "@aws-sdk/lib-dynamodb";
import { createDynamoDBDocumentClient } from "../db/dynamodb.client";
import { withMessageGsi1 } from "../db/table-design";
import { UserRepository } from "../repositories/user/user.repository";
import { ChannelRepository } from "../repositories/channel/channel.repository";
import { ConversationRepository } from "../repositories/conversation/conversation.repository";
import { MessageRepository } from "../repositories/message/message.repository";
import type { User } from "../models/user.model";
import type { Channel } from "../models/channel.model";
import type { Conversation } from "../models/conversation.model";
import type { Message } from "../models/message.model";

export type LegacyItem = Record<string, unknown> & { id?: string };
export type MigrationEntry = { item: Record<string, unknown> };
export type MappedItem = { label: string; entries: MigrationEntry[] };

const createdAtOf = (item: LegacyItem): string =>
  typeof item.createdAt === "string"
    ? item.createdAt
    : new Date().toISOString();

const asString = (value: unknown, fallback = ""): string =>
  typeof value === "string" ? value : fallback;

/** Map one legacy item to the new entity + index/lookup items. */
export function mapLegacyItem(item: LegacyItem): MappedItem | null {
  const createdAt = createdAtOf(item);

  if (typeof item.username === "string" && typeof item.email === "string") {
    const id = asString(item.id, asString(item.PK).replace(/^USER#/, ""));
    const user = {
      PK: UserRepository.pk(id),
      SK: UserRepository.sk(id),
      username: item.username,
      email: item.email,
      passwordHash: asString(item.passwordHash),
      passwordSalt: asString(item.passwordSalt),
      createdAt,
      ...(item.isDeleted ? { isDeleted: Boolean(item.isDeleted) } : {}),
    } as User;
    return {
      label: `user#${id}`,
      entries: UserRepository.buildEntries(user, false),
    };
  }

  if (Array.isArray(item.participants) && typeof item.channelId === "string") {
    const id = asString(item.id, asString(item.PK).replace(/^CONVERSATION#/, ""));
    const conversation = {
      PK: ConversationRepository.pk(id),
      SK: ConversationRepository.sk(id),
      channelId: item.channelId,
      participants: item.participants.map((value) => String(value)),
      participantNames: Array.isArray(item.participantNames)
        ? item.participantNames.map((value) => String(value))
        : [],
      lastMessage: asString(item.lastMessage),
      unreadMessage:
        item.unreadMessage && typeof item.unreadMessage === "object"
          ? (item.unreadMessage as Record<string, number>)
          : {},
      createdAt,
      ...(item.isDeleted ? { isDeleted: Boolean(item.isDeleted) } : {}),
    } as Conversation;
    return {
      label: `conversation#${id}`,
      entries: [
        { item: conversation },
        ...ConversationRepository.links(conversation).map((link) => ({
          item: link,
        })),
        ...ConversationRepository.unreadCounters(conversation).map((counter) => ({
          item: counter,
        })),
      ],
    };
  }

  if (typeof item.conversationId === "string" && typeof item.content === "string") {
    const messageId = asString(item.id, asString(item.SK).replace(/^MESSAGE#/, ""));
    const message = {
      PK: MessageRepository.conversationPk(item.conversationId),
      SK: MessageRepository.messageSk(messageId),
      conversationId: item.conversationId,
      senderId: asString(item.senderId),
      content: item.content,
      createdAt,
      ...(item.isDeleted ? { isDeleted: Boolean(item.isDeleted) } : {}),
    } as Message;
    return {
      label: `message#${messageId}`,
      entries: [{ item: withMessageGsi1(message) }],
    };
  }

  if (typeof item.name === "string") {
    const id = asString(item.id, asString(item.PK).replace(/^CHANNEL#/, ""));
    const channel = {
      PK: ChannelRepository.pk(id),
      SK: ChannelRepository.sk(id),
      name: item.name,
      description: asString(item.description),
      createdAt,
    } as Channel;
    return { label: `channel#${id}`, entries: [{ item: channel }] };
  }

  return null;
}

async function scanAll(
  client: DynamoDBDocumentClient,
  tableName: string,
): Promise<LegacyItem[]> {
  const items: LegacyItem[] = [];
  let exclusiveStartKey: Record<string, unknown> | undefined;

  do {
    const result = await client.send(
      new ScanCommand({
        TableName: tableName,
        ExclusiveStartKey: exclusiveStartKey,
      }),
    );
    items.push(...((result.Items as LegacyItem[] | undefined) ?? []));
    exclusiveStartKey = result.LastEvaluatedKey;
  } while (exclusiveStartKey);

  return items;
}

async function migrate(): Promise<void> {
  const source = process.env.SOURCE_DYNAMODB_TABLE ?? "serverless-dev-items";
  const target = process.env.TARGET_DYNAMODB_TABLE ?? "serverless-dev-items-v2";
  const apply = process.argv.includes("--apply");
  const client = createDynamoDBDocumentClient();

  console.log(`${apply ? "Writing" : "Previewing"} migration ${source} -> ${target}`);
  const items = await scanAll(client, source);
  let mappedCount = 0;
  let itemCount = 0;
  let skipped = 0;

  for (const legacy of items) {
    const mapped = mapLegacyItem(legacy);
    if (!mapped) {
      skipped += 1;
      console.warn(`  skip unrecognised item id=${String(legacy.id)}`);
      continue;
    }

    mappedCount += 1;
    itemCount += mapped.entries.length;
    if (apply) {
      // DynamoDB allows at most 100 actions per transaction. Backfills are
      // one-off, so chunking is preferable to failing on large conversations.
      for (let i = 0; i < mapped.entries.length; i += 100) {
        await client.send(
          new TransactWriteCommand({
            TransactItems: mapped.entries.slice(i, i + 100).map((entry) => ({
              Put: { TableName: target, Item: entry.item },
            })),
          }),
        );
      }
    }
    console.log(
      `  ${mapped.label}: ${mapped.entries.length} item(s) ` +
        mapped.entries.map((entry) => (entry.item as { SK: string }).SK).join(", "),
    );
  }

  console.log(
    `Done: ${items.length} source item(s), ${mappedCount} mapped, ${itemCount} target item(s), ${skipped} skipped.`,
  );
  if (!apply) console.log("Dry run only; pass --apply to write.");
}

if (require.main === module) {
  migrate().catch((error) => {
    console.error("Migration failed:", error);
    process.exit(1);
  });
}
