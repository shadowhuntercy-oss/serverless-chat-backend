import { BaseRepoPort } from "../base.repo.port";
import { User } from "../../models/user.model";

export type UserKey = { PK: string; SK: string };

export interface UserRepoPort
  extends BaseRepoPort<User, UserKey> {
  findById(id: string): Promise<User | null>;
  /** Register a user with DynamoDB-enforced email/username uniqueness. */
  createUnique(item: User): Promise<User>;
  findByEmail(email: string): Promise<User | null>;
  findByUsername(username: string): Promise<User | null>;
  listByUsernameAndPaginate(
    username?: string,
    limit?: number,
    offset?: number
  ): Promise<{
    items: User[];
    total: number;
    limit: number;
    offset: number;
  }>;
}
