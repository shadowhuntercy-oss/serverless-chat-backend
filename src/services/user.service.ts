import { UserRepoPort } from "../repositories/user/user.repo.port";
import { User } from "../models/user.model";
import type { DevicePublicKey } from "../api/user/user.dto";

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

  /** Register or replace one device's E2EE public key. */
  async registerDeviceKey(
    userId: string,
    key: DevicePublicKey
  ): Promise<User | null> {
    const user = await this.userRepo.findById(userId);
    if (!user) return null;

    const deviceKeys = [
      ...(user.deviceKeys ?? []).filter(
        (deviceKey) => deviceKey.deviceId !== key.deviceId
      ),
      key,
    ].slice(-20);

    return this.userRepo.update(
      { PK: user.PK, SK: user.SK },
      { deviceKeys }
    );
  }

  /** Public keys for the requested participants, keyed by user id. */
  async getDeviceKeys(
    userIds: string[]
  ): Promise<Record<string, DevicePublicKey[]>> {
    const uniqueIds = Array.from(new Set(userIds));
    const entries = await Promise.all(
      uniqueIds.map(async (id) => {
        const user = await this.userRepo.findById(id);
        return [id, user?.deviceKeys ?? []] as const;
      })
    );
    return Object.fromEntries(entries);
  }
}