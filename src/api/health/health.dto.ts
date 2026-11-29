import { z } from "zod";

/** Health check response */
export const HealthCheckResponseSchema = z.object({
  status: z.string().describe("Health status"),
  message: z.string().describe("Message"),
  timestamp: z.string().datetime().describe("Timestamp"),
});
export type HealthCheckResponse = z.infer<typeof HealthCheckResponseSchema>;
