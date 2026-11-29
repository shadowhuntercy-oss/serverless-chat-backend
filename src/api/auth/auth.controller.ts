import { FastifyReply, FastifyRequest } from "fastify";
import { AuthService } from "../../services/auth.service";
import {
  LoginRequest,
  LoginRequestSchema,
  RegisterRequest,
  RegisterRequestSchema,
  AuthResponse,
} from "./auth.dto";

export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /** POST /auth/register */
  async register(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<AuthResponse> {
    const body = RegisterRequestSchema.parse(request.body) as RegisterRequest;
    const { user, token } = await this.authService.register(body);
    const response: AuthResponse = {
      user: {
        PK: user.PK,
        SK: user.SK,
        username: user.username,
        email: user.email,
        createdAt: user.createdAt,
      },
      token,
    };
    return reply.code(201).send(response);
  }

  /** POST /auth/login */
  async login(request: FastifyRequest, reply: FastifyReply): Promise<AuthResponse> {
    const body = LoginRequestSchema.parse(request.body) as LoginRequest;
    const { user, token } = await this.authService.login(body);
    const response: AuthResponse = {
      user: {
        PK: user.PK,
        SK: user.SK,
        username: user.username,
        email: user.email,
        createdAt: user.createdAt,
      },
      token,
    };
    return reply.send(response);
  }
}
