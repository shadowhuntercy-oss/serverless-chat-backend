import {
  TransactWriteCommand,
  type DynamoDBDocumentClient,
  type TransactWriteCommandInput,
} from "@aws-sdk/lib-dynamodb";
import type { ItemKey } from "../repositories/base.repo.port";
import { buildUpdateExpression } from "../repositories/base.repository";
import { getDynamoDBDocumentClient } from "./dynamodb.client";

/**
 * Unit-of-work for DynamoDB writes. The caller (normally a controller) starts
 * it, services enqueue operations, and the caller commits once at the end.
 * Nothing is written until commit() succeeds; rollback() discards pending ops.
 */
export interface WriteTransaction {
  put(item: Record<string, unknown>): void;
  update(key: ItemKey, data: Record<string, unknown>): void;
  /** Atomically add `amount` to a numeric attribute (creates it if missing). */
  increment(key: ItemKey, attribute: string, amount: number): void;
  commit(): Promise<void>;
  rollback(): void;
}

type TransactionOperation =
  | { kind: "put"; item: Record<string, unknown> }
  | { kind: "update"; key: ItemKey; data: Record<string, unknown> }
  | {
      kind: "increment";
      key: ItemKey;
      attribute: string;
      amount: number;
    };

export class DynamoDbWriteTransaction implements WriteTransaction {
  private readonly operations: TransactionOperation[] = [];

  constructor(
    private readonly client: DynamoDBDocumentClient,
    private readonly tableName: string
  ) {}

  put(item: Record<string, unknown>): void {
    this.operations.push({ kind: "put", item });
  }

  update(key: ItemKey, data: Record<string, unknown>): void {
    this.operations.push({ kind: "update", key, data });
  }

  increment(key: ItemKey, attribute: string, amount: number): void {
    this.operations.push({ kind: "increment", key, attribute, amount });
  }

  async commit(): Promise<void> {
    const TransactItems: TransactWriteCommandInput["TransactItems"] = this.operations.map(
      (operation) => {
        if (operation.kind === "put") {
          return {
            Put: { TableName: this.tableName, Item: operation.item },
          };
        }

        if (operation.kind === "update") {
          const update = buildUpdateExpression(operation.data);
          if (!update) {
            throw new Error("Cannot enqueue an empty update in a transaction");
          }
          return {
            Update: {
              TableName: this.tableName,
              Key: operation.key,
              UpdateExpression: update.UpdateExpression,
              ExpressionAttributeNames: update.ExpressionAttributeNames,
              ExpressionAttributeValues: update.ExpressionAttributeValues,
            },
          };
        }

        return {
          Update: {
            TableName: this.tableName,
            Key: operation.key,
            UpdateExpression: "ADD #counter :delta",
            ExpressionAttributeNames: { "#counter": operation.attribute },
            ExpressionAttributeValues: { ":delta": operation.amount },
          },
        };
      },
    );

    if (TransactItems.length === 0) {
      return;
    }

    await this.client.send(new TransactWriteCommand({ TransactItems }));
    this.operations.length = 0;
  }

  rollback(): void {
    this.operations.length = 0;
  }
}

/** Start a transaction bound to the configured table and DynamoDB client. */
export function beginTransaction(): WriteTransaction {
  const tableName = process.env.DYNAMODB_TABLE;
  if (!tableName) {
    throw new Error("DYNAMODB_TABLE is not set; cannot start a transaction");
  }
  return new DynamoDbWriteTransaction(getDynamoDBDocumentClient(), tableName);
}
