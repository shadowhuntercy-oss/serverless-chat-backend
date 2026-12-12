import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { UserController } from "./user.controller";
import { UserService } from "../../services/user.service";
import { listUserDoc, publicKeysDoc, registerDeviceKeyDoc } from "./user.swagger";
import { UserRepository } from "../../repositories/user/user.repository";

type PreHandler = (request: FastifyRequest, reply: FastifyReply) => void | Promise<void>;

export function userRoutes(app: FastifyInstance, preHandler?: PreHandler): void {
  const userRepo = new UserRepository()
  const userService = new UserService(userRepo);
  const controller = new UserController(userService);

  // List users with optional search by username and pagination
  app.get("/users", {
    schema: listUserDoc,
  }, controller.listUsers.bind(controller));

  // Register this device's E2EE public key (private key never leaves the device).
  app.put(
    "/users/me/device-key",
    {
      ...(preHandler ? { preHandler } : {}),
      schema: registerDeviceKeyDoc,
    },
    controller.registerDeviceKey.bind(controller)
  );

  // Fetch participants' device public keys in bulk (public key material only).
  app.post(
    "/users/public-keys",
    { schema: publicKeysDoc },
    controller.listPublicKeys.bind(controller)
  );
}
