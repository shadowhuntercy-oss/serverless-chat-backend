import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import type { FastifyInstance } from "fastify";
import { buildTestApp, realtimeMock, runId, TestDbCleanup } from "../helpers/http-app";
import { createRequest, type TestRequest } from "../helpers/request";
import { signToken } from "../../../src/services/auth.service";
import { ConversationRepository } from "../../../src/repositories/conversation/conversation.repository";
import { MessageRepository } from "../../../src/repositories/message/message.repository";
import { makeConversation } from "../../helpers/fixtures";
import { TOPIC } from "../../../src/clients/realtime/topics";

describe("HTTP /conversations/:id/messages (real repositories + test DynamoDB)", () => {
  let app: FastifyInstance;
  let request: TestRequest;
  let conversations: ConversationRepository;
  let messages: MessageRepository;
  let cleanup: TestDbCleanup;
  let token: string;

  before(async () => {
    app = buildTestApp();
    request = await createRequest(app);
    conversations = new ConversationRepository();
    messages = new MessageRepository();
    cleanup = new TestDbCleanup();
    realtimeMock.clear();
    token = await signToken({ username: "tester", userID: "tester", channelID: "" });
  });

  after(async () => {
    await cleanup.cleanup();
    await app.close();
  });

  async function seedConversation(
    participants: string[] = ["user-1"]
  ): Promise<string> {
    const id = runId("conv");
    const conversation = makeConversation(id, {
      participants,
      participantNames: participants,
      unreadMessage: Object.fromEntries(participants.map((p) => [p, 0])),
    });
    await conversations.create(conversation);
    cleanup.track(conversation);
    return id;
  }

  it("POST /conversations/:id/messages stores the message", async () => {
    const conversationId = await seedConversation();
    const response = await request
      .post(`/conversations/${conversationId}/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "hello over HTTP", senderId: "user-1" });

    assert.equal(response.statusCode, 201);
    assert.equal(response.body.conversationId, conversationId);
    assert.equal(response.body.content, "hello over HTTP");

    const messageId = response.body.SK.replace("MESSAGE#", "");
    const stored = await messages.findById(conversationId, messageId);
    assert.ok(stored);
    cleanup.track(stored);

    const conversationResponse = await request
      .get(`/conversations/${conversationId}`)
      .set("Authorization", `Bearer ${token}`);
    assert.equal(conversationResponse.statusCode, 200);
    assert.equal(conversationResponse.body.lastMessage, "hello over HTTP");
    assert.deepEqual(conversationResponse.body.unreadMessage, { "user-1": 1 });

    assert.equal(realtimeMock.events.length, 1);
    assert.equal(realtimeMock.events[0].channel, "user-1");
    assert.equal(realtimeMock.events[0].event, TOPIC.PRIVATE_MESSAGE);
    assert.deepEqual(realtimeMock.events[0].payload, {
      conversationId,
      messageId,
      senderId: response.body.senderId,
      content: "hello over HTTP",
      createdAt: response.body.createdAt,
    });
  });

  it("persists client-provided link metadata with the message", async () => {
    const conversationId = await seedConversation();
    const linkPreview = {
      url: "https://example.com/story",
      title: "Example story",
      description: "A short summary",
      image: "https://example.com/cover.png",
      siteName: "Example",
    };
    const response = await request
      .post(`/conversations/${conversationId}/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "Read this: https://example.com/story", linkPreview });

    assert.equal(response.statusCode, 201);
    assert.deepEqual(response.body.linkPreview, linkPreview);

    const stored = await messages.findById(conversationId, response.body.SK.replace("MESSAGE#", ""));
    assert.ok(stored);
    cleanup.track(stored);
    assert.deepEqual(stored.linkPreview, linkPreview);
    const payload = realtimeMock.events.at(-1)?.payload as
      | { linkPreview?: unknown }
      | undefined;
    assert.deepEqual(payload?.linkPreview, linkPreview);
  });

  it("GET /conversations/:id/messages/:messageId returns one stored message", async () => {
    const conversationId = await seedConversation(["tester"]);
    const sent = await messages.create({
      PK: `CONVERSATION#${conversationId}`,
      SK: `MESSAGE#${runId("msg")}`,
      conversationId,
      senderId: "user-1",
      content: "single message",
      createdAt: new Date().toISOString(),
    });
    cleanup.track(sent);

    const response = await request
      .get(
        `/conversations/${conversationId}/messages/${sent.SK.replace("MESSAGE#", "")}`,
      )
      .set("Authorization", `Bearer ${token}`);

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.SK, sent.SK);
    assert.equal(response.body.content, "single message");
  });

  it("GET /conversations/:id/messages/:messageId rejects non-participants", async () => {
    const conversationId = await seedConversation();
    const response = await request
      .get(`/conversations/${conversationId}/messages/missing`)
      .set("Authorization", `Bearer ${token}`);
    assert.equal(response.statusCode, 403);
  });

  it("GET /link-preview requires auth and validates the url", async () => {
    const unauthenticated = await request.get("/link-preview?url=https://example.com");
    assert.equal(unauthenticated.statusCode, 401);

    const invalid = await request
      .get("/link-preview?url=not-a-url")
      .set("Authorization", `Bearer ${token}`);
    assert.equal(invalid.statusCode, 400);
  });

  it("excludes the JWT user from unread increments and ignores a spoofed senderId", async () => {
    const id = runId("conv");
    const conversation = makeConversation(id, {
      participants: ["user-1", "tester"],
      participantNames: ["user-1", "tester"],
      unreadMessage: { "user-1": 0, tester: 0 },
    });
    await conversations.create(conversation);
    cleanup.track(conversation);

    const response = await request
      .post(`/conversations/${id}/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "from the JWT user", senderId: "user-1" });

    assert.equal(response.statusCode, 201);
    assert.equal(response.body.senderId, "tester");

    const stored = await messages.findById(id, response.body.SK.replace("MESSAGE#", ""));
    assert.ok(stored);
    cleanup.track(stored);

    const after = await request
      .get(`/conversations/${id}`)
      .set("Authorization", `Bearer ${token}`);
    assert.equal(after.statusCode, 200);
    assert.deepEqual(after.body.unreadMessage, { "user-1": 1, tester: 0 });
    assert.deepEqual(
      realtimeMock.events.at(-1)?.payload,
      {
        conversationId: id,
        messageId: response.body.SK.replace("MESSAGE#", ""),
        senderId: "tester",
        content: "from the JWT user",
        createdAt: response.body.createdAt,
      },
    );
  });

  it("POST /conversations/:id/read resets only the authenticated user's unread counter", async () => {
    const id = runId("conv");
    const conversation = makeConversation(id, {
      participants: ["tester", "user-1"],
      participantNames: ["tester", "user-1"],
      unreadMessage: { tester: 0, "user-1": 0 },
    });
    await conversations.create(conversation);
    cleanup.track(conversation);

    const senderToken = await signToken({
      username: "user-1",
      userID: "user-1",
      channelID: "",
    });
    const sent = await request
      .post(`/conversations/${id}/messages`)
      .set("Authorization", `Bearer ${senderToken}`)
      .send({ content: "for tester" });

    assert.equal(sent.statusCode, 201);
    cleanup.track({ PK: `CONVERSATION#${id}`, SK: sent.body.SK });

    const before = await request
      .get(`/conversations/${id}`)
      .set("Authorization", `Bearer ${token}`);
    assert.deepEqual(before.body.unreadMessage, {
      tester: 1,
      "user-1": 0,
    });

    // Reading before the message keeps it unread.
    const stillUnread = await request
      .post(`/conversations/${id}/read`)
      .set("Authorization", `Bearer ${token}`)
      .send({ lastReadAt: "2026-01-01T00:00:00.000Z" });
    assert.equal(stillUnread.statusCode, 200);
    assert.equal(stillUnread.body.unread, 1);

    // Reading through the message clears it atomically.
    const read = await request
      .post(`/conversations/${id}/read`)
      .set("Authorization", `Bearer ${token}`)
      .send({ lastReadAt: sent.body.createdAt });
    assert.equal(read.statusCode, 200);
    assert.equal(read.body.unread, 0);

    const after = await request
      .get(`/conversations/${id}`)
      .set("Authorization", `Bearer ${token}`);
    assert.deepEqual(after.body.unreadMessage, {
      tester: 0,
      "user-1": 0,
    });
  });

  it("POST /conversations/:id/read rejects users outside the conversation", async () => {
    const id = runId("conv");
    const conversation = makeConversation(id, {
      participants: ["user-1"],
      participantNames: ["user-1"],
      unreadMessage: { "user-1": 0 },
    });
    await conversations.create(conversation);
    cleanup.track(conversation);

    const response = await request
      .post(`/conversations/${id}/read`)
      .set("Authorization", `Bearer ${token}`)
      .send({});

    assert.equal(response.statusCode, 403);
  });

  it("GET /conversations/:id/messages returns stored messages", async () => {
    const conversationId = await seedConversation();
    const sent = await messages.create({
      PK: `CONVERSATION#${conversationId}`,
      SK: `MESSAGE#${runId("msg")}`,
      conversationId,
      senderId: runId("sender"),
      content: "seeded message",
      createdAt: new Date().toISOString(),
    });
    cleanup.track(sent);

    const response = await request
      .get(`/conversations/${conversationId}/messages`)
      .set("Authorization", `Bearer ${token}`);

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.messages.length, 1);
    assert.equal(response.body.messages[0].SK, sent.SK);
    assert.equal(response.body.nextCursor, null);
  });

  it("GET /conversations/:id/messages paginates newest-first", async () => {
    const conversationId = await seedConversation();
    const now = Date.now();
    const created: string[] = [];
    for (let index = 0; index < 3; index++) {
      const message = await messages.create({
        PK: `CONVERSATION#${conversationId}`,
        SK: `MESSAGE#${runId(`msg-${index}`)}`,
        conversationId,
        senderId: runId("sender"),
        content: `page message ${index}`,
        createdAt: new Date(now + index).toISOString(),
      });
      cleanup.track(message);
      created.push(message.SK);
    }

    const first = await request
      .get(`/conversations/${conversationId}/messages?limit=2`)
      .set("Authorization", `Bearer ${token}`);
    assert.equal(first.statusCode, 200);
    assert.deepEqual(
      first.body.messages.map((message: { SK: string }) => message.SK),
      [created[2], created[1]]
    );
    assert.equal(typeof first.body.nextCursor, "string");

    const second = await request
      .get(
        `/conversations/${conversationId}/messages?limit=2&cursor=${encodeURIComponent(
          first.body.nextCursor
        )}`
      )
      .set("Authorization", `Bearer ${token}`);
    assert.equal(second.statusCode, 200);
    assert.deepEqual(
      second.body.messages.map((message: { SK: string }) => message.SK),
      [created[0]]
    );
    assert.equal(second.body.nextCursor, null);
  });

  it("returns an error for a missing conversation", async () => {
    const missingId = runId("missing");
    const response = await request
      .get(`/conversations/${missingId}/messages`)
      .set("Authorization", `Bearer ${token}`);
    assert.ok(response.statusCode >= 400);
  });

  it("does not publish a realtime event when message creation fails", async () => {
    const missingId = runId("missing");
    const before = realtimeMock.events.length;
    const response = await request
      .post(`/conversations/${missingId}/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "nope" });

    assert.ok(response.statusCode >= 400);
    assert.equal(realtimeMock.events.length, before);
  });

  it("message routes require a Bearer token", async () => {
    const conversationId = await seedConversation();
    const response = await request
      .get(`/conversations/${conversationId}/messages`);
    assert.equal(response.statusCode, 401);
  });

  it("POST /messages/bulk preserves compose order and echoes client ids", async () => {
    const id = runId("conv");
    const conversation = makeConversation(id, {
      participants: ["tester", "user-1"],
      participantNames: ["tester", "user-1"],
      unreadMessage: { tester: 0, "user-1": 0 },
    });
    await conversations.create(conversation);
    cleanup.track(conversation);

    const createdAt = [
      "2026-02-01T10:00:00.000Z",
      "2026-02-01T10:00:01.000Z",
      "2026-02-01T10:00:02.000Z",
    ];
    const response = await request
      .post("/messages/bulk")
      .set("Authorization", `Bearer ${token}`)
      .send({
        messages: [
          { conversationId: id, content: "first", createdAt: createdAt[0], clientMessageId: "local-1" },
          { conversationId: id, content: "second", createdAt: createdAt[1], clientMessageId: "local-2" },
          { conversationId: id, content: "third", createdAt: createdAt[2], clientMessageId: "local-3" },
        ],
      });

    assert.equal(response.statusCode, 201);
    assert.deepEqual(
      response.body.messages.map((message: { content: string }) => message.content),
      ["first", "second", "third"]
    );
    assert.deepEqual(
      response.body.messages.map(
        (message: { clientMessageId?: string }) => message.clientMessageId
      ),
      ["local-1", "local-2", "local-3"]
    );
    assert.deepEqual(
      response.body.messages.map((message: { createdAt: string }) => message.createdAt),
      createdAt
    );

    for (const message of response.body.messages) {
      cleanup.track({ PK: `CONVERSATION#${id}`, SK: message.SK });
    }

    const stored = await request
      .get(`/conversations/${id}/messages`)
      .set("Authorization", `Bearer ${token}`);
    assert.equal(stored.statusCode, 200);
    assert.deepEqual(
      stored.body.messages.map((message: { content: string }) => message.content),
      ["third", "second", "first"]
    );

    const after = await request
      .get(`/conversations/${id}`)
      .set("Authorization", `Bearer ${token}`);
    assert.equal(after.body.lastMessage, "third");
    assert.deepEqual(after.body.unreadMessage, { tester: 0, "user-1": 3 });
    const storedConversation = await conversations.findById(id);
    assert.equal(storedConversation?.lastMessageId, response.body.messages[2].SK);

    assert.deepEqual(
      realtimeMock.events
        .slice(-3)
        .map((event) => (event.payload as { content: string }).content),
      ["first", "second", "third"]
    );
  });

  it("POST /messages/bulk updates each conversation preview once", async () => {
    const firstId = runId("conv");
    const secondId = runId("conv");
    for (const id of [firstId, secondId]) {
      const conversation = makeConversation(id, {
        participants: ["tester", "user-1"],
        participantNames: ["tester", "user-1"],
        unreadMessage: { tester: 0, "user-1": 0 },
      });
      await conversations.create(conversation);
      cleanup.track(conversation);
    }

    const response = await request
      .post("/messages/bulk")
      .set("Authorization", `Bearer ${token}`)
      .send({
        messages: [
          { conversationId: firstId, content: "first-a", createdAt: "2026-02-02T10:00:00.000Z" },
          { conversationId: secondId, content: "only-b", createdAt: "2026-02-02T10:00:01.000Z" },
          { conversationId: firstId, content: "last-a", createdAt: "2026-02-02T10:00:02.000Z" },
        ],
      });

    assert.equal(response.statusCode, 201);
    for (const message of response.body.messages) {
      cleanup.track({ PK: `CONVERSATION#${message.conversationId}`, SK: message.SK });
    }

    const first = await request
      .get(`/conversations/${firstId}`)
      .set("Authorization", `Bearer ${token}`);
    const second = await request
      .get(`/conversations/${secondId}`)
      .set("Authorization", `Bearer ${token}`);

    assert.equal(first.body.lastMessage, "last-a");
    assert.equal(second.body.lastMessage, "only-b");
    assert.deepEqual(first.body.unreadMessage, { tester: 0, "user-1": 2 });
    assert.deepEqual(second.body.unreadMessage, { tester: 0, "user-1": 1 });
    assert.equal(
      (await conversations.findById(firstId))?.lastMessageId,
      response.body.messages[2].SK
    );
    assert.equal(
      (await conversations.findById(secondId))?.lastMessageId,
      response.body.messages[1].SK
    );
  });

  it("POST /messages/bulk requires a token and at least one message", async () => {
    const unauthenticated = await request
      .post("/messages/bulk")
      .send({ messages: [{ conversationId: "conv", content: "hi" }] });
    assert.equal(unauthenticated.statusCode, 401);

    const empty = await request
      .post("/messages/bulk")
      .set("Authorization", `Bearer ${token}`)
      .send({ messages: [] });
    assert.equal(empty.statusCode, 400);
  });
});
