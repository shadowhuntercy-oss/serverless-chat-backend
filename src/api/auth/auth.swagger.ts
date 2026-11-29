import {
  LoginRequestJsonSchema,
  RegisterRequestJsonSchema,
} from "./auth.dto";

/** Swagger documentation for auth routes */
export const authDoc = {
  "/auth/register": {
    post: {
      tags: ["Auth"],
      summary: "Register a new user",
      body: RegisterRequestJsonSchema,
      response: {
        201: {
          description: "User registered successfully",
          type: "object",
          properties: {
            user: {
              type: "object",
              properties: {
                PK: { type: "string" },
                SK: { type: "string" },
                username: { type: "string" },
                email: { type: "string", format: "email" },
                createdAt: { type: "string", format: "date-time" },
              },
            },
            token: { type: "string" },
          },
        },
      },
    },
  },
  "/auth/login": {
    post: {
      tags: ["Auth"],
      summary: "User login",
      body: LoginRequestJsonSchema,
      response: {
        200: {
          description: "Login successful",
          type: "object",
          properties: {
            user: {
              type: "object",
              properties: {
                PK: { type: "string" },
                SK: { type: "string" },
                username: { type: "string" },
                email: { type: "string", format: "email" },
                createdAt: { type: "string", format: "date-time" },
              },
            },
            token: { type: "string" },
          },
        },
      },
    },
  },
};
