import {
  BatchGetCommand,
  DeleteCommand,
  DeleteCommandInput,
  DynamoDBDocumentClient,
  GetCommand,
  GetCommandInput,
  PutCommand,
  PutCommandInput,
  QueryCommand,
  QueryCommandInput,
  ScanCommand,
  ScanCommandInput,
  TransactWriteCommand,
  UpdateCommand,
  UpdateCommandInput,
} from "@aws-sdk/lib-dynamodb";
import { BaseRepoPort, type ItemKey } from "./base.repo.port";
import { getDynamoDBDocumentClient } from "../db/dynamodb.client";

export type { KeyValue, ItemKey } from "./base.repo.port";

export interface BaseRepositoryOptions {
  tableName?: string;
  client?: DynamoDBDocumentClient;
}

export interface UpdateItemOptions {
  /** Additional condition expression, e.g. "attribute_exists(#id)". */
  conditionExpression?: string;
  expressionAttributeNames?: Record<string, string>;
  expressionAttributeValues?: Record<string, unknown>;
  returnValues?: UpdateCommandInput["ReturnValues"];
}

export interface PutItemOptions {
  conditionExpression?: string;
  expressionAttributeNames?: Record<string, string>;
  expressionAttributeValues?: Record<string, unknown>;
}

export interface DeleteItemOptions {
  conditionExpression?: string;
  expressionAttributeNames?: Record<string, string>;
  expressionAttributeValues?: Record<string, unknown>;
  returnValues?: DeleteCommandInput["ReturnValues"];
}

export interface QueryByPageOptions {
  limit?: number;
  exclusiveStartKey?: Record<string, unknown>;
}

/** A put inside an atomic batch, optionally guarded by a condition. */
export interface AtomicPut<TItem extends Record<string, unknown>> {
  item: TItem;
  conditionExpression?: string;
  expressionAttributeValues?: Record<string, unknown>;
}

/** Build a SET update expression from a plain object. Shared with transactions. */
export function buildUpdateExpression(
  data: Record<string, unknown>,
):
  | {
      UpdateExpression: string;
      ExpressionAttributeNames: Record<string, string>;
      ExpressionAttributeValues: Record<string, unknown>;
    }
  | undefined {
  const entries = Object.entries(data).filter(([, value]) => value !== undefined);

  if (entries.length === 0) {
    return undefined;
  }

  const expressionAttributeNames: Record<string, string> = {};
  const expressionAttributeValues: Record<string, unknown> = {};
  const setExpressions: string[] = [];

  entries.forEach(([field, value], index) => {
    const nameKey = `#field${index}`;
    const valueKey = `:value${index}`;
    expressionAttributeNames[nameKey] = field;
    expressionAttributeValues[valueKey] = value;
    setExpressions.push(`${nameKey} = ${valueKey}`);
  });

  return {
    UpdateExpression: `SET ${setExpressions.join(", ")}`,
    ExpressionAttributeNames: expressionAttributeNames,
    ExpressionAttributeValues: expressionAttributeValues,
  };
}

/**
 * Extensible DynamoDB repository for basic CRUD operations.
 *
 * TItem represents the full item shape stored in DynamoDB.
 * TKey represents the primary key shape (partition key, or partition + sort key).
 */
export abstract class BaseRepository<
  TItem extends Record<string, unknown>,
  TKey extends ItemKey = { id: string },
> implements BaseRepoPort<TItem, TKey> {
  protected readonly tableName: string;
  protected readonly client: DynamoDBDocumentClient;

  protected constructor(options: BaseRepositoryOptions = {}) {
    const tableName = options.tableName ?? process.env.DYNAMODB_TABLE;

    if (!tableName) {
      throw new Error(
        "DynamoDB table name is required. Pass `tableName` or set DYNAMODB_TABLE.",
      );
    }

    this.tableName = tableName;
    this.client = options.client ?? getDynamoDBDocumentClient();
  }

  /** Hook for subclasses to customize the table name resolution or defaults. */
  protected getTableName(): string {
    return this.tableName;
  }

  async getByKey(
    key: TKey,
    options: Partial<Omit<GetCommandInput, "TableName" | "Key">> = {},
  ): Promise<TItem | null> {
    const result = await this.client.send(
      new GetCommand({
        TableName: this.getTableName(),
        Key: key,
        ...options,
      }),
    );

    return (result.Item as TItem | undefined) ?? null;
  }

  /**
   * Query all matching items, following LastEvaluatedKey. Prefer this over
   * Scan for every read path that can be expressed with a key condition.
   */
  protected async queryAll(
    options: Omit<QueryCommandInput, "TableName">,
  ): Promise<TItem[]> {
    const items: TItem[] = [];
    let exclusiveStartKey = options.ExclusiveStartKey;

    do {
      const result = await this.client.send(
        new QueryCommand({
          TableName: this.getTableName(),
          ...options,
          ExclusiveStartKey: exclusiveStartKey,
        }),
      );
      items.push(...((result.Items as TItem[] | undefined) ?? []));
      exclusiveStartKey = result.LastEvaluatedKey;
    } while (exclusiveStartKey);

    return items;
  }

  /** BatchGet with DynamoDB's 100-key limit and duplicate-key protection. */
  async getMany(keys: TKey[]): Promise<TItem[]> {
    const uniqueKeys = Array.from(
      new Map(keys.map((key) => [JSON.stringify(key), key])).values(),
    );
    const items: TItem[] = [];

    for (let i = 0; i < uniqueKeys.length; i += 100) {
      const result = await this.client.send(
        new BatchGetCommand({
          RequestItems: {
            [this.getTableName()]: { Keys: uniqueKeys.slice(i, i + 100) },
          },
        }),
      );
      items.push(...((result.Responses?.[this.getTableName()] as TItem[] | undefined) ?? []));
    }

    return items;
  }

  /**
   * Atomically write several items. Used to keep an entity and its index/lookup
   * items consistent. Callers can guard individual items with a condition.
   */
  protected async putManyAtomic(entries: AtomicPut<TItem>[]): Promise<void> {
    if (entries.length === 0) return;

    const TransactItems = entries.map((entry) => ({
      Put: {
        TableName: this.getTableName(),
        Item: entry.item,
        ...(entry.conditionExpression
          ? {
              ConditionExpression: entry.conditionExpression,
              ...(entry.expressionAttributeValues &&
              Object.keys(entry.expressionAttributeValues).length > 0
                ? { ExpressionAttributeValues: entry.expressionAttributeValues }
                : {}),
            }
          : {}),
      },
    }));

    await this.client.send(new TransactWriteCommand({ TransactItems }));
  }

  async create(item: TItem, options: PutItemOptions = {}): Promise<TItem> {
    await this.put(item, options);
    return item;
  }

  async put(item: TItem, options: PutItemOptions = {}): Promise<void> {
    const { conditionExpression, expressionAttributeNames, expressionAttributeValues } =
      options;

    const input: PutCommandInput = {
      TableName: this.getTableName(),
      Item: item,
      ...(conditionExpression ? { ConditionExpression: conditionExpression } : {}),
      ...(expressionAttributeNames ? { ExpressionAttributeNames: expressionAttributeNames } : {}),
      ...(expressionAttributeValues
        ? { ExpressionAttributeValues: expressionAttributeValues }
        : {}),
    };

    await this.client.send(new PutCommand(input));
  }

  async update(
    key: TKey,
    data: Partial<Omit<TItem, keyof TKey>>,
    options: UpdateItemOptions = {},
  ): Promise<TItem | null> {
    const update = this.buildUpdateExpression(data);

    if (!update) {
      return this.getByKey(key);
    }

    const expressionAttributeNames = {
      ...update.ExpressionAttributeNames,
      ...options.expressionAttributeNames,
    };
    const expressionAttributeValues = {
      ...update.ExpressionAttributeValues,
      ...options.expressionAttributeValues,
    };

    const input: UpdateCommandInput = {
      TableName: this.getTableName(),
      Key: key,
      UpdateExpression: update.UpdateExpression,
      ...(Object.keys(expressionAttributeNames).length > 0
        ? { ExpressionAttributeNames: expressionAttributeNames }
        : {}),
      ...(Object.keys(expressionAttributeValues).length > 0
        ? { ExpressionAttributeValues: expressionAttributeValues }
        : {}),
      ...(options.conditionExpression
        ? { ConditionExpression: options.conditionExpression }
        : {}),
      ReturnValues: options.returnValues ?? "ALL_NEW",
    };

    const result = await this.client.send(new UpdateCommand(input));
    return (result.Attributes as TItem | undefined) ?? null;
  }

  async delete(
    key: TKey,
    options: DeleteItemOptions = {},
  ): Promise<TItem | null> {
    const input: DeleteCommandInput = {
      TableName: this.getTableName(),
      Key: key,
      ...(options.conditionExpression
        ? { ConditionExpression: options.conditionExpression }
        : {}),
      ...(options.expressionAttributeNames
        ? { ExpressionAttributeNames: options.expressionAttributeNames }
        : {}),
      ...(options.expressionAttributeValues
        ? { ExpressionAttributeValues: options.expressionAttributeValues }
        : {}),
      ...(options.returnValues ? { ReturnValues: options.returnValues } : {}),
    };

    const result = await this.client.send(new DeleteCommand(input));
    return (result.Attributes as TItem | undefined) ?? null;
  }

  /**
   * Basic scan for small datasets or administrative use.
   * For production read paths, prefer query-based access patterns in subclasses.
   */
  async list(
    options: Partial<Omit<ScanCommandInput, "TableName">> = {},
  ): Promise<TItem[]> {
    const items: TItem[] = [];
    let exclusiveStartKey = options.ExclusiveStartKey;

    do {
      const result = await this.client.send(
        new ScanCommand({
          TableName: this.getTableName(),
          ...options,
          ExclusiveStartKey: exclusiveStartKey,
        }),
      );

      items.push(...((result.Items as TItem[] | undefined) ?? []));
      exclusiveStartKey = result.LastEvaluatedKey;
    } while (exclusiveStartKey);

    return items;
  }

  async listPage(
    options: Partial<Omit<ScanCommandInput, "TableName">> & QueryByPageOptions = {},
  ): Promise<{ items: TItem[]; lastEvaluatedKey?: Record<string, unknown> }> {
    const { limit, exclusiveStartKey, ...scanOptions } = options;

    const result = await this.client.send(
      new ScanCommand({
        TableName: this.getTableName(),
        ...scanOptions,
        ...(limit ? { Limit: limit } : {}),
        ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
      }),
    );

    return {
      items: (result.Items as TItem[] | undefined) ?? [],
      lastEvaluatedKey: result.LastEvaluatedKey as Record<string, unknown> | undefined,
    };
  }

  /**
   * Builds a SET update expression from a plain object.
   * Subclasses can override for more complex updates (REMOVE, ADD, list append, etc.).
   */
  protected buildUpdateExpression(
    data: Record<string, unknown>,
  ):
    | {
        UpdateExpression: string;
        ExpressionAttributeNames: Record<string, string>;
        ExpressionAttributeValues: Record<string, unknown>;
      }
    | undefined {
    return buildUpdateExpression(data);
  }
}
