import {
  ConversationListQueryJsonSchema,
  ConversationParamsJsonSchema,
  CreateConversationBodyJsonSchema,
  UserConversationsParamsJsonSchema,
} from "./conversation.dto";

/** Swagger documentation for conversation routes */
export const conversationDoc = {
  "/conversations": {
    get: {
      tags: ["Conversation"],
      summary: "List all conversations",
      querystring: ConversationListQueryJsonSchema,
      response: {
        200: {
          description: "List of conversations",
          type: "array",
          items: {
            $ref: "/components/schemas/ConversationResponse",
          },
        },
      },
    },
    post: {
      tags: ["Conversation"],
      summary: "Create a new conversation",
      body: CreateConversationBodyJsonSchema,
      response: {
        201: {
          description: "Conversation created successfully",
          type: "object",
          properties: {
            PK: { type: "string" },
            SK: { type: "string" },
            channelId: { type: "string" },
            participants: {
              type: "array",
              items: { type: "string" },
            },
            participantNames: {
              type: "array",
              items: { type: "string" },
            },
            lastMessage: { type: "string" },
            unreadMessage: {
              type: "object",
              additionalProperties: { type: "number" },
            },
            createdAt: { type: "string", format: "date-time" },
          },
        },
      },
    },
  },
  "/conversations/:id": {
    get: {
      tags: ["Conversation"],
      summary: "Get a single conversation",
      params: ConversationParamsJsonSchema,
      response: {
        200: {
          description: "Conversation details",
          type: "object",
          properties: {
            PK: { type: "string" },
            SK: { type: "string" },
            channelId: { type: "string" },
            participants: {
              type: "array",
              items: { type: "string" },
            },
            participantNames: {
              type: "array",
              items: { type: "string" },
            },
            lastMessage: { type: "string" },
            unreadMessage: {
              type: "object",
              additionalProperties: { type: "number" },
            },
            createdAt: { type: "string", format: "date-time" },
          },
        },
        404: {
          description: "Conversation not found",
        },
      },
    },
  },
  "/users/:userId/conversations": {
    get: {
      tags: ["Conversation"],
      summary: "List conversations for a user",
      params: UserConversationsParamsJsonSchema,
      response: {
        200: {
          description: "List of user's conversations",
          type: "array",
          items: {
            $ref: "/components/schemas/ConversationResponse",
          },
        },
      },
    },
  },
};
