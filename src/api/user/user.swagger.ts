import {
  PublicKeysRequestJsonSchema,
  RegisterDeviceKeyRequestJsonSchema,
  UserListQueryJsonSchema,
  UserListResponseJsonSchema,
} from "./user.dto";

/** Individual user routes */
export const userDoc = {
  "/users": {
    get: {
      tags: ["User"],
      summary: "List users with optional search and pagination",
      querystring: UserListQueryJsonSchema,
      response: {
        200: {
          description: "List of users",
          ...UserListResponseJsonSchema,
        },
      },
    },
  },
  "/users/:username": {
    get: {
      tags: ["User"],
      summary: "Get a user by username",
      params: {
        username: { type: "string", description: "Username" },
      },
      response: {
        200: {
          description: "User details",
          type: "object",
          properties: {
            PK: { type: "string" },
            SK: { type: "string" },
            username: { type: "string" },
            email: { type: "string", format: "email" },
            createdAt: { type: "string", format: "date-time" },
          },
        },
        404: {
          description: "User not found",
        },
      },
    },
  },
  "/users/me/device-key": {
    put: {
      tags: ["User"],
      summary: "Register or replace this device's E2EE public key",
      body: RegisterDeviceKeyRequestJsonSchema,
    },
  },
  "/users/public-keys": {
    post: {
      tags: ["User"],
      summary: "Fetch participants' E2EE device public keys",
      body: PublicKeysRequestJsonSchema,
    },
  },
};

/** Fastify route schema for listing users */
export const listUserDoc = userDoc["/users"].get;

/** Fastify route schema for registering a device key */
export const registerDeviceKeyDoc = userDoc["/users/me/device-key"].put;

/** Fastify route schema for bulk public-key lookup */
export const publicKeysDoc = userDoc["/users/public-keys"].post;
