import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ConversationSchema } from "../../../src/models/conversation.model";

const base = {
  PK: "CONVERSATION#conv1",
  SK: "CONVERSATION#conv1",
  channelId: "c1",
  participants: ["u1"],
  createdAt: "2026-01-01T00:00:00.000Z",
};

describe("ConversationSchema (unit)", () => {
  it("defaults lastMessage, unreadMessage and participantNames", () => {
    const conversation = ConversationSchema.parse(base);
    assert.equal(conversation.lastMessage, "");
    assert.deepEqual(conversation.unreadMessage, {});
    assert.deepEqual(conversation.participantNames, []);
  });

  it("accepts populated conversation metadata", () => {
    const conversation = ConversationSchema.parse({
      ...base,
      participantNames: ["Alice"],
      lastMessage: "hello",
      unreadMessage: { u1: 2 },
    });
    assert.deepEqual(conversation.participantNames, ["Alice"]);
    assert.equal(conversation.lastMessage, "hello");
    assert.deepEqual(conversation.unreadMessage, { u1: 2 });
  });

  it("rejects negative unread counts", () => {
    assert.throws(() =>
      ConversationSchema.parse({ ...base, unreadMessage: { u1: -1 } })
    );
  });
});
