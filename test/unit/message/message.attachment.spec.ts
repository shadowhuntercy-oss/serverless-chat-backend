import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { MessageService } from "../../../src/services/message.service";
import { MessageRepoMock } from "../../../src/repositories/message/message.repo.mock";
import { ConversationRepoMock } from "../../../src/repositories/conversation/conversation.repo.mock";
import type { ConversationKey } from "../../../src/repositories/conversation/conversation.repo.port";
import type { Conversation } from "../../../src/models/conversation.model";
import type { Message } from "../../../src/models/message.model";
import type { AttachmentStorePort } from "../../../src/clients/attachment/s3AttachmentStore";
import { makeConversation, makeMessage } from "../../helpers/fixtures";
import { FakeTransaction } from "../../helpers/fake-transaction";

/** Records calls and returns predictable presigned URLs. */
function makeAttachmentStore() {
  const uploads: Array<{ key: string; size: number; mimeType: string }> = [];
  const downloads: string[] = [];
  const store: AttachmentStorePort = {
    async createUploadUrl(input) {
      uploads.push(input);
      return {
        url: `https://s3.test/upload/${input.key}`,
        expiresIn: 900,
        headers: { "Content-Type": "application/octet-stream" },
      };
    },
    async createDownloadUrl(key) {
      downloads.push(key);
      return { url: `https://s3.test/download/${key}`, expiresIn: 900 };
    },
  };
  return { store, uploads, downloads };
}

describe("MessageService attachments", () => {
  let messages: MessageRepoMock;
  let conversations: ConversationRepoMock;
  let transaction: FakeTransaction;
  let service: MessageService;

  beforeEach(() => {
    conversations = new ConversationRepoMock();
    conversations.seed([
      makeConversation("conv1"),
      makeConversation("conv2", { participants: ["user-2"] }),
    ]);
    messages = new MessageRepoMock();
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
      async () => {}
    );
    service = new MessageService(messages, conversations);
  });

  it("returns 503 from both routes when no attachment store is configured", async () => {
    await assert.rejects(
      service.createAttachmentUpload({
        conversationId: "conv1",
        userId: "user-1",
        mimeType: "image/png",
        size: 10,
      }),
      (error: Error & { statusCode?: number }) =>
        error.statusCode === 503 &&
        /not configured/.test(error.message)
    );

    await assert.rejects(
      service.createAttachmentDownload({
        conversationId: "conv1",
        userId: "user-1",
        messageId: "m1",
      }),
      (error: Error & { statusCode?: number }) => error.statusCode === 503
    );
  });

  it("issues an upload URL with a key scoped to the conversation", async () => {
    const { store, uploads } = makeAttachmentStore();
    service.attachmentStore = store;

    const result = await service.createAttachmentUpload({
      conversationId: "conv1",
      userId: "user-1",
      mimeType: "image/png",
      size: 1234,
    });

    assert.match(result.key, /^conv1\/[0-9a-f-]{36}$/);
    assert.equal(result.uploadUrl, `https://s3.test/upload/${result.key}`);
    assert.equal(result.expiresIn, 900);
    assert.deepEqual(result.headers, {
      "Content-Type": "application/octet-stream",
    });
    assert.deepEqual(uploads, [
      { key: result.key, size: 1234, mimeType: "image/png" },
    ]);
  });

  it("rejects an upload from a non-participant with 403", async () => {
    const { store } = makeAttachmentStore();
    service.attachmentStore = store;

    await assert.rejects(
      service.createAttachmentUpload({
        conversationId: "conv2",
        userId: "user-1",
        mimeType: "image/png",
        size: 10,
      }),
      (error: Error & { statusCode?: number }) => error.statusCode === 403
    );
  });

  it("persists attachment metadata with the sent message", async () => {
    const attachment = {
      key: "conv1/abc",
      mimeType: "image/png",
      size: 42,
    };

    const { message } = await service.sendMessage(
      "conv1",
      { senderId: "user-1", content: "with image", attachment },
      transaction
    );
    await transaction.commit();

    assert.deepEqual(message.attachment, attachment);
    const stored = await messages.findById(
      "conv1",
      message.SK.replace("MESSAGE#", "")
    );
    assert.deepEqual(stored?.attachment, attachment);
  });

  it("rejects attachment keys from another conversation", async () => {
    await assert.rejects(
      service.sendMessage(
        "conv1",
        {
          senderId: "user-1",
          content: "sneaky",
          attachment: {
            key: "conv2/abc",
            mimeType: "image/png",
            size: 42,
          },
        },
        transaction
      ),
      (error: Error & { statusCode?: number }) => error.statusCode === 403
    );
  });

  it("returns a download URL for the stored key", async () => {
    const { store, downloads } = makeAttachmentStore();
    service.attachmentStore = store;
    messages.seed([
      makeMessage("conv1", "m1", {
        attachment: {
          key: "conv1/abc",
          mimeType: "image/jpeg",
          size: 99,
        },
      }),
    ]);

    const result = await service.createAttachmentDownload({
      conversationId: "conv1",
      userId: "user-1",
      messageId: "m1",
    });

    assert.equal(result.url, "https://s3.test/download/conv1/abc");
    assert.equal(result.expiresIn, 900);
    assert.equal(result.mimeType, "image/jpeg");
    assert.deepEqual(downloads, ["conv1/abc"]);
  });

  it("returns 404 for a download of a missing or attachment-less message", async () => {
    const { store } = makeAttachmentStore();
    service.attachmentStore = store;
    messages.seed([makeMessage("conv1", "m1")]);

    await assert.rejects(
      service.createAttachmentDownload({
        conversationId: "conv1",
        userId: "user-1",
        messageId: "missing",
      }),
      (error: Error & { statusCode?: number }) => error.statusCode === 404
    );

    await assert.rejects(
      service.createAttachmentDownload({
        conversationId: "conv1",
        userId: "user-1",
        messageId: "m1",
      }),
      (error: Error & { statusCode?: number }) => error.statusCode === 404
    );
  });
});
