import { BaseRepository } from "../base.repository";
import { getDynamoDBDocumentClient } from "../../db/dynamodb.client";
import { User } from "../../models/user.model";
import { UserRepoPort, UserKey } from "./user.repo.port";

export type EntityKey = UserKey;

export class UserRepository extends BaseRepository<User, UserKey>
  implements UserRepoPort {
  constructor() {
    super({ client: getDynamoDBDocumentClient() });
  }

  static pk(id: string): string {
    return `USER#${id}`;
  }

  static sk(id: string): string {
    return `USER#${id}`;
  }

  static key(id: string): UserKey {
    return { PK: UserRepository.pk(id), SK: UserRepository.sk(id) };
  }

  async findById(id: string): Promise<User | null> {
    return this.getByKey(UserRepository.key(id));
  }

  async findByEmail(email: string): Promise<User | null> {
    const items = await this.list({
      FilterExpression: "email = :email AND (attribute_not_exists(isDeleted) OR isDeleted = :false)",
      ExpressionAttributeValues: { ":email": email, ":false": false },
    });
    return items[0] ?? null;
  }

  async findByUsername(username: string): Promise<User | null> {
    const items = await this.list({
      FilterExpression: "username = :username AND (attribute_not_exists(isDeleted) OR isDeleted = :false)",
      ExpressionAttributeValues: { ":username": username, ":false": false },
    });
    return items[0] ?? null;
  }

  /** List users with optional username filter and pagination (offset/limit) */
  async listByUsernameAndPaginate(
    username?: string,
    limit?: number,
    offset?: number
  ): Promise<{
    items: User[];
    total: number;
    limit: number;
    offset: number;
  }> {
    const limitNum = limit || 10;
    const offsetNum = offset ?? 0;

    const filterExpressionParts: string[] = [
      "(attribute_not_exists(isDeleted) OR isDeleted = :false)",
    ];
    const expressionAttributeValues: any = { ":false": false };

    if (username) {
      filterExpressionParts.push("username = :username");
      expressionAttributeValues[":username"] = username;
    }

    const filterExpression = filterExpressionParts.join(" AND ");

    // DynamoDB Scan has no offset support and its Limit is applied before the
    // filter expression, so scan all matching items once and paginate in memory.
    const matches = await this.list({
      FilterExpression: filterExpression,
      ExpressionAttributeValues: expressionAttributeValues,
    });

    const items = matches.slice(offsetNum, offsetNum + limitNum);
    const total = matches.length;

    return {
      items,
      total,
      limit: limitNum,
      offset: offsetNum,
    };
  }
}
