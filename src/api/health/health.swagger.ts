/** Swagger documentation for health routes */
export const healthDoc = {
  "/health": {
    get: {
      tags: ["Health"],
      summary: "Check API health status",
      response: {
        200: {
          description: "API is healthy",
          type: "object",
          properties: {
            status: { type: "string", description: "Health status" },
            message: { type: "string", description: "Message" },
            timestamp: {
              type: "string",
              format: "date-time",
              description: "Timestamp",
            },
          },
        },
      },
    },
  },
};
