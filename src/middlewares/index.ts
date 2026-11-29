import { jwtVerify } from "jose";
import { AuthUserSchema, type AuthUser, AuthStrategy } from "../schemas/auth";
import { FastifyReply, FastifyRequest } from "fastify";

declare module "fastify" {
  interface FastifyRequest {
    user?: AuthUser;
  }
}

const secret = new TextEncoder().encode(process.env.JWT_SECRET!);

/**
 * Fastify request middleware factory.
 *
 * - `AuthStrategy.UNPROTECTED` – skips authentication entirely.
 * - `AuthStrategy.JWT`         – requires a valid Bearer token.
 * - `AuthStrategy.ADMIN`       – requires a valid Bearer token with role "admin".
 *
 * On success, attaches the decoded `AuthUser` to `request.user`.
 */
export function requireAuth(strategy: AuthStrategy = AuthStrategy.JWT) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    if (strategy === AuthStrategy.UNPROTECTED) {
      return;
    }

    const authHeader = request.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      return reply.code(401).send({ message: "Missing token" });
    }

    try {
      const { payload } = await jwtVerify(authHeader.slice(7), secret);
      const user = AuthUserSchema.parse(payload);

      if (strategy === AuthStrategy.ADMIN && user.role !== "admin") {
        return reply.code(403).send({ message: "Admin access required" });
      }

      request.user = user;
    } catch {
      return reply.code(401).send({ message: "Unauthorized" });
    }
  };
}

export { AuthStrategy };
export type { AuthUser };
export default requireAuth;
