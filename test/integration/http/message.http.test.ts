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

  async function seedConversation(): Promise<string> {
    const id = runId("conv");
    const conversation = makeConversation(id);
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
    assert.equal(response.body.length, 1);
    assert.equal(response.body[0].SK, sent.SK);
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
});
