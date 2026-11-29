import type { User } from "../../src/models/user.model";
import type { Conversation } from "../../src/models/conversation.model";
import type { Message } from "../../src/models/message.model";

export const SAMPLE_SALT = "01923456-789a-7bcd-8f01-23456789abcd";
export const SAMPLE_HASH = "a".repeat(60);

export function makeUser(id: string, overrides: Partial<User> = {}): User {
  return {
    PK: `USER#${id}`,
    SK: `USER#${id}`,
    username: `user-${id}`,
    email: `${id}@example.com`,
    passwordHash: SAMPLE_HASH,
    passwordSalt: SAMPLE_SALT,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

export function makeConversation(
  id: string,
  overrides: Partial<Conversation> = {}
): Conversation {
  return {
    PK: `CONVERSATION#${id}`,
    SK: `CONVERSATION#${id}`,
    channelId: "channel-1",
    participants: ["user-1"],
    participantNames: ["user-1"],
    lastMessage: "",
    unreadMessage: { "user-1": 0 },
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

export function makeMessage(
  conversationId: string,
  messageId: string,
  overrides: Partial<Message> = {}
): Message {
  return {
    PK: `CONVERSATION#${conversationId}`,
    SK: `MESSAGE#${messageId}`,
    conversationId,
    senderId: "user-1",
    content: "hello",
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}
