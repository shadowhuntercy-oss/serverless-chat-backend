import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ConversationService } from "../../../src/services/conversation.service";
import { ConversationRepoMock } from "../../../src/repositories/conversation/conversation.repo.mock";
import { UserRepoMock } from "../../../src/repositories/user/user.repo.mock";
import { makeConversation, makeUser } from "../../helpers/fixtures";
import type { Conversation } from "../../../src/models/conversation.model";

describe("ConversationService (unit, with mock repos)", () => {
  let conversations: ConversationRepoMock;
  let users: UserRepoMock;
  let service: ConversationService;

  beforeEach(() => {
    conversations = new ConversationRepoMock();
    conversations.seed([
      makeConversation("conv1", {
        channelId: "c1",
        participants: ["u1", "u2"],
        createdAt: "2026-01-01T00:00:00.000Z",
      }),
      makeConversation("conv2", {
        channelId: "c2",
        participants: ["u2", "u3"],
        createdAt: "2026-01-02T00:00:00.000Z",
      }),
    ]);
    users = new UserRepoMock();
    users.seed([makeUser("u1"), makeUser("u2"), makeUser("u3")]);
    service = new ConversationService(conversations, users);
  });

  it("listConversations returns all conversations, newest first", async () => {
    const result = await service.listConversations();
    assert.deepEqual(
      result.map((c) => c.PK),
      ["CONVERSATION#conv2", "CONVERSATION#conv1"]
    );
  });

  it("getConversation returns the requested conversation", async () => {
    const result = await service.getConversation("conv1");
    assert.ok(result);
    assert.equal(result.channelId, "c1");
    assert.deepEqual(result.participants, ["u1", "u2"]);
  });

  it("getConversation returns null for an unknown id", async () => {
    assert.equal(await service.getConversation("missing"), null);
  });

  it("listConversationsByChannel filters by channel id", async () => {
    const result = await service.listConversationsByChannel("c2");
    assert.equal(result.length, 1);
    assert.equal(result[0].PK, "CONVERSATION#conv2");
  });

  it("listConversationsForUser filters by participant id", async () => {
    const result = await service.listConversationsForUser("u2");
    assert.deepEqual(
      result.map((c) => c.PK),
      ["CONVERSATION#conv2", "CONVERSATION#conv1"]
    );
  });

  it("fills default metadata for conversations written before the new fields", async () => {
    conversations.seed([
      {
        PK: "CONVERSATION#legacy",
        SK: "CONVERSATION#legacy",
        channelId: "c1",
        participants: ["u1"],
        createdAt: "2025-01-01T00:00:00.000Z",
      } as unknown as Conversation,
    ]);

    const result = await service.getConversation("legacy");
    assert.ok(result);
    assert.deepEqual(result.participantNames, []);
    assert.equal(result.lastMessage, "");
    assert.deepEqual(result.unreadMessage, {});
  });

  it("createConversation persists a valid conversation", async () => {
    const result = await service.createConversation("c3", ["u1", "u3"]);
    assert.deepEqual(result.errors, []);
    assert.ok(result.conversation);
    assert.equal(result.conversation.channelId, "c3");
    assert.deepEqual(result.conversation.participants, ["u1", "u3"]);
    assert.deepEqual(result.conversation.participantNames, ["user-u1", "user-u3"]);
    assert.equal(result.conversation.lastMessage, "");
    assert.deepEqual(result.conversation.unreadMessage, { u1: 0, u3: 0 });
    assert.match(result.conversation.PK, /^CONVERSATION#conv_\d+_[a-z0-9]+$/);

    const stored = await conversations.findById(
      result.conversation.PK.replace("CONVERSATION#", "")
    );
    assert.deepEqual(stored, result.conversation);
  });

  it("createConversation rejects unknown participants without writing", async () => {
    const result = await service.createConversation("c3", ["u1", "ghost", "phantom"]);
    assert.equal(result.conversation, null);
    assert.deepEqual(result.errors, [
      'User with ID "ghost" does not exist',
      'User with ID "phantom" does not exist',
    ]);
    assert.equal((await conversations.list()).length, 2);
  });

  it("createConversation generates unique ids for successive calls", async () => {
    const first = await service.createConversation("c3", ["u1"]);
    const second = await service.createConversation("c3", ["u1"]);
    assert.ok(first.conversation && second.conversation);
    assert.notEqual(first.conversation.PK, second.conversation.PK);
  });
});
