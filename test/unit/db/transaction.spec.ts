import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { TransactWriteCommand, type DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { DynamoDbWriteTransaction } from "../../../src/db/transaction";

class CaptureClient {
  command?: TransactWriteCommand;

  async send(command: unknown): Promise<Record<string, never>> {
    assert.ok(command instanceof TransactWriteCommand);
    this.command = command;
    return {};
  }

  get client(): DynamoDBDocumentClient {
    return this as unknown as DynamoDBDocumentClient;
  }
}

describe("DynamoDbWriteTransaction atomic increments", () => {
  it("emits an ADD expression for each unread counter", async () => {
    const capture = new CaptureClient();
    const transaction = new DynamoDbWriteTransaction(capture.client, "table");

    transaction.increment({ PK: "CONVERSATION#c1", SK: "UNREAD#u1" }, "count", 1);
    transaction.increment({ PK: "CONVERSATION#c1", SK: "UNREAD#u2" }, "count", 1);
    await transaction.commit();

    const items = capture.command?.input.TransactItems ?? [];
    assert.equal(items.length, 2);
    for (const item of items) {
      assert.equal(item.Update?.TableName, "table");
      assert.equal(item.Update?.UpdateExpression, "ADD #counter :delta");
      assert.deepEqual(item.Update?.ExpressionAttributeNames, {
        "#counter": "count",
      });
      assert.deepEqual(item.Update?.ExpressionAttributeValues, { ":delta": 1 });
    }
    assert.deepEqual(items.map((item) => item.Update?.Key?.SK), [
      "UNREAD#u1",
      "UNREAD#u2",
    ]);
  });

  it("does not write stale unreadMessage maps", async () => {
    const capture = new CaptureClient();
    const transaction = new DynamoDbWriteTransaction(capture.client, "table");

    transaction.update({ PK: "CONVERSATION#c1", SK: "CONVERSATION#c1" }, {
      lastMessage: "hi",
    });
    transaction.increment({ PK: "CONVERSATION#c1", SK: "UNREAD#u2" }, "count", 1);
    await transaction.commit();

    const items = capture.command?.input.TransactItems ?? [];
    assert.equal(items.length, 2);
    assert.ok(!JSON.stringify(items).includes("unreadMessage"));
  });
});
