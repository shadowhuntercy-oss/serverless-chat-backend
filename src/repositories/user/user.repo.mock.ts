import { BaseRepoMock } from "../base.repo.mock";
import { UserRepoPort, UserKey } from "./user.repo.port";
import { User } from "../../models/user.model";

export class UserRepoMock
  extends BaseRepoMock<User, UserKey>
  implements UserRepoPort
{
  async findById(id: string): Promise<User | null> {
    const key = { PK: `USER#${id}`, SK: `USER#${id}` };
    return this.getByKey(key) as unknown as User | null;
  }

  async createUnique(user: User): Promise<User> {
    if (await this.findByEmail(user.email)) {
      throw new Error("Email already registered");
    }
    if (await this.findByUsername(user.username)) {
      throw new Error("Username already taken");
    }
    return this.create(user);
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.findBy({ email }) ?? null;
  }

  async findByUsername(username: string): Promise<User | null> {
    return this.findBy({ username }) ?? null;
  }

  async listByUsernameAndPaginate(
    username?: string,
    limit = 10,
    offset = 0
  ): Promise<{
    items: User[];
    total: number;
    limit: number;
    offset: number;
  }> {
    const items = (await this.list()).filter(
      (user) => !username || user.username === username
    );
    return {
      items: items.slice(offset, offset + limit),
      total: items.length,
      limit,
      offset,
    };
  }

  // Test-only helper using put pattern
  seed(users: User[]): void {
    for (const user of users) {
      void this.put(user);
    }
  }

  clear(): void {
    // @ts-ignore - items is private in BaseRepoMock but we need to clear it
    ;(this as any).items.clear();
  }

  // Helper to find by partial criteria (uses list + filter)
  private async findBy(criteria: Partial<User>): Promise<User | null> {
    const items = await this.list();
    return items.find((u) => 
      (u.email === criteria.email || criteria.email == null) && 
      (u.username === criteria.username || criteria.username == null)
    ) ?? null;
  }
}
