import { FastifyReply, FastifyRequest } from "fastify";
import {
  PublicKeysRequestSchema,
  RegisterDeviceKeyRequestSchema,
  UserListQuerySchema,
  UserListResponseSchema,
  UserSummary,
} from "./user.dto";
import { UserService } from "../../services/user.service";

export class UserController {
  constructor(private readonly userService: UserService) {}

  /** List users with optional search by username and pagination */
  async listUsers(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const {username, limit, offset} = UserListQuerySchema.parse(request.query);

    const result = await this.userService.listByUsernameAndPaginate(username, limit, offset);

    const users: UserSummary[] = result.items.map((user) => ({
      PK: user.PK,
      SK: user.SK,
      username: user.username,
      email: user.email,
      createdAt: user.createdAt,
      deviceKeys: user.deviceKeys ?? [],
    }));

    const response = {
      users,
      total: result.total,
      limit: result.limit,
      offset: result.offset,
    };

    const parsed = UserListResponseSchema.parse(response);
    reply.send(parsed);
  }

  /** PUT /users/me/device-key */
  async registerDeviceKey(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<unknown> {
    const userId = request.user?.userID;
    if (!userId) {
      return reply.code(401).send({ message: "Missing token" });
    }

    const body = RegisterDeviceKeyRequestSchema.parse(request.body ?? {});
    const user = await this.userService.registerDeviceKey(userId, body);
    if (!user) {
      return reply.code(404).send({ message: "User not found" });
    }

    return reply.send({ deviceKeys: user.deviceKeys ?? [] });
  }

  /** POST /users/public-keys */
  async listPublicKeys(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<unknown> {
    const body = PublicKeysRequestSchema.parse(request.body ?? {});
    const keys = await this.userService.getDeviceKeys(body.userIds);
    return reply.send({ keys });
  }
}
