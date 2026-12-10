/**
 * Single-table key conventions.
 *
 * The table has PK (HASH) and SK (RANGE), plus one overloaded GSI1. Each
 * access pattern that cannot be served by PK/SK directly gets its own
 * GSI1PK namespace; GSI1SK is chosen so queries can be sorted by time where
 * needed. Keeping this in one place prevents drift between repositories.
 */
export const GSI1 = {
  name: "GSI1",
  pk: "GSI1PK",
  sk: "GSI1SK",
} as const;

export function gsi1Key(pk: string, sk: string): Record<string, string> {
  return { [GSI1.pk]: pk, [GSI1.sk]: sk };
}

/** GSI1 partition-key namespaces. Prefixes are deliberately distinct. */
export const Gsi1Pk = {
  userList: "USERLIST#ALL",
  username: (username: string) => `USERNAME#${username}`,
  conversationList: "CONVLIST#ALL",
  channel: (channelId: string) => `CHANNEL#${channelId}`,
  participant: (userId: string) => `PARTICIPANT#${userId}`,
  messages: (conversationId: string) => `MESSAGES#${conversationId}`,
  pushSubscriptionsByUser: (userId: string) => `PUSHSUB#${userId}`,
} as const;

/** GSI1 sort keys. ISO timestamps sort lexicographically. */
export const Gsi1Sk = {
  user: (createdAt: string, userId: string) => `${createdAt}#USER#${userId}`,
  username: (userId: string) => `USER#${userId}`,
  conversation: (createdAt: string, conversationId: string) =>
    `${createdAt}#CONVERSATION#${conversationId}`,
  message: (createdAt: string, messageId: string) =>
    `${createdAt}#MESSAGE#${messageId}`,
  pushSubscription: (endpointHash: string) => `PUSHSUB#${endpointHash}`,
} as const;

/** Unique-lookup items stored in the base table (read with GetItem). */
export const LookupPk = {
  email: (email: string) => `EMAIL#${email}`,
  username: (username: string) => `USERNAME#${username}`,
} as const;

/**
 * Unread counters live in the conversation partition, one item per user. `ADD`
 * on `count` is atomic in DynamoDB, so concurrent sends cannot lose updates.
 * They are read back with Query(SK begins_with "UNREAD#").
 */
export const UnreadCounter = {
  skPrefix: "UNREAD#",
  sk: (userId: string) => `UNREAD#${userId}`,
  key: (conversationId: string, userId: string) => ({
    PK: `CONVERSATION#${conversationId}`,
    SK: `UNREAD#${userId}`,
  }),
  attribute: "count",
  /** Highest message timestamp the user has marked as read. */
  lastReadAtAttribute: "lastReadAt",
} as const;

/** Add time-sorted GSI keys to a message without changing its GetItem key. */
export function withMessageGsi1<
  T extends Record<string, unknown> & {
    SK: string;
    conversationId: string;
    createdAt: string;
  },
>(item: T): T {
  const messageId = item.SK.replace(/^MESSAGE#/, "");
  return {
    ...item,
    ...gsi1Key(
      Gsi1Pk.messages(item.conversationId),
      Gsi1Sk.message(item.createdAt, messageId),
    ),
  };
}
