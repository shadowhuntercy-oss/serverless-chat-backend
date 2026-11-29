import { UserRepoPort } from "../repositories/user/user.repo.port";
import { User } from "../models/user.model";

export class UserService {
  constructor(private readonly userRepo: UserRepoPort) {}

  /** Get a user by ID */
  async getById(id: string): Promise<User | null> {
    return this.userRepo.findById(id);
  }

  /** Get a user by username */
  async getByUsername(username: string): Promise<User | null> {
    return this.userRepo.findByUsername(username);
  }

  /** List users with optional username filter and pagination */
  async listByUsernameAndPaginate(
    username?: string,
    limit?: number,
    offset?: number
  ) {
    return this.userRepo.listByUsernameAndPaginate(username, limit, offset);
  }
}