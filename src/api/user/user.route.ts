import { FastifyInstance } from "fastify";
import { UserController } from "./user.controller";
import { UserService } from "../../services/user.service";
import { listUserDoc } from "./user.swagger";
import { UserRepository } from "../../repositories/user/user.repository";

export function userRoutes(app: FastifyInstance): void {
  const userRepo = new UserRepository()
  const userService = new UserService(userRepo);
  const controller = new UserController(userService);

  // List users with optional search by username and pagination
  app.get("/users", {
    schema: listUserDoc,
  }, controller.listUsers.bind(controller));
}
