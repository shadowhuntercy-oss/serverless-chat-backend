import {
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
      response: {
        200: {
          description: "List of messages",
          type: "array",
          items: {
            $ref: "/components/schemas/MessageResponseSchema",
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
};
