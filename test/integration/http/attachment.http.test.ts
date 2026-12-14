import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import type { FastifyInstance } from "fastify";
import { buildTestApp, runId, TestDbCleanup } from "../helpers/http-app";
import { createRequest, type TestRequest } from "../helpers/request";
import { signToken } from "../../../src/services/auth.service";
import { ConversationRepository } from "../../../src/repositories/conversation/conversation.repository";
import { makeConversation } from "../../helpers/fixtures";
import type { AttachmentStorePort } from "../../../src/clients/attachment/s3AttachmentStore";

describe("HTTP attachments (real repositories + test DynamoDB)", () => {
  let app: FastifyInstance;
  let request: TestRequest;
  let conversations: ConversationRepository;
  let cleanup: TestDbCleanup;
  let token: string;

  const store: AttachmentStorePort = {
    async createUploadUrl({ key }) {
      return {
        url: `https://s3.test/upload/${key}`,
        expiresIn: 900,
        headers: { "Content-Type": "application/octet-stream" },
      };
    },
    async createDownloadUrl(key) {
      return { url: `https://s3.test/download/${key}`, expiresIn: 900 };
    },
  };

  before(async () => {
    app = buildTestApp({ attachmentStore: store });
    request = await createRequest(app);
    conversations = new ConversationRepository();
    cleanup = new TestDbCleanup();
    token = await signToken({
      username: "tester",
      userID: "user-1",
      channelID: "",
    });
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

  it("POST /conversations/:id/attachments returns a scoped key and upload URL", async () => {
    const conversationId = await seedConversation();

    const response = await request
      .post(`/conversations/${conversationId}/attachments`)
      .set("Authorization", `Bearer ${token}`)
      .send({ mimeType: "image/png", size: 1024 });

    assert.equal(response.statusCode, 200);
    assert.match(response.body.key, new RegExp(`^${conversationId}/`));
    assert.equal(
      response.body.uploadUrl,
      `https://s3.test/upload/${response.body.key}`
    );
    assert.equal(response.body.expiresIn, 900);
    assert.deepEqual(response.body.headers, {
      "Content-Type": "application/octet-stream",
    });
  });

  it("round-trips attachment metadata from send to download", async () => {
    const conversationId = await seedConversation();
    const key = `${conversationId}/object-1`;

    const sent = await request
      .post(`/conversations/${conversationId}/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        content: "a photo",
        attachment: { key, mimeType: "image/jpeg", size: 2048 },
      });

    assert.equal(sent.statusCode, 201);
    assert.deepEqual(sent.body.attachment, {
      key,
      mimeType: "image/jpeg",
      size: 2048,
    });
    cleanup.track(sent.body);

    const messageId = sent.body.SK.replace("MESSAGE#", "");
    const download = await request
      .get(`/conversations/${conversationId}/messages/${messageId}/attachment`)
      .set("Authorization", `Bearer ${token}`);

    assert.equal(download.statusCode, 200);
    assert.equal(download.body.url, `https://s3.test/download/${key}`);
    assert.equal(download.body.mimeType, "image/jpeg");
    assert.equal(download.body.expiresIn, 900);
  });

  it("rejects attachment keys from another conversation", async () => {
    const conversationId = await seedConversation();
    const otherConversationId = await seedConversation();

    const response = await request
      .post(`/conversations/${conversationId}/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        content: "sneaky",
        attachment: {
          key: `${otherConversationId}/object-1`,
          mimeType: "image/png",
          size: 10,
        },
      });

    assert.equal(response.statusCode, 403);
  });

  it("requires authentication", async () => {
    const conversationId = await seedConversation();

    const response = await request
      .post(`/conversations/${conversationId}/attachments`)
      .send({ mimeType: "image/png", size: 10 });

    assert.equal(response.statusCode, 401);
  });

  it("rejects uploads from non-participants", async () => {
    const conversationId = await seedConversation(["someone-else"]);

    const response = await request
      .post(`/conversations/${conversationId}/attachments`)
      .set("Authorization", `Bearer ${token}`)
      .send({ mimeType: "image/png", size: 10 });

    assert.equal(response.statusCode, 403);
  });
});
