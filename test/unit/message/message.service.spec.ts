import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { MessageService } from "../../../src/services/message.service";
import { MessageRepoMock } from "../../../src/repositories/message/message.repo.mock";
import { ConversationRepoMock } from "../../../src/repositories/conversation/conversation.repo.mock";
import type { ConversationKey } from "../../../src/repositories/conversation/conversation.repo.port";
import type { Conversation } from "../../../src/models/conversation.model";
import type { Message } from "../../../src/models/message.model";
import { makeConversation, makeMessage } from "../../helpers/fixtures";
import { FakeTransaction } from "../../helpers/fake-transaction";

describe("MessageService (unit, with mock repos + transaction)", () => {
  let messages: MessageRepoMock;
  let conversations: ConversationRepoMock;
  let transaction: FakeTransaction;
  let service: MessageService;

  beforeEach(() => {
    conversations = new ConversationRepoMock();
    conversations.seed([makeConversation("conv1"), makeConversation("conv2")]);
    messages = new MessageRepoMock();
    messages.seed([
      makeMessage("conv1", "m1", {
        content: "older",
        createdAt: "2026-01-01T00:00:00.000Z",
      }),
      makeMessage("conv1", "m2", {
        senderId: "user-2",
        content: "newer",
        createdAt: "2026-01-02T00:00:00.000Z",
      }),
      makeMessage("conv2", "m3", { content: "other conversation" }),
    ]);
    transaction = new FakeTransaction(
      async (item) => {
        await messages.put(item as Message);
      },
      async (key, data) => {
        await conversations.update(
          key as ConversationKey,
          data as Partial<Conversation>
        );
      },
      async (key, attribute, amount) => {
        const pk = String(key.PK);
        const sk = String(key.SK);
        assert.equal(attribute, "count");
        assert.equal(amount, 1);
        assert.match(pk, /^CONVERSATION#/);
        assert.match(sk, /^UNREAD#/);
        await conversations.incrementUnread(
          pk.replace("CONVERSATION#", ""),
          sk.replace("UNREAD#", ""),
          amount
        );
      }
    );
    service = new MessageService(messages, conversations);
  });

  async function send(
    conversationId: string,
    input: { senderId: string; content: string }
  ): Promise<{ message: Message; recipients: string[] }> {
    const result = await service.sendMessage(conversationId, input, transaction);
    await transaction.commit();
    return result;
  }

  it("listMessages returns messages for the conversation, newest first", async () => {
    const result = await service.listMessages("conv1");
    assert.deepEqual(
      result.map((m) => m.SK),
      ["MESSAGE#m2", "MESSAGE#m1"]
    );
    assert.equal(result[0].content, "newer");
  });

  it("listMessages rejects an unknown conversation", async () => {
    await assert.rejects(
      service.listMessages("missing"),
      /Conversation missing not found/
    );
  });

  it("sendMessage enqueues writes and only persists them on commit", async () => {
    const before = (await messages.list()).length;
    const result = await service.sendMessage("conv1", {
      senderId: "user-3",
      content: "hi there",
    }, transaction);

    assert.deepEqual(result.recipients, ["user-1"]);
    assert.equal(transaction.puts.length, 1);
    assert.equal(transaction.updates.length, 1);
    assert.equal(transaction.increments.length, 1);
    assert.equal((await messages.list()).length, before);

    await transaction.commit();
    assert.equal((await messages.list()).length, before + 1);
    const stored = await messages.findById(
      "conv1",
      result.message.SK.replace("MESSAGE#", "")
    );
    assert.ok(stored);
    const { GSI1PK: _pk, GSI1SK: _sk, ...storedWithoutGsi } = stored as Record<string, unknown>;
    assert.deepEqual(storedWithoutGsi, result.message);
  });

  it("rollback discards all pending writes", async () => {
    const before = (await messages.list()).length;
    await service.sendMessage("conv1", { senderId: "user-3", content: "nope" }, transaction);
    transaction.rollback();

    assert.equal((await messages.list()).length, before);
    assert.equal((await conversations.findById("conv1"))?.lastMessage, "");
  });

  it("sendMessage persists a message with generated id and keys", async () => {
    const { message } = await send("conv1", {
      senderId: "user-3",
      content: "hi there",
    });

    assert.equal(message.conversationId, "conv1");
    assert.equal(message.senderId, "user-3");
    assert.equal(message.content, "hi there");
    assert.equal(message.PK, "CONVERSATION#conv1");
    assert.match(message.SK, /^MESSAGE#[0-9a-f-]{36}$/);
    assert.ok(new Date(message.createdAt).toISOString() === message.createdAt);

    const stored = await messages.findById(
      "conv1",
      message.SK.replace("MESSAGE#", "")
    );
    assert.ok(stored);
    assert.equal((stored as Record<string, unknown>).GSI1PK, "MESSAGES#conv1");
    assert.equal(
      (stored as Record<string, unknown>).GSI1SK,
      `${message.createdAt}#MESSAGE#${message.SK.replace("MESSAGE#", "")}`
    );
    const { GSI1PK: _pk, GSI1SK: _sk, ...storedWithoutGsi } = stored as Record<string, unknown>;
    assert.deepEqual(storedWithoutGsi, message);
  });

  it("sendMessage updates lastMessage and only increments non-senders on commit", async () => {
    await send("conv1", { senderId: "user-1", content: "first message" });
    let updated = await conversations.findById("conv1");
    assert.equal(updated?.lastMessage, "first message");
    // The sender's own unread count is not incremented.
    assert.deepEqual(await conversations.getUnreadCounts("conv1"), {
      "user-1": 0,
    });

    await send("conv1", { senderId: "user-3", content: "second message" });
    updated = await conversations.findById("conv1");
    assert.equal(updated?.lastMessage, "second message");
    assert.deepEqual(await conversations.getUnreadCounts("conv1"), {
      "user-1": 1,
    });
    // The legacy map is no longer read-modify-written by sendMessage.
    assert.deepEqual(updated?.unreadMessage, { "user-1": 0 });
  });

  it("sendMessage increments unread counts for all non-sender participants", async () => {
    conversations.seed([
      makeConversation("conv3", {
        participants: ["u1", "u2"],
        participantNames: ["user-u1", "user-u2"],
        unreadMessage: { u1: 2, u2: 0 },
        lastMessage: "old message",
      }),
    ]);

    const { recipients } = await send("conv3", { senderId: "u2", content: "new message" });
    assert.deepEqual(recipients, ["u1"]);

    const updated = await conversations.findById("conv3");
    assert.equal(updated?.lastMessage, "new message");
    assert.deepEqual(await conversations.getUnreadCounts("conv3"), {
      u1: 3,
      u2: 0,
    });
  });

  it("concurrent sends from a stale conversation do not lose increments", async () => {
    conversations.seed([
      makeConversation("conv4", {
        participants: ["u1", "u2"],
        unreadMessage: { u1: 0, u2: 0 },
      }),
    ]);

    // Both calls read the same conversation before either write is committed.
    await service.sendMessage("conv4", { senderId: "u2", content: "one" }, transaction);
    await service.sendMessage("conv4", { senderId: "u2", content: "two" }, transaction);
    assert.equal(transaction.increments.length, 2);
    await transaction.commit();

    assert.deepEqual(await conversations.getUnreadCounts("conv4"), {
      u1: 2,
      u2: 0,
    });
  });

  it("sendMessage makes the message discoverable through listMessages", async () => {
    const { message: sent } = await send("conv1", {
      senderId: "user-4",
      content: "brand new",
    });
    const listed = await service.listMessages("conv1");
    assert.equal(listed.length, 3);
    assert.ok(listed.some((m) => m.SK === sent.SK && m.content === "brand new"));
  });

  it("sendMessage rejects an unknown conversation without enqueuing writes", async () => {
    const before = (await messages.list()).length;
    await assert.rejects(
      service.sendMessage("missing", { senderId: "u1", content: "nope" }, transaction),
      /Conversation missing not found/
    );
    assert.equal(transaction.puts.length, 0);
    assert.equal(transaction.updates.length, 0);
    assert.equal(transaction.increments.length, 0);
    assert.equal((await messages.list()).length, before);
  });
});
