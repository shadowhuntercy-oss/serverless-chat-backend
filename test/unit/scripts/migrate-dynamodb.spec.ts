import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mapLegacyItem } from "../../../src/scripts/migrate-dynamodb";

describe("legacy DynamoDB item mapping", () => {
  it("maps a user to its entity, listing and unique lookup items", () => {
    const mapped = mapLegacyItem({
      id: "u1",
      username: "alice",
      email: "alice@example.com",
      passwordHash: "a".repeat(60),
      passwordSalt: "01923456-789a-7bcd-8f01-23456789abcd",
      createdAt: "2026-01-01T00:00:00.000Z",
    });

    assert.ok(mapped);
    assert.deepEqual(
      mapped.entries.map((entry) => (entry.item as { SK: string }).SK),
      ["USER#u1", "LISTING#u1", "EMAIL#alice@example.com", "USERNAME#alice"],
    );
    const listing = mapped.entries[1].item as Record<string, unknown>;
    assert.equal(listing.GSI1PK, "USERLIST#ALL");
    assert.equal(listing.GSI1SK, "2026-01-01T00:00:00.000Z#USER#u1");
  });

  it("maps a conversation to its links for channel, participants and all", () => {
    const mapped = mapLegacyItem({
      id: "conv1",
      channelId: "c1",
      participants: ["u1", "u2"],
      participantNames: ["alice", "bob"],
      lastMessage: "hi",
      unreadMessage: { u1: 0, u2: 1 },
      createdAt: "2026-01-02T00:00:00.000Z",
    });

    assert.ok(mapped);
    assert.deepEqual(
      mapped.entries.map((entry) => (entry.item as { SK: string }).SK),
      [
        "CONVERSATION#conv1",
        "LINK#ALL",
        "LINK#CHANNEL#c1",
        "LINK#PARTICIPANT#u1",
        "LINK#PARTICIPANT#u2",
        "UNREAD#u1",
        "UNREAD#u2",
      ],
    );
    const participantLink = mapped.entries[4].item as Record<string, unknown>;
    assert.equal(participantLink.GSI1PK, "PARTICIPANT#u2");
    const counters = mapped.entries.slice(-2).map((entry) => entry.item);
    assert.deepEqual(
      counters.map((item) => ({
        SK: item.SK,
        count: (item as Record<string, unknown>).count,
      })),
      [
        { SK: "UNREAD#u1", count: 0 },
        { SK: "UNREAD#u2", count: 1 },
      ],
    );
  });

  it("maps a message with a time-sorted GSI key", () => {
    const mapped = mapLegacyItem({
      id: "m1",
      conversationId: "conv1",
      senderId: "u1",
      content: "hello",
      createdAt: "2026-01-03T00:00:00.000Z",
    });

    assert.ok(mapped);
    const item = mapped.entries[0].item as Record<string, unknown>;
    assert.equal(item.PK, "CONVERSATION#conv1");
    assert.equal(item.SK, "MESSAGE#m1");
    assert.equal(item.GSI1PK, "MESSAGES#conv1");
    assert.equal(item.GSI1SK, "2026-01-03T00:00:00.000Z#MESSAGE#m1");
  });

  it("maps a channel and ignores unknown item shapes", () => {
    const channel = mapLegacyItem({
      id: "c1",
      name: "general",
      description: "General",
      createdAt: "2026-01-04T00:00:00.000Z",
    });
    assert.ok(channel);
    assert.equal(channel.entries[0].item.PK, "CHANNEL#c1");

    assert.equal(mapLegacyItem({ id: "unknown", foo: "bar" }), null);
  });
});
