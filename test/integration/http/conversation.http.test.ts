import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import type { FastifyInstance } from "fastify";
import {
  buildTestApp,
  realtimeMock,
  runId,
  TestDbCleanup,
} from "../helpers/http-app";
import { createRequest, type TestRequest } from "../helpers/request";
import { signToken } from "../../../src/services/auth.service";
import { UserRepository } from "../../../src/repositories/user/user.repository";
import { ConversationRepository } from "../../../src/repositories/conversation/conversation.repository";
import { makeConversation, makeUser } from "../../helpers/fixtures";
import { TOPIC } from "../../../src/clients/realtime/topics";

describe("HTTP /conversations (real repositories + test DynamoDB)", () => {
  let app: FastifyInstance;
  let request: TestRequest;
  let users: UserRepository;
  let conversations: ConversationRepository;
  let cleanup: TestDbCleanup;
  let token: string;

  before(async () => {
    app = buildTestApp();
    request = await createRequest(app);
    users = new UserRepository();
    conversations = new ConversationRepository();
    cleanup = new TestDbCleanup();
    token = await signToken({ username: "tester", userID: "tester", channelID: "" });
  });

  after(async () => {
    await cleanup.cleanup();
    await app.close();
  });

  async function seedUsers(count: number): Promise<string[]> {
    const ids = Array.from({ length: count }, () => runId("participant"));
    const items = ids.map((id) => makeUser(id));
    for (const item of items) {
      await users.create(item);
    }
    cleanup.track(...items);
    return ids;
  }

  it("POST /conversations creates a conversation for existing participants", async () => {
    realtimeMock.clear();
    const participantIds = await seedUsers(2);
    const channelId = runId("channel");
    const response = await request
      .post("/conversations")
      .set("Authorization", `Bearer ${token}`)
      .send({
        channelId,
        participantIds,
      });

    assert.equal(response.statusCode, 201);
    assert.equal(response.body.channelId, channelId);
    assert.deepEqual(response.body.participants, participantIds);
    assert.deepEqual(
      response.body.participantNames,
      participantIds.map((id) => `user-${id}`)
    );
    assert.equal(response.body.lastMessage, "");
    assert.deepEqual(
      response.body.unreadMessage,
      Object.fromEntries(participantIds.map((id) => [id, 0]))
    );
    assert.match(response.body.PK, /^CONVERSATION#/);

    const id = response.body.PK.replace("CONVERSATION#", "");
    const stored = await conversations.findById(id);
    assert.ok(stored);
    cleanup.track(stored);

    assert.equal(realtimeMock.events.length, participantIds.length);
    for (const participantId of participantIds) {
      const event = realtimeMock.events.find(
        (candidate) => candidate.channel === participantId
      );
      assert.ok(event, `expected an event for ${participantId}`);
      assert.equal(event.event, TOPIC.PRIVATE_CONVERSATION);
      assert.deepEqual(event.payload, response.body);
    }
  });

  it("publishes only to the other conversation participants", async () => {
    realtimeMock.clear();
    const creatorId = runId("creator");
    const recipientId = runId("recipient");
    const unrelatedId = runId("unrelated");
    const seededUsers = [
      makeUser(creatorId),
      makeUser(recipientId),
      makeUser(unrelatedId),
    ];
    for (const item of seededUsers) {
      await users.create(item);
    }
    cleanup.track(...seededUsers);

    const creatorToken = await signToken({
      username: `user-${creatorId}`,
      userID: creatorId,
      channelID: "",
    });
    const response = await request
      .post("/conversations")
      .set("Authorization", `Bearer ${creatorToken}`)
      .send({
        channelId: runId("channel"),
        participantIds: [creatorId, recipientId],
      });

    assert.equal(response.statusCode, 201);
    assert.equal(realtimeMock.events.length, 1);
    assert.equal(realtimeMock.events[0].channel, recipientId);
    assert.equal(realtimeMock.events[0].event, TOPIC.PRIVATE_CONVERSATION);
    assert.deepEqual(realtimeMock.events[0].payload, response.body);
    assert.equal(
      realtimeMock.events.some((event) => event.channel === unrelatedId),
      false
    );
  });

  it("POST /conversations reports unknown participants", async () => {
    const missingId = runId("ghost");
    const response = await request
      .post("/conversations")
      .set("Authorization", `Bearer ${token}`)
      .send({
        channelId: runId("channel"),
        participantIds: [missingId],
      });

    assert.ok(response.statusCode >= 400);
    assert.ok(JSON.stringify(response.body).includes(missingId));
  });

  it("GET /conversations/:id returns the stored conversation", async () => {
    const [participantId] = await seedUsers(1);
    const conversation = makeConversation(runId("conv"), {
      channelId: runId("channel"),
      participants: [participantId],
      unreadMessage: { [participantId]: 0 },
    });
    await conversations.create(conversation);
    cleanup.track(conversation);

    const id = conversation.PK.replace("CONVERSATION#", "");
    const response = await request
      .get(`/conversations/${id}`)
      .set("Authorization", `Bearer ${token}`);

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.PK, conversation.PK);
    assert.deepEqual(response.body.participants, [participantId]);
    assert.deepEqual(response.body.participantNames, ["user-1"]);
    assert.equal(response.body.lastMessage, "");
    assert.deepEqual(response.body.unreadMessage, { [participantId]: 0 });
  });

  it("GET /conversations/:id returns 404 for an unknown id", async () => {
    const response = await request
      .get(`/conversations/${runId("missing")}`)
      .set("Authorization", `Bearer ${token}`);
    assert.equal(response.statusCode, 404);
  });

  it("GET /conversations filters by channel id", async () => {
    const [participantId] = await seedUsers(1);
    const channelId = runId("channel");
    const items = Array.from({ length: 2 }, () =>
      makeConversation(runId("conv"), { channelId, participants: [participantId] })
    );
    for (const item of items) {
      await conversations.create(item);
    }
    cleanup.track(...items);

    const response = await request
      .get("/conversations")
      .query({ channelId })
      .set("Authorization", `Bearer ${token}`);

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.length, 2);
    assert.ok(response.body.every((c: { channelId: string }) => c.channelId === channelId));
  });

  it("GET /users/:userId/conversations lists conversations for a participant", async () => {
    const [participantId] = await seedUsers(1);
    const conversation = makeConversation(runId("conv"), {
      channelId: runId("channel"),
      participants: [participantId],
    });
    await conversations.create(conversation);
    cleanup.track(conversation);

    const response = await request
      .get(`/users/${participantId}/conversations`)
      .set("Authorization", `Bearer ${token}`);

    assert.equal(response.statusCode, 200);
    assert.ok(response.body.some((c: { PK: string }) => c.PK === conversation.PK));
  });

  it("protected routes require a Bearer token", async () => {
    const withoutToken = await request.get("/conversations");
    assert.equal(withoutToken.statusCode, 401);

    const invalidToken = await request
      .get("/conversations")
      .set("Authorization", "Bearer invalid-token");
    assert.equal(invalidToken.statusCode, 401);

    const createWithoutToken = await request.post("/conversations").send({
      channelId: runId("channel"),
      participantIds: [runId("participant")],
    });
    assert.equal(createWithoutToken.statusCode, 401);
  });
});
