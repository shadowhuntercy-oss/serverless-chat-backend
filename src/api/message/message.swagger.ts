import {
  MarkReadRequestJsonSchema,
  MessageParamsJsonSchema,
  SendMessageRequestJsonSchema,
} from "./message.dto";

/** Swagger documentation for message routes */
export const messageDoc = {
  "/conversations/:id/messages": {
    get: {
      tags: ["Message"],
      summary: "List messages for a conversation",
      params: MessageParamsJsonSchema,
      querystring: {
        type: "object",
        properties: {
          limit: { type: "integer", minimum: 1, maximum: 100, default: 50 },
          cursor: { type: "string" },
        },
      },
      response: {
        200: {
          description: "Newest-first page of messages",
          type: "object",
          properties: {
            messages: {
              type: "array",
              items: {
                $ref: "/components/schemas/MessageResponseSchema",
              },
            },
            nextCursor: { type: "string", nullable: true },
          },
        },
      },
    },
    post: {
      tags: ["Message"],
      summary: "Send a new message",
      params: MessageParamsJsonSchema,
      body: SendMessageRequestJsonSchema,
      response: {
        201: {
          description: "Message sent successfully",
          type: "object",
          properties: {
            PK: { type: "string" },
            SK: { type: "string" },
            conversationId: { type: "string" },
            content: { type: "string" },
            createdAt: { type: "string", format: "date-time" },
            sender: { type: "string" },
          },
        },
      },
    },
  },
  "/conversations/:id/read": {
    post: {
      tags: ["Message"],
      summary: "Mark the authenticated user's messages as read",
      params: MessageParamsJsonSchema,
      body: MarkReadRequestJsonSchema,
      response: {
        200: {
          description: "Unread count after the read position was applied",
          type: "object",
          properties: {
            conversationId: { type: "string" },
            unread: { type: "integer", minimum: 0 },
          },
        },
      },
    },
  },
};
