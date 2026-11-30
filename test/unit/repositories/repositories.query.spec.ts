import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  BatchGetCommand,
  GetCommand,
  QueryCommand,
  ScanCommand,
  TransactWriteCommand,
  type DynamoDBDocumentClient,
} from "@aws-sdk/lib-dynamodb";
import { MessageRepository } from "../../../src/repositories/message/message.repository";
import { ConversationRepository } from "../../../src/repositories/conversation/conversation.repository";
import { UserRepository } from "../../../src/repositories/user/user.repository";
import { makeConversation, makeMessage, makeUser } from "../../helpers/fixtures";

const TABLE = "serverless-test-items";

class FakeClient {
  readonly commands: unknown[] = [];
  queryItems: Record<string, unknown>[] = [];
  batchItems: Record<string, unknown>[] = [];
  items = new Map<string, Record<string, unknown>>();

  async send(command: unknown): Promise<Record<string, unknown>> {
    this.commands.push(command);

    if (command instanceof QueryCommand) {
      const items = [...this.queryItems].sort((a, b) =>
        String(a.GSI1SK ?? "").localeCompare(String(b.GSI1SK ?? "")),
      );
      if (command.input.ScanIndexForward === false) items.reverse();
      return { Items: items, LastEvaluatedKey: undefined };
    }
    if (command instanceof BatchGetCommand) {
      return { Responses: { [TABLE]: this.batchItems } };
    }
    if (command instanceof GetCommand) {
      const key = command.input.Key as { PK: string; SK: string };
      return { Item: this.items.get(`${key.PK}|${key.SK}`) };
    }
    if (command instanceof TransactWriteCommand) {
      return {};
    }
    throw new Error(`Unexpected command: ${String(command)}`);
  }

  get client(): DynamoDBDocumentClient {
    return this as unknown as DynamoDBDocumentClient;
  }

  countOf(commandClass: new (...args: never[]) => unknown): number {
    return this.commands.filter((command) => command instanceof commandClass)
      .length;
  }

  queries(): QueryCommand[] {
    return this.commands.filter(
      (command): command is QueryCommand => command instanceof QueryCommand,
    );
  }

  transaction(): TransactWriteCommand {
    const command = this.commands.find(
      (candidate): candidate is TransactWriteCommand =>
        candidate instanceof TransactWriteCommand,
    );
    assert.ok(command, "expected a TransactWriteCommand");
    return command;
  }
}

function options(client: FakeClient) {
  return { tableName: TABLE, client: client.client };
}

describe("repositories use indexed reads (no table scans)", () => {
  it("lists messages by conversation with a descending GSI1 Query", async () => {
    const client = new FakeClient();
    client.queryItems = [
      makeMessage("conv1", "m1", { createdAt: "2026-01-01T00:00:00.000Z" }),
      makeMessage("conv1", "m2", { createdAt: "2026-01-02T00:00:00.000Z" }),
      makeMessage("conv1", "gone", { isDeleted: true }),
    ] as Record<string, unknown>[];

    const repo = new MessageRepository(options(client));
    const messages = await repo.findByConversationId("conv1");

    assert.deepEqual(
      messages.map((message) => message.SK),
      ["MESSAGE#m2", "MESSAGE#m1"],
    );
    assert.equal(client.countOf(ScanCommand), 0);
    assert.equal(client.countOf(QueryCommand), 1);
    const query = client.queries()[0];
    assert.equal(query.input.IndexName, "GSI1");
    assert.deepEqual(query.input.ExpressionAttributeValues, {
      ":pk": "MESSAGES#conv1",
    });
    assert.equal(query.input.ScanIndexForward, false);
  });

  it("lists conversations by channel using GSI1 links and BatchGet", async () => {
    const client = new FakeClient();
    client.queryItems = [
      {
        PK: "CONVERSATION#conv1",
        SK: "LINK#CHANNEL#c1",
        conversationId: "conv1",
        GSI1PK: "CHANNEL#c1",
        GSI1SK: "2026-01-01T00:00:00.000Z#CONVERSATION#conv1",
      },
    ];
    client.batchItems = [
      makeConversation("conv1", {
        channelId: "c1",
        createdAt: "2026-01-01T00:00:00.000Z",
      }) as unknown as Record<string, unknown>,
    ];

    const repo = new ConversationRepository(options(client));
    const conversations = await repo.findByChannelId("c1");

    assert.deepEqual(
      conversations.map((c) => c.PK),
      ["CONVERSATION#conv1"],
    );
    assert.equal(client.countOf(ScanCommand), 0);
    assert.equal(client.countOf(QueryCommand), 1);
    assert.equal(client.countOf(BatchGetCommand), 1);
    assert.deepEqual(client.queries()[0].input.ExpressionAttributeValues, {
      ":pk": "CHANNEL#c1",
    });
  });

  it("lists conversations by participant using the PARTICIPANT namespace", async () => {
    const client = new FakeClient();
    const repo = new ConversationRepository(options(client));
    await repo.findByParticipant("u1");

    assert.equal(client.countOf(ScanCommand), 0);
    assert.deepEqual(client.queries()[0].input.ExpressionAttributeValues, {
      ":pk": "PARTICIPANT#u1",
    });
  });

  it("looks up users by email with two GetItems instead of a Scan", async () => {
    const client = new FakeClient();
    const user = makeUser("u1", { email: "a@example.com" });
    client.items.set("EMAIL#a@example.com|EMAIL#a@example.com", {
      PK: "EMAIL#a@example.com",
      SK: "EMAIL#a@example.com",
      userId: "u1",
    });
    client.items.set("USER#u1|USER#u1", user as unknown as Record<string, unknown>);

    const repo = new UserRepository(options(client));
    const found = await repo.findByEmail("a@example.com");

    assert.equal(found?.PK, "USER#u1");
    assert.equal(client.countOf(GetCommand), 2);
    assert.equal(client.countOf(ScanCommand), 0);
    assert.equal(client.countOf(QueryCommand), 0);
  });

  it("paginates a username listing from GSI1", async () => {
    const client = new FakeClient();
    client.queryItems = [
      makeUser("u1", { username: "alice" }) as unknown as Record<string, unknown>,
      makeUser("u2", { username: "alice" }) as unknown as Record<string, unknown>,
    ];

    const repo = new UserRepository(options(client));
    const page = await repo.listByUsernameAndPaginate("alice", 1, 0);

    assert.equal(page.total, 2);
    assert.equal(page.items.length, 1);
    assert.equal(client.countOf(ScanCommand), 0);
    assert.deepEqual(client.queries()[0].input.ExpressionAttributeValues, {
      ":pk": "USERNAME#alice",
    });
  });

  it("guards email and username lookup items with conditions on register", async () => {
    const client = new FakeClient();
    const repo = new UserRepository(options(client));
    const user = makeUser("u1");

    await repo.createUnique(user);

    assert.equal(client.countOf(ScanCommand), 0);
    const puts = client.transaction().input.TransactItems ?? [];
    const guarded = puts.filter((entry) => entry.Put?.ConditionExpression);
    assert.equal(guarded.length, 2);
    assert.ok(
      guarded.every((entry) => entry.Put?.ConditionExpression === "attribute_not_exists(PK)"),
    );
  });

  it("writes conversation links and atomic unread counters with the conversation", async () => {
    const client = new FakeClient();
    const repo = new ConversationRepository(options(client));
    const conversation = makeConversation("conv1", {
      channelId: "c1",
      participants: ["u1", "u2"],
    });

    await repo.put(conversation);

    const puts = client.transaction().input.TransactItems ?? [];
    const keys = puts.map((entry) => (entry.Put?.Item as { SK: string }).SK);
    assert.deepEqual(keys, [
      "CONVERSATION#conv1",
      "LINK#ALL",
      "LINK#CHANNEL#c1",
      "LINK#PARTICIPANT#u1",
      "LINK#PARTICIPANT#u2",
      "UNREAD#u1",
      "UNREAD#u2",
    ]);
    assert.equal(client.countOf(ScanCommand), 0);
  });

  it("reads unread counters with a Query on the conversation partition", async () => {
    const client = new FakeClient();
    client.queryItems = [
      { PK: "CONVERSATION#conv1", SK: "UNREAD#u1", userId: "u1", count: 3 },
      { PK: "CONVERSATION#conv1", SK: "UNREAD#u2", userId: "u2", count: 0 },
    ];
    const repo = new ConversationRepository(options(client));

    assert.deepEqual(await repo.getUnreadCounts("conv1"), { u1: 3, u2: 0 });
    assert.equal(client.countOf(ScanCommand), 0);
    assert.deepEqual(client.queries()[0].input.KeyConditionExpression,
      "#pk = :pk AND begins_with(#sk, :sk)",
    );
  });
});
