import { GetCommand } from "@aws-sdk/lib-dynamodb";
import {
  BaseRepository,
  type BaseRepositoryOptions,
  type AtomicPut,
} from "../base.repository";
import { getDynamoDBDocumentClient } from "../../db/dynamodb.client";
import {
  GSI1,
  Gsi1Pk,
  Gsi1Sk,
  LookupPk,
  gsi1Key,
} from "../../db/table-design";
import { User } from "../../models/user.model";
import { UserRepoPort, UserKey } from "./user.repo.port";

export type EntityKey = UserKey;

export class UserRepository extends BaseRepository<User, UserKey>
  implements UserRepoPort
{
  constructor(options: BaseRepositoryOptions = {}) {
    super(options);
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

  private static listSk(id: string): string {
    return `LISTING#${id}`;
  }

  /** Build the entity plus its GSI and unique-lookup items. */
  static buildEntries(
    user: User,
    unique: boolean,
  ): AtomicPut<User>[] {
    const id = user.PK.replace(/^USER#/, "");
    const conditionExpression = "attribute_not_exists(PK)";

    return [
      {
        item: {
          ...user,
          ...gsi1Key(
            Gsi1Pk.username(user.username),
            Gsi1Sk.username(id),
          ),
        } as unknown as User,
      },
      {
        item: {
          PK: UserRepository.pk(id),
          SK: UserRepository.listSk(id),
          userId: id,
          createdAt: user.createdAt,
          ...gsi1Key(
            Gsi1Pk.userList,
            Gsi1Sk.user(user.createdAt, id),
          ),
        } as unknown as User,
      },
      {
        item: {
          PK: LookupPk.email(user.email),
          SK: LookupPk.email(user.email),
          email: user.email,
          userId: id,
        } as unknown as User,
        ...(unique ? { conditionExpression } : {}),
      },
      {
        item: {
          PK: LookupPk.username(user.username),
          SK: LookupPk.username(user.username),
          username: user.username,
          userId: id,
        } as unknown as User,
        ...(unique ? { conditionExpression } : {}),
      },
    ];
  }

  /** Write a user and all of its index/lookup items atomically. */
  override async put(item: User): Promise<void> {
    await this.putManyAtomic(UserRepository.buildEntries(item, false));
  }

  /**
   * Registration path: the email and username lookup items are conditional,
   * so two concurrent registrations cannot claim the same identity.
   */
  async createUnique(item: User): Promise<User> {
    await this.putManyAtomic(UserRepository.buildEntries(item, true));
    return item;
  }

  async findById(id: string): Promise<User | null> {
    return this.getByKey(UserRepository.key(id));
  }

  private async findByLookupPk(pk: string): Promise<User | null> {
    const lookup = await this.client.send(
      new GetCommand({
        TableName: this.getTableName(),
        Key: { PK: pk, SK: pk },
      }),
    );
    const userId = (lookup.Item as { userId?: string } | undefined)?.userId;
    if (!userId) return null;
    return this.getByKey(UserRepository.key(userId));
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.findByLookupPk(LookupPk.email(email));
  }

  async findByUsername(username: string): Promise<User | null> {
    return this.findByLookupPk(LookupPk.username(username));
  }

  async listByUsernameAndPaginate(
    username?: string,
    limit?: number,
    offset?: number,
  ): Promise<{
    items: User[];
    total: number;
    limit: number;
    offset: number;
  }> {
    const limitNum = limit || 10;
    const offsetNum = offset ?? 0;

    const pk = username
      ? Gsi1Pk.username(username)
      : Gsi1Pk.userList;
    const descending = !username;

    const found = await this.queryAll({
      IndexName: GSI1.name,
      KeyConditionExpression: "#gsi1pk = :pk",
      ExpressionAttributeNames: { "#gsi1pk": GSI1.pk },
      ExpressionAttributeValues: { ":pk": pk },
      ScanIndexForward: descending ? false : true,
    });

    const users = username
      ? (found as unknown as User[])
      : await this.getMany(
          found.map((item) =>
            UserRepository.key(String((item as unknown as { userId: string }).userId)),
          ),
        );

    const matches = users
      .filter((user) => !user.isDeleted)
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );

    return {
      items: matches.slice(offsetNum, offsetNum + limitNum),
      total: matches.length,
      limit: limitNum,
      offset: offsetNum,
    };
  }
}
