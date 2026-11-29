import { FastifyInstance } from "fastify";
import { AuthController } from "./auth.controller";
import { AuthService } from "../../services/auth.service";

type PreHandler = (request: any, reply: any) => void | Promise<void>;

export function authRoutes(app: FastifyInstance, service: AuthService): void {
  const controller = new AuthController(service);

  // Public auth routes (no authentication required)
  app.post("/auth/register", controller.register.bind(controller));
  app.post("/auth/login", controller.login.bind(controller));
}
