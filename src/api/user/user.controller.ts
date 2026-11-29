import { FastifyReply, FastifyRequest } from "fastify";
import { UserListQuerySchema, UserListResponseSchema, UserSummary } from "./user.dto";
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
}
